# LendLoop Architecture

This document is the deeper companion to the README: how the pieces fit, which invariants hold where, and why.

## 1. System overview

```mermaid
flowchart TB
    subgraph Client["Browser"]
        Next["Next.js App Router<br/>app/page.tsx (public)<br/>app/dashboard/* (protected)"]
        ClerkUI["Clerk components<br/>SignIn, SignUp, SignInButton, Show, UserButton"]
        ConvHooks["convex/react hooks<br/>useQuery / useMutation / useConvexAuth"]
    end

    subgraph Auth["Identity"]
        Clerk["Clerk (hosted)<br/>session + JWT template 'convex'"]
    end

    subgraph Backend["Convex deployment"]
        Fn["Public functions<br/>users, tools, loans, admin"]
        Lib["convex/lib<br/>auth, validators, dates, loans, hmac, automation, sanitize, httpSchemas"]
        Tables[("users / tools / loans<br/>automationEvents / webhookOutbox")]
        Action["internalAction deliverWebhook"]
        Http["HTTP Actions<br/>/n8n/overdue-loans<br/>/n8n/reminder-status<br/>/n8n/workflow-error"]
        Sched["Scheduler"]
    end

    subgraph N8N["n8n (Docker Compose, pinned 2.50.12)"]
        WReq["Workflow 1<br/>LendLoop · Request Notification"]
        WOver["Workflow 2<br/>LendLoop · Overdue Reminders"]
        WErr["Workflow 3<br/>LendLoop · Error Handler"]
        Notify["Discord webhook OR<br/>masked mock log"]
    end

    Next --- ClerkUI
    Next --- ConvHooks
    ClerkUI --> Clerk
    Clerk -->|JWT| ConvHooks
    ConvHooks -->|WebSocket, JWT verified against CLERK_JWT_ISSUER_DOMAIN| Fn
    Fn --> Lib --> Tables
    Fn --> Sched --> Action
    Action -->|"POST + HMAC (CONVEX_TO_N8N_SECRET)"| WReq
    WOver -->|"GET + HMAC (N8N_TO_CONVEX_SECRET)"| Http
    WOver -->|"POST + HMAC (N8N_TO_CONVEX_SECRET)"| Http
    WErr -->|"POST + HMAC (N8N_TO_CONVEX_SECRET)"| Http
    Http --> Tables
    WReq --> Notify
    WOver --> Notify
    WErr --> Notify
    WReq -.->|Error Workflow| WErr
    WOver -.->|Error Workflow| WErr
```

### Authentication flow

1. The user signs in through Clerk on `/sign-in` or `/sign-up` (Clerk `<SignIn />` / `<SignUp />` in a branded layout). Signed-out visits to `/dashboard` are redirected there by `proxy.ts`.
2. `@clerk/nextjs` uses the JWT template named **`convex`** (`applicationID: "convex"`) to mint a token with `aud: "convex"`.
3. `ConvexProviderWithClerk` attaches that token to every Convex request.
4. Convex validates the token with `convex/auth.config.ts`: `domain: env.CLERK_JWT_ISSUER_DOMAIN`, `applicationID: "convex"`.
5. Every query/mutation resolves the caller with `ctx.auth.getUserIdentity()` → `users.by_token(tokenIdentifier)`.
6. `users.store` upserts the Clerk identity into `users` on dashboard load (`role: "user"`, `trustedLender: false`). Role changes happen only through internal `admin.grantAdmin`.

### Route protection

- `proxy.ts` (Next.js 16 renamed `middleware.ts` → `proxy.ts`) runs `clerkMiddleware` and calls `auth.protect()` for `/dashboard` and `/dashboard/*`.
- That is a UX/defence-in-depth layer. All data access is additionally authorized inside Convex.

## 2. Data model

