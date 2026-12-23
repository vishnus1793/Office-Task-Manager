# QR-first collaboration (development preview)

All authenticated users have the same application privileges. Project access is scoped to collaborators. Legacy role columns remain for database compatibility and are not used by active authorization routes. Existing password sessions are invalidated. Existing password and MFA routes are disabled.

## Run
Use the existing Docker environment, set FRONTEND_URL to the exact HTTPS origin reachable from both desktop and phone, and expose the frontend through a TLS reverse proxy. Do not use localhost for phone scanning. Keep the backend private. Run `docker compose up -d --build`.

## Enroll a phone
Run `docker compose exec backend node scripts/enroll-device.js alice@example.com "Alice"` for each user. Existing emails retain their existing account and project data. Open the printed enrollment URL privately in the phone browser that will open QR scans. The link is a reusable bearer credential: never share it or log it publicly. This is operator-assisted enrollment, not an application admin role. To revoke all devices for an account, delete its rows from qr_devices using a trusted database operator. Existing desktop JWTs expire separately. This preview uses browser localStorage for device credentials, not hardware-backed keys; production hardening should use device-bound keys, revocation UI and secure cookies. HTTPS is mandatory outside local testing.

## Login
Open desktop login, scan with enrolled phone camera, open the scanned link if the camera requires it. The phone automatically approves the session without an app confirmation prompt. QR expires after two minutes; desktop polling secret is separate and consumed once. Never scan a QR from an untrusted source.

## Collaboration
Create a project, use People or project invitation to send a request. Recipient accepts in Requests to gain access. Task assignment to another collaborator creates a request; acceptance assigns the task. Requests page shows incoming/outgoing status; refresh manually. All collaborators can edit/delete project tasks; project deletion is shared. Other users cannot be removed by peers. Legacy admin screens are removed.

## Verification checklist (not executed here)
- Two separate enrolled phones and desktop sessions; unknown device rejected; expired and reused QR rejected; old password login rejected.
- Alice creates project, invites Bob; Bob cannot access until acceptance. Bob invites Alice to another project. Decline does not grant access.
- Task assignment pending until accepted; unrelated user cannot access or respond; verify reminders and drag/drop.
- Verify production build, PostgreSQL migration, TLS, rate limits and concurrent requests before deployment.
