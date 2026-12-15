# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending board: neighbors list tools, request to borrow them for a date range, owners approve or decline, and loans are marked returned. n8n handles request notifications and daily overdue reminders.

> Screenshots (add your own captures here):
>
> | Page | Screenshot |
> | --- | --- |
> | Public landing | `docs/screenshots/landing.png` (placeholder) |
> | Dashboard browse | `docs/screenshots/browse.png` (placeholder) |
> | Incoming requests | `docs/screenshots/incoming.png` (placeholder) |
> | Admin | `docs/screenshots/admin.png` (placeholder) |

---

## 1. What LendLoop is

LendLoop is a neighborhood tool-lending board where people list tools, request to borrow them for a date range, and owners approve, decline, and mark loans returned. n8n delivers notifications in real time and runs a daily overdue-reminder job, with failures surfacing in the Admin panel.

- **Next.js 16** (App Router, TypeScript strict) + **Tailwind CSS 4**
- **Clerk** for auth (`@clerk/nextjs` 7, `clerkMiddleware`)
- **Convex** for data + all backend logic and authorization (queries, mutations, actions, HTTP actions)
- **n8n 2.x** self-hosted via Docker Compose for notifications and overdue reminders

---

## 2. Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data model, request lifecycle, and reliability details.

```mermaid
flowchart LR
    subgraph Browser["Browser (Next.js App Router)"]
        UI["Pages & components<br/>Clerk Show, Convex useQuery/useMutation"]
    end

    subgraph Convex["Convex deployment"]
        Q["Queries / Mutations<br/>RBAC in convex/lib/auth.ts"]
        DB[("Tables: users, tools, loans,<br/>automationEvents, webhookOutbox")]
        S["Scheduler<br/>runAfter(0) / backoff"]
        A["internalAction<br/>automation.deliverWebhook"]
        H["HTTP Actions<br/>convex/http.ts (HMAC verified)"]
        Q --- DB
        Q -->|same transaction| DB
        Q -->|insert outbox + schedule| S
        S --> A
        H --> DB
    end

    subgraph n8n["n8n (Docker Compose)"]
        W1["Request Notification<br/>Webhook + HMAC verify + dedupe"]
        W2["Overdue Reminders<br/>Schedule 09:00 daily"]
        W3["Error Handler<br/>Error Trigger"]
        OUT["Notify:<br/>Discord or mock log"]
    end

    UI -->|WebSocket| Q
    UI -->|JWT template 'convex'| Q
    A -->|"POST signed (X-LendLoop-Timestamp/Signature)"| W1
    W1 --> OUT
    W2 -->|"GET signed /n8n/overdue-loans"| H
    W2 --> OUT
    W2 -->|"POST signed /n8n/reminder-status"| H
    W3 -->|"POST signed /n8n/workflow-error"| H
    W1 -.->|error workflow| W3
    W2 -.->|error workflow| W3
```

### Request lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor B as Borrower (browser)
    participant C as Convex mutation
    participant DB as Convex DB
    participant S as Convex scheduler/action
    participant N as n8n workflow
    participant L as Lender (browser)

    B->>C: loans.request(toolId, startDate, endDate)
    C->>C: requireUser + validate dates + overlap checks
    C->>DB: insert loan (pending)
    C->>DB: insert webhookOutbox + automationEvent(queued) — same transaction
    C->>S: scheduler.runAfter(0, deliverWebhook)
    C-->>B: loanId
    S->>N: POST signed body, X-LendLoop-Timestamp / Signature / Event-Id
    N->>N: verify HMAC (300s window, timing-safe), dedupe on eventId
    N->>L: notify (Discord or mock log)
    N-->>S: 200 { ok: true }
    S->>DB: outbox = delivered, automationEvent = sent
    L->>C: loans.approve(loanId)
    C->>DB: approve + auto-decline overlapping pending + enqueue loan.approved (same tx)
    S->>N: POST signed loan.approved → borrower notified
