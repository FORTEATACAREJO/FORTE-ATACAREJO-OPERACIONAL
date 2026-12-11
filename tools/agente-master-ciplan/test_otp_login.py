from dataclasses import replace
from datetime import datetime, timedelta, timezone
import re
import unittest

from otp_login import CiplanOtpLogin, LoginStatus, VerificationMail


class SimulatedLogin(unittest.TestCase):
    start = datetime(2026, 12, 11, tzinfo=timezone.utc)
    sample = VerificationMail(
        "new", "login@example.test", "fiscal@example.test",
        "Seu código de acesso", start, "Código de acesso: 012345",
    )

    def setUp(self):
        self.elapsed = 0
        self.messages = []
        self.submissions = 0
        self.requested = False
        self.flow = CiplanOtpLogin(
            self,
            recipient="fiscal@example.test",
            authenticated_sender="login@example.test",
            subject="Seu código de acesso",
            code_pattern=re.compile(r"Código de acesso: (?P<code>[0-9]{6})\b"),
            clock=lambda: self.start + timedelta(seconds=self.elapsed),
            monotonic_clock=lambda: self.elapsed,
            pause=self.advance,
        )

    def advance(self, seconds):
        self.elapsed += seconds

    def snapshot(self):
        return frozenset({"existing"})

    def recent(self, received_since):
        self.assertTrue(self.requested)
        self.assertEqual(received_since, self.start)
        return self.messages if self.elapsed >= 2 else []

    def request_code(self):
        self.requested = True
        return True

    def verify_code(self, code):
        self.assertTrue(self.requested)
        self.submissions += 1
        return code == "012345"

    def test_waits_for_new_message_and_verifies_once_on_same_session(self):
        self.messages = [self.sample]
        self.assertEqual(self.flow.authenticate(self), LoginStatus.AUTHENTICATED)
        self.assertEqual(self.elapsed, 2)
        self.assertEqual(self.submissions, 1)

    def test_ignores_old_existing_and_wrong_mail(self):
        self.messages = [
            replace(self.sample, message_id="existing"),
            replace(self.sample, message_id="old", received_at=self.start - timedelta(seconds=1)),
            replace(self.sample, message_id="spoof", authenticated_sender="other@example.test"),
            replace(self.sample, message_id="wrong-mailbox", recipient="other@example.test"),
            replace(self.sample, message_id="wrong-subject", subject="Fatura"),
        ]
        self.assertEqual(self.flow.authenticate(self), LoginStatus.MANUAL)
        self.assertEqual(self.elapsed, 60)
        self.assertEqual(self.submissions, 0)

    def test_stops_on_multiple_messages_or_codes(self):
        for messages in (
            [self.sample, replace(self.sample, message_id="second")],
            [replace(self.sample, text="Código de acesso: 012345\nCódigo de acesso: 777777")],
        ):
            with self.subTest(count=len(messages)):
                self.elapsed = 0
                self.messages = messages
                self.assertEqual(self.flow.authenticate(self), LoginStatus.MANUAL)
                self.assertEqual(self.submissions, 0)

    def test_rejected_code_is_not_retried(self):
        self.messages = [replace(self.sample, text="Código de acesso: 777777")]
        self.assertEqual(self.flow.authenticate(self), LoginStatus.MANUAL)
        self.assertEqual(self.submissions, 1)

    def test_second_login_waits_for_first(self):
        with self.flow.lock:
            self.assertEqual(self.flow.authenticate(self), LoginStatus.BUSY)
        self.assertFalse(self.requested)

    def test_message_representation_does_not_include_body(self):
        self.assertNotIn("012345", repr(self.sample))


if __name__ == "__main__":
    unittest.main()
