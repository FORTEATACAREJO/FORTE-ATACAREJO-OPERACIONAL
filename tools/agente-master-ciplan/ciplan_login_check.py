"""CIPLAN profile for the supplier portal login check."""

import re

from supplier_portal_login import LoginMode, OtpPage, PortalProfile


ORIGIN = "https://crm.ciplan.com.br"
LOGIN = "/users/login"
CHALLENGE = "/users/send-login-o-t-p-message"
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
