from app.infra import email as email_module
from app.infra.config import Settings


class FakeSMTP:
    messages = []

    def __init__(self, host, port, timeout):
        assert (host, port, timeout) == ("localhost", 1025, 30)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def send_message(self, message):
        self.messages.append(message)


def test_email_html_es_multipart_con_alternativa_plana_y_contenedor_institucional(monkeypatch):
    FakeSMTP.messages = []
    monkeypatch.setattr(email_module.smtplib, "SMTP", FakeSMTP)
    sender = email_module.EmailSender(Settings(smtp_ssl=False, smtp_tls=False))
    sender.send("ana@example.com", "Aprobada <2026>", "Hola Ana",
                "<p>Hola <strong>Ana</strong></p>")

    message = FakeSMTP.messages.pop()
    assert message.get_body(preferencelist=("plain",)).get_content() == "Hola Ana\n"
    html = message.get_body(preferencelist=("html",)).get_content()
    assert "<p>Hola <strong>Ana</strong></p>" in html
    assert "Preinscripciones FACE UNT" in html
    assert "Facultad de Ciencias Económicas" in html
    assert "Aprobada &lt;2026&gt;" in html
    logos = [part for part in message.walk() if part.get_content_type() == "image/png"]
    assert len(logos) == 1
    cid = logos[0]["Content-ID"]
    assert cid and f"cid:{cid[1:-1]}" in html


def test_email_sin_html_escapa_etiquetas_como_texto(monkeypatch):
    FakeSMTP.messages = []
    monkeypatch.setattr(email_module.smtplib, "SMTP", FakeSMTP)
    sender = email_module.EmailSender(Settings(smtp_ssl=False, smtp_tls=False))
    sender.send("ana@example.com", "Aviso", "<script>alert(1)</script>")

    message = FakeSMTP.messages.pop()
    assert message.get_body(preferencelist=("plain",)).get_content() == (
        "<script>alert(1)</script>\n"
    )
    html = message.get_body(preferencelist=("html",)).get_content()
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    assert "<script>" not in html
