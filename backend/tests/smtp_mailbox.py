import json
import re
import smtplib


class Mailbox:
    def __init__(self, path=None):
        self.path = path
        self.messages = []
        self.fail = False

    def connect(self, host, port, *, timeout, context):
        assert (host, port) == ("smtp.gmail.com", 465)
        assert timeout > 0 and context.check_hostname
        return self

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def login(self, username, password):
        assert username == "smtp-mock@example.test"
        assert password == "testapppassword"

    def send_message(self, message):
        if self.fail:
            raise smtplib.SMTPDataError(451, b"mock failure")
        self.messages.append(message)
        if self.path:
            with self.path.open("a", encoding="utf-8") as file:
                file.write(json.dumps({"to": str(message["To"]), "body": message.get_content()}) + "\n")

    def code(self, recipient):
        for message in reversed(self.messages):
            if str(message["To"]) == recipient:
                match = re.search(r"Use ([0-9]{6}) to", message.get_content())
                if match:
                    return match[1]
        raise AssertionError("No OTP was delivered to the test address.")
