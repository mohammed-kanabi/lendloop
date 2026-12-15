# LendLoop Decision Log

Each entry records a decision made where the spec was ambiguous or where a trade-off existed. Format: **Decision — rationale**.

## Platform & framework

**D1. Next.js 16 `proxy.ts` instead of `middleware.ts`.**
Next.js 16 renamed the middleware file convention to `proxy.ts`; `middleware.ts` is deprecated. The project uses `proxy.ts` with the current `clerkMiddleware` API.

**D2. Clerk v7 `<Show when="signed-in|signed-out">` instead of `<SignedIn>/<SignedOut>`.**
Clerk Core 3 (the version shipped with `@clerk/nextjs` 7) removed `SignedIn`, `SignedOut` and `Protect` — using them throws at render. The landing page uses `<Show>`.

**D3. No deprecated `createRouteMatcher`.**
`createRouteMatcher` is deprecated in Clerk 7. `proxy.ts` checks `req.nextUrl.pathname` for `/dashboard` and `/dashboard/*` and calls `auth.protect()`. Protection remains in middleware as required, without the deprecated helper.

**D4. Convex env typing via `convex/convex.config.ts` (`defineApp({ env })`).**
Current Convex docs recommend declaring `CLERK_JWT_ISSUER_DOMAIN` in `convex.config.ts` so `env.CLERK_JWT_ISSUER_DOMAIN` is typed and deploys fail early when unset. `auth.config.ts` uses `env.CLERK_JWT_ISSUER_DOMAIN` (not `process.env`).

**D5. Local anonymous Convex deployment is the default; Cloud is optional.**
`npx convex dev` without login provisions a local deployment (`http://127.0.0.1:3210` / `:3211`) and needs no Convex account. Convex Cloud works the same way after `npx convex login`, with the caveat that Cloud cannot call `localhost:5678` (documented tunnel options).

**D6. Roles live only in Convex `users.role`; first admin via internal mutation.**
`users.store` always assigns `role: "user"` on insert and never updates role from identity/input. The only way to become admin is `npx convex run admin:grantAdmin '{"email":"..."}'` (an `internalMutation`, not callable from clients). No function accepts a role argument.

**D7. Tests live in top-level `tests/`, not inside `convex/`.**
Convex deploys every file in `convex/` except `*.test.ts`; a shared `helpers.ts` in `convex/` caused `InvalidModules: import.meta unsupported` on push. Moving tests outside `convex/` keeps the bundler clean and still lets `convex-test` load all functions via `import.meta.glob("../convex/**/*.ts")`.

## Authorization & business rules

**D8. `markReturned` is lender-only.**
The lender (tool owner) physically receives the tool back, so they are the authoritative party to close the loan. Letting borrowers self-declare returns would allow closing a loan while still holding the tool. The lender may mark returned at any time after approval; borrowers cannot.

**D9. Admins may remove any listing but may never edit others' tools.**
`requireToolOwner` is not bypassed for admins. Admin removal is a separate function (`admin.removeTool`) that soft-deletes and records `removedBy`. Per spec, admins only moderate.

**D10. Soft delete for tools.**
Removal sets `removedAt` + `removedBy` (never hard-deletes), preserving loan history and referential integrity. Removed tools disappear from `listPublic`, `listBrowse`, `listMine`, and cannot be requested or approved; their pending requests are auto-declined (with `loan.declined` events) and approved loans remain returnable.

**D11. Auto-decline overlapping pending requests on approval.**
When the lender approves a request, any other pending request on the same tool whose dates overlap the approved range is declined in the same mutation. Each auto-declined borrower gets a `loan.declined` webhook event (recipient = borrower), matching the rule that every status change notifies the affected party.

**D12. Duplicate pending request from the same borrower is rejected (`DUPLICATE_REQUEST`).**
Not explicitly required, but prevents accidental double-submits and noisy duplicate notifications. A borrower may still have multiple non-overlapping pending requests on the same tool.

**D13. `startDate >= today` and max 30 days are inclusive.**
Dates are `YYYY-MM-DD` strings interpreted as UTC calendar days (`todayUtc()`). Loan length is `daysBetweenInclusive(start, end) = end - start + 1`, so a single-day loan is 1 day and 30 days is the maximum. `endDate >= startDate` is checked before the past/today check. Invalid calendar dates like `2026-02-30` are rejected (`INVALID_DATES`).

**D14. Availability is computed server-side from approved loans covering today.**
A tool is `"on_loan"` if any approved loan satisfies `startDate <= today <= endDate`; otherwise `"available"`. Browse computes this for all tools in one indexed query (`by_status_endDate` with `status = approved`, `endDate >= today`), then filters `startDate <= today` in memory. Per-tool queries (`getToolAvailability`) exist for single-tool checks.

**D15. Overlap checks are transactional inside the same mutation.**
`loans.approve` re-reads approved loans for the tool and checks overlap with the candidate range before patching. Because Convex mutations are serializable transactions, two concurrent approvals cannot both succeed. `loans.request` also checks approved overlap up front for immediate feedback (`DATES_UNAVAILABLE`).

