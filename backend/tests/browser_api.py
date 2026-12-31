"""Run the application with the test mailbox in the browser-test process."""
import os
from pathlib import Path
import sys

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services import email
from smtp_mailbox import Mailbox

email.smtplib.SMTP_SSL = Mailbox(Path(os.environ["TEST_MAILBOX_FILE"])).connect
uvicorn.run("app.main:app", host="127.0.0.1", port=int(sys.argv[1]))