```

---

## 3. Local setup (step by step)

Prerequisites: Node 20+ (developed on Node 24), Docker Desktop, and optionally a tunnel binary (`cloudflared` or `ngrok`).

### 3.1 Clerk

1. Create a free application at <https://dashboard.clerk.com>.
2. In the Clerk Dashboard enable the **Convex** integration (Setup → Convex). Copy your **Frontend API URL** (e.g. `https://your-app.clerk.accounts.dev`).
3. Create a **JWT template named `convex`** (Dashboard → Sessions → JWT templates → New → Custom). Minimal claims:

   ```json
   {
     "aud": "convex",
     "email": "{{user.primary_email_address}}",
     "name": "{{user.full_name}}"
   }
   ```

4. Copy the **Publishable key** and **Secret key** from API keys.

### 3.2 Configure environment

```bash
cp .env.example .env.local
```

Fill `.env.local`:

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

### 3.3 Convex deployment

```bash
npx convex dev
```

- Choose **Start without an account** for a local anonymous deployment (no Convex signup needed), or log in to create a Cloud deployment.
- This writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` into `.env.local` and generates `convex/_generated/`.
- Keep `npx convex dev` running in one terminal.

Set the Convex deployment environment variables (these are **not** read from `.env.local`):

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
npx convex env set CONVEX_TO_N8N_SECRET "$(openssl rand -hex 32)"     # Convex → n8n signing secret
npx convex env set N8N_TO_CONVEX_SECRET "$(openssl rand -hex 32)"     # n8n → Convex signing secret (must differ)
npx convex env set N8N_REQUEST_WEBHOOK_URL "<public n8n webhook URL>" # see 3.6 (tunnel) / 3.7 (local)
```

Use two **different** secrets. On local anonymous deployments `N8N_REQUEST_WEBHOOK_URL=http://localhost:5678/webhook/lendloop-request-notification` works because Convex runs on your machine. On Convex Cloud, use a tunnel URL (3.6).

### 3.4 Run Next.js

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, click **Sign in to lend or borrow**, sign in once. The dashboard layout upserts your user into Convex automatically.

### 3.5 Start n8n

```bash
cp .env.n8n.example .env.n8n    # gitignored
# fill in: N8N_ENCRYPTION_KEY (openssl rand -hex 32), GENERIC_TIMEZONE,
#          CONVEX_TO_N8N_SECRET, N8N_TO_CONVEX_SECRET (same values as Convex),
#          CONVEX_SITE_URL (NEXT_PUBLIC_CONVEX_SITE_URL from .env.local),
#          DISCORD_WEBHOOK_URL (optional — blank = mock log notifications)
docker compose up -d
```

n8n editor: <http://localhost:5678> (create the owner account on first launch).

### 3.6 Networking: letting Convex reach n8n

**Convex Cloud cannot reach `localhost:5678`.** Pick one:

- **(a) Recommended — expose n8n with a tunnel.** Run `cloudflared tunnel --url http://localhost:5678` (or `ngrok http 5678`) and set the Convex variable:

  ```bash
  npx convex env set N8N_REQUEST_WEBHOOK_URL https://<your-tunnel-host>/webhook/lendloop-request-notification
  ```

- **(b) Local Convex deployment only.** With `npx convex dev` running locally (anonymous deployment), `http://localhost:5678/webhook/lendloop-request-notification` works as-is; inside a containerised caller you would use `http://host.docker.internal:5678/...` instead of `localhost`.

The reverse direction (n8n → Convex) works with either setup because `CONVEX_SITE_URL` is the public `https://<deployment>.convex.site` (Cloud) or `http://127.0.0.1:3211` (local).

### 3.7 Import and activate the workflows

1. In n8n: **Workflows → Import from File** (or paste JSON) for each file in `n8n/workflows/`:
   - `request-notification.json` — **LendLoop · Request Notification**
   - `overdue-reminders.json` — **LendLoop · Overdue Reminders**
   - `error-handler.json` — **LendLoop · Error Handler**
