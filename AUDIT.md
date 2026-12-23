# Technical & Security Audit

**Repository:** `/home/vishnu/Projects/Office-Task-Manager`  
**Branch:** `main` at `a8f5da6` (clean working tree; no staged/unstaged changes)  
**Audit date:** 2026-12-23  
**Scope:** Documentation, backend, frontend, PostgreSQL schema, live Docker stack, dependency tree, and verification of prior `REVIEW.md` findings. No `AGENTS.md` exists. Reviewed `README.md`, `REVIEW.md`, `DOCKER.md`, `QR-COLLABORATION.md`, configs, source, and live schema. MCP servers were not required for this local audit.

---

## 1. Validation Results

| Check | Result |
|---|---|
| `npm ci` (backend & frontend) | ✅ Succeeded; lockfiles are installable |
| JS syntax checks | ✅ Backend/tests/mjs pass; `frontend/src/index.js` contains JSX and is not expected to pass `node --check` |
| Python / shell syntax | ✅ Passed |
| Backend tests | ❌ No test script, no tests |
| Frontend `npm test` | ✅ 8/8 passed — **only timer/reminder tests** |
| Frontend Jest/component tests (`react-scripts test`) | ❌ **5/5 failed** in stale `AuthPage.test.jsx` |
| Frontend `npm run build` | ✅ Compiled successfully (`main.0ecbbdb7.js`, 95.68 kB gzip; CSS 7.27 kB) |
| Lint / type-check | ❌ No project lint/type-check scripts or configs; no TypeScript |
| `npm audit` backend (full / prod) | ⚠️ **10 / 7 vulnerabilities** — full: 1 critical, 2 high, 7 moderate; prod: 1 critical, 1 high, 5 moderate |
| `npm audit` frontend (full / prod) | ⚠️ **66 / 65 vulnerabilities** — 4 critical, 37 high, 15 moderate, 10 low |
| `docker compose config` | ✅ Valid |
| Live Docker stack | ✅ Running and healthy, but **stale vs checkout**: running frontend bundle `main.46473964.js` vs current build `main.0ecbbdb7.js` |
| Live PostgreSQL schema | ⚠️ Inspected: **12 tables**, including disabled legacy auth tables; `assignment_requests` has **no foreign keys/indexes**; missing operational indexes |

Notable dependency findings:

- **Backend direct:** `sequelize@6.37.8` moderate (via `uuid`); critical transitive `proxy-addr`; high transitive `body-parser`; moderate `qs`, `semver`, `minimatch`, `moment`; direct dev `nodemon` outdated. Unused dependencies still installed: `@simplewebauthn/server`, `otplib`.
- **Frontend direct:** `axios@1.16.0` **high** (multiple advisories including ReDoS/proxy/prototype-pollution issues; latest 1.23.0); `react-router-dom@6.30.3` moderate (open redirect → XSS); `react-scripts@5.0.1` high and in `dependencies` rather than `devDependencies`, pulling many build-tool vulnerabilities. Unused `@simplewebauthn/browser` remains.
- Outdated majors: React 18 → 19, Express 4 → 5, React Router 6 → 7, date-fns 3 → 4, etc.

---

## 2. Verification of Prior `REVIEW.md` Findings

All prior findings remain materially valid:

| REVIEW.md item | Status in current code |
|---|---|
| 1. `/collaboration/people` directory leak | **Valid** — `backend/routes/collaboration.js:17` still returns all users' `id`, `name`, `email`, `avatar` to any authenticated user, unpaginated. |
| 2. Task assignment request bugs | **Valid** — `taskController.js:28,35` nulls assignee and creates a request with no pending info; `taskController.js:121-123` recreates duplicate requests because `assignedTo` was not persisted; `collaboration.js:38` overwrites assignee on stale acceptance; no dedupe/expiry/cancel. |
| 3. Unvalidated IDs causing 500s | **Valid and broader** — collaboration requests/respond lack UUID validation; `assignedTo` missing from `taskRules`/`taskUpdateRules`; path IDs and pagination broadly unvalidated across routes. |
| 4. Request authorization/consistency gaps | **Valid** — task requests do not require recipient project membership yet acceptance adds membership (`collaboration.js:37-38`); `GET /requests` N+1 (4 queries per row), unbounded, shows deleted-project rows; no expiry. |
| 5. Device credential storage/enrollment UX | **Valid** — device secret in `localStorage`; reusable non-expiring enrollment URL printed by script; no revocation UI; no explicit phone confirmation; `/qr/start` shares router-wide limit. **New:** `/enroll` blindly stores any 64-hex value locally without server validation. |
| 6. Dead auth code, stale tests, legacy pages, docs | **Valid** — `authController.login/signup`, `security/index.js`, `routes/admin.js` unmounted, legacy `MembersPage`/`SecurityPage`, root helper scripts, `frontend/struct.txt` (47k lines) remain; `AuthPage.test.jsx` fails 5/5; README/DOCKER still document old password/MFA/passkey flow. Build succeeds. |
| 7. Frontend behavior bugs | **Valid** — `ProjectDetailPage.jsx:57` `isAdmin = true`; old `AddMemberModal` email flow remains; `CollaborationPage` fetches everything on mount with no loading/error/pagination and ignores selected project for people; `AuthPage` stops polling permanently on network error and has no abort; `DevicePage` has no storage error handling / server validation. |
| 8. Miscellaneous backend issues | **Valid** — `removeMember` always returns 403; raw request rows returned; unused `role`; ad hoc `AssignmentRequest` model; fixed `authVersion: 2`; rate-limit trust/proxy issue confirmed; compose lacks MFA key while `.env`, `.env.example`, `setup-docker.sh`, and docs still reference it. `.env` is gitignored/not tracked, though permissions are a new issue. |

