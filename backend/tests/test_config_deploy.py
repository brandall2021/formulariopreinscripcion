from pathlib import Path


def test_dokploy_default_preserves_explicitly_empty_superadmin_email():
    compose = (
        Path(__file__).resolve().parents[2] / "docker-compose.dokploy.yml"
    ).read_text(encoding="utf-8")

    assert (
        "SUPERADMIN_EMAIL: ${SUPERADMIN_EMAIL-cpereyra@face.unt.edu.ar}"
        in compose
    )
    assert (
        "SUPERADMIN_EMAIL: ${SUPERADMIN_EMAIL:-cpereyra@face.unt.edu.ar}"
        not in compose
    )