2. Open **LendLoop · Request Notification** → **Settings → Error Workflow → LendLoop · Error Handler** → Save.
3. Open **LendLoop · Overdue Reminders** → **Settings → Error Workflow → LendLoop · Error Handler** → Save.
   (Exports intentionally omit instance-specific IDs, so this is a one-time manual selection.)
4. Activate both **Request Notification** and **Overdue Reminders** (toggle in the editor). The Error Handler does not need to be active.
5. Verify the webhook URL registered by n8n is `/webhook/lendloop-request-notification` (production URL) — this is what `N8N_REQUEST_WEBHOOK_URL` must point to.

### 3.8 Grant the first admin

The first admin is granted from the server side only (role lives in Convex, never in Clerk metadata):

```bash
# The user must have signed in once so their Convex user row exists.
npx convex run admin:grantAdmin '{"email":"you@example.com"}'
```

Sign in again / refresh: the **Admin** nav item appears.

---

## 4. Environment variables

| Name | Lives in | Purpose | Example |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next (`.env.local`) | Clerk publishable key used by `<ClerkProvider>` | `pk_test_...` |
| `CLERK_SECRET_KEY` | Next (`.env.local`) | Clerk secret key (server only) | `sk_test_...` |
| `NEXT_PUBLIC_CONVEX_URL` | Next (`.env.local`, written by `convex dev`) | Convex client URL (WebSocket) | `http://127.0.0.1:3210` |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | Next (`.env.local`, written by `convex dev`) | Convex HTTP actions base URL | `http://127.0.0.1:3211` |
| `CONVEX_DEPLOYMENT` | Next CLI (`.env.local`, written by `convex dev`) | Deployment selector for the Convex CLI | `anonymous:anonymous-lendloop` |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex deployment | Clerk Frontend API URL; validates `convex` JWT audience | `https://your-app.clerk.accounts.dev` |
| `CONVEX_TO_N8N_SECRET` | Convex deployment **and** n8n | Signs/verifies outbound webhooks (Convex → n8n) | 64 hex chars |
| `N8N_TO_CONVEX_SECRET` | Convex deployment **and** n8n | Signs/verifies n8n → Convex HTTP requests (different secret) | 64 hex chars |
| `N8N_REQUEST_WEBHOOK_URL` | Convex deployment | Public URL of the n8n request-notification webhook | `https://<tunnel>/webhook/lendloop-request-notification` |
| `N8N_ENCRYPTION_KEY` | n8n (`.env.n8n`) | Encrypts n8n credentials at rest | `openssl rand -hex 32` |
| `GENERIC_TIMEZONE` | n8n (`.env.n8n`) | Timezone for the 09:00 daily schedule | `Europe/Berlin` |
| `CONVEX_SITE_URL` | n8n (`.env.n8n`) | Base URL n8n calls for signed requests | `https://<deployment>.convex.site` |
| `DISCORD_WEBHOOK_URL` | n8n (`.env.n8n`, optional) | If set, notifications go to Discord; if blank, they are logged (masked) | `https://discord.com/api/webhooks/...` |
| `NODE_FUNCTION_ALLOW_BUILTIN` | docker-compose (fixed) | Allows `require("crypto")` in Code nodes | `crypto` |
| `N8N_BLOCK_ENV_ACCESS_IN_NODE` | docker-compose (fixed) | Allows Code nodes to read `$env.*` secrets | `false` |

`.env.n8n` is gitignored; `.env.n8n.example` and `.env.example` are committed templates with no real values.

---

## 5. Roles & access control

**All authorization is enforced inside Convex functions.** UI checks (hiding buttons, admin nav) are UX only. Roles are stored only in the `users` table in Convex; nothing reads a role from client input or Clerk public metadata.