---

## 3. Key Findings

### High / Critical

1. **Secrets file is world-readable**
   - `/home/vishnu/Projects/Office-Task-Manager/.env` has mode **`-rw-r--r--`** and contains `DB_PASSWORD`, `JWT_SECRET`, and `MFA_ENCRYPTION_KEY` (values not recorded here).
   - It is correctly gitignored/untracked, but any local user/process can read the secrets.
   - `setup-docker.sh` only sets `umask 077` for newly created `.env`; if `.env` already exists it exits without verifying permissions or required keys.
   - **Fix:** immediately `chmod 600 .env`, audit/rotate exposed secrets, enforce permission checks in deployment, and remove obsolete `MFA_ENCRYPTION_KEY` from docs/scripts/examples.

2. **Authentication rate limiting becomes a global login outage behind nginx**
   - `backend/routes/auth.js:8` applies 300 requests / 15 min in-memory to the entire auth router.
   - `frontend/nginx.conf:6-10` neither forwards `X-Forwarded-For`/`X-Real-IP` nor does Express set `trust proxy`. Express therefore sees the nginx container IP for every client.
   - Result: **all users share one 300-request bucket**; QR polling every 2s (up to ~60 requests/login) can exhaust the deployment-wide quota with a handful of login attempts. In-memory store also resets on restart and is not shared across replicas.
   - `/api/collaboration`, `/api/tasks`, `/api/projects`, `/api/normal` have no rate limiting. Separate stricter limits are needed for `/qr/start`, `/qr/scan`, `/qr/poll`.
   - **Fix:** configure trusted proxies correctly (and nginx `X-Forwarded-For`), use a shared store, add per-endpoint limits, and verify limiter behavior behind TLS termination.

3. **Irreversible device credentials + reusable enrollment links**
   - `DevicePage.jsx` stores the permanent 64-hex device secret in `localStorage` (`taskflow-device`); any XSS can exfiltrate it. JWT is also in `localStorage` (`AuthContext.jsx:9-18`).
   - Enrollment links are reusable indefinitely, printed to shell output, have no expiry/single-use enforcement, no revocation UI, and no device metadata/audit trail. Deleting the local token does not revoke server-side JWTs; `authVersion` is a fixed constant (`authController.js:4-10`), and logout is client-only.
   - **New finding:** `DevicePage.jsx` on `/enroll` simply validates `/^[a-f0-9]{64}$/` and writes the supplied value to `localStorage` without calling the server. A crafted `/enroll#<secret>` link silently overwrites an existing enrollment (phishing/DoS/session-swapping risk), and invalid secrets are reported as "Device enrolled".
   - **Fix:** validate enrollment server-side with single-use/expiring tokens, require explicit confirmation, consider httpOnly secure cookies or device-bound keys for production, implement device listing/revocation and server-side session invalidation.

4. **Task-assignment request integrity and stale-state bugs**
   - Creating a task for another member stores `assignedTo: null` and sends a request, but the UI still reports ordinary success and shows an unassigned task with no pending indicator.
   - Editing a task to assign another user does not persist `assignedTo`; repeated edits create duplicate pending `AssignmentRequest` rows because there is no pending check or unique constraint.
   - Accepting a request unconditionally overwrites `tasks.assignedTo`, even if the task was reassigned/edited/deleted meanwhile; duplicate pending requests can also race.
   - `deleteTask` and `deleteProject` do not clean up `assignment_requests`; live schema confirms **no FK constraints or indexes** on that table, leaving orphaned requests and making `GET /requests` increasingly expensive.
   - Requests never expire and senders cannot cancel them.
   - **Fix:** dedupe pending requests, add unique partial index/transactional locking, revalidate task/assignee state on accept, add expiry/cancel, and model proper foreign keys/schema migrations.