## Public API / projections

**D16. `tools.listPublic` returns only `_id`, `name`, `category` for tools available today (not removed, not on loan).**
Projected explicitly in the handler (not by returning documents). No owner, description, condition, or availability. Used by the landing page without authentication.

**D17. Browse returns owner first name and Trusted Lender badge, never email/last name.**
`firstName()` extracts the first whitespace-separated token (fallback `"Neighbor"`). Emails are only exposed to the recipient in webhook payloads and to the overdue endpoint, and to admins in the user table.

## Automation: outbox, signing, HTTP, n8n

**D18. Transactional outbox plus direct schedule.**
Each loan mutation inserts a `webhookOutbox` row and an `automationEvents` (`queued`) row in the same transaction, then schedules `deliverWebhook` with `runAfter(0)`. The outbox row is the durable record (attempts, next attempt, last error); the scheduler is the trigger. If the mutation rolls back, nothing is scheduled.

**D19. Payload is exactly the whitelisted shape.**
`webhookOutbox.payload` is validated by `webhookPayloadValidator` in the schema: `{ eventId, type, occurredAt, loan: { id, status, startDate, endDate }, tool: { name }, recipient: { firstName, email } }`. `enqueueLoanEvent` constructs the object field by field. Recipient email is necessary because n8n has no database access; nothing else about the user is sent.

**D20. Recipient mapping.**
`requested` and `cancelled` → lender; `approved`, `declined`, `returned` → borrower. `loanStatusForEvent` derives the status field from the event type so the payload is always consistent with the transition.

**D21. Webhook delivery: 10 s timeout, 5 attempts, exponential backoff, non-silent failure.**
Timeouts use `AbortSignal.timeout(10_000)` when available. Backoff: 30 s, 2 min, 10 min, 30 min, 2 h (`WEBHOOK_BACKOFF_MS`). Each failed attempt updates `webhookOutbox` and keeps the `request_notification` event `queued` with attempt count and a sanitized detail. After the 5th failure, outbox → `failed`, event → `failed`, and a `workflow_error` automation event is inserted with key `webhook-error:<eventId>` so it appears in Admin → Automation health.

**D22. `automationEvents` idempotency keys.**
- Request notifications: key = outbox `eventId` (UUID, created at enqueue). Delivery updates this row (`sent`/`failed`).
- Overdue reminders: key = `<loanId>:<YYYY-MM-DD>` (one per loan per UTC day).
- Workflow errors from n8n: key = `workflow-error:<executionId>:<nodeName>`.
- Outbound delivery failures: key = `webhook-error:<eventId>`.
Upserts look up `by_key` first; existing keys are updated in place or no-op'd, never re-inserted.

**D23. `GET /n8n/overdue-loans` excludes loans with a *sent* reminder for today.**
"Already reminded today" is interpreted as an `overdue_reminder` event with today's key in status `sent`. A `failed` reminder is not treated as done, so the loan is still returned by the next fetch (allowing recovery rather than silently skipping a borrower). Chosen because the alternative (excluding failed too) would lose reminders permanently. `daysOverdue` is `max(0, today - endDate)` in UTC days.

**D24. `POST /n8n/reminder-status` updates existing events in place.**
The first call inserts (`duplicate: false`); repeated calls for the same key patch `status`, `detail` and increment `attempt` (`duplicate: true`). This lets a failed-then-retried reminder flip to `sent` while guaranteeing exactly one row per key. An unknown `loanId` returns `404`, an invalid id format returns `400`.

**D25. GET signature covers `timestamp + "." + pathAndQuery`; POST covers `timestamp + "." + rawBody`.**
Path-and-query for GET avoids signing an empty body and still protects the query string. `url.pathname + url.search` is used (exactly what the server receives).

**D26. Webhook signature scheme: `sha256=<hex HMAC-SHA256(secret, timestamp + "." + content)>`.**
Headers: `X-LendLoop-Timestamp` (unix seconds), `X-LendLoop-Signature`, and `X-LendLoop-Event-Id` (outbound). Verification uses Web Crypto `crypto.subtle.verify` (constant-time comparison), rejects timestamps more than 300 s from now, requires a 64-hex-digit signature, and returns `false` on any parse error. Both directions use the same scheme with different secrets (`CONVEX_TO_N8N_SECRET` vs `N8N_TO_CONVEX_SECRET`).

**D27. HTTP error responses deliberately carry no detail.**
Authentication failures return `401 Unauthorized` (plain text, no reason). Validation failures return `400 { "error": "<generic/field name>" }`; oversized bodies return `413`; unknown loans return `404`. Bodies are capped at 8 KB (header and actual byte length). JSON is parsed before zod `.strict()` schemas reject unknown fields.