| Action | `user` | `admin` | Enforced by |
| --- | --- | --- | --- |
| Browse tools / public list | ✅ (public list is unauthenticated) | ✅ | `tools.listPublic`, `tools.listBrowse` |
| Create / edit / remove **own** tool | ✅ | ✅ (own tools only) | `requireToolOwner` in `tools.ts` |
| Edit **others'** tools | ❌ | ❌ (admins may only remove) | `requireToolOwner` |
| Request to borrow (not own, not removed) | ✅ | ✅ | `loans.request` |
| Cancel own pending request | ✅ | ✅ | `loans.cancel` |
| Approve / decline requests on **own** tool | ✅ | ✅ (own tools only) | `loans.approve/decline` |
| Mark loan returned | lender only | lender only | `loans.markReturned` |
| Remove **any** listing (soft delete, records `removedBy`) | ❌ | ✅ | `admin.removeTool` |
| View all loans / all users | ❌ | ✅ | `admin.listLoans`, `admin.listUsers` |
| Toggle `trustedLender` | ❌ | ✅ | `admin.setTrustedLender` |
| View automation health | ❌ | ✅ | `admin.automationHealth` |
| Retry a failed delivery / dismiss a failed event | ❌ | ✅ | `admin.retryDelivery`, `admin.dismissEvent` |
| Grant admin | ❌ | server only | internal `admin.grantAdmin` (`npx convex run`) |

Auth helpers in `convex/lib/auth.ts`:

- `getCurrentUserOrNull(ctx)` — resolves the Clerk identity via `ctx.auth.getUserIdentity()` and loads the Convex user row (or `null`).
- `requireUser(ctx)` — same, but throws `ConvexError({ code: "UNAUTHENTICATED" })`.
- `requireAdmin(ctx)` — throws `ConvexError({ code: "FORBIDDEN" })` unless `role === "admin"`.
- `requireToolOwner(ctx, toolId)` — owner or `FORBIDDEN` (**admins do not bypass**; they may only remove listings).

**Why "mark returned" is lender-only:** the lender physically has the tool back, so they are the authoritative party. Letting borrowers self-declare returns would let them close loans while still holding the item; the lender can still mark returned at any time. Documented in [docs/DECISIONS.md](docs/DECISIONS.md) (D8).

Business rules validated in Convex (transactional, inside the same mutation):

- `endDate >= startDate`, `startDate >= today`, max 30 days inclusive (`INVALID_DATE_RANGE`, `START_DATE_IN_PAST`, `LOAN_TOO_LONG`, `INVALID_DATES`).
- Cannot borrow own tool (`CANNOT_BORROW_OWN_TOOL`); cannot request a removed tool (`TOOL_UNAVAILABLE`).
- Cannot request dates overlapping an approved loan (`DATES_UNAVAILABLE`); cannot create an overlapping duplicate pending request (`DUPLICATE_REQUEST`).
- Approving re-checks overlap inside the mutation (`OVERLAPPING_LOAN`) and auto-declines overlapping **pending** requests on the same tool.
- Availability is computed server-side: `"on_loan"` when an approved loan covers today (`startDate <= today <= endDate`), otherwise `"available"`.
- Removing a listing (owner or admin) declines its pending requests and notifies those borrowers; approved loans remain returnable.
- `tools.listPublic` is unauthenticated and returns only `{ _id, name, category }` for tools available today (not removed, not on loan).

Error codes (`ConvexError({ code })`) are mapped to friendly messages in `lib/errors.ts`.

---

## 6. n8n integration design

### 6.1 Transactional outbox

Every mutation that creates a loan or changes its status (`loans.request/approve/decline/cancel/markReturned`, plus auto-declines from approval and listing removal) does, **in the same transaction**:

1. insert a `webhookOutbox` row with a minimal payload (below), and
2. insert an `automationEvents` row (`kind: request_notification`, `status: queued`, `idempotencyKey: eventId`),
3. `ctx.scheduler.runAfter(0, internal.automation.deliverWebhook, { outboxId })`.

If the mutation rolls back, nothing is queued; if it commits, delivery is guaranteed to be attempted. Payload (nothing else):

