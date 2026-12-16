"""Forward Supabase Auth mail, branding only the RO Survivors code template."""

import asyncio
import hmac
import logging
import os
import re
import signal
import smtplib
import ssl
import sys
import threading
from contextlib import contextmanager, suppress
from email import policy
from email.headerregistry import Address
from email.parser import BytesParser

from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult, LoginPassword

GAME_HEADER = b'<meta name="ro-survivors-auth-mail" content="verification-code">'
GAME_SUBJECT = "RO Survivors 登入驗證碼"
FROM_HEADER = re.compile(rb"^From:[^\r\n]*(?:\r\n[ \t][^\r\n]*)*", re.IGNORECASE | re.MULTILINE)
LOG = logging.getLogger("ro-auth-mail")


def brand_message(raw, allowed_sender):
    message = BytesParser(policy=policy.default).parsebytes(raw, headersonly=True)
    if str(message.get("Subject", "")) != GAME_SUBJECT:
        return raw

    message = BytesParser(policy=policy.default).parsebytes(raw)
    if not any(part.get_content_type() == "text/html" and GAME_HEADER in (part.get_payload(decode=True) or b"")
               for part in message.walk()):
        return raw

    senders = message.get_all("From", [])
    if len(senders) != 1 or len(senders[0].addresses) != 1:
        raise ValueError("Expected exactly one From address")
    address = senders[0].addresses[0].addr_spec
    if address.casefold() != allowed_sender.casefold():
        raise ValueError("Unexpected From address")

    headers, separator, body = raw.partition(b"\r\n\r\n")
    if not separator:
        raise ValueError("Expected an SMTP message with a header and body")
    branded = ("From: " + str(Address(display_name="RO Survivors", addr_spec=address))).encode("ascii")
    updated, count = FROM_HEADER.subn(lambda _: branded, headers)
    if count != 1:
        raise ValueError("Expected exactly one From header")
    return updated + separator + body


class Upstream:
    def __init__(self):
        self.host = os.environ["UPSTREAM_SMTP_HOST"]
        self.port = int(os.environ["UPSTREAM_SMTP_PORT"])
        self.username = os.environ["UPSTREAM_SMTP_USER"]
        self.password = os.environ["UPSTREAM_SMTP_PASS"]
        self.tls = ssl.create_default_context()

    @contextmanager
    def connect(self):
        if self.port in (465, 2465):
            client = smtplib.SMTP_SSL(self.host, self.port, timeout=10, context=self.tls)
        else:
            client = smtplib.SMTP(self.host, self.port, timeout=10)
        try:
            if not isinstance(client, smtplib.SMTP_SSL):
                client.starttls(context=self.tls)
            client.login(self.username, self.password)
            yield client
        finally:
            # Once DATA was accepted, a late connection close must not trigger a resend.
            with suppress(OSError, smtplib.SMTPException):
                client.quit()
            client.close()

    def send(self, sender, recipients, message, options):
        with self.connect() as client:
            client.sendmail(sender, recipients, message, mail_options=options)


class Relay:
    def __init__(self, sender, deliver):
        self.sender = sender
        self.deliver = deliver
        self.limit = asyncio.Semaphore(6)

    async def handle_MAIL(self, server, session, envelope, address, mail_options):
        if address.casefold() != self.sender.casefold():
            return "553 Sender address is not permitted"
        envelope.mail_from = address
        envelope.mail_options.extend(mail_options)
        return "250 OK"

    async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
        # Supabase Auth submits one recipient per transactional email.
        if envelope.rcpt_tos:
            return "452 One recipient per authentication message"
        envelope.rcpt_tos.append(address)
        return "250 OK"

    async def handle_DATA(self, server, session, envelope):
        try:
            message = brand_message(envelope.original_content, self.sender)
        except (ValueError, UnicodeError):
            return "554 Invalid sender header"
        options = [option for option in envelope.mail_options if option.upper() in {"SMTPUTF8", "BODY=8BITMIME"}]
        if self.limit.locked():
            return "451 Authentication mail queue is busy"
        async with self.limit:
            try:
                await asyncio.to_thread(self.deliver, envelope.mail_from, envelope.rcpt_tos, message, options)
            except smtplib.SMTPRecipientsRefused as error:
                code = next(iter(error.recipients.values()))[0]
                LOG.warning("Upstream rejected a recipient with SMTP status %s", code)
                return "550 Recipient refused" if code >= 500 else "451 Temporary recipient refusal"
            except smtplib.SMTPDataError as error:
                LOG.warning("Upstream rejected a message with SMTP status %s", error.smtp_code)
                return "554 Message refused" if error.smtp_code >= 500 else "451 Temporary message refusal"
            except (OSError, smtplib.SMTPException) as error:
                LOG.warning("Upstream SMTP failed: %s", type(error).__name__)
                return "451 Authentication mail upstream is unavailable"
        return "250 OK"


def create_controller(host, port, username, password, sender, deliver, tls):
    user_bytes, password_bytes = username.encode(), password.encode()

    def authenticate(server, session, envelope, mechanism, credentials):
        if isinstance(credentials, LoginPassword):
            matches_user = hmac.compare_digest(credentials.login, user_bytes)
            matches_password = hmac.compare_digest(credentials.password, password_bytes)
            if matches_user and matches_password:
                return AuthResult(success=True, auth_data=username)
        return AuthResult(success=False, handled=False)

    return Controller(Relay(sender, deliver), hostname=host, port=port, data_size_limit=1024 * 1024,
                      tls_context=tls, require_starttls=True, authenticator=authenticate, auth_required=True,
                      enable_SMTPUTF8=True, timeout=30)


def main():
    logging.basicConfig(level=logging.WARNING)
    upstream = Upstream()
    if sys.argv[1:] == ["check-upstream"]:
        with upstream.connect() as client:
            code, _ = client.noop()
            if code != 250:
                raise RuntimeError("Upstream did not acknowledge SMTP NOOP")
        print("SMTP upstream accepted TLS, credentials and NOOP")
        return

    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain("/tls/server.pem", "/tls/server-key.pem")
    listener = create_controller(os.environ["RELAY_BIND"], 1025, os.environ["RELAY_SMTP_USER"],
                                 os.environ["RELAY_SMTP_PASS"], os.environ["UPSTREAM_SMTP_SENDER"], upstream.send, tls)
    stopping = threading.Event()
    signal.signal(signal.SIGINT, lambda *_: stopping.set())
    signal.signal(signal.SIGTERM, lambda *_: stopping.set())
    listener.start()
    try:
        stopping.wait()
    finally:
        listener.stop()


if __name__ == "__main__":
    main()
