from dataclasses import dataclass

from google.auth.transport.requests import Request
from google.oauth2 import id_token


GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


@dataclass(frozen=True)
class GoogleIdentity:
    email: str
    email_verified: bool


def verify_google_id_token(credential: str, client_id: str) -> GoogleIdentity:
    if not credential or not client_id:
        raise ValueError("credencial de Google inválida")
    try:
        payload = id_token.verify_oauth2_token(
            credential,
            Request(),
            audience=client_id,
        )
        if payload.get("iss") not in GOOGLE_ISSUERS or not payload.get("email"):
            raise ValueError("emisor o correo inválido")
        return GoogleIdentity(
            email=str(payload["email"]),
            email_verified=payload.get("email_verified") is True,
        )
    except Exception as exc:
        raise ValueError("credencial de Google inválida") from exc
