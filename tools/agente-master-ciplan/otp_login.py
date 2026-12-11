"""Login OTP orchestration for the CIPLAN homologation worker."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from enum import StrEnum
import re
from threading import Lock
from time import monotonic, sleep
from typing import Protocol


class LoginStatus(StrEnum):
    AUTHENTICATED = "AUTENTICADO"
    BUSY = "LOGIN_EM_ANDAMENTO"
    MANUAL = "CONFERIR_LOGIN_MANUALMENTE"


@dataclass(frozen=True)
class VerificationMail:
    message_id: str
    authenticated_sender: str
    recipient: str
    subject: str
    received_at: datetime
    text: str = field(repr=False)


class VerificationMailbox(Protocol):
    def snapshot(self) -> frozenset[str]: ...
    def recent(self, received_since: datetime) -> list[VerificationMail]: ...


class CiplanSession(Protocol):
    def request_code(self) -> bool: ...
    def verify_code(self, code: str) -> bool: ...


class CiplanOtpLogin:
    def __init__(
        self,
        mailbox: VerificationMailbox,
        *,
        recipient: str,
        authenticated_sender: str,
        subject: str,
        code_pattern: re.Pattern[str],
        clock=lambda: datetime.now(timezone.utc),
        monotonic_clock=monotonic,
        pause=sleep,
    ):
        if not recipient or not authenticated_sender or not subject or "code" not in code_pattern.groupindex:
            raise ValueError("Configuração de e-mail de acesso incompleta.")
        self.mailbox = mailbox
        self.recipient = recipient.casefold()
        self.authenticated_sender = authenticated_sender.casefold()
        self.subject = subject
        self.code_pattern = code_pattern
        self.clock = clock
        self.monotonic_clock = monotonic_clock
        self.pause = pause
        self.lock = Lock()

    def authenticate(self, session: CiplanSession) -> LoginStatus:
        if not self.lock.acquire(blocking=False):
            return LoginStatus.BUSY
        try:
            return self._authenticate(session)
        except Exception:
            # Provider errors may include request data. Return a fixed status.
            return LoginStatus.MANUAL
        finally:
            self.lock.release()

    def _authenticate(self, session: CiplanSession) -> LoginStatus:
        existing = self.mailbox.snapshot()
        started = self.clock()
        deadline = self.monotonic_clock() + 60
        if not session.request_code():
            return LoginStatus.MANUAL

        while self.monotonic_clock() < deadline:
            messages = self.mailbox.recent(started)
            if self.monotonic_clock() >= deadline:
                break
            now = self.clock()
            candidates = {
                message.message_id: message
                for message in messages
                if message.message_id not in existing
                and message.authenticated_sender.casefold() == self.authenticated_sender
                and message.recipient.casefold() == self.recipient
                and message.subject == self.subject
                and started <= message.received_at <= now
                and now - message.received_at < timedelta(minutes=1)
            }
            if len(candidates) > 1:
                return LoginStatus.MANUAL
            if candidates:
                message = next(iter(candidates.values()))
                codes = {
                    match.group("code")
                    for match in self.code_pattern.finditer(message.text)
                }
                if len(codes) != 1:
                    return LoginStatus.MANUAL
                code = next(iter(codes))
                if not re.fullmatch(r"[0-9]{4,10}", code):
                    return LoginStatus.MANUAL
                return (
                    LoginStatus.AUTHENTICATED
                    if session.verify_code(code)
                    else LoginStatus.MANUAL
                )
            self.pause(min(2, max(0, deadline - self.monotonic_clock())))
        return LoginStatus.MANUAL