5. **Dependency vulnerabilities, including runtime exposure**
   - Backend production: 1 critical (`proxy-addr`), 1 high (`body-parser`), 5 moderate (`qs`, `sequelize` via `uuid`, etc.).
   - Frontend: direct runtime `axios` high + `react-router-dom` moderate; build tooling (`react-scripts`) is declared as a production dependency and contributes many critical/high advisories. Audit reports 4 critical/37 high overall.
   - **Fix:** upgrade/remove unused packages (`@simplewebauthn/server`, `@simplewebauthn/browser`, `otplib`), move `react-scripts` to `devDependencies`, upgrade Axios/React Router/Express-related dependencies, and add automated dependency scanning.

6. **Database integrity, migrations, and performance**
   - Startup relies on `sequelize.sync()` plus manual `ALTER TABLE IF EXISTS ... ADD COLUMN IF NOT EXISTS` (`server.js:36-48`) with no migration framework, versioning, rollback, or backup procedure.
   - Live schema confirms missing indexes on `tasks.projectId`, `tasks.assignedTo`, `project_members.projectId`/FKs, `assignment_requests` lookup/filter columns, `qr_sessions.expires`, `qr_devices.user_id`; `project_members` has duplicate unique indexes.
   - Legacy auth tables (`auth_mfa`, `auth_passkeys`, `auth_recovery`, `auth_challenges`) remain in the live database with rows even though legacy auth is disabled.
   - `GET /collaboration/requests` does 4 sequential queries per request; `GET /tasks/dashboard` runs multiple counts; `TaskAlarm.jsx:75-78` polls `/tasks?limit=1000` and `/normal` every 15 seconds per client; `/qr/start` runs a full-table expired-session delete and generates a new QR data URL each time.
   - Pagination params (`page`, `limit`) are unvalidated and unbounded; malformed UUIDs/limits can throw database errors → HTTP 500.
   - **Fix:** introduce migrations, indexes/FKs, cleanup strategy for legacy tables and requests, query includes/aggregation, bounded pagination, and polling/backoff strategy.

7. **Authorization and data exposure**
   - `/api/collaboration/people` exposes all user emails to every authenticated account (privacy/email harvesting); should be scoped/paginated or hide/mask emails.
   - A collaborator can send a task-linked request to any existing user (not necessarily a project member); accepting it adds that user to the project (`collaboration.js:37-38`). Either require recipient membership for task requests or restrict membership creation to project invitations.
   - `POST /collaboration/requests` and `/requests/:id/respond` accept unvalidated IDs/fields, and malformed IDs cause 500s rather than 400/404.
   - `removeMember` (`projectController.js:145-165`) always returns 403/400 and is effectively a dead endpoint.

### Medium

8. **Security headers, transport, and error leakage**
   - No `helmet` or nginx security headers: responses expose `X-Powered-By: Express`; no CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, or frame protections. Nginx serves plain HTTP; production relies on an undocumented external TLS proxy.
   - Frontend production build emits source maps (`build/static/js/main.*.js.map`) that nginx will serve publicly (`GENERATE_SOURCEMAP=false` or block `.map` in nginx).
   - `errorHandler.js` logs full stacks to stdout and returns `err.message` for sub-500 errors; JSON parse errors/DB errors can leak details or produce inconsistent response formats.
   - No structured request/audit logging (login success/failure, enrollment, revocation, project/task changes), no request IDs, no global Express error handler for malformed bodies tested.

9. **JWT / session hardening**
   - JWT verification relies on defaults with no explicit `algorithms`, `issuer`, or `audience` (`middleware/auth.js:4-28`).
   - Token lifetime is 7 days with no refresh/rotation or server-side revocation; deleting device rows does not invalidate existing tokens. `authVersion` is hard-coded.
   - CORS allows credentials with a single configured origin; okay for Bearer auth, but exact-origin/trailing-slash handling should be validated.

