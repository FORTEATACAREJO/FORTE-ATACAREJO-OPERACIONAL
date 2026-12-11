"""CIPLAN login-only check. The browser session is discarded after verification."""

from collections.abc import Callable
import re
from urllib.parse import urlsplit

from gmail_otp_mailbox import GmailOtpMailbox
from otp_login import CiplanOtpLogin, LoginStatus


ORIGIN = "https://crm.ciplan.com.br"
LOGIN = "/users/login"
CHALLENGE = "/users/send-login-o-t-p-message"
GO_ACCOUNT = "242489"
FISCAL_MAILBOX = "fiscalforteatacarejo@gmail.com"
ACCOUNT = re.compile(r"FORTE ATACAREJO LTDA\s*\(242489\)", re.I)


def is_ciplan_url(url: str, path: str | None = None) -> bool:
    try:
        parsed = urlsplit(url)
        return (
            parsed.scheme == "https"
            and parsed.hostname == "crm.ciplan.com.br"
            and parsed.port in (None, 443)
            and parsed.username is None
            and parsed.password is None
            and (path is None or parsed.path == path)
        )
    except ValueError:
        return False


class PortalLoginSession:
    def __init__(self, page, password: Callable[[], str]):
        self.page = page
        self.password = password

    def request_code(self) -> bool:
        response = self.page.goto(ORIGIN + LOGIN, wait_until="domcontentloaded", timeout=12_000)
        if not response or not response.ok or not is_ciplan_url(self.page.url, LOGIN):
            return False
        self.page.locator("#emp_code").fill(GO_ACCOUNT)
        self.page.locator("#password").fill(self.password())
        self.page.get_by_role("button", name="Entrar", exact=True).click(timeout=8_000)
        self.page.locator("#otp").wait_for(state="visible", timeout=12_000)
        return is_ciplan_url(self.page.url, CHALLENGE)

    def verify_code(self, code: str) -> bool:
        if not is_ciplan_url(self.page.url, CHALLENGE):
            return False
        self.page.locator("#otp").fill(code)
        self.page.get_by_role("button", name="Verificar", exact=True).click(timeout=8_000)
        self.page.get_by_role("heading", name=ACCOUNT).wait_for(state="visible", timeout=12_000)
        return is_ciplan_url(self.page.url) and not self.page.locator("#otp").count()


def login_only(browser, otp_login: CiplanOtpLogin, password: Callable[[], str]) -> LoginStatus:
    context = browser.new_context(
        accept_downloads=False, service_workers="block", ignore_https_errors=False,
    )
    try:
        page = context.new_page()

        def guard(route):
            request = route.request
            # This check has no purchase actions. Abort known order operations
            # and keep main-frame navigation in the CIPLAN portal.
            parsed = urlsplit(request.url)
            if is_ciplan_url(request.url) and parsed.path.casefold().startswith("/orders"):
                return route.abort()
            if is_ciplan_url(request.url) and request.method not in ("GET", "HEAD", "OPTIONS"):
                if not parsed.path.casefold().startswith("/users/"):
                    return route.abort()
            if request.is_navigation_request() and request.frame == page.main_frame:
                if not is_ciplan_url(request.url):
                    return route.abort()
            return route.continue_()

        context.route("**/*", guard)
        return otp_login.authenticate(PortalLoginSession(page, password))
    finally:
        context.close()


def check_with_gmail(browser, *, access_token: Callable[[], str], password: Callable[[], str],
                     sender: str, subject: str, code_pattern: re.Pattern[str]) -> LoginStatus:
    mailbox = GmailOtpMailbox(
        access_token=access_token, recipient=FISCAL_MAILBOX, sender=sender, subject=subject,
    )
    otp_login = CiplanOtpLogin(
        mailbox, recipient=FISCAL_MAILBOX, authenticated_sender=sender,
        subject=subject, code_pattern=code_pattern,
    )
    return login_only(browser, otp_login, password)
