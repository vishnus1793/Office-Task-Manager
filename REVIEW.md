# Code Review — QR-first Collaboration Refactor

Reviewed the uncommitted QR login/collaboration changes across backend and frontend (`backend/security/qr.js`, `backend/routes/collaboration.js`, `backend/controllers/*`, `backend/scripts/enroll-device.js`, `frontend/src/components/auth/*`, `frontend/src/components/CollaborationPage.jsx`, and related diffs).

The direction (passwordless QR login, device enrollment, request-based collaboration) is coherent and the QR token handling shows good basics: 256-bit random secrets, SHA-256 at-rest digests, short QR lifetime, single-use poll secret, device-bound approval, and `authVersion` token invalidation. However, there are important correctness, authorization, and UX issues to address before this is production-ready.

## High priority

### 1. Anyone can read the full user directory
`GET /api/collaboration/people` returns every user's `id`, `name`, `email`, and `avatar` to any authenticated account. This leaks emails and enables spam/enumeration. Scope the endpoint to return only fields needed by the UI, mask emails, or only return users that share a project/request relationship. Consider pagination/search too.

### 2. Task assignment flow drops the assignee and creates duplicate requests
In `backend/controllers/taskController.js`:
- `createTask` creates the task with `assignedTo: null` whenever the assignee is another user, then sends a request. The API response and every list view show an unassigned task until acceptance. This is probably intentional per design, but the UI (`toast.success('Task created!')`) and task response do not communicate that assignment is pending. Return pending-request info / reflect pending assignment in the UI.
- `updateTask` compares `assignedTo !== task.assignedTo` after `task.update(...)`. For another user, `assignedTo` is deliberately not persisted, so `task.assignedTo` stays old and repeated edits create duplicate pending `AssignmentRequest` rows. There is no uniqueness constraint or pending-request check. Add deduplication/unique partial index and avoid creating a request when one is already pending for the same task/recipient.
- Accepting a stale task request overwrites `task.assignedTo` unconditionally (`collaboration.js:38`), even if the task was reassigned/deleted/edited in the meantime or the request was for an older assignment. Re-validate task and check the expected prior state before applying.

### 3. Unvalidated IDs in collaboration routes cause 500s
`POST /api/collaboration/requests` (`collaboration.js:22-28`) and `POST /requests/:id/respond` accept unvalidated UUIDs. Malformed `projectId`, `recipientId`, `taskId`, or `:id` will reach Postgres and throw invalid UUID syntax errors (500) instead of 400/404. Add express-validator rules (UUID checks, required fields, enum/boolean validation) and consistent error handling. `POST /api/projects/:id/members` also passes through a `send()` result with no validation of `email` type.

### 4. Request flow authorization/consistency gaps
- `POST /api/collaboration/requests` with `taskId` does not verify that the recipient already collaborates on the project, unlike task assignment via `createTask`/`updateTask`. Accepting that request adds the recipient to the project (`findOrCreate`), so any collaborator can add arbitrary users by sending a task request. Either require recipient membership for task requests or only add membership for project-level requests.
- `GET /requests` performs N+1 lookups (`Project`, `Task`, `User` per row) and exposes request rows for projects that may since have been deleted (it shows `Unavailable project` but still returns data). Use `include`/joins and clean up or filter stale requests.
- No authorization check prevents a recipient from accepting a task request whose sender is no longer a project collaborator? That case returns 409, which is okay, but there is no expiry or cancellation for stale requests.

### 5. Insecure device credential storage and enrollment UX
- `frontend/src/components/auth/DevicePage.jsx` stores the reusable 64-hex enrollment secret in plaintext `localStorage` (`taskflow-device`). Any XSS on the frontend can exfiltrate a permanent sign-in credential for the user's account, and there is no device revocation UI. At minimum document a rotation/revocation procedure and prefer httpOnly secure cookies or device-bound keys; for this preview the risk is acknowledged in `QR-COLLABORATION.md` but should be tracked as a blocker for production.
- Enrollment links are reusable indefinitely and are printed to stdout by `backend/scripts/enroll-device.js`. Anyone with shell/log access can enroll a new phone forever. Add single-use enrollment tokens with expiry or an operator-controlled revocation step.
- `/api/auth/qr/start` has no stricter rate limit than the router-wide 300/15 min. An attacker can flood `qr_sessions` (and trigger a global delete of expired sessions per request). Add a dedicated limit and cleanup strategy/index on `expires`.
- QR login on the phone has no explicit confirmation prompt; scanning immediately approves. If a malicious page/QR is scanned, the attacker receives a session as the victim. The docs warn users, but an explicit "Approve sign-in for TaskFlow?" confirmation is strongly recommended.

## Medium priority

