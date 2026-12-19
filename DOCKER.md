# Docker deployment

Run `./setup-docker.sh` once, then `docker compose up -d --build`. Open http://localhost:3001. The database and API are private to Compose. Stop any existing frontend on 3001 first. Open WebUI on 3000 and host PostgreSQL are unaffected.

## Import existing data (before starting backend)
Stop the old app. Make a fresh backup with `sudo -iu postgres pg_dump -Fc taskmanager > ~/taskmanager-docker.dump`. Run setup-docker.sh. If the old app has enrolled TOTP users, copy its exact MFA_ENCRYPTION_KEY into the new root .env before starting; preserve the old JWT_SECRET if existing sessions must remain valid. Keep the same frontend origin for passkeys. Keep .env private and backed up.

Run `docker compose up -d db`, wait until `docker compose ps` shows healthy, then restore into the NEW empty container database:

```
docker compose exec -T db pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U taskflow -d taskmanager < ~/taskmanager-docker.dump
docker compose up -d --build
```

Do not restore into a database already initialized by the backend. The original host database is not modified. The backend creates missing authentication tables on startup.

## Operations
`docker compose ps`, `docker compose logs -f`, `docker compose down` (keeps data). Never use `down -v` unless intentionally deleting the container database. Backup with `docker compose exec -T db pg_dump -Fc -U taskflow taskmanager > taskmanager-container.dump`.

Localhost supports WebAuthn; remote deployment requires HTTPS and FRONTEND_URL matching the public origin. Bind address defaults to loopback. Cross-device QR depends on browser/device support. Existing auth limitations remain; not production security audited. Docker builds use npm install because supplied lockfiles predate auth dependencies. Docker runtime/build not verified in authoring environment.
