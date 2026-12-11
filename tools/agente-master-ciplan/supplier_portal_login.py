"""Readiness checks for supplier portals, scoped to each account and login mode."""

from dataclasses import dataclass
from enum import StrEnum
import re
from urllib.parse import urlsplit

class LoginStatus(StrEnum):
    AUTHENTICATED = "AUTENTICADO"
    MANUAL = "CONFERIR_LOGIN_MANUALMENTE"


class LoginMode(StrEnum):
    DIRECT = "CODIGO_E_SENHA"
    EMAIL_OTP = "CODIGO_SENHA_E_OTP"


@dataclass(frozen=True)
class OtpPage:
    path: str
    code_field: str
    verify_button: str


@dataclass(frozen=True)
class PortalProfile:
    origin: str
    login_path: str
    customer_code: str
    code_field: str
    password_field: str
    login_button: str
    signed_in_heading: re.Pattern[str]
    auth_write_paths: tuple[str, ...]
    order_paths: tuple[str, ...]
    mode: LoginMode
    otp: OtpPage | None = None

    def __post_init__(self):
        parsed = urlsplit(self.origin)
        if not self.allows(self.origin) or parsed.path or parsed.query or parsed.fragment:
            raise ValueError("Informe apenas a origem HTTPS do portal.")
        if not isinstance(self.mode, LoginMode):
            raise ValueError("Modo de acesso inválido.")
        if (self.mode is LoginMode.EMAIL_OTP) != (self.otp is not None):
            raise ValueError("O modo de acesso deve corresponder à configuração de OTP.")
        paths = (self.login_path, *self.auth_write_paths, *self.order_paths)
        if self.otp:
            paths += (self.otp.path,)
        if any(not p.startswith("/") or p.startswith("//") or len(p) < 2 or
               urlsplit(p).path != p or any(x in p for x in ("\\", "%", "..")) for p in paths):
            raise ValueError("Caminho de autenticação inválido.")

    def allows(self, url: str, path: str | None = None) -> bool:
        try:
            requested = urlsplit(url)
            target = urlsplit(self.origin)
            return (
                requested.scheme == target.scheme == "https"
                and requested.hostname is not None
                and requested.hostname == target.hostname
                and (requested.port or 443) == (target.port or 443) == 443
                and requested.username is None and requested.password is None
                and target.username is None and target.password is None
                and (path is None or requested.path == path)
            )
        except ValueError:
            return False


class PortalSession:
    def __init__(self, page, profile: PortalProfile, password):
        self.page = page
        self.profile = profile
        self.password = password

    def _submit_credentials(self) -> bool:
        profile = self.profile
        response = self.page.goto(
            profile.origin + profile.login_path, wait_until="domcontentloaded", timeout=12_000,
        )
        if not response or not response.ok or not profile.allows(self.page.url, profile.login_path):
            return False
        self.page.locator(profile.code_field).fill(profile.customer_code)
        self.page.locator(profile.password_field).fill(self.password())
        self.page.get_by_role("button", name=profile.login_button, exact=True).click(timeout=8_000)
        return True

    def _signed_in(self) -> bool:
        self.page.get_by_role("heading", name=self.profile.signed_in_heading).wait_for(
            state="visible", timeout=12_000,
        )
        return self.profile.allows(self.page.url)

    def direct_login(self) -> bool:
        return self.profile.mode is LoginMode.DIRECT and self._submit_credentials() and self._signed_in()

    def request_code(self) -> bool:
        otp = self.profile.otp
        if otp is None or not self._submit_credentials():
            return False
        self.page.locator(otp.code_field).wait_for(state="visible", timeout=12_000)
        return self.profile.allows(self.page.url, otp.path)

    def verify_code(self, code: str) -> bool:
        otp = self.profile.otp
        if otp is None or not self.profile.allows(self.page.url, otp.path):
            return False
        self.page.locator(otp.code_field).fill(code)
        self.page.get_by_role("button", name=otp.verify_button, exact=True).click(timeout=8_000)
        return self._signed_in() and not self.page.locator(otp.code_field).count()


def login_only(browser, profile: PortalProfile, password, *, otp_login=None) -> LoginStatus:
    if profile.mode is LoginMode.EMAIL_OTP and otp_login is None:
        return LoginStatus.MANUAL
    context = browser.new_context(
        accept_downloads=False, service_workers="block", ignore_https_errors=False,
    )
    try:
        page = context.new_page()

        def guard(route):
            request = route.request
            path = urlsplit(request.url).path.casefold()
            portal = profile.allows(request.url)
            if portal and path.startswith(profile.order_paths):
                return route.abort()
            if portal and request.method not in ("GET", "HEAD", "OPTIONS"):
                if not any(path == rule or rule.endswith("/") and path.startswith(rule)
                           for rule in profile.auth_write_paths):
                    return route.abort()
            if request.is_navigation_request() and request.frame == page.main_frame and not portal:
                return route.abort()
            return route.continue_()

        context.route("**/*", guard)
        session = PortalSession(page, profile, password)
        if profile.mode is LoginMode.EMAIL_OTP:
            return otp_login.authenticate(session)
        return LoginStatus.AUTHENTICATED if session.direct_login() else LoginStatus.MANUAL
    except Exception:
        return LoginStatus.MANUAL
    finally:
        context.close()