10. **Dead/duplicated code and stale configuration**
    - Unmounted/dead auth: `authController.signup/login`, `security/index.js`, `routes/admin.js`, `scripts/create-admin.js`, legacy `MembersPage.jsx`, `SecurityPage.jsx`, stale validator rules (`signupRules`, `loginRules`), and unused `@simplewebauthn`/`otplib` dependencies.
    - Repository clutter: `apply_members.py` (299-line patch script embedding legacy admin route), `update_taskflow_login.py`, `taskflow_login_refresh/` duplicate auth assets, `frontend/struct.txt` (47k-line generated tree).
    - Docs contradict implementation: `README.md` and `DOCKER.md` still describe password login, MFA, passkeys, admin pages, and `MFA_ENCRYPTION_KEY`; `README` also claims RBAC/pagination not present in the UI. `QR-COLLABORATION.md` acknowledges preview limitations.
    - `frontend/package.json` has no lint/test-component script; `frontend/src/components/auth/AuthPage.test.jsx` is stale and fails.

11. **Frontend logic, UX, and accessibility**
    - `ProjectDetailPage.jsx:57` hard-codes `isAdmin = true`, making all collaborators admin in UI; role naming/comments are misleading (`projectController` comment says creator is admin, actual role is `member`).
    - `ProjectsPage.jsx:180` interpolates search/filter without URL encoding, server ignores `filter`, and default page limit is 20 with no pagination controls; client filter "active" treats empty-task projects as active while tab counts do not (`ProjectsPage.jsx:183-188,236-245`). Default server limit also hides projects in large workspaces.
    - `CollaborationPage` has no loading/error/empty states, fetches people/projects/requests on every mount, ignores selected project when listing people, always toasts "Request updated", and has no pagination.
    - `AuthPage` stops polling permanently after any transient network error; no abort controller; client clock drives expiry; no retry without generating a new QR; initial state displays "Waiting..." before QR loads.
    - `useFetch` lacks cancellation/race protection; stale responses can overwrite newer filter/search results (`hooks/index.js:4-26`).
    - `TasksPage` has no pagination (only first 50 tasks), clickable task rows are non-keyboard-accessible `<div>`s, and `EditTaskModal` gets `isAdmin={false}` so status-only editing differs from board behavior.
    - Accessibility gaps: modals lack `role="dialog"`, `aria-modal`, focus trap, Escape handling, and focus restore (`ui/index.jsx:35-54`); many icon-only buttons lack accessible names; form labels are not consistently associated with inputs; TaskAlarm modal lacks focus handling; `ThemeContext` localStorage access is unguarded in restricted browsers.
    - Positive notes: QR image has `alt`, status uses `role="status"`, sidebar has `aria-expanded`/`aria-controls`, some buttons use `aria-pressed`.

12. **Docker / deployment readiness**
    - Images use mutable tags (`postgres:18`, `nginx:stable-alpine`, `node:22-bookworm-slim`) rather than digests/fully pinned versions.
    - Dockerfiles use `npm install` instead of `npm ci` (lockfiles are valid and `npm ci` succeeded), and frontend runs `npm test` during image build but only the 8 timer tests are wired into `npm test`; component tests are broken.
    - No frontend healthcheck; no container hardening (`read_only`, `cap_drop`, `no-new-privileges`, resource limits, log rotation); default Compose network lets frontend reach PostgreSQL directly.
    - No graceful shutdown (`SIGTERM` closing server/DB), no migration step, no CI pipeline, and the running stack is stale relative to the current checkout.
    - `setup-docker.sh` preserves existing `.env` without validating required values or permissions, and still writes obsolete `MFA_ENCRYPTION_KEY`.

---

## 4. Recommended Priority Order

1. **Immediate security hygiene:** fix `.env` permissions (`chmod 600`), rotate secrets if the host is shared, correct nginx/Express `trust proxy` and rate-limit behavior, add security headers, disable public source maps.
2. **Lock down auth:** server-validate and expire/single-use enrollment tokens, require phone confirmation, add device revocation/session invalidation, move tokens out of `localStorage` where feasible, remove dead auth code/deps and legacy auth tables after backup.
3. **Fix collaboration/task correctness:** validate all UUIDs/fields, add request dedupe/expiry/FKs/indexes, revalidate stale accepts, surface pending assignment state, remove or disable broken `removeMember` route, and scope `/people`.
4. **Address dependencies and build pipeline:** upgrade Axios/React Router/Express-related packages, remove unused packages, move `react-scripts` to devDependencies, add `npm audit` CI, lint/type-check scripts, backend tests, and repair/replace `AuthPage.test.jsx`.
5. **Database and deployment hardening:** adopt migrations with backup/rollback plan, add indexes/FKs, paginate queries, replace aggressive polling, pin Docker images/use `npm ci`, add healthchecks/limits/graceful shutdown, update README/DOCKER and delete stale helper scripts/artifacts.

**Testing gaps remaining:** no real two-phone QR E2E run, no backend integration/security tests, no migration test against a copy of existing data, no load/concurrency test, and no verified TLS reverse-proxy deployment.
