from dataclasses import replace
import re
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from otp_login import LoginStatus
from supplier_portal_login import LoginMode, PortalProfile, login_only


class SupplierPortalTest(unittest.TestCase):
    def setUp(self):
        self.profile = PortalProfile(
            origin="https://portal.example.test", login_path="/login",
            customer_code="000042", code_field="#customer", password_field="#password",
            login_button="Entrar", signed_in_heading=re.compile(r"Filial 000042"),
            auth_write_paths=("/login",), order_paths=("/pedidos",),
            mode=LoginMode.DIRECT,
        )
        self.browser = Mock()
        self.context = self.browser.new_context.return_value
        self.page = self.context.new_page.return_value
        self.page.goto.return_value.ok = True
        self.page.url = self.profile.origin + self.profile.login_path
        self.page.get_by_role.return_value.click.side_effect = self.finish_login
        self.password = Mock(return_value="senha-de-teste")

    def finish_login(self, **_):
        self.page.url = self.profile.origin + "/conta"

    def test_password_only_does_not_consult_otp_mailbox(self):
        otp_login = Mock()
        self.assertEqual(
            login_only(self.browser, self.profile, self.password, otp_login=otp_login),
            LoginStatus.AUTHENTICATED,
        )
        self.page.locator.assert_any_call("#customer")
        self.page.locator.assert_any_call("#password")
        self.page.get_by_role.assert_any_call("heading", name=self.profile.signed_in_heading)
        otp_login.authenticate.assert_not_called()
        self.context.close.assert_called_once()

    def test_direct_login_stops_if_unexpected_challenge_prevents_sign_in(self):
        self.page.get_by_role.return_value.wait_for.side_effect = TimeoutError
        otp_login = Mock()
        self.assertEqual(
            login_only(self.browser, self.profile, self.password, otp_login=otp_login),
            LoginStatus.MANUAL,
        )
        otp_login.authenticate.assert_not_called()
        self.context.close.assert_called_once()

    def test_direct_login_blocks_purchase_and_non_login_writes(self):
        login_only(self.browser, self.profile, self.password)
        guard = self.context.route.call_args.args[1]
        for path in ("/pedidos/novo", "/login-falso", "/outro"):
            with self.subTest(path=path):
                route = Mock()
                route.request = SimpleNamespace(url=self.profile.origin + path, method="POST")
                guard(route)
                route.abort.assert_called_once()

    def test_rejects_invalid_origin_and_auth_paths(self):
        for origin in ("http://portal.example.test", "https://user@portal.example.test",
                       "https://portal.example.test/pedidos"):
            with self.subTest(origin=origin), self.assertRaises(ValueError):
                replace(self.profile, origin=origin)
        with self.assertRaises(ValueError):
            replace(self.profile, auth_write_paths=("/",))