### 6. Dead/duplicated authentication code and broken tests
- `backend/controllers/authController.js` still exports `login` and `signup`, which reference the now-unmounted `../security` module. `backend/security/index.js` (passkey/TOTP) remains on disk and has dependencies (`@simplewebauthn/server`, `otplib`) still installed, but `routes/auth.js` only mounts `/me` and `qr` routes. Remove or clearly mark dead code and remove unused dependencies to reduce attack surface and confusion.
- `frontend/src/components/auth/AuthPage.test.jsx` still tests password/MFA/passkey behavior and imports `@simplewebauthn/browser`, none of which exist in the new `AuthPage`. The test suite will fail/rot. Update tests for QR polling, expiry, and device enrollment.
- `frontend/src/features/admin/MembersPage.jsx`, `frontend/src/features/security/SecurityPage.jsx`, and their CSS are no longer routed but remain in the bundle/source tree. Remove or quarantine legacy pages.
- `README.md` and `DOCKER.md` still document password login, MFA, passkeys, admin screens, and `MFA_ENCRYPTION_KEY`. Update documentation and the `.env.docker.example`/compose guidance to match the QR-only flow.

### 7. Frontend behavior bugs
- `frontend/src/components/projects/ProjectDetailPage.jsx:57` hard-codes `const isAdmin = true;`. This makes every collaborator an "admin" in the UI (edit/delete/move all tasks). That matches the stated equal-privilege model, but the name and `ProjectDetailPage`'s removed role handling are misleading; clean up the dead role plumbing and rename the prop to reflect "canEdit".
- `ProjectDetailPage` still imports/uses `AddMemberModal` with an email lookup flow, while the new `/people` page uses a user directory. The project-level invite only accepts existing emails; a not-found email returns 404. Consider unifying the two invite flows and surfacing pending requests in the project People tab.
- `frontend/src/components/CollaborationPage.jsx` fetches `/collaboration/people`, `/projects?limit=100`, and `/collaboration/requests` on every page mount even for the `people` view, does not show loading/error states, and has no pagination. The People page ignores the selected project when listing people (shows all users for every project), and messages say "Request updated" even for sending a new request.
- `AuthPage` polling effect depends on `completeLogin`, which is stable, but it does not abort in-flight requests on unmount beyond setting `alive=false`; the timer cleanup is fine. On `Connection lost` it stops polling permanently without offering retry other than "Generate new QR"; show a retry action and avoid creating a new QR unnecessarily. `<img src={session.qr}>` uses a data URL, which is fine; consider `aria-live` and expiry countdown.
- `DevicePage` does not handle the enrollment URL when the hash is already cleared by a prior render/HMR, and there is no feedback if `localStorage` throws (private mode/quota).

### 8. Miscellaneous backend issues
- `backend/controllers/projectController.js`: `removeMember` now always returns 403 after checking membership/self, making the endpoint effectively useless; either remove the route or return a clear 405/403 without the self-check branch. `addMember` returns a raw `send()` row (contains sender/recipient/project IDs), and `role` in the destructure is unused.
- `backend/controllers/taskController.js`: `updateTask` has no validation for `assignedTo` (malformed UUID -> 500). `taskRules` validates `projectId` but not `assignedTo`; add `body('assignedTo').optional({ nullable: true }).isUUID()`.
- `backend/routes/collaboration.js`: model `AssignmentRequest` is defined ad hoc inside the route module and never exported/associated; `sequelize.sync()` will create it, but migrations/backups and other modules cannot reference it cleanly. Move it to `backend/models/`.
- `authVersion: 2` is a global constant in JWTs; invalidating devices by deleting `qr_devices` rows does not invalidate already-issued JWTs or other enrolled devices. The docs say existing JWTs expire separately, which is acceptable for a preview, but revocation needs server-side session/device tracking for production.
- `POST /qr/scan` and `/qr/poll` are state-changing under `/api/auth` and share the 300/15 min limiter; consider separate stricter limits per endpoint and ensure `express-rate-limit` trusts proxy headers correctly behind the TLS reverse proxy (otherwise all users share the proxy IP limit).
- `compose.yaml` removed `MFA_ENCRYPTION_KEY`, but `.env` and docs still reference it; root `.env` is gitignored (good), verify no secrets are committed.

## Verification gaps
`QR-COLLABORATION.md` lists a manual checklist that was "not executed here". Before merging/deploying, run and record:
- Backend unit/integration tests for QR start/scan/poll/expiry/reuse/unknown device, request authorization and acceptance transactions.
- Frontend build (`npm run build`) and updated component tests (`npm test` currently only runs `node --test tests/*.test.mjs`, not Jest/CRA tests).
- PostgreSQL migration from an existing database (including `assignment_requests`, `qr_sessions`, `qr_devices`) and rollback/backup plan.
- TLS reverse proxy setup with correct `FRONTEND_URL`, `BIND_ADDRESS`, and rate-limit trust-proxy config.
- End-to-end test with two enrolled phones and desktop sessions per the checklist.

## Suggested order of work
1. Validate all collaboration/auth inputs; scope `/collaboration/people`.
2. Fix task assignment request deduplication/stale-accept handling and pending-assignment UX.
3. Add tests and update/remove legacy auth pages, routes, and docs.
4. Harden device enrollment (expiry/single-use, revocation, storage) and add explicit phone approval.
5. Clean up dead code and update Docker/README documentation.