```mermaid
erDiagram
    users ||--o{ tools : owns
    users ||--o{ loans : "lends (lenderId)"
    users ||--o{ loans : "borrows (borrowerId)"
    tools ||--o{ loans : "has"
    loans ||--o{ automationEvents : "activity"
    loans ||--o{ webhookOutbox : "delivery"

    users {
        string tokenIdentifier
        string clerkUserId
        string name
        string email
        string role "user | admin"
        boolean trustedLender
        number createdAt
    }
    tools {
        id ownerId
        string name
        string category
        string condition
        string description
        number removedAt "optional (soft delete)"
        id removedBy "optional"
        number createdAt
        number updatedAt
    }
    loans {
        id toolId
        id lenderId
        id borrowerId
        string startDate "YYYY-MM-DD"
        string endDate "YYYY-MM-DD"
        string status "pending|approved|declined|cancelled|returned"
        number decidedAt "optional"
        number returnedAt "optional"
        number createdAt
    }
    automationEvents {
        id loanId "optional"
        string kind "request_notification|overdue_reminder|workflow_error"
        string status "queued|sent|failed"
        string idempotencyKey
        string detail
        number attempt
        number createdAt
    }
    webhookOutbox {
        string eventId
        id loanId
        object payload
        string status "pending|delivered|failed"
        number attempts
        number nextAttemptAt
        string lastError "optional"
    }
```

### Indexes and the query patterns they serve

| Table | Index | Used by |
| --- | --- | --- |
| `users` | `by_token(tokenIdentifier)` | `lib/auth.ts` identity → user lookup (every authenticated call) |
| `users` | `by_email(email)` | `admin.grantAdmin`, admin user lookups |
| `tools` | `by_owner(ownerId)` | `tools.listMine` |
| `tools` | `by_category(category)` | `tools.listBrowse` with category filter |
| `loans` | `by_tool_status(toolId, status)` | overlap lookup, pending/approved lists per tool, decline-on-removal |
| `loans` | `by_borrower(borrowerId)` | `loans.listMine` |
| `loans` | `by_lender(lenderId)` | `loans.listIncoming` |
| `loans` | `by_status_endDate(status, endDate)` | `getOverdueLoans` (`endDate < today`), `getOnLoanToolIds` (`endDate >= today`) |
| `automationEvents` | `by_key(idempotencyKey)` | idempotent upsert, latest activity, reminder exclusion |
| `automationEvents` | `by_loan(loanId)` | latest activity per loan |
| `automationEvents` | `by_status_createdAt(status, createdAt)` | Admin `automationHealth` failed events |
| `webhookOutbox` | `by_eventId(eventId)` | event correlation |
| `webhookOutbox` | `by_status_nextAttemptAt(status, nextAttemptAt)` | Admin `automationHealth` pending/failed deliveries |
| `webhookOutbox` | `by_loan(loanId)` | per-loan diagnostics |

No hot-path query uses `.filter()` over a full table scan.

## 3. Invariants and where they are enforced

| Invariant | Where |
| --- | --- |
| Only authenticated users mutate data | `requireUser` in every mutation/query that needs it |
| Only admins see all loans/users, remove others' listings, toggle trusted lender | `requireAdmin` in `admin.ts`; internal-only `grantAdmin` |
| Admins cannot edit others' tools | `tools.update` → `requireToolOwner` (no admin bypass) |
| Loan dates valid, in the future, ≤ 30 days | `validateLoanDates` (`lib/loans.ts`) on request and approve |
| No self-borrowing, no removed tools | `loans.request` |
| No overlap with approved loans | `findOverlappingLoan` in `loans.request` and again in `loans.approve` (inside one mutation → transactional) |
| Overlapping pending requests are auto-declined on approval | `loans.approve` (patches each; enqueues `loan.declined` for each) |
| Availability is server-computed | `getOnLoanToolIds` / `getToolAvailability` (`lib/loans.ts`) |
| Public list exposes only `_id`, `name`, `category` | `tools.listPublic` projection |
| Every loan state change produces one outbox row atomically | `enqueueLoanEvent` called inside the same mutation |
| Outbox payload contains only whitelisted fields | `webhookPayloadValidator` in schema; `enqueueLoanEvent` builds the object explicitly |
| Delivery eventually succeeds or becomes a visible failure | `deliverWebhook` + `markOutboxAttemptFailed` (5 attempts, backoff, `workflow_error` event) |
| Webhook endpoints only accept valid, fresh HMAC signatures | `verifyHmacSignature` + `verifyRequest` in `http.ts` |
| HTTP bodies are strict and bounded | `zod.strict()` schemas, 8 KB cap, `413`/`400`/`401` handling |
| Automation events never duplicate | `by_key` lookup before insert; in-place update on repeat |
| Stored detail contains no emails | `sanitizeDetail` (`stripEmails`, collapse whitespace, truncate) |

## 4. Loan lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: loans.request (borrower)
    pending --> approved: loans.approve (lender) — overlap re-checked, overlapping pending auto-declined
    pending --> declined: loans.decline (lender) / auto-decline on approval / listing removed
    pending --> cancelled: loans.cancel (borrower)
    approved --> returned: loans.markReturned (lender)
    declined --> [*]
    cancelled --> [*]
    returned --> [*]