```json
{
  "eventId": "<uuid>",
  "type": "loan.requested | loan.approved | loan.declined | loan.cancelled | loan.returned",
  "occurredAt": 1760000000000,
  "loan": { "id": "...", "status": "pending", "startDate": "2026-12-16", "endDate": "2026-12-18" },
  "tool": { "name": "Cordless Drill" },
  "recipient": { "firstName": "Alice", "email": "alice@example.com" }
}
```

Recipient = the party who must act/know: **lender** for `requested`/`cancelled`; **borrower** for `approved`/`declined`/`returned`.

### 6.2 Signing (both directions)

Same header scheme, **different secrets**:

| Direction | Secret | Signature input |
| --- | --- | --- |
| Convex → n8n | `CONVEX_TO_N8N_SECRET` | `timestamp + "." + rawBody` |
| n8n → Convex (POST) | `N8N_TO_CONVEX_SECRET` | `timestamp + "." + rawBody` |
| n8n → Convex (GET) | `N8N_TO_CONVEX_SECRET` | `timestamp + "." + pathAndQuery` |

Headers:

- `X-LendLoop-Timestamp: <unix seconds>`
- `X-LendLoop-Signature: sha256=<hex HMAC-SHA256(secret, signedContent)>`
- `X-LendLoop-Event-Id: <eventId>` (outbound; outbound body is the exact JSON string that was signed)

Implementation: `convex/lib/hmac.ts` uses Web Crypto `crypto.subtle.sign/verify` (HMAC-SHA256). Verification uses `crypto.subtle.verify`, which compares in constant time, and rejects timestamps more than 300 s from now. n8n Code nodes recompute the HMAC with `node:crypto` and compare with `crypto.timingSafeEqual`.

### 6.3 Replay protection & idempotency

- **Timestamp window (300 s) + HMAC** on every endpoint; missing/invalid/stale → `401 Unauthorized` with no detail.
- **n8n → request webhook:** dedupe on `eventId` using workflow static data (last 200 ids). A duplicate returns `200 { ok: true, duplicate: true }` without notifying again.
- **n8n → Convex reminder-status:** `idempotencyKey = "<loanId>:<YYYY-MM-DD>"`; the mutation looks up `automationEvents.by_key` and updates in place instead of inserting (`duplicate: true` on repeat). Never inserts a second row.
- **Overdue fetch:** excludes loans that already have a `overdue_reminder` event with status `sent` for today's key.
- **Workflow errors:** keyed by `workflow-error:<executionId>:<nodeName>` so a retried error report is deduplicated.

### 6.4 Retries & backoff

- **Convex → n8n:** `deliverWebhook` POSTs with a 10 s timeout (`AbortSignal.timeout`). On network error or non-2xx it increments `attempts`, stores `lastError`, reschedules with exponential backoff **30 s → 2 m → 10 m → 30 m → 2 h** (`convex/lib/automation.ts`). After the 5th failed attempt the outbox row becomes `failed`, the `request_notification` event becomes `failed`, and a `workflow_error` automation event is written so it appears in Admin → Automation health. Failures are never silent.
- **n8n:** Fetch overdue (3 tries / 5 s), Notify nodes (3 tries / 5 s), POST reminder-status (3 tries / 5 s). The reminder send node uses *continue on error output* so a failed reminder still writes back `status: "failed"` for that idempotency key.

### 6.5 Workflows

| Workflow | Trigger | Flow |
| --- | --- | --- |
| **LendLoop · Request Notification** | Webhook POST `/lendloop-request-notification` (raw body) | Verify HMAC + timestamp → invalid ⇒ 401 → dedupe eventId → duplicate ⇒ 200 → Switch on `type` → build message → Notify (Discord if `DISCORD_WEBHOOK_URL` set, else masked mock log) → 200 |
| **LendLoop · Overdue Reminders** | Schedule daily 09:00 (`GENERIC_TIMEZONE`) | Sign GET → fetch `/n8n/overdue-loans` → loop per loan → send reminder (Discord/mock, continue on error output) → sign + POST `/n8n/reminder-status` with `sent`/`failed` |
| **LendLoop · Error Handler** | Error Trigger (set as **Error Workflow** on both workflows) | Extract workflow/execution/node/message → sign + POST `/n8n/workflow-error` → Discord alert or log |

