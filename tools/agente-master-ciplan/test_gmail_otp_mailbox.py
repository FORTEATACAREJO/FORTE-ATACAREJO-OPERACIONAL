import base64
from datetime import datetime, timezone
from email.message import EmailMessage
from io import BytesIO
import json
import re
import unittest
from urllib.parse import parse_qs, urlsplit

from gmail_otp_mailbox import GmailOtpMailbox
from otp_login import CiplanOtpLogin, LoginStatus


class MailboxTest(unittest.TestCase):
    now = datetime(2026, 12, 11, 15, tzinfo=timezone.utc)

    def setUp(self):
        self.requested = False
        self.account = "fiscal@example.test"
        self.auth = "mx.google.com; dkim=pass; dmarc=pass header.from=vendor.example"
        self.sender = "login@vendor.example"
        self.subject = "Código de acesso"
        self.calls = []
        self.codes_used = []
        self.html_only = False
        self.gmail = GmailOtpMailbox(
            access_token=lambda: "token-simulado", recipient=self.account,
            sender=self.sender, subject=self.subject, transport=self.google,
            clock=lambda: self.now,
        )

    def google(self, request, timeout):
        url = urlsplit(request.full_url)
        self.assertEqual(request.method, "GET")
        self.assertEqual(url.hostname, "gmail.googleapis.com")
        self.assertEqual(timeout, 8)
        self.assertEqual(request.get_header("Authorization"), "Bearer token-simulado")
        self.calls.append(url.path)
        if url.path.endswith("/profile"):
            data = {"emailAddress": self.account}
        elif url.path.endswith("/messages"):
            query = parse_qs(url.query)
            self.assertIn("in:inbox from:login@vendor.example to:fiscal@example.test", query["q"][0])
            data = {"messages": [{"id": "a202"}] if self.requested else []}
        else:
            msg = EmailMessage()
            msg["From"], msg["To"], msg["Subject"] = self.sender, self.account, self.subject
            msg["Authentication-Results"] = self.auth
            if self.html_only:
                msg.set_content("<style>999999</style><p>O código de acesso é <b>005491</b>.</p>",
                                subtype="html")
            else:
                msg.set_content("O código de acesso é 005491.")
            data = {
                "labelIds": ["INBOX"], "id": "a202",
                "internalDate": str(int(self.now.timestamp() * 1000)),
                "raw": base64.urlsafe_b64encode(msg.as_bytes()).decode().rstrip("="),
            }
        return BytesIO(json.dumps(data).encode())

    def request_code(self):
        self.requested = True
        return True

    def verify_code(self, code):
        self.codes_used.append(code)
        return code == "005491"

    def test_gmail_read_only_flow_passes_one_code_to_same_session(self):
        login = CiplanOtpLogin(
            self.gmail, recipient=self.account, authenticated_sender=self.sender,
            subject=self.subject,
            code_pattern=re.compile(r"código de acesso é (?P<code>[0-9]{6})"),
            clock=lambda: self.now,
        )
        self.assertEqual(login.authenticate(self), LoginStatus.AUTHENTICATED)
        self.assertEqual(self.codes_used, ["005491"])
        self.assertEqual(len(self.calls), 4)

    def test_mismatched_google_account_never_reads_messages(self):
        self.account = "someone-else@example.test"
        with self.assertRaisesRegex(RuntimeError, "conta Google"):
            self.gmail.snapshot()
        self.assertEqual(self.calls, ["/gmail/v1/users/me/profile"])

    def test_reads_visible_text_in_html_only_messages(self):
        self.requested = True
        self.html_only = True
        entries = self.gmail.recent(self.now)
        self.assertEqual(len(entries), 1)
        self.assertIn("O código de acesso é 005491.", entries[0].text)
        self.assertNotIn("999999", entries[0].text)

    def test_dmarc_must_pass_and_align_with_the_sender(self):
        self.requested = True
        for auth in ("mx.google.com; dkim=pass; dmarc=fail header.from=vendor.example",
                     "mx.google.com; dkim=pass; dmarc=pass header.from=other.example",
                     "other.example; dkim=pass; dmarc=pass header.from=vendor.example"):
            with self.subTest(auth=auth):
                self.auth = auth
                self.assertEqual(self.gmail.recent(self.now), [])