```

Every transition above inserts:
- `webhookOutbox` (status `pending`) with `{ eventId, type, occurredAt, loan, tool, recipient }`,
- `automationEvents` (`kind: request_notification`, `status: queued`, `idempotencyKey: eventId`),
- and schedules `internal.automation.deliverWebhook`.

Recipient mapping (`recipientIdForEvent`):

| Event | Recipient |
| --- | --- |
| `loan.requested` | lender |
| `loan.cancelled` | lender |
| `loan.approved` | borrower |
| `loan.declined` | borrower |
| `loan.returned` | borrower |

## 5. Automation pipeline

### 5.1 Outbound (Convex → n8n)

```mermaid
sequenceDiagram
    participant M as Mutation (transaction)
    participant O as webhookOutbox
    participant E as automationEvents
    participant A as deliverWebhook (action)
    participant N as n8n webhook

    M->>O: insert pending row (payload validated)
    M->>E: insert queued event (key = eventId)
    M->>A: scheduler.runAfter(0)
    A->>O: read row (skip if delivered/failed)
    A->>A: body = JSON.stringify(payload); ts = now
    A->>A: sign = HMAC-SHA256(CONVEX_TO_N8N_SECRET, ts + "." + body)
    A->>N: POST N8N_REQUEST_WEBHOOK_URL (10s timeout, headers)
    alt 2xx
        N-->>A: 200
        A->>O: status=delivered, attempts++
        A->>E: status=sent
    else error / non-2xx
        N-->>A: 4xx/5xx/timeout
        A->>O: attempts++, lastError, nextAttemptAt=now+backoff
        alt attempts < 5
            A->>A: scheduler.runAfter(backoff, deliverWebhook)
        else attempts = 5
            A->>O: status=failed
            A->>E: request_notification=failed
            A->>E: insert workflow_error event (key webhook-error:<eventId>)
        end
    end
```

Backoff schedule (`WEBHOOK_BACKOFF_MS`): 30 s, 2 min, 10 min, 30 min, 2 h. Max attempts: 5.

Failure visibility:
- `admin.automationHealth` returns failed automation events + pending/failed outbox rows for the Admin panel.
- Loan rows show the latest automation event (`getLatestActivity`).

### 5.2 Inbound (n8n → Convex)

| Endpoint | Method | Body | Response |
| --- | --- | --- | --- |
| `/n8n/overdue-loans` | GET | — (signed `timestamp.pathAndQuery`) | `[{ loanId, toolName, borrowerFirstName, borrowerEmail, endDate, daysOverdue, idempotencyKey }]` |
| `/n8n/reminder-status` | POST | `{ idempotencyKey, loanId, status: "sent"\|"failed", detail? }` | `{ ok: true, duplicate: boolean }` |
| `/n8n/workflow-error` | POST | `{ workflowName, executionId, nodeName, message }` | `{ ok: true, duplicate: boolean }` |

Common checks (in order):
1. Read body with an 8 KB cap (declared `content-length` + actual byte length) → `413`.
2. Verify `X-LendLoop-Timestamp` (within ±300 s) and `X-LendLoop-Signature` against `N8N_TO_CONVEX_SECRET`, over raw body (POST) or `pathAndQuery` (GET) → `401` with no detail.
3. Parse JSON → `400`.
4. `zod.strict()` validation (unknown fields rejected) → `400` with field name only.
5. Execute the internal mutation/query and return a minimal JSON response.

Idempotency:
- `reminder-status`: key = `idempotencyKey` (sent as `<loanId>:<YYYY-MM-DD>`); existing row → update status/detail/attempt, `duplicate: true`; new → insert, `duplicate: false`.
- `workflow-error`: key = `workflow-error:<executionId>:<nodeName>`; duplicate → `ok: true, duplicate: true`.
- `overdue-loans`: skips loans with a `sent` overdue_reminder event for today's key.

### 5.3 Workflows in n8n

1. **LendLoop · Request Notification** — Webhook (POST, raw body, respond via Respond to Webhook) → Code *Verify signature* (`require('crypto')`, HMAC over `timestamp + '.' + rawBody`, 300 s window, `timingSafeEqual`) → IF invalid → Respond 401 → else Code *Dedupe on eventId* (`$getWorkflowStaticData('global')`, last 200 ids) → IF duplicate → Respond 200 → else Switch on `payload.type` (5 cases) → Code *Build message* → IF `$env.DISCORD_WEBHOOK_URL` set → HTTP Request (Discord, retry 3 / 5 s) or Code *Notify (mock)* (logs message with masked email `j***@e***.com`, retry 3 / 5 s) → Respond 200.
2. **LendLoop · Overdue Reminders** — Schedule Trigger daily 09:00 → Code *Sign GET request* → HTTP Request GET `/n8n/overdue-loans` (retry 3) → Loop Over Items (batch size 1) → *Send reminder* (Discord or mock, retry 3 / 5 s, *continue on error output*) → Code *Sign reminder-status (sent|failed)* (signs raw JSON body) → HTTP Request POST `/n8n/reminder-status` (retry 3, raw body) → loop back.
3. **LendLoop · Error Handler** — Error Trigger → Code *Extract and sign error* → HTTP Request POST `/n8n/workflow-error` (retry 3, continue on regular output) → IF `DISCORD_WEBHOOK_URL` → HTTP Request *Alert (Discord)* or Code *Alert (log)*.

Secrets appear only as `{{$env.*}}` expressions. Instance-specific IDs (workflow IDs, credentials, error-workflow IDs) are not present in the exports; the Error Workflow is selected in the UI after import.

## 6. Networking

- **Convex Cloud → n8n:** Cloud cannot reach `localhost:5678`. Use `cloudflared tunnel --url http://localhost:5678` (or ngrok) and set `N8N_REQUEST_WEBHOOK_URL` to `https://<tunnel-host>/webhook/lendloop-request-notification`.
- **Local Convex (`npx convex dev` anonymous) → n8n:** `http://localhost:5678/...` works directly; from inside a container use `http://host.docker.internal:5678/...`.
- **n8n → Convex:** `CONVEX_SITE_URL` = `https://<deployment>.convex.site` (Cloud) or `http://127.0.0.1:3211` (local).

