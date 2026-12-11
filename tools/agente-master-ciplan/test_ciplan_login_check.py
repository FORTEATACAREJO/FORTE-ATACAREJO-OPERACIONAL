from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from ciplan_login_check import CHALLENGE, CIPLAN_GO, LOGIN, ORIGIN
from supplier_portal_login import LoginStatus, PortalSession, login_only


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

    def test_missing_bridge_leaves_login_unopened(self):
        browser = Mock()
        self.assertEqual(login_only(browser, CIPLAN_GO, self.password), LoginStatus.MANUAL)
        browser.new_context.assert_not_called()
