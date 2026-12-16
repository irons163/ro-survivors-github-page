import smtplib
import socket
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading
import unittest
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser

from relay import GAME_HEADER, GAME_SUBJECT, brand_message, create_controller

SENDER = "noreply@example.test"
RECIPIENT = "player@example.test"
OTP = "012345"


def message(subject, marked=False):
    item = EmailMessage(policy=policy.SMTP)
    item["From"] = f"xAI Dating <{SENDER}>"
    item["To"] = RECIPIENT
    item["Subject"] = subject
    item.set_content(f"Verification code {OTP}")
    marker = GAME_HEADER.decode() if marked else ""
    item.add_alternative(f"<html><head>{marker}</head><body>驗證碼 {OTP}</body></html>",
                         subtype="html", cte="quoted-printable")
    return item.as_bytes()


class MailRelayTest(unittest.TestCase):
    def test_same_subject_without_template_marker_keeps_xai_message(self):
        for subject in ("xAI Dating sign-in link", GAME_SUBJECT):
            raw = message(subject)
            self.assertEqual(brand_message(raw, SENDER), raw)

    def test_template_marker_and_subject_only_replace_from(self):
        original = message(GAME_SUBJECT, marked=True)
        branded = brand_message(original, SENDER)
        self.assertEqual(branded, original.replace(
            f"From: xAI Dating <{SENDER}>".encode(), f"From: RO Survivors <{SENDER}>".encode(), 1
        ))
        parsed = BytesParser(policy=policy.default).parsebytes(branded)
        self.assertEqual(parsed["From"].addresses[0].display_name, "RO Survivors")
        self.assertEqual(parsed["From"].addresses[0].addr_spec, SENDER)
        self.assertIn(OTP, parsed.get_body(("html",)).get_content())

    def test_marker_under_another_subject_is_untouched(self):
        raw = message("xAI Dating sign-in link", marked=True)
        self.assertEqual(brand_message(raw, SENDER), raw)

    def test_branded_message_rejects_mismatched_from_address(self):
        raw = message(GAME_SUBJECT, marked=True).replace(SENDER.encode(), b"other@example.test", 1)
        with self.assertRaises(ValueError):
            brand_message(raw, SENDER)

    def test_smtp_requires_auth_and_forwards_only_the_authorized_sender(self):
        delivered = []
        sent = threading.Event()

        def deliver(sender, recipients, raw, options):
            delivered.append((sender, recipients, raw))
            sent.set()

        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        with tempfile.TemporaryDirectory() as folder:
            key = Path(folder) / "key.pem"
            certificate = Path(folder) / "cert.pem"
            subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                            "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
                            "-keyout", key, "-out", certificate], check=True, capture_output=True)
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.load_cert_chain(certificate, key)
            client_tls = ssl.create_default_context(cafile=certificate)
        controller = create_controller("127.0.0.1", port, "internal", "test-secret", SENDER, deliver, tls)
        controller.start()
        self.addCleanup(controller.stop)
        xai = message("xAI Dating sign-in link")
        with smtplib.SMTP("127.0.0.1", port, timeout=5) as client:
            with self.assertRaises(smtplib.SMTPSenderRefused) as not_encrypted:
                client.sendmail(SENDER, [RECIPIENT], xai)
            self.assertEqual(not_encrypted.exception.smtp_code, 530)
            client.starttls(context=client_tls)
            with self.assertRaises(smtplib.SMTPSenderRefused):
                client.sendmail(SENDER, [RECIPIENT], xai)
            with self.assertRaises(smtplib.SMTPAuthenticationError):
                client.login("internal", "wrong-secret")

        with smtplib.SMTP("127.0.0.1", port, timeout=5) as client:
            client.starttls(context=client_tls)
            client.login("internal", "test-secret")
            with self.assertRaises(smtplib.SMTPSenderRefused):
                client.sendmail("other@example.test", [RECIPIENT], xai)
            client.sendmail(SENDER, [RECIPIENT], xai)
            client.sendmail(SENDER, [RECIPIENT], message(GAME_SUBJECT, marked=True))

        self.assertTrue(sent.wait(1))
        self.assertEqual(len(delivered), 2)
        self.assertEqual(delivered[0], (SENDER, [RECIPIENT], xai))
        self.assertEqual(delivered[1][:2], (SENDER, [RECIPIENT]))
        self.assertIn(f"From: RO Survivors <{SENDER}>".encode(), delivered[1][2])


if __name__ == "__main__":
    unittest.main()