Secrets are referenced only as `{{$env.*}}` expressions; `npm run check:workflows` fails if any secret value or hardcoded external URL appears in `n8n/workflows/*.json` or `docker-compose.yml`.

### 6.6 How failures become visible

- Outbox rows (`pending`/`failed`, attempts, next attempt, last error) and failed automation events are shown in **Admin → Automation health** (`admin.automationHealth`). An admin can **Retry** a `failed` outbox row (resets attempts and reschedules delivery) or **Dismiss** a `failed` event once its cause is handled; both refuse any other status.
- Every loan row shows its latest automation activity (e.g. *"Reminder sent 2 days ago"*, *"Notification failed 5 minutes ago"*).
- n8n execution failures trigger the Error Handler, which writes a `workflow_error` event into Convex and (optionally) alerts Discord.
- Convex-side delivery failures write a `workflow_error` event after 5 attempts.

---

## 7. Security decisions

- **Authorization in Convex only.** Every query/mutation calls `requireUser`, `requireAdmin` or `requireToolOwner`; argument validators (`v.*`) exist on every function. UI gating is cosmetic.
- **Role never trusted from outside.** `users.role` defaults to `user` on upsert; only the internal `admin.grantAdmin` mutation changes it. No client function accepts a role.
- **Two distinct webhook secrets** (`CONVEX_TO_N8N_SECRET` ≠ `N8N_TO_CONVEX_SECRET`) so compromising one direction does not compromise the other.
- **Constant-time HMAC verification** with Web Crypto (`verify`), 300 s timestamp window, strict `sha256=<64 hex>` parsing.
- **Raw-body signing** for POST (the exact received bytes are verified; n8n sends the exact string it signed via HTTP Request `contentType: raw`).
- **Strict input validation at HTTP boundary**: zod `.strict()` rejects unknown fields; body capped at 8 KB (`413`); generic `400`/`401` responses with no internal detail.
- **Public projection**: `tools.listPublic` selects only `_id`, `name`, `category`; no owner, description or condition.
- **Data minimization** (see §8).
- **HTTP error details sanitized**: `convex/lib/sanitize.ts` strips email addresses and truncates before storing `detail`/`lastError`.
- **Secrets only from env**: `.env.example`, `.env.n8n.example` contain no values; `.env*` files are gitignored; `npm run check:workflows` scans workflow JSON.
- **Route protection**: `proxy.ts` (Next.js 16's renamed middleware) uses `clerkMiddleware` + `auth.protect()` for `/dashboard(.*)`; Convex remains the real gate.
- **Admin removal is soft** and records `removedBy` for accountability.
- **Least-privilege n8n config**: only `crypto` is allowed as a Node builtin; `DISCORD_WEBHOOK_URL` optional; no n8n credentials embedded in exports.

### Rotating secrets

`CONVEX_TO_N8N_SECRET` (Convex → n8n) and `N8N_TO_CONVEX_SECRET` (n8n → Convex) live in two places: the Convex deployment env and the gitignored `.env.n8n` (read by the n8n container). Rotate both at once with the bundled script:

```bash
node scripts/rotate-secrets.ts           # generates two new 32-byte hex secrets and applies them
node scripts/rotate-secrets.ts --verify  # compares SHA-256 hashes of .env.n8n vs Convex (hashes only)
```

What the script does:

1. Generates two new 32-byte hex secrets with `node:crypto` (`randomBytes(32).toString("hex")`).
2. Sets them on the Convex deployment with `npx convex env set` via `child_process` using an args array (never a shell string, output captured).
3. Updates only the two secret lines in `.env.n8n`; every other line is left untouched.
4. Prints `rotated ✅` plus the **first 8 hex chars of each SHA-256 hash** so you can confirm both sides match. It never prints, echoes, or logs the secret values.

Then recreate the n8n container so it loads the new env values, and re-run the end-to-end checks:

```bash
docker compose up -d --force-recreate
curl http://localhost:5678/healthz
npm run e2e:webhook
node scripts/e2e-convex-http.ts --loan-id <loanId>   # for example from `npx convex run dev:seedE2E`
```

Note: rotation is immediate — the old values stop working as soon as Convex accepts the new ones, so run both commands back-to-back (zero-downtime rotation with `X-LendLoop-Key-Id` keyrings is listed in §10). If a secret was ever exposed (chat, screenshot, logs), rotate it and treat the old value as compromised.

---

## 8. Data minimization

| Party | What they see | Why |
| --- | --- | --- |
| Anonymous visitor | `{ _id, name, category }` per active tool | Lets neighbors see the board without exposing owners, descriptions, or availability |
| Signed-in neighbor (browse) | Tool name, category, condition, description, owner **first name**, Trusted Lender badge, availability (`available`/`on_loan`), whether it's their own | Enough to decide whether to request; no last names/emails of other users |
| Borrower (My requests) | Own requests, tool name, lender first name, status, dates, latest automation activity | Their own data only |
| Lender (Incoming) | Requests for their tools, borrower first name, status, dates, latest automation activity | Needed to decide; no emails exposed |
| Admin | All loans (first names only), all users (name/email/role/trusted), tool list, automation health (no PII in events) | Moderation & operations |
| n8n (webhook payload) | `eventId`, `type`, `occurredAt`, loan `{id, status, startDate, endDate}`, tool `{name}`, recipient `{firstName, email}` | n8n has no DB access; it needs exactly the recipient address + message context. Nothing else is sent |
| n8n (overdue endpoint) | `loanId`, `toolName`, `borrowerFirstName`, `borrowerEmail`, `endDate`, `daysOverdue`, `idempotencyKey` | Exact fields needed to send and acknowledge a reminder |
| automationEvents | Short sanitized detail (emails redacted, ≤300 chars) | Visible to admins without leaking PII |

---

## 9. Testing

```bash
npm test                 # Vitest + convex-test (44 tests)
npm run typecheck        # tsc --noEmit
npm run lint             # eslint
npm run check:workflows  # secret/URL scan of n8n workflow JSON
```

Coverage (`tests/`):

- **AuthN/RBAC** (`rbac.test.ts`): unauthenticated cannot create a tool or request; cannot edit/delete another user's tool; cannot approve/decline on a tool they don't own; borrower cannot mark returned or cancel others' requests; admin can remove any listing (records `removedBy`), non-admin cannot; admin cannot edit others' tools; admin can toggle `trustedLender`; admin queries reject non-admins; `grantAdmin` only grants existing users.
- **Loans** (`loans.test.ts`): cannot borrow own tool; cannot request a removed tool; invalid ranges (`end < start`, past start, > 30 days, impossible date); overlapping approved dates rejected at request time; duplicate overlapping pending request rejected; approval overlap guard (`OVERLAPPING_LOAN`); auto-decline of overlapping pending requests on approval; cancel/approve state transitions; lender marks returned; removing a listing declines pending requests; `listPublic` returns exactly `_id`, `name`, `category` and hides tools on loan today; availability `available`/`on_loan`.
- **Automation** (`automation.test.ts`): request enqueues a minimal, lender-addressed payload with exact keys; each status change enqueues the right recipient; cancel notifies lender; auto-declined request notifies its borrower; `getOverdueLoans` returns minimal fields and excludes reminded loans; `upsertReminderStatus` is idempotent (same key twice → one record).
- **HMAC** (`hmac.test.ts`): valid passes; tampered body fails; stale timestamp (>300 s) fails; boundary (299 s) passes; wrong secret fails; malformed signatures fail without throwing.
- **HTTP** (`http.test.ts`): unsigned → 401; stale timestamp → 401; tampered POST body → 401; signed GET returns overdue loans; reminder-status returns `{ ok, duplicate }` and stores one row; unknown fields → 400; malformed loanId → 400; workflow-error stored sanitized (email redacted).

### Manual end-to-end check (curl with a valid signature)

With `npx convex dev` running locally and `N8N_TO_CONVEX_SECRET` / `CONVEX_SITE_URL` exported in your shell:

```bash
# Signed GET — prints a curl command, then executes it with --send
node scripts/sign.ts GET /n8n/overdue-loans --send

# Signed POST (avoid shell quoting issues on Windows by reading body from a file)
echo '{"workflowName":"manual","executionId":"exec-1","nodeName":"Webhook","message":"hello"}' > body.json
node scripts/sign.ts POST /n8n/workflow-error @body.json --send
```

(Or `npm run sign -- GET /n8n/overdue-loans --send`.) The script prints the exact `curl` command including `X-LendLoop-Timestamp` and `X-LendLoop-Signature` headers so you can paste it into any terminal. Unsigned or tampered requests return `401`.

---

## 10. Trade-offs & what I'd change for production

- **Real email provider** (Resend/Postmark) with templates instead of Discord/mock log; keep n8n as the orchestrator but use an Email node with credentials.
- **Secret rotation with key ids**: send `X-LendLoop-Key-Id`, support verifying against a keyring, rotate without downtime.
- **n8n queue mode + Postgres + Redis** for horizontal scaling and reliable execution persistence (currently SQLite volume).
- **Monitoring/alerts**: Sentry for Next.js/Convex errors, uptime checks, alerting on outbox `failed` counts.
- **Rate limiting** on HTTP endpoints and mutation abuse (per-user request throttles).
- **Clerk webhooks** to sync user deletion/updates (GDPR erasure, email changes) instead of on-login upsert only.
- **Audit log table** for admin actions (removal, trusted-lender changes) beyond `removedBy`.
- **Timezone-aware overdue calculation** per user/neighborhood locale (currently UTC calendar days).
- **Notification preferences / unsubscribe** per user.
- **CI pipeline** running typecheck + lint + tests + `check:workflows` on every PR; **staging** environment with separate Clerk/Convex/n8n.
- **Infrastructure as code** (Terraform) for Clerk, Convex, tunnel, and n8n deployment.
- **Webhook payload dedupe persistence** in n8n (currently static data, bounded to 200 ids) or moving dedupe fully into Convex.
- **Availability over time** (calendar view of approved ranges) rather than just "on loan today".

---

## Project structure

```
app/                      Next.js App Router pages (public + dashboard/*)
components/               UI components (ToolCard, ToolForm, RequestDialog, LoanRow, StatusBadge, ActivityLine, CategoryFilter, EmptyState, …)
convex/
  schema.ts               Tables + indexes
  auth.config.ts          Clerk JWT validation (issuer from env, applicationID "convex")
  convex.config.ts        Declares CLERK_JWT_ISSUER_DOMAIN env for type-safe access
  lib/auth.ts             requireUser / requireAdmin / requireToolOwner / getCurrentUserOrNull
  lib/validators.ts       Shared validators, enums, limits
  lib/hmac.ts             Web Crypto sign/verify (constant-time)
  lib/dates.ts            YYYY-MM-DD helpers, overlap, overdue
  lib/loans.ts            Validation, overlap lookup, availability
  lib/automation.ts       Outbox enqueue, backoff, idempotent event upsert
  lib/httpSchemas.ts      zod schemas for n8n endpoints
  lib/sanitize.ts         PII stripping + truncation
  users.ts tools.ts loans.ts admin.ts automation.ts http.ts
n8n/workflows/            request-notification.json, overdue-reminders.json, error-handler.json
scripts/                  sign.ts (manual signed requests), check-workflow-secrets.mjs
tests/                    Vitest + convex-test suites
docs/                     ARCHITECTURE.md, DECISIONS.md
docker-compose.yml        n8n (pinned image), port 5678, volume, env_file
.env.example .env.n8n.example
```
