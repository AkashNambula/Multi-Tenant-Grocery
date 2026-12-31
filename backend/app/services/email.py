import logging
import smtplib
import ssl
from email.message import EmailMessage

from .. import models as m
from ..config import settings

log = logging.getLogger(__name__)


def configured():
    return bool(settings.smtp_username.strip() and settings.smtp_app_password.strip())


def deliver(recipient, subject, body, *, event):
    if not configured():
        log.warning("Email delivery unavailable for %s: SMTP is not configured.", event)
        return False
    try:
        message = EmailMessage()
        message["From"] = settings.smtp_username.strip()
        message["To"] = recipient
        message["Subject"] = subject
        message.set_content(body)
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=10, context=ssl.create_default_context()) as smtp:
            smtp.login(settings.smtp_username.strip(), "".join(settings.smtp_app_password.split()))
            smtp.send_message(message)
        return True
    except (OSError, smtplib.SMTPException, ValueError) as exc:
        log.warning("Email delivery failed for %s (%s).", event, type(exc).__name__)
        return False


def notify_order(tasks, db, store, order, *, created=False):
    member = db.get(m.StoreUser, (store.id, order.customer_id))
    if not member or not member.email:
        return
    subject = ("Order confirmation" if created else
               "Order cancelled" if order.status == "Cancelled" else "Order status update")
    tasks.add_task(deliver, member.email, subject,
                   f"{store.name}\nOrder {order.id}\nStatus: {order.status}\nTotal: INR {order.total:.2f}",
                   event=subject)