**D28. n8n dedupe records `eventId` on receipt (`$getWorkflowStaticData('global')`, last 200).**
This gives at-most-once notification per `eventId`. If the Notify node fails after its 3 retries, the workflow execution errors → Error Handler records `workflow_error`; the webhook caller gets a non-2xx and Convex retries; the retry is recognised as a duplicate and answered `200` without sending twice. The trade-off (notification is not retried on a Convex retry) is acceptable because failures are visible in Admin and the error workflow alerts.

**D29. n8n Notify nodes: HTTP Request (Discord) or Code (mock log) selected by `$env.DISCORD_WEBHOOK_URL`.**
Avoids relying on `this.helpers.httpRequest` inside Code nodes and uses node-level Retry On Fail (3 tries, 5 s) for both paths. The mock log masks emails (`j***@e***.com`). The overdue reminder node uses *continue on error output* so it always writes `sent` or `failed` back to Convex.

**D30. Error workflow is selected in the n8n UI, not embedded in the JSON.**
Exports must not contain instance-specific IDs (error workflow IDs differ per instance). `n8n/workflows/*.json` therefore omit `settings.errorWorkflow`; README step 3.7 instructs selecting **LendLoop · Error Handler** in Settings for both workflows after import.

**D31. Environment file layout.**
- `.env.local` — Next.js runtime and Convex CLI (Clerk keys, Convex URLs). Gitignored.
- Convex deployment env — `CLERK_JWT_ISSUER_DOMAIN`, `CONVEX_TO_N8N_SECRET`, `N8N_TO_CONVEX_SECRET`, `N8N_REQUEST_WEBHOOK_URL`, set with `npx convex env set`. Not read from `.env.local`.
- `.env.n8n` — n8n container env via `env_file` in `docker-compose.yml` (`N8N_ENCRYPTION_KEY`, `GENERIC_TIMEZONE`, both secrets, `CONVEX_SITE_URL`, optional `DISCORD_WEBHOOK_URL`). Gitignored.
- `.env.example` and `.env.n8n.example` — committed templates containing names and comments only.
Compose keeps the non-secret, security-relevant flags explicit (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `N8N_SECURE_COOKIE=false`, diagnostics off).

**D32. Workflow secret scan is a repo script.**
`scripts/check-workflow-secrets.mjs` fails if `n8n/workflows/*.json` contains a Clerk key pattern, any external URL (`https?://` other than localhost), a Discord webhook URL, a secret-like assignment, or any value from local env files. Run with `npm run check:workflows`.

## UI & UX

**D33. Client-side zod validation mirrors server rules.**
`lib/schemas.ts` validates tool fields and loan date rules (valid date, end ≥ start, start ≥ today, ≤ 30 days) for instant feedback. Convex remains authoritative and maps each `ConvexError.code` to a friendly message (`lib/errors.ts`).

**D34. Category filter lives in the URL search param (`?category=`) via `router.replace` (scroll: false).**
Makes filtered views shareable/refreshable and keeps the filter state consistent with browser navigation. `Suspense` wraps `useSearchParams` per Next.js requirements.

**D35. Destructive/irreversible actions use a Radix confirmation dialog.**
Approve, decline, mark returned, cancel request, remove listing all confirm first with descriptive copy. Radix Dialog provides focus trapping, Escape-to-close, and labelled title/description. Errors inside dialogs are shown inline with mapped messages.

**D36. Automation activity line per loan.**
Each loan row queries its latest automation event (kind, status, createdAt) and renders e.g. "Reminder sent 2 days ago" with a relative-time helper (`lib/format.ts`) and absolute time in `title`.

**D37. Dev server and build configuration.**
`next.config.ts` uses Turbopack with the Tailwind 4 loader. `cacheComponents`/`partialPrefetching` defaults from the scaffold were removed to avoid conflicts with client-only Convex/Clerk `Show` rendering. ESLint ignores `convex/_generated/**` (checked-in generated code with its own pragmas).

**D38. No secrets in repository.**
`.gitignore` ignores `.env*` except `.env.example` and `.env.n8n.example`. During local setup, real Clerk/n8n secrets were placed only in gitignored `.env.local` and `.env.n8n`, and Convex deployment variables via `npx convex env set`. The Clerk secret key that was pasted into the chat should be rotated in the Clerk dashboard (`API keys → Rotate`) before any shared use.

## Known limitations

- **UTC day boundaries** for "today"/overdue — not per-user timezone (documented in README §10).
- **n8n static-data dedupe** is bounded (last 200 event IDs) and tied to the workflow instance.
- **No email deliverability guarantees** — the default Notify path is a mock log; Discord is optional.
- **n8n queue mode not enabled** — single instance with SQLite volume, fine for local/demo, not for production throughput.
- **`deliverWebhook` failed retries are only visible in Admin** (and via the Error Handler for n8n-side failures); no external alerting in this scope.
- **No rate limiting** on public queries or HTTP actions.
- **First admin bootstrap** requires CLI access (`npx convex run admin:grantAdmin ...`); acceptable for a self-hosted neighborhood board.
