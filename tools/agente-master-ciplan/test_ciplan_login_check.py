from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from ciplan_login_check import CHALLENGE, CIPLAN_GO, CIPLAN_OTP_PATTERN, FISCAL_MAILBOX, LOGIN, ORIGIN, check_with_gmail
from supplier_portal_login import PortalSession, login_only
from otp_login import LoginStatus


class LoginCheckTest(unittest.TestCase):
    def setUp(self):
        self.page = Mock()
        self.page.url = ORIGIN + LOGIN
        self.page.goto.return_value.ok = True
        self.page.locator.return_value.count.return_value = 0
        self.password = Mock(return_value="valor-simulado")
        self.session = PortalSession(self.page, CIPLAN_GO, self.password)

    def test_request_requires_a_visible_challenge_on_the_same_origin(self):
        submit = self.page.get_by_role.return_value.click
        submit.side_effect = lambda **_: setattr(self.page, "url", ORIGIN + CHALLENGE)
        self.assertTrue(self.session.request_code())
        self.page.goto.assert_called_once_with(
            ORIGIN + LOGIN, wait_until="domcontentloaded", timeout=12_000,
        )
        self.password.assert_called_once_with()

    def test_redirected_login_does_not_get_credentials(self):
        self.page.url = "https://crm.ciplan.com.br.example/users/login"
        self.assertFalse(self.session.request_code())
        self.password.assert_not_called()
        self.page.locator.assert_not_called()

    def test_otp_is_sent_only_on_the_verified_challenge(self):
        self.assertFalse(self.session.verify_code("000000"))
        self.page.locator.assert_not_called()
        self.page.url = ORIGIN + CHALLENGE
        self.page.get_by_role.return_value.click.side_effect = lambda **_: setattr(
            self.page, "url", ORIGIN + "/dealers/example",
        )
        self.assertTrue(self.session.verify_code("000000"))
        self.page.get_by_role.return_value.wait_for.assert_called_once_with(
            state="visible", timeout=12_000,
        )

    def test_context_blocks_order_routes_and_is_discarded(self):
        browser, otp_login = Mock(), Mock()
        context = browser.new_context.return_value
        context.new_page.return_value = self.page
        otp_login.authenticate.return_value = LoginStatus.AUTHENTICATED
        self.assertEqual(login_only(browser, CIPLAN_GO, self.password, otp_login=otp_login), LoginStatus.AUTHENTICATED)
        route_handler = context.route.call_args.args[1]
        route = Mock()
        route.request = SimpleNamespace(url=ORIGIN + "/orders/sale-order", method="POST")
        route_handler(route)
        route.abort.assert_called_once_with()
        context.close.assert_called_once_with()

    @patch("ciplan_login_check.login_only", return_value=LoginStatus.AUTHENTICATED)
    @patch("ciplan_login_check.GmailOtpMailbox")
    def test_entry_point_binds_the_existing_fiscal_mailbox(self, mailbox, login):
        browser, token = Mock(), Mock()
        outcome = check_with_gmail(
            browser, access_token=token, password=self.password,
        )
        self.assertEqual(outcome, LoginStatus.AUTHENTICATED)
        mailbox.assert_called_once_with(
            access_token=token, recipient=FISCAL_MAILBOX,
            sender="support@ciplan.com.br", subject="Código de acesso",
        )
        active_browser, profile, password = login.call_args.args
        self.assertIs(active_browser, browser)
        self.assertIs(profile, CIPLAN_GO)
        self.assertEqual(login.call_args.kwargs["otp_login"].recipient, FISCAL_MAILBOX)
        self.assertIs(password, self.password)
        token.assert_not_called()

    def test_vendor_template_preserves_leading_zeros(self):
        match = CIPLAN_OTP_PATTERN.search("Caro usuário, 012345 é o seu Código de acesso único.")
        self.assertEqual(match.group("code"), "012345")
        self.assertIsNone(CIPLAN_OTP_PATTERN.search("Pedido 012345 foi confirmado."))