## 7. UI structure

| Route | Purpose | Data |
| --- | --- | --- |
| `/` | Public landing: LendLoop, tagline, read-only tools (name + category), Clerk sign-in or "Go to dashboard" | `tools.listPublic` |
| `/sign-in`, `/sign-up` | Clerk `<SignIn />` / `<SignUp />` themed to the brand; after auth they go to `/dashboard` | none |
| `/dashboard` | Browse all tools, availability badge, owner first name + Trusted Lender badge, category filter via URL `?category=`, Request dialog with date range | `tools.listBrowse` |
| `/dashboard/listings` | Create/edit/remove own tools with zod validation; per-tool status, pending count, active loan window | `tools.listMine`, `tools.create/update/remove` |
| `/dashboard/requests` | Own requests, status badges, cancel pending (confirm dialog), latest automation activity | `loans.listMine`, `loans.cancel` |
| `/dashboard/incoming` | Requests on own tools: approve / decline / mark returned (confirm dialogs) | `loans.listIncoming`, `loans.approve/decline/markReturned` |
| `/dashboard/admin` | Automation health (failed events, outbox), listings removal, all loans table, users + Trusted Lender toggle | `admin.automationHealth/listTools/listLoans/listUsers`, `admin.removeTool/setTrustedLender` |

UX details: loading skeletons per view, empty states with actions, toast success/error (`sonner`), `ConvexError` codes mapped to friendly messages (`lib/errors.ts`), Radix dialog (focus trap, Escape, labelled), `aria-*` labels, responsive grids, accessible status badges. The dashboard layout upserts the user via `users.store` and shows loading/error states; the Admin nav item appears only for `role === "admin"` (UX only — Convex enforces).

## 8. Testing architecture

- `vitest.config.mts` uses `environment: "edge-runtime"` (Web Crypto available) and includes `tests/**/*.test.ts`.
- `tests/helpers.ts` wires `convexTest(schema, import.meta.glob("../convex/**/*.ts"))`, `signIn(t, person)` (creates identity + calls `users.store`), `expectConvexErrorCode`, `seedTool`, `userIdFor`.
- Tests live outside `convex/` because the Convex bundler deploys every file in `convex/` except `*.test.ts`; helper files there break `convex dev`.
- HTTP tests call `t.fetch(path, init)` against the real `httpRouter` in `convex/http.ts`, signing requests with the same HMAC helpers used in production.
- `npm run check:workflows` scans `n8n/workflows/*.json` for key patterns, URLs, and any local secret values.
