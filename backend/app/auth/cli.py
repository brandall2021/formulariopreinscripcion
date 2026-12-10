"""Gestión de usuarios administrativos (admin/auditor) del sistema FACE.

Uso dentro del contenedor de la API:

    python -m app.auth.cli listar
    python -m app.auth.cli crear --email auditora@face.unt.edu.ar --rol auditor
    python -m app.auth.cli desactivar --email admin@face.unt.edu.ar

Las cuentas ingresan exclusivamente con Google.
"""
import argparse

from app.auth.models import Usuario
from app.infra.config import get_settings
from app.infra.db import SessionLocal

ROLES = ("admin", "auditor")


def _normalizar(email: str) -> str:
    return email.strip().lower()


def cmd_listar(_args) -> None:
    with SessionLocal() as db:
        for u in db.query(Usuario).order_by(Usuario.id).all():
            estado = "activo" if u.activo else "inactivo"
            print(f"{u.id}\t{u.email}\t{u.rol}\t{estado}")


def cmd_crear(args) -> None:
    email = _normalizar(args.email)
    with SessionLocal() as db:
        user = db.query(Usuario).filter_by(email=email).first()
        if user is not None:
            raise SystemExit(f"el usuario {email} ya existe; usá 'desactivar' o la gestión web")
        db.add(Usuario(email=email, password_hash=None,
                       rol=args.rol, activo=True))
        db.commit()
        print(f"creado {email} rol={args.rol}")


def cmd_desactivar(args) -> None:
    email = _normalizar(args.email)
    configured_superadmin = get_settings().superadmin_email.strip().lower()
    if configured_superadmin and email == configured_superadmin:
        raise SystemExit("no se puede desactivar el superadmin configurado")
    with SessionLocal() as db:
        user = db.query(Usuario).filter_by(email=email).first()
        if user is None:
            raise SystemExit(f"no existe el usuario {email}")
        user.activo = False
        db.commit()
        print(f"desactivado {email}")


def cmd_activar(args) -> None:
    email = _normalizar(args.email)
    with SessionLocal() as db:
        user = db.query(Usuario).filter_by(email=email).first()
        if user is None:
            raise SystemExit(f"no existe el usuario {email}")
        user.activo = True
        db.commit()
        print(f"activado {email}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="app.auth.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)

    listar = sub.add_parser("listar", help="lista usuarios")
    listar.set_defaults(func=cmd_listar)

    crear = sub.add_parser("crear", help="crea un usuario admin/auditor")
    crear.add_argument("--email", required=True)
    crear.add_argument("--rol", choices=ROLES, required=True)
    crear.set_defaults(func=cmd_crear)

    desactivar = sub.add_parser("desactivar", help="desactiva un usuario")
    desactivar.add_argument("--email", required=True)
    desactivar.set_defaults(func=cmd_desactivar)

    activar = sub.add_parser("activar", help="activa un usuario")
    activar.add_argument("--email", required=True)
    activar.set_defaults(func=cmd_activar)

    return parser


def main() -> None:
    args = build_parser().parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
