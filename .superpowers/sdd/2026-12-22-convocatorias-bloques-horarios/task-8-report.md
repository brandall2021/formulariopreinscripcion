# Task 8 — verification report

## Commands and results

- `docker compose -f infra/docker-compose.yml config --quiet`: initially blocked because `infra/.env` was absent; after copying `infra/.env.example` to `infra/.env`, passed with exit code 0.
- `cd backend && .venv/bin/alembic upgrade head`: failed because the configured PostgreSQL service was not accepting connections.
- `cd backend && .venv/bin/pytest -q`: passed — 252 tests passed, 1280 warnings.
- `cd frontend && npm install`: passed — dependencies up to date; npm reported 21 audit vulnerabilities (1 low, 12 moderate, 5 high, 3 critical).
- `cd frontend && CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless`: failed due to the environment-only Chrome limitation: `/tmp/opencode/chrome-headless-nosandbox: 2: exec: /usr/bin/google-chrome: not found`; Karma retried twice and gave up.
- `cd frontend && npm run build`: passed — Angular production bundle generated successfully.
- `cd backend && .venv/bin/pytest -q tests/test_convocatorias_bloques.py tests/test_api_authz.py`: passed — 22 tests passed, 85 warnings. This covers activation, active-convocation/block filtering, schedules, cumulative/idempotent quota, effective/occupied/available capacity, authorization boundaries, and client payload tampering.
- `docker compose -f infra/docker-compose.yml up -d`: blocked before startup because Docker could not pull `minio/minio:RELEASE.2024-11-07T00-52-20Z` (`pull access denied`); dependent images were interrupted.
- `git diff --check`: passed with exit code 0.
- `git status --short`: `M README.md` before the verification commit.

## Verification-only change

Added `cp infra/.env.example infra/.env` to the README infrastructure setup because a fresh checkout could not run the documented Compose command without that required file. No application behavior was changed.

## Concerns

- Full disposable-database migration and local-stack verification remain environment-blocked by unavailable PostgreSQL and Docker image pulls.
- Browser tests remain environment-blocked because `/usr/bin/google-chrome` is not installed.
- npm reported audit vulnerabilities; no dependency changes were made during final verification.
