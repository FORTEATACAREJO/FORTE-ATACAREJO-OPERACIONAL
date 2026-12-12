from io import BytesIO
import json
import unittest
from unittest.mock import Mock

from otp_bridge import ENDPOINT, OtpBridge
from supplier_portal_login import LoginStatus


class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.requests = []
        self.responses = []
        self.bridge = OtpBridge(lambda: "a" * 64, transport=self.receive, pause=lambda _: None)

    def receive(self, request, timeout):
        self.assertEqual(request.full_url, ENDPOINT)
        self.assertEqual(request.get_header("X-forte-ciplan-key"), "a" * 64)
        self.requests.append(json.loads(request.data))
        return BytesIO(json.dumps(self.responses.pop(0)).encode())

    def test_status_checks_readiness_without_requesting_otp(self):
        self.responses = [{"status": "GMAIL_CONECTADO"}]
        self.assertTrue(self.bridge.ready())
        self.assertEqual(self.requests, [{"action": "STATUS"}])

    def test_attempt_is_opened_before_login_and_code_used_once(self):
        self.responses = [{"status": "CRIADA"}, {"status": "AGUARDANDO"},
                          {"status": "CODIGO", "code": "001234"}]
        session = Mock()
        session.request_code.side_effect = lambda: self.requests[-1]["action"] == "BEGIN"
        session.verify_code.return_value = True
        self.assertEqual(self.bridge.authenticate(session), LoginStatus.AUTHENTICATED)
        self.assertEqual([entry["action"] for entry in self.requests], ["BEGIN", "READ", "READ"])
        self.assertEqual(len({entry["attempt"] for entry in self.requests}), 1)
        session.verify_code.assert_called_once_with("001234")

    def test_refused_lease_does_not_open_vendor_login(self):
        self.responses = [{"status": "EM_ANDAMENTO"}]
        session = Mock()
        self.assertEqual(self.bridge.authenticate(session), LoginStatus.MANUAL)
        session.request_code.assert_not_called()

    def test_rejected_code_is_not_retried(self):
        self.responses = [{"status": "CRIADA"}, {"status": "CODIGO", "code": "001234"}]
        session = Mock()
        session.request_code.return_value = True
        session.verify_code.return_value = False
        self.assertEqual(self.bridge.authenticate(session), LoginStatus.MANUAL)
        self.assertEqual(len(self.requests), 2)
        session.verify_code.assert_called_once_with("001234")

    def test_terminal_status_does_not_submit_or_retry(self):
        for status in ("AMBIGUO", "TENTATIVA_ENCERRADA"):
            with self.subTest(status=status):
                self.requests.clear()
                self.responses = [{"status": "CRIADA"}, {"status": status}]
                session = Mock()
                session.request_code.return_value = True
                self.assertEqual(self.bridge.authenticate(session), LoginStatus.MANUAL)
                self.assertEqual([entry["action"] for entry in self.requests], ["BEGIN", "READ"])
                session.request_code.assert_called_once()
                session.verify_code.assert_not_called()

    def test_code_received_at_deadline_is_not_submitted(self):
        self.bridge.clock = Mock(side_effect=[10, 10, 70])
        self.responses = [{"status": "CRIADA"}, {"status": "CODIGO", "code": "001234"}]
        session = Mock()
        session.request_code.return_value = True
        self.assertEqual(self.bridge.authenticate(session), LoginStatus.MANUAL)
        self.assertEqual([entry["action"] for entry in self.requests], ["BEGIN", "READ"])
        session.verify_code.assert_not_called()
