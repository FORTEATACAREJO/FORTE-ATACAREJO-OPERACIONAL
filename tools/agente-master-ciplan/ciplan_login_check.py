"""CIPLAN profile for the supplier portal login check."""

from collections.abc import Callable
import re

from gmail_otp_mailbox import GmailOtpMailbox
from otp_login import CiplanOtpLogin, LoginStatus
from supplier_portal_login import LoginMode, OtpPage, PortalProfile, login_only


ORIGIN = "https://crm.ciplan.com.br"
LOGIN = "/users/login"
CHALLENGE = "/users/send-login-o-t-p-message"
FISCAL_MAILBOX = "fiscalforteatacarejo@gmail.com"
CIPLAN_GO = PortalProfile(
    origin=ORIGIN,
    login_path=LOGIN,
    customer_code="242489",
    code_field="#emp_code",
    password_field="#password",
    login_button="Entrar",
    signed_in_heading=re.compile(r"FORTE ATACAREJO LTDA\s*\(242489\)", re.I),
    auth_write_paths=("/users/",),
    order_paths=("/orders",),
    mode=LoginMode.EMAIL_OTP,
    otp=OtpPage(CHALLENGE, "#otp", "Verificar"),
)


def check_with_gmail(browser, *, access_token: Callable[[], str], password: Callable[[], str],
                     sender: str, subject: str, code_pattern: re.Pattern[str]) -> LoginStatus:
    mailbox = GmailOtpMailbox(
        access_token=access_token, recipient=FISCAL_MAILBOX, sender=sender, subject=subject,
    )
    otp_login = CiplanOtpLogin(
        mailbox, recipient=FISCAL_MAILBOX, authenticated_sender=sender,
        subject=subject, code_pattern=code_pattern,
    )
    return login_only(browser, CIPLAN_GO, password, otp_login=otp_login)
