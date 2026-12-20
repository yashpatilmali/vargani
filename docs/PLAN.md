# Vargani: architecture and build plan

Status: approved on 29/11/2026 with the default answers in section 9. Source spec: [SPEC.md](SPEC.md).
The answers and later changes are recorded in section 13.

---

## 1. Key decisions

- **Money never touches the platform.** Donations go from the donor through Razorpay to the mandal's own account (Mode A, the default). Mode B (Route split settlement) is built behind the `payments.splitSettlement` flag, which stays OFF.
- **The ledger is append-only.** A confirmed donation is never edited or deleted. Corrections are a void with a reason plus a new entry. Receipt numbers come from a per-campaign counter that is incremented in the same transaction that confirms the donation and updates the campaign stats, so there are no gaps.
- **Webhooks are the source of truth.** The raw body is verified, stored and acknowledged within Razorpay's 5-second limit, then processed by a worker. The webhook event ID and the gateway payment key are unique, so repeats do nothing. Events can arrive out of order, so a donation's state only moves forward.
- **Three layers of tenant isolation:** membership middleware on every mandal route, repositories that always add `mandalId`, and a Mongoose plugin that throws on any tenant query without it.
- **Realtime events and messages fire after commit.** A sweeper re-sends anything a crash interrupted between commit and enqueue.
- **Donor pages stay small.** They are a separate lazy chunk with no dashboard code, no Socket.IO and self-hosted fonts. The PWA service worker is scoped to `/app/`, so donors never download the dashboard.
- **Everything runs locally without accounts.** Fake or console providers stand in for Razorpay, OTP SMS, WhatsApp, SMS and email until real keys are added.

### 1.1 Suggested stack change

- **SeaweedFS instead of MinIO for local S3.** MinIO stopped publishing Docker images in October 2025, and its open-source repository is no longer maintained. SeaweedFS is Apache-2.0, maintained, and runs as one container. The code talks only to the S3 API through the AWS SDK v3, so production can use any S3-compatible service. Garage is the fallback if SeaweedFS causes trouble. Pinning the last published MinIO image would also work for local-only use.

### 1.2 Choices within the given stack

- Node.js 24 LTS (installed on the dev PC; supported until April 2028), Express 5, Mongoose (latest major), React 19 + Vite, Tailwind CSS v4, Zod v4, BullMQ, Socket.IO 4.
- Playwright for both PDF rendering and E2E tests, so there is a single Chromium dependency.
- `@node-rs/argon2` for argon2id password hashing. It ships prebuilt binaries, so no compiler is needed on Windows.
- Mailpit container as a local email inbox. A free `cloudflared` quick tunnel delivers Razorpay test webhooks to localhost.
- On Windows, api/web/admin run natively with `pnpm dev` for fast reload, and Docker runs the infrastructure. A Compose profile still runs everything in containers.

---

## 2. Architecture

### 2.1 Components

```
 Donor browser ──► web  /m/:slug  /r/:publicId ──┐
 Member browser ─► web  /app (PWA) ──────────────┤
 Android app (Phase 6) ──────────────────────────┼──► api: Express 5 REST + webhooks + Socket.IO
 Staff browser ──► admin (own subdomain) ────────┘          │            ▲ signed webhooks
                                                            │            │
                        MongoDB replica set ◄───────────────┤      Razorpay (mandal's own account)
                        Redis: queues, OTP, rate limits, ◄──┤            ▲
                               socket adapter, cache        │            │ API calls
                                                            ▼            │
                                          worker: BullMQ jobs ───────────┘
                                          ├─ payment events, reconciliation, plan expiry, sweepers
                                          ├─ notifications ──► WhatsApp / SMS / email / push
                                          └─ PDFs and files ─► S3-compatible storage (private bucket)
```

### 2.2 Processes and deployment shape

- `api` process: the Express app (REST and webhooks) plus Socket.IO with the Redis adapter. It is stateless, so it can scale out.
- `worker` process: BullMQ workers and schedules from the same codebase. It emits Socket.IO events through `@socket.io/redis-emitter`.
- In development one process runs both (`WORKERS_IN_PROCESS=true`).
- Production (detailed in Phase 7): API and worker containers in an India region, MongoDB Atlas in Mumbai, Redis next to the API, S3-compatible storage in India, and static web and admin builds behind a CDN. Domains: `<domain>` (web), `admin.<domain>`, `api.<domain>`.

### 2.3 Flows

**A. Donation page (`/m/:slug`)**

1. The page loads `GET /public/mandals/:slug` (cached 15 s): logo, names, festival, progress, amount chips and whether collection is open.
2. The donor fills the form and ticks consent. Turnstile runs invisibly. `POST /public/mandals/:slug/donations` creates or updates the donor record, creates a PENDING donation that expires in 2 hours, and creates a Razorpay order on the mandal's account (`receipt` = donation id, `notes` = donationId, mandalId, campaignId).
3. Razorpay Checkout loads only at this point: UPI intent on mobile, plus cards and netbanking.
4. On success the browser posts the checkout response to `POST /public/donations/:id/verify`. The API checks the signature (`order_id|payment_id`, HMAC-SHA256 with the key secret), then fetches the payment from Razorpay and confirms only if Razorpay says it is captured. The browser alone is never trusted.
5. The thank-you page polls `GET /public/donations/:id/status` and shows the receipt as soon as the donation is SUCCESS.
6. The webhook (`payment.captured` or `order.paid`) confirms the same donation if step 4 did not. Whichever arrives second is a no-op.
7. The browser keeps the pending donation id in localStorage. If a cheap phone kills the tab during the switch to the UPI app, reopening the page shows the result.
8. `payment.failed` keeps the donation PENDING with the error, so the donor can retry. A sweeper later marks it EXPIRED. A late success still confirms and is flagged `LATE_PAYMENT`.

**B. Collector dynamic QR**

1. The collector enters donor details and amount. `POST /mandals/:mandalId/collect/qr` creates a PENDING donation and a Razorpay QR: `type: upi_qr`, `usage: single_use`, `fixed_amount: true`, `payment_amount`, `close_by` about 15 minutes ahead (configurable; Razorpay allows 2 minutes to 2 hours), `notes.donationId`.
2. We draw the QR ourselves from the raw UPI string and show a countdown.
3. `qr_code.credited` (or `payment.captured`) confirms the donation. After commit the server emits `qr:paid` to the collector, whose screen turns green: "₹501 received ✓". The receipt message is queued.
4. Fallback for bad networks: the screen polls every 4 s. If the QR is still pending after 20 s, the API asks Razorpay for that QR's payments (at most once per 10 s per QR) and confirms through the same code path.
5. Razorpay does not send `qr_code.closed` when a QR auto-expires, so our sweeper marks the QR and donation EXPIRED. A late payment still confirms.

**C. Payment link on WhatsApp**

1. `POST /mandals/:mandalId/collect/payment-links` creates a PENDING donation and a Razorpay Payment Link: `reference_id` = donation id, `expire_by` 24 h by default, Razorpay's own SMS and email off, `callback_url` = our thank-you page.
2. The link goes out through our approved WhatsApp template (Phase 4), or through a free "Share on WhatsApp" button that opens the collector's own WhatsApp.
3. `payment_link.paid` confirms. `payment_link.expired` or `payment_link.cancelled` marks it EXPIRED.

**D. Counter QR**

1. The Owner or Treasurer creates it with `usage: multiple_use` and `fixed_amount: false`. Multi-use QRs accept no `close_by` and do not expire.
2. Each `qr_code.credited` creates and confirms a new donation in one transaction, with the payer's VPA and RRN and the flag `DONOR_PENDING`. The live feed shows "₹101 from abc@okaxis · add donor".
3. A member adds name and mobile once, and the action is audited. That completes the receipt snapshot and queues the receipt message.

**E. Cash or cheque**

1. `POST /mandals/:mandalId/donations/cash` carries a client-generated `clientRef`, so retries never create duplicates.
2. One transaction inserts the SUCCESS donation, takes the receipt number and updates stats, including cash pending for that collector.
3. The receipt says "cash, received by {collector}" and is sent like any other receipt.
4. Handover: the Treasurer selects a collector's pending entries. One transaction marks them HANDED_OVER, lowers cash pending, and writes a handover record and an audit entry.

**F. Webhook pipeline**

```
POST /api/v1/webhooks/razorpay/m/:pathKey       (express.raw is mounted before express.json)
  1. find the gateway account by pathKey; unknown key -> 404
  2. verify X-Razorpay-Signature = HMAC-SHA256(raw body, webhook secret), timing-safe.
     The previous secret stays valid for 24 h after a rotation, because Razorpay
     retries older events with the old secret.
  3. insert into webhook_events with eventId = x-razorpay-event-id; duplicate key -> reply 200
  4. enqueue a payment-events job and reply 200 (well inside the 5 s limit)
worker:
  5. route by event name
  6. find the donation: notes.donationId, then order_id, then payment link id, then QR id.
     A captured payment with no order is matched through Razorpay's
     "fetch QR codes for a payment" API. Otherwise the event is UNMATCHED for reconciliation.
  7. call the idempotent service; mark the event PROCESSED, IGNORED, UNMATCHED or FAILED
     (BullMQ retries with backoff)
```

Handled events: `payment.captured`, `payment.failed`, `order.paid`, `qr_code.credited`, `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled`, `refund.created`, `refund.processed`, `refund.failed`. Later: `settlement.processed`, `transfer.processed` (Mode B), `account.app.authorization_revoked` (OAuth).

Donation states: `PENDING -> SUCCESS`, `FAILED or EXPIRED -> SUCCESS` (late payment), `SUCCESS -> VOIDED or REFUNDED`. Nothing moves back to PENDING or FAILED.

A second captured payment on the same order becomes its own donation with its own receipt and the flag `POSSIBLE_DUPLICATE`, so the Treasurer can refund it or keep it.

**G. The confirm transaction**

```ts
await runInTransaction(async (tx) => {
  const d = await donations.findConfirmable(ctx, donationId); // PENDING, FAILED or EXPIRED
  const { seq } = await Counter.findOneAndUpdate(
    { mandalId, campaignId, name: 'RECEIPT' },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  );
  await donations.markSuccess(ctx, d, { seq, number: `${prefix}-${pad6(seq)}`, publicId, payment });
  await CampaignStats.updateOne({ mandalId, campaignId }, { $inc: statsDelta(d) }, { upsert: true });
  tx.afterCommit(() => {
    emitDonationConfirmed(d);
    enqueueReceiptNotification(d);
  });
});
```

- Mongoose's `connection.transaction()` retries transient write conflicts. Its async-local-storage option passes the session to every query inside the callback, so no call can forget it.
- A sweeper re-queues any donation whose `notify.state` is still PENDING after 2 minutes.
- Test: 100 parallel confirmations must produce receipts 1 to 100 with no gap and no duplicate.

**H. Void and refund**

- Void (Owner or Treasurer, reason required): status VOIDED, stats reduced, cash pending adjusted if the cash is still with the collector, audit entry. An optional replacement entry gets a new receipt number and takes over the gateway payment key. A voided receipt stays visible with a VOID mark, so the numbering keeps no gaps.
- Refund (Treasurer only, reason required): Razorpay refund API, then `refund.*` webhooks set REFUNDED (full) or record a partial refund, adjust stats and write an audit entry. Refunds made directly in the Razorpay dashboard arrive by webhook too and are flagged `REFUNDED_OUTSIDE_APP`.

### 2.4 Tenant isolation

- `mandalId` is `mandals._id`. Every tenant document carries it.
- Layer 1: `requireMembership(roles)` loads the membership for the user and `:mandalId`, checks the role and whether the mandal is read-only, and sets `req.tenant`.
- Layer 2: repositories take a `TenantContext` and add `mandalId` to every filter and every insert. Route handlers never import models; a lint rule enforces this.
- Layer 3: the `tenantScoped` Mongoose plugin throws `TenantScopeError` when a find, count, update, delete or aggregate has no `mandalId` (an aggregate's first stage must `$match` on it). The few platform jobs that must read across mandals pass an explicit `{ tenantBypass: '<reason>' }` option, which is easy to grep and review.
- `sanitizeFilter` is on globally. Repositories wrap their own query operators with `mongoose.trusted()`.
- Donor records are per mandal. The same mobile number in two mandals is two unrelated records.
- Tests: unit tests for the plugin, plus a generated test that calls every tenant route as a member of another mandal and expects 403 or 404.

### 2.5 Authentication

- **Members:** mobile number + OTP. The 6-digit code is stored hashed in Redis for 5 minutes, with at most 5 tries, a 30-second resend cooldown, rate limits per mobile and per IP, and Turnstile on the request form. Development uses the console provider and a fixed OTP for seeded users. The API refuses to start in production with the fixed OTP enabled.
- **Tokens:** a 15-minute access JWT sent as a Bearer header and kept in memory. A 30-day refresh token, rotated on every use and stored hashed in `sessions`. Reusing an old refresh token revokes the whole session family. Refresh cookies are httpOnly, Secure, SameSite=Lax, host-only on the API domain, and path-scoped. The Android app sends the refresh token in a header and keeps it in SecureStore.
- **Staff:** email + password (argon2id), then a TOTP code (otplib, replay-protected). TOTP enrollment by QR on first login, 8 backup codes, lockout after 5 failures, 12-hour sessions. Member, staff and support-view tokens use different signing secrets.
- **Support "view as mandal":** a Super Admin or Support user starts a session with a reason (30 minutes by default, 60 at most). The token works only on GET routes of that one mandal, cannot export, and every request is audited. The Owner sees each session in Settings and a banner on their next visit.

### 2.6 Realtime

- Socket.IO with the Redis adapter. The JWT is checked during the handshake.
- The server, not the client, decides rooms: `mandal:{id}:full` for Owner and Treasurer, `mandal:{id}:masked` for everyone else, and `user:{id}`.
- Events: `donation:confirmed` (feed item and stats), `donation:updated`, `stats:updated`, `qr:paid`, `cash:handover`, `mandal:status`, `announcement:new`. Phone numbers are masked before anything is emitted to the masked room.
- Clients refetch after reconnecting. `stats.version` tells them whether they missed anything. Changing or removing a member's role disconnects that member's sockets.

### 2.7 Queues and schedules (BullMQ)

| Queue | Jobs | Retries |
|---|---|---|
| `payment-events` | process stored webhook events | 10, exponential backoff |
| `notifications` | donor receipts (WhatsApp, SMS fallback, email), member push, mandal notices | 5, exponential from 30 s |
| `reconciliation` | one job per mandal per day | 3 |
| `plan-expiry` | expire plans; reminders 7 days and 1 day before | 3 |
| `maintenance` | expire stale pending donations and QRs, re-queue stuck notifications, daily member summary | none |

Schedules in IST: plan expiry 00:10, plan reminders 10:00, reconciliation 03:00, daily member summary 21:00, sweepers every 2 minutes. Redis runs with `maxmemory-policy noeviction`, which BullMQ requires.

### 2.8 Payment provider

```ts
interface PaymentProvider {
  createOrder(acct, input: { amountPaise; receipt; notes; transfers? }): Promise<GatewayOrder>;
  verifyCheckoutSignature(acct, input: { orderId; paymentId; signature }): boolean;
  fetchPayment(acct, paymentId): Promise<GatewayPayment>;
  createUpiQr(acct, input: { usage; amountPaise?; closeBy?; name; description; notes }): Promise<GatewayQr>;
  closeQr(acct, qrId): Promise<void>;
  listQrPayments(acct, qrId, range?): Promise<GatewayPayment[]>;
  findQrByPayment(acct, paymentId): Promise<GatewayQr | null>;
  createPaymentLink(acct, input): Promise<GatewayPaymentLink>;
  cancelPaymentLink(acct, linkId): Promise<void>;
  refund(acct, paymentId, input: { amountPaise?; notes }): Promise<GatewayRefund>;
  listPayments(acct, range): AsyncIterable<GatewayPayment>;
  settlementRecon(acct, day): AsyncIterable<SettlementItem>;
  verifyWebhook(rawBody: Buffer, signature: string, secrets: string[]): boolean;
  parseWebhook(rawBody: Buffer): NormalizedEvent;
  createLinkedAccount?(platformAcct, mandal): Promise<string>; // Mode B only
}
```

- Implementations: `RazorpayProvider`, and `FakeProvider` for development and E2E tests. The fake has a checkout page with success and failure buttons, a QR with "simulate payment", and it sends signed fake webhooks to our own endpoint.
- `acct` is resolved per mandal. Mode A uses the mandal's own keys or OAuth token. Mode B uses the platform keys and adds `transfers` to the order.
- Gateway connection screen for the Owner: paste the key id and secret (encrypted with AES-256-GCM), copy our webhook URL and generated secret into the Razorpay dashboard, tick the listed events, press Verify. Verify checks the keys and whether QR Codes are enabled on the account. A ₹1 test donation confirms the webhook end to end.

### 2.9 Notifications

- `NotificationProvider` interface with these implementations: console, Meta WhatsApp Cloud API, SMS (MSG91 first, with DLT template ids), email over SMTP (Mailpit locally), Web Push with VAPID keys, and Expo push (Phase 6).
- Donor receipt job: choose the template by the campaign's festival and the donor's language. Send WhatsApp first. On an immediate error, or when Meta's status webhook reports a failure, send a short Unicode SMS. Also send email if the donor gave one. Every attempt goes to `notification_logs`. The receipt page never depends on these messages.
- Default templates are seeded exactly as written in the spec. The WhatsApp URL button is `https://<domain>/r/{{1}}`.
- Member push follows each member's choice: every donation, above ₹X, daily summary, or off.
- Mandal notices (approval, rejection, info request, plan reminders) go out in the mandal's default language.

### 2.10 Files, PDFs, exports, posters

- One private bucket with keys `mandals/{mandalId}/logo/{hash}.webp`, `mandals/{mandalId}/docs/{docId}.{ext}`, `receipts/{mandalId}/{publicId}.{lang}.pdf` and `invoices/{fy}/{number}.pdf`.
- Uploads go through the API with size and file-signature checks. Logos are resized to 512 px WebP. Documents open through 5-minute signed URLs. Logos are served by the API with immutable cache headers, so no bucket is ever public.
- PDFs are rendered by Playwright Chromium: one shared browser, at most 2 renders at once, fonts embedded from local files, and `<html lang>` set so Chromium uses Marathi or Hindi glyph forms. Receipts are A5, posters A4 or A5, invoices A4, and donor lists A4 landscape. Receipt PDFs are cached per language.
- Posters draw their QR codes with the `qrcode` library. The link QR encodes `https://<domain>/m/{slug}`. The counter QR uses the raw UPI string, taken from Razorpay's `image_content` when their `qr_image_content` feature is on, otherwise decoded once from their QR image. No third-party logos appear.
- Excel uses the exceljs streaming writer, Indian number format and translated headers. Every export writes an audit entry.

### 2.11 Languages, formats, performance

- Translations live in `packages/shared/src/i18n/{mr,hi,en}/{common,donor,app,admin,receipt,notify,errors}.json`. Each app loads only the namespaces it needs, for one language. The API uses the same files for receipts, PDFs and messages. API errors are codes that the clients translate.
- Donor page language: the saved choice, else the browser language if it is mr, hi or en, else the mandal default (Marathi). Members: profile language, else saved choice, else browser. A language switcher sits in every header.
- Money is integer paise everywhere. Display uses Intl `en-IN` with Latin digits in all three languages (₹1,25,001). Dates are DD/MM/YYYY in IST.
- Amount in words uses lookup tables for 0 to 99 in Marathi and Hindi, and the Indian scale (hundred, thousand, lakh, crore). Marathi uses शंभर for exactly 100 and एकशे for 101 to 199. Test cases include:
  - 501: "पाचशे एक रुपये फक्त" / "पाँच सौ एक रुपये मात्र" / "Rupees Five Hundred One Only"
  - 2101: "दोन हजार एकशे एक रुपये फक्त" / "दो हज़ार एक सौ एक रुपये मात्र" / "Rupees Two Thousand One Hundred One Only"
  - 1,25,001: "एक लाख पंचवीस हजार एक रुपये फक्त" / "एक लाख पच्चीस हज़ार एक रुपये मात्र" / "Rupees One Lakh Twenty Five Thousand One Only"
- Font: Noto Sans Devanagari, self-hosted and split by unicode-range, so English-only pages never download it. A test page and Playwright screenshots check श्री, क्ष, ज्ञ, द्ध and the eyelash ra (र्‍य), on screen and in PDFs.
- Donor page budget: at most 100 KB gzipped JS and CSS on first load, and LCP under 2.5 s on a throttled low-end Android profile. A bundle-size test enforces it. The Checkout and Turnstile scripts load only when needed.

### 2.12 Security baseline

- helmet; CORS allowlist from env; 100 KB JSON body limit; zod validation on params, query and body.
- `sanitizeFilter`; Redis-backed rate limits per IP and per mobile; Turnstile on the donation form and on OTP requests.
- Secrets encrypted at rest with a versioned key. No card data stored, only method, VPA and RRN.
- HTTPS and HSTS in production. pino logs with mobiles, tokens and secrets redacted.
- Append-only audit log, dependency audit, Sentry in Phase 7.

---

## 3. Folder structure

```
vargani/
├─ apps/
│  ├─ api/
│  │  ├─ src/
│  │  │  ├─ server.ts            # HTTP + Socket.IO entry
│  │  │  ├─ worker.ts            # BullMQ workers and schedules entry
│  │  │  ├─ app.ts               # Express app and middleware order
│  │  │  ├─ config/              # env parsing with zod, constants
│  │  │  ├─ db/                  # connection, transaction helper, tenant plugin
│  │  │  ├─ models/              # one Mongoose schema per collection
│  │  │  ├─ repositories/        # tenant-scoped data access, the only place models are queried
│  │  │  ├─ modules/             # feature folders: routes + service + tests
│  │  │  │  ├─ auth/ staff-auth/ me/ applications/ mandals/ members/ campaigns/
│  │  │  │  ├─ donations/ collect/ cash/ donors/ receipts/ webhooks/ payments/
│  │  │  │  └─ notifications/ exports/ posters/ billing/ reconciliation/ privacy/ audit/ admin/
│  │  │  ├─ providers/           # swappable integrations behind interfaces
│  │  │  │  ├─ payments/         # razorpay, fake
│  │  │  │  ├─ otp/              # console, msg91
│  │  │  │  ├─ notify/           # console, whatsapp-meta, sms-msg91, email-smtp, webpush, expo
│  │  │  │  └─ storage/ pdf/ captcha/
│  │  │  ├─ queues/              # queue definitions, processors, schedules
│  │  │  ├─ realtime/            # Socket.IO server, auth, rooms, emitter
│  │  │  ├─ middleware/          # auth, membership, roles, validate, rate limit, errors
│  │  │  ├─ templates/           # HTML for receipt, poster, invoice and export PDFs
│  │  │  ├─ lib/                 # crypto, logger, ids, IST dates, masking
│  │  │  └─ seed/                # demo data script
│  │  ├─ assets/fonts/
│  │  └─ test/                   # Vitest + Supertest, replica-set memory server
│  ├─ web/
│  │  ├─ src/
│  │  │  ├─ main.tsx             # tiny shell: router with lazy routes only
│  │  │  ├─ donor/               # /m/:slug, thank-you, /r/:publicId, wall, privacy, terms
│  │  │  ├─ app/                 # /app/* dashboard and apply flow (lazy chunk, PWA)
│  │  │  ├─ components/ui/       # shadcn/ui, used by the dashboard only
│  │  │  ├─ lib/                 # api client, i18n init, formatters, socket client
│  │  │  └─ pwa/                 # service worker registration, scope /app/
│  │  └─ e2e/                    # Playwright tests
│  ├─ admin/
│  │  └─ src/                    # pages/, components/ui/, lib/
│  └─ mobile/                    # Expo app (Phase 6)
├─ packages/
│  └─ shared/
│     └─ src/
│        ├─ schemas/             # zod request and response contracts
│        ├─ types/
│        ├─ money/               # paise helpers, formatINR, amountInWords for mr/hi/en
│        ├─ phone/               # normalise, validate, mask
│        ├─ i18n/{mr,hi,en}/     # translation JSON by namespace
│        └─ constants/           # roles, permission matrix, statuses
├─ docker/                       # MongoDB replica-set init, bucket init
├─ docs/                         # SPEC.md, PLAN.md, later DEPLOY.md
├─ docker-compose.yml
├─ .env.example
├─ package.json  pnpm-workspace.yaml  turbo.json  tsconfig.base.json
└─ README.md
```

Docker Compose services: `mongo` (single-node replica set `rs0`) with a one-shot init, `redis` (noeviction), `s3` (SeaweedFS) with a bucket init, `mailpit`. The `apps` profile adds `api`, `worker`, `web` and `admin`.

---

## 4. MongoDB collections

Conventions:
- `_id` is an ObjectId. Every collection has `createdAt` and `updatedAt`.
- Money fields end in `Paise` and are integers. Dates are stored in UTC.
- Collection names are explicit snake_case.
- "Tenant" means the collection has `mandalId`, uses the `tenantScoped` plugin, and its compound indexes start with `mandalId`.
- Indexes marked **(global)** intentionally do not start with `mandalId`. Each serves a lookup that happens before the mandal is known: login, webhook routing, the public receipt page, payment idempotency, or a platform sweeper.

### 4.1 Platform collections

**users**: a person who can log in to the mandal app
- Fields: `mobile` (E.164, +91), `name`, `preferredLang` (mr|hi|en), `status` (ACTIVE|BLOCKED), `lastLoginAt`
- Indexes: `{ mobile: 1 }` unique

**staff_users**: Super Admin and Support staff
- Fields: `email`, `name`, `role` (SUPER_ADMIN|SUPPORT), `passwordHash`, `totp { secretEnc, enabledAt, lastUsedStep }`, `backupCodeHashes[]`, `status` (INVITED|ACTIVE|DISABLED), `failedLogins`, `lockedUntil`, `preferredLang`, `lastLoginAt`
- Indexes: `{ email: 1 }` unique

**sessions**: refresh tokens
- Fields: `subjectType` (USER|STAFF), `subjectId`, `client` (WEB|ADMIN|MOBILE), `familyId`, `tokenHash`, `expiresAt`, `revokedAt`, `replacedByHash`, `ip`, `userAgent`
- Indexes: `{ tokenHash: 1 }` unique; `{ subjectType: 1, subjectId: 1 }`; `{ familyId: 1 }`; `{ expiresAt: 1 }` TTL

**mandals**: the tenant root; `mandalId` is this `_id`
- Fields:
  - `slug`, `slugAliases[]` (old slugs keep printed posters working), `code` (2 to 6 capital letters, base of receipt prefixes)
  - `name { deva, en }`, `type` (GANPATI|DEVI|BOTH|OTHER), `establishedYear`
  - `address { line1, line2, area, city, district, state, pincode }`
  - `president { name, mobile }`, `treasurer { name, mobile }`, `logo { key, updatedAt }`
  - `registration { kind (TRUST_REG|PERMISSION_41C|SOCIETY_REG|OTHER), number, issuedBy, issuedOn, validTill, documents[ { id, key, fileName, mime, size, uploadedAt } ] }`
  - `status` (PENDING|INFO_REQUESTED|REJECTED|ACTIVE|SUSPENDED|EXPIRED), `statusReason`, `statusChangedAt`, `statusChangedBy`, `review[ { at, by, action, message } ]`
  - `plan { planId, subscriptionId, validFrom, validTill }` (copy of the current subscription for fast checks)
  - `payment { mode (OWN_ACCOUNT|SPLIT), provider, platformFeeBps }`
  - `billing { legalName, gstin, address, stateCode }` (buyer details for GST invoices)
  - `settings { defaultLang, colors { primary, accent }, amountChipsPaise[] (default 10100, 25100, 50100, 100100, 210100), receiptFooter { mr, hi, en }, templateSet (AUTO|GANPATI|DEVI|GENERIC), areas[ { _id, name, active } ], transparency { enabled, showAmounts }, collectorQrMinutes }`
  - `featuredCampaignId`, `createdVia` (APPLICATION|ADMIN), `createdBy`, `approvedAt`, `approvedBy`
- Indexes: `{ slug: 1 }` unique; `{ slugAliases: 1 }` unique sparse; `{ code: 1 }` unique; `{ status: 1, createdAt: -1 }`; `{ status: 1, 'plan.validTill': 1 }`; `{ 'address.city': 1 }`

**plans**
- Fields: `code`, `name { mr, hi, en }`, `kind` (TRIAL|FESTIVAL|YEARLY), `pricePaise` (before GST), `gstRateBps` (1800), `durationDays`, `memberLimit`, `features { counterQr, paymentLinks, whatsappReceipts, transparencyPage, exports }`, `isActive`, `isPublic`, `sortOrder`
- Indexes: `{ code: 1 }` unique; `{ isActive: 1, sortOrder: 1 }`

**platform_counters**: invoice numbers
- Fields: `_id` (for example `INVOICE:2026-27`), `seq`

**message_templates**
- Fields: `key` (DONATION_RECEIPT|PAYMENT_REQUEST|MANDAL_APPROVED|MANDAL_REJECTED|MANDAL_INFO_REQUESTED|PLAN_REMINDER and so on), `channel` (WHATSAPP|SMS|EMAIL|PUSH), `festival` (GANPATI|DEVI|GENERIC), `lang`, `body` (with `{{1}}` style variables), `variables[]`, `buttonUrlTemplate`, `provider { whatsappName, whatsappLang, dltTemplateId, dltSenderId }`, `status` (DRAFT|SUBMITTED|APPROVED|REJECTED), `version`, `updatedBy`
- Indexes: `{ key: 1, channel: 1, festival: 1, lang: 1 }` unique

**push_subscriptions**: one per member device
- Fields: `userId`, `kind` (WEB_PUSH|EXPO), `endpoint`, `keys { p256dh, auth }`, `expoToken`, `userAgent`, `lastSeenAt`, `failures`
- Indexes: `{ endpoint: 1 }` unique partial; `{ expoToken: 1 }` unique partial; `{ userId: 1 }`

**announcements**
- Fields: `title { mr, hi, en }`, `body { mr, hi, en }`, `audience` (ALL|ACTIVE|PENDING), `startsAt`, `endsAt`, `status`, `createdBy`
- Indexes: `{ status: 1, startsAt: -1 }`

**feature_flags**
- Fields: `key`, `description`, `enabled`, `mandalOverrides[ { mandalId, enabled } ]`, `updatedBy`
- Indexes: `{ key: 1 }` unique

**webhook_events**: every raw gateway event. It stores `mandalId` but is not tenant-scoped, because deduplication happens before the mandal is resolved.
- Fields: `provider`, `eventId` (x-razorpay-event-id), `source` (MANDAL|PLATFORM), `mandalId`, `accountId`, `event`, `rawBody` (exact bytes as received), `receivedAt`, `status` (RECEIVED|PROCESSED|IGNORED|UNMATCHED|FAILED), `attempts`, `lastError`, `processedAt`, `related { donationId, paymentId }`
- Indexes: `{ provider: 1, eventId: 1 }` unique; `{ mandalId: 1, receivedAt: -1 }`; `{ status: 1, receivedAt: 1 }`; `{ receivedAt: 1 }` TTL 400 days

**support_sessions**: "view as mandal"
- Fields: `staffId`, `staffName`, `mandalId`, `reason`, `startedAt`, `expiresAt`, `endedAt`, `ip`
- Indexes: `{ mandalId: 1, startedAt: -1 }`; `{ staffId: 1, startedAt: -1 }`

**audit_logs**: append-only. `mandalId` is null for platform-only actions.
- Fields: `mandalId`, `actor { type (MEMBER|STAFF|SYSTEM|DONOR), id, name, role }`, `action` (for example `donation.void`, `mandal.suspend`, `support.view_start`), `target { type, id }`, `reason`, `changes { before, after }` (personal data redacted), `meta { ip, userAgent, supportSessionId }`
- Indexes: `{ mandalId: 1, createdAt: -1 }`; `{ 'actor.id': 1, createdAt: -1 }`; `{ action: 1, createdAt: -1 }`

**notification_logs**: one row per send attempt
- Fields: `mandalId`, `donationId`, `recipientType` (DONOR|MEMBER|OWNER|STAFF), `channel`, `provider`, `toMasked`, `toHash`, `templateKey`, `lang`, `attempt`, `status` (QUEUED|SENT|DELIVERED|READ|FAILED), `providerMessageId`, `error { code, message }`
- Indexes: `{ mandalId: 1, createdAt: -1 }`; `{ mandalId: 1, donationId: 1 }`; `{ provider: 1, providerMessageId: 1 }` unique partial

### 4.2 Tenant collections

**memberships**
- Fields: `mandalId`, `userId`, `role` (OWNER|TREASURER|COLLECTOR|VIEWER), `status` (INVITED|ACTIVE|REMOVED), `displayName`, `invitedBy`, `invitedAt`, `joinedAt`, `removedAt`, `removedBy`, `notificationPrefs { mode (ALL|ABOVE|DAILY|OFF), thresholdPaise }`
- Indexes: `{ mandalId: 1, userId: 1 }` unique; `{ mandalId: 1, role: 1, status: 1 }`; `{ userId: 1, status: 1 }` **(global: "my mandals" at login)**

**campaigns**
- Fields: `mandalId`, `festival` (GANESHOTSAV|NAVRATRI|OTHER), `year`, `name { deva, en }`, `startDate`, `endDate`, `targetPaise`, `status` (DRAFT|ACTIVE|CLOSED), `receiptPrefix` (for example NMM-2027), `receiptPrefixLocked` (true after the first receipt), `closedAt`, `closedBy`
- Indexes: `{ mandalId: 1, festival: 1, year: 1 }` unique; `{ mandalId: 1, receiptPrefix: 1 }` unique; `{ mandalId: 1, status: 1, startDate: -1 }`

**campaign_stats**: running totals, one document per campaign, changed only with `$inc` inside the confirm, void, refund and handover transactions
- Fields: `mandalId`, `campaignId`, `totals { netPaise, count, grossPaise, voidedPaise, voidedCount, refundedPaise, refundedCount }`, `byMethod { UPI|CARD|NETBANKING|WALLET|CASH|CHEQUE: { paise, count } }`, `bySource { DONATION_PAGE|COLLECTOR_QR|COUNTER_QR|PAYMENT_LINK|CASH_ENTRY: { paise, count } }`, `cashPendingPaise`, `byCollector { <userId>: { paise, count, cashPendingPaise } }`, `byArea { <areaId or none>: { paise, count } }`, `byDay { <YYYY-MM-DD in IST>: { paise, count } }`, `lastDonationAt`, `version`
- Indexes: `{ mandalId: 1, campaignId: 1 }` unique

**counters**: gap-free sequences
- Fields: `mandalId`, `campaignId`, `name` (RECEIPT now; EXPENSE_VOUCHER later), `seq`
- Indexes: `{ mandalId: 1, campaignId: 1, name: 1 }` unique

**donors**: per-mandal donor directory, never shared across mandals
- Fields: `mandalId`, `mobile`, `name`, `nameSearch`, `areaId`, `address`, `email`, `preferredLang`, `consent { noticeVersion, givenAt, source }`, `showOnWall`, `firstDonationAt`, `lastDonationAt`, `anonymisedAt`
- Indexes: `{ mandalId: 1, mobile: 1 }` unique partial; `{ mandalId: 1, nameSearch: 1 }`; `{ mandalId: 1, lastDonationAt: -1 }`

**donations**: the ledger, one document per receipt
- Fields:
  - core: `mandalId`, `campaignId`, `donorId`, `kind` (MONEY now; IN_KIND later), `source` (DONATION_PAGE|COLLECTOR_QR|COUNTER_QR|PAYMENT_LINK|CASH_ENTRY), `method` (UPI|CARD|NETBANKING|WALLET|CASH|CHEQUE|OTHER), `amountPaise`, `status` (PENDING|SUCCESS|FAILED|EXPIRED|VOIDED|REFUNDED)
  - donor snapshot: `donor { name, nameSearch, mobile, email, areaId, areaName, address, lang }`
  - receipt snapshot, frozen at confirmation: `snapshot { mandalName { deva, en }, logoKey, campaignName { deva, en }, receiptFooter { mr, hi, en }, collectorName }`
  - `receipt { seq, number, publicId, issuedAt }`, `confirmedAt`, `collectedBy { userId, name }`
  - `gateway { provider, mode, orderId, paymentId, qrCodeId, paymentLinkId, vpa, rrn, lastError }`
  - `gatewayPaymentKey` (for example `razorpay:pay_X`; unique, and it moves to the replacement entry on a void)
  - `cash { state (WITH_COLLECTOR|HANDED_OVER), handoverId, handedOverAt }`, `cheque { number, bankName, date, state (RECEIVED|CLEARED|BOUNCED) }`
  - `consent { noticeVersion, at }`, `showOnWall`
  - `void { reason, by, at, replacementId }`, `correctionOf`, `refund { amountPaise, gatewayRefundId, status, reason, by, at }`
  - `flags[]` (LATE_PAYMENT|POSSIBLE_DUPLICATE|DONOR_PENDING|RECONCILED|REFUNDED_OUTSIDE_APP)
  - `notify { state (PENDING|QUEUED|DONE|SKIPPED), lastAttemptAt }`
  - `clientRef` (offline idempotency), `statusTokenHash` (thank-you page polling), `expiresAt` (while PENDING), `createdBy { type, userId }`
- Indexes:
  - `{ mandalId: 1, campaignId: 1, confirmedAt: -1 }` for the feed and lists
  - `{ mandalId: 1, campaignId: 1, status: 1, confirmedAt: -1 }` for filters and reports
  - `{ mandalId: 1, campaignId: 1, 'receipt.seq': 1 }` unique partial
  - `{ mandalId: 1, 'receipt.number': 1 }` partial, for search by receipt number
  - `{ mandalId: 1, campaignId: 1, 'collectedBy.userId': 1, 'cash.state': 1 }` for cash pending per collector
  - `{ mandalId: 1, campaignId: 1, 'donor.nameSearch': 1 }` and `{ mandalId: 1, donorId: 1, confirmedAt: -1 }`
  - `{ mandalId: 1, campaignId: 1, showOnWall: 1, confirmedAt: -1 }` for the donor wall
  - `{ mandalId: 1, 'gateway.orderId': 1 }`, `{ mandalId: 1, 'gateway.qrCodeId': 1 }`, `{ mandalId: 1, 'gateway.paymentLinkId': 1 }`, `{ mandalId: 1, 'gateway.paymentId': 1 }`, all partial
  - `{ mandalId: 1, clientRef: 1 }` unique partial
  - `{ 'receipt.publicId': 1 }` unique partial **(global: public receipt page)**
  - `{ gatewayPaymentKey: 1 }` unique partial **(global: payment idempotency)**
  - `{ 'notify.state': 1, confirmedAt: 1 }` partial on state PENDING **(global: sweeper)**
  - `{ status: 1, expiresAt: 1 }` partial on status PENDING **(global: sweeper)**

**cash_handovers**
- Fields: `mandalId`, `campaignId`, `collectorId`, `amountPaise`, `count`, `donationIds[]`, `receivedBy`, `receivedAt`, `note`
- Indexes: `{ mandalId: 1, campaignId: 1, collectorId: 1, receivedAt: -1 }`

**qr_codes**: registry of gateway QR codes
- Fields: `mandalId`, `campaignId`, `provider`, `gatewayQrId`, `kind` (COLLECTOR|COUNTER), `usage` (SINGLE_USE|MULTIPLE_USE), `amountPaise` (null for counter QRs), `upiString`, `imageUrl`, `status` (ACTIVE|PAID|EXPIRED|CLOSED), `closeBy`, `closedAt`, `closeReason`, `donationId`, `createdBy`, `receivedPaise`, `receivedCount`
- Indexes: `{ provider: 1, gatewayQrId: 1 }` unique **(global: webhook routing)**; `{ mandalId: 1, kind: 1, status: 1 }`; `{ mandalId: 1, createdBy: 1, createdAt: -1 }`

**gateway_accounts**: payment connection and secrets, kept apart from the frequently read mandal document
- Fields: `mandalId`, `provider`, `mode` (OWN_ACCOUNT|SPLIT), `connection` (API_KEYS|OAUTH), `keyId`, `keySecretEnc`, `oauth { merchantId, accessTokenEnc, refreshTokenEnc, expiresAt }`, `linkedAccountId` (Mode B), `webhook { pathKey, secretEnc, previousSecretEnc, rotatedAt, lastEventAt }`, `capabilities { qrCodes, qrImageContent, paymentLinks }`, `status` (NOT_CONNECTED|CONNECTED|VERIFIED|ERROR), `lastVerifiedAt`, `lastError`
- Indexes: `{ mandalId: 1, provider: 1 }` unique; `{ 'webhook.pathKey': 1 }` unique **(global: webhook routing)**; `{ linkedAccountId: 1 }` unique partial **(global: Mode B routing)**

**subscriptions**: platform billing, fully separate from donations
- Fields: `mandalId`, `planId`, `planSnapshot { code, name, durationDays, memberLimit, features }`, `validFrom`, `validTill`, `status` (PENDING_PAYMENT|ACTIVE|EXPIRED|CANCELLED), `source` (TRIAL|ONLINE|ADMIN_GRANT), `amounts { taxablePaise, cgstPaise, sgstPaise, igstPaise, totalPaise }`, `platformOrderId`, `platformPaymentId`, `invoiceId`, `createdBy`
- Indexes: `{ mandalId: 1, validTill: -1 }`; `{ platformPaymentId: 1 }` unique partial **(global: idempotency)**; `{ status: 1, validTill: 1 }` **(global: expiry job)**

**invoices**: GST invoices for subscriptions
- Fields: `mandalId`, `number` (for example VG/2026-27/000123), `financialYear`, `subscriptionId`, `seller { legalName, gstin, address, stateCode }`, `buyer { name, gstin, address, stateCode }`, `placeOfSupply`, `sacCode`, `lines[ { description, taxablePaise } ]`, `taxablePaise`, `cgstPaise`, `sgstPaise`, `igstPaise`, `totalPaise`, `issuedAt`, `pdfKey`, `status` (ISSUED|CANCELLED)
- Indexes: `{ mandalId: 1, issuedAt: -1 }`; `{ number: 1 }` unique **(global)**; `{ financialYear: 1, issuedAt: 1 }` **(global: GST reports)**

**reconciliation_reports**: one per mandal per day
- Fields: `mandalId`, `provider`, `date` (IST day), `status` (OK|MISMATCH|ERROR), `summary { gatewayCount, gatewayPaise, ledgerCount, ledgerPaise, refundsPaise, feesPaise, taxPaise, settledPaise }`, `items[ { type (MISSING_IN_LEDGER|MISSING_AT_GATEWAY|AMOUNT_MISMATCH|STATUS_MISMATCH|NOT_SETTLED|SETTLEMENT_MISMATCH), paymentId, donationId, details, resolvedBy, resolvedAt, note } ]`, `startedAt`, `finishedAt`, `error`
- Indexes: `{ mandalId: 1, date: -1, provider: 1 }` unique; `{ status: 1, date: -1 }` **(global: admin overview)**

**privacy_requests**: DPDP erasure log
- Fields: `mandalId`, `donorId`, `mobileHash`, `type` (ERASURE), `status`, `verifiedVia` (OTP), `requestedAt`, `completedAt`, `affected { donations, notificationLogs, webhookEvents }`
- Indexes: `{ mandalId: 1, requestedAt: -1 }`

### 4.3 Designed to fit later (not built now)

- **Expenses and the final hisab:** `expenses { mandalId, campaignId, category, amountPaise, paidTo, voucher { seq, number }, attachments[], approvedBy, status }`, numbered through the same `counters` collection (`name: EXPENSE_VOUCHER`), with expense totals added to `campaign_stats`. The hisab is a report over donations and expenses per campaign.
- **In-kind donations:** `donations.kind = IN_KIND` with `item { description, quantity, estimatedValuePaise }`, a separate receipt series, and no effect on money totals.
- **Sponsor and ad bookings:** `sponsorships { mandalId, campaignId, sponsor, slot, pricePaise, status, donationId }`. Payment reuses the donation flow.

---

## 5. Redis keys

| Key | Purpose | TTL |
|---|---|---|
| `otp:login:{mobile}` | hashed code and attempt count | 5 min |
| `otp:cooldown:{mobile}` | resend cooldown | 30 s |
| `mfa:{token}` | staff login waiting for the TOTP step | 5 min |
| `rl:*` | rate limiter counters | per rule |
| `cache:public-mandal:{slug}` | donor page data | 15 s |
| `lock:pdf:{publicId}:{lang}` | one render per receipt at a time | 30 s |
| `qrpoll:{qrId}` | throttle for gateway status checks | 10 s |
| `bull:*` | BullMQ queues | none |
| `socket.io#*` | Socket.IO adapter channels | none |

---

## 6. API routes

All routes are under `/api/v1` except health checks. Every params, query and body object is validated with a zod schema from `packages/shared`.

### 6.1 Public (no login)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health`, `/api/ready` | liveness; readiness checks MongoDB and Redis |
| GET | `/public/mandals/:slug` | donor page data: names, logo URL, colours, featured campaign, progress, chips, open or closed |
| GET | `/public/mandals/:slug/logo` | logo image with immutable caching |
| POST | `/public/mandals/:slug/donations` | create a pending donation and gateway order; Turnstile and consent required |
| POST | `/public/donations/:id/verify` | checkout callback: check signature, fetch payment from the gateway, confirm |
| GET | `/public/donations/:id/status?t=` | thank-you page polling with the status token |
| GET | `/public/receipts/:publicId` | receipt data |
| GET | `/public/receipts/:publicId/pdf?lang=` | receipt PDF |
| GET | `/public/mandals/:slug/wall` | transparency page and donor wall, when enabled |
| GET | `/public/plans` | plans for the pricing page |
| POST | `/public/privacy/otp` | erasure request, step 1: send an OTP (Phase 7) |
| POST | `/public/privacy/erasure` | erasure request, step 2: verify OTP, anonymise in the chosen mandals (Phase 7) |

### 6.2 Webhooks (raw body, signature checked)

| Method | Path | Purpose |
|---|---|---|
| POST | `/webhooks/razorpay/m/:pathKey` | a mandal's own Razorpay account (Mode A) |
| POST | `/webhooks/razorpay/platform` | the platform account: subscription payments, Mode B donations |
| GET | `/webhooks/whatsapp` | Meta verification handshake |
| POST | `/webhooks/whatsapp` | delivery statuses; a failure triggers the SMS fallback |
| POST | `/webhooks/sms/:provider` | SMS delivery reports |

### 6.3 Member login and profile

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/otp/request` | send an OTP (Turnstile on web) |
| POST | `/auth/otp/verify` | log in; returns the access token and sets the refresh cookie |
| POST | `/auth/refresh` | rotate the refresh token |
| POST | `/auth/logout` | revoke the session |
| GET | `/me` | profile and memberships |
| PATCH | `/me` | name and language |
| POST | `/me/push-subscriptions` | register a Web Push subscription or Expo token |
| DELETE | `/me/push-subscriptions/:id` | remove a device |
| GET | `/push/vapid-public-key` | Web Push public key |
| GET | `/announcements` | current announcements |

### 6.4 Applications (logged-in member; the applicant becomes the Owner)

| Method | Path | Purpose |
|---|---|---|
| POST | `/applications` | submit a new mandal application |
| GET | `/applications/mine` | my applications and their status |
| PATCH | `/applications/:mandalId` | edit while PENDING or INFO_REQUESTED |
| POST | `/applications/:mandalId/logo` | upload the logo |
| POST | `/applications/:mandalId/documents` | upload a registration or permission document |
| POST | `/applications/:mandalId/resubmit` | resubmit after an info request |

### 6.5 Mandal routes (prefix `/mandals/:mandalId`)

Roles: O = Owner, T = Treasurer, C = Collector, V = Viewer. Writes return `MANDAL_READ_ONLY` while the mandal is suspended or expired. Reads and exports keep working.

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/` | all | mandal, my role, plan and read-only state |
| PATCH | `/settings` | O | colours, language, chips, footer, template set, areas, transparency |
| POST | `/logo` | O | replace the logo |
| GET | `/documents/:docId/url` | O | 5-minute signed URL |
| GET | `/members` | O, T | list members |
| POST | `/members` | O | invite by mobile with a role; the plan's member limit applies |
| PATCH | `/members/:membershipId` | O | change role |
| DELETE | `/members/:membershipId` | O | remove (soft) |
| PATCH | `/me/notification-prefs` | all | every donation, above ₹X, daily summary, or off |
| GET | `/campaigns` | all | list campaigns |
| POST | `/campaigns` | O | create |
| PATCH | `/campaigns/:campaignId` | O | edit; the receipt prefix only before the first receipt |
| POST | `/campaigns/:campaignId/close` | O | close |
| GET | `/campaigns/:campaignId/stats` | all | running totals |
| GET | `/campaigns/:campaignId/feed?cursor=` | all | live feed, masked for C and V |
| GET | `/donations?campaignId&q&status&method&source&collectorId&areaId&from&to&cursor` | all | donor list with search and filters, masked for C and V |
| GET | `/donations/:id` | all | one donation |
| POST | `/donations/cash` | O, T, C | cash or cheque entry, idempotent by clientRef |
| PATCH | `/donations/:id/donor` | O, T, C | add donor details to a counter-QR payment, once |
| POST | `/donations/:id/void` | O, T | void with a reason and an optional replacement entry |
| POST | `/donations/:id/refund` | T | full or partial refund with a reason |
| POST | `/donations/:id/resend-receipt` | O, T, collector of that entry | send the receipt again |
| GET | `/donors?q=` | all | donor directory search, masked for C and V |
| GET | `/donors/lookup?mobile=` | O, T, C | name for a full mobile number, to prefill repeat donors |
| POST | `/collect/qr` | O, T, C | single-use, fixed-amount QR |
| GET | `/collect/qr/:qrId` | creator, O, T | status, the polling fallback |
| POST | `/collect/qr/:qrId/cancel` | creator, O, T | close early |
| POST | `/collect/payment-links` | O, T, C | create a payment link, then send it by WhatsApp or share it |
| GET | `/counter-qr` | all | counter QR codes |
| POST | `/counter-qr` | O, T | create |
| POST | `/counter-qr/:id/close` | O, T | close |
| GET | `/cash/pending` | O, T; C sees own | cash pending per collector |
| POST | `/cash/handovers` | T | confirm a handover of selected entries |
| GET | `/cash/handovers` | O, T | handover history |
| GET | `/exports/donations.xlsx?...` | O, T | Excel export with the list's filters |
| GET | `/exports/donations.pdf?...` | O, T | PDF export |
| GET | `/posters/link.pdf?size=A4\|A5&campaignId=` | O, T | link QR poster |
| GET | `/posters/counter.pdf?size=A4\|A5&qrId=` | O, T | counter QR poster |
| GET | `/audit-logs` | O | audit log |
| GET | `/support-sessions` | O | when platform staff viewed this mandal, and why |
| GET | `/gateway` | O | connection status, webhook URL, events to tick |
| PUT | `/gateway/keys` | O | save key id and secret, encrypted |
| POST | `/gateway/verify` | O | test the keys and the QR capability |
| POST | `/gateway/webhook-secret/rotate` | O | new webhook secret; the old one stays valid for 24 h |
| GET | `/gateway/oauth/start`, `/gateway/oauth/callback` | O | Razorpay OAuth, once the platform is an approved partner |
| GET | `/reconciliation?date=` | O, T | daily report |
| POST | `/reconciliation/:reportId/items/:itemId/resolve` | O, T | resolve a mismatch with a note |
| GET | `/subscription` | O | current plan and validity |
| POST | `/subscription/checkout` | O | pay for a plan on the platform's account |
| GET | `/invoices` | O | GST invoices |
| GET | `/invoices/:id/pdf` | O | invoice PDF |

The support-view token is accepted only by GET routes in this table, for its one mandal, and never by exports.

### 6.6 Super Admin portal (prefix `/admin`; SA = Super Admin, SP = Support)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/auth/login` | none | email and password; returns an mfaToken |
| POST | `/auth/2fa` | none | TOTP or backup code; sets the refresh cookie |
| POST | `/auth/2fa/setup`, `/auth/2fa/enable` | none | TOTP enrollment on first login |
| POST | `/auth/password` | none | set a password from an invite link |
| POST | `/auth/refresh`, `/auth/logout` | none | session |
| GET | `/me` | SA, SP | profile |
| GET | `/dashboard` | SA, SP | mandals by status, platform totals without donor data, subscription revenue, new applications |
| GET | `/applications?status=` | SA, SP | list |
| GET | `/applications/:mandalId` | SA, SP | details |
| GET | `/applications/:mandalId/documents/:docId/url` | SA, SP | signed URL |
| POST | `/applications/:mandalId/approve` | SA | approve and start the trial |
| POST | `/applications/:mandalId/reject` | SA | reject with a reason |
| POST | `/applications/:mandalId/request-info` | SA | ask for more information |
| GET | `/mandals?q&status&city` | SA, SP | search |
| GET | `/mandals/:id` | SA, SP | details without donor data |
| POST | `/mandals` | SA | create a mandal directly and invite its Owner |
| POST | `/mandals/:id/activate` | SA | activate |
| POST | `/mandals/:id/suspend` | SA | suspend with a reason; closes its QRs and links |
| PUT | `/mandals/:id/plan` | SA | plan with valid-from and valid-till |
| PUT | `/mandals/:id/payment-settings` | SA | mode A or B (B needs the flag) and the platform fee |
| POST | `/mandals/:id/support-sessions` | SA, SP | start a read-only "view as mandal" session with a reason |
| POST | `/support-sessions/:id/end` | SA, SP | end it early |
| GET | `/plans` | SA, SP | list |
| POST, PATCH | `/plans`, `/plans/:id` | SA | create, edit |
| GET | `/subscriptions`, `/invoices` | SA, SP | billing lists |
| GET | `/invoices/:id/pdf` | SA, SP | invoice PDF |
| POST | `/invoices/:id/cancel` | SA | cancel with a reason |
| GET | `/templates` | SA, SP | message templates |
| POST, PATCH | `/templates`, `/templates/:id` | SA | create, edit |
| POST | `/templates/:id/test-send` | SA | send a test to a staff number |
| GET, POST, PATCH, DELETE | `/announcements` | SA | announcements |
| GET | `/feature-flags` | SA, SP | list |
| PUT | `/feature-flags/:key` | SA | change, including per-mandal overrides |
| GET | `/staff` | SA | list |
| POST, PATCH | `/staff`, `/staff/:id` | SA | invite, change role, disable |
| POST | `/staff/:id/reset-2fa` | SA | reset TOTP |
| GET | `/audit-logs?mandalId&actor&action&from&to` | SA, SP | audit log viewer |
| GET | `/reconciliation?date=` | SA, SP | mismatch counts per mandal, without donor data |
| GET | `/notification-logs?mandalId=` | SA, SP | delivery logs with masked recipients |

---

## 7. Roles and permissions

| Action | Owner | Treasurer | Collector | Viewer |
|---|---|---|---|---|
| See dashboard, feed, donor list | ✓ | ✓ | ✓ | ✓ |
| See full phone numbers | ✓ | ✓ | masked | masked |
| Cash or cheque entry, collector QR, payment link | ✓ | ✓ | ✓ | |
| Add donor details to a counter-QR payment | ✓ | ✓ | ✓ | |
| Confirm cash handover | | ✓ | | |
| Void an entry | ✓ | ✓ | | |
| Refund | | ✓ | | |
| Export Excel or PDF | ✓ | ✓ | | |
| Counter QR and posters | ✓ | ✓ | | |
| Campaigns, settings, members, gateway, billing | ✓ | | | |
| Audit log and support-session history | ✓ | | | |

Platform staff: a Super Admin can do everything in the portal. Support can search, read, view logs and start "view as mandal". Support cannot approve or reject applications, or change plans, payment settings, templates, flags, announcements or staff.

---

## 8. Phase plan

Each phase ends with passing tests, a git commit, try-it steps, a list of anything you must set up, and a stop until you say "next".

**Phase 1: Setup**
- Build: pnpm + Turborepo monorepo with TypeScript, ESLint and Prettier. Docker Compose with MongoDB replica set, Redis, SeaweedFS and Mailpit, plus the apps profile. A commented `.env.example`.
- Shared package: zod basics, paise and INR formatting, amount in words for mr/hi/en, phone helpers, roles, translation files.
- API: skeleton with the full middleware order; all Mongoose models and indexes with the tenant plugin; transaction helper and the confirm-donation core (the seed needs it); Redis, BullMQ and Socket.IO skeletons; member OTP login, refresh rotation and logout; staff login with TOTP.
- Web: shell with language switcher, OTP login, dashboard placeholder, donor-route placeholder and a Devanagari font test page. Admin: shell with staff login and TOTP enrollment.
- Seed script and README.
- Tests: amount in words (hundreds of cases), formatting, masking, tenant plugin, auth flows including refresh-token reuse, 100 parallel confirmations without gaps, seed.
- You need: Docker Desktop.

**Phase 2: Super Admin and onboarding**
- Build: application flow on web (big-button steps, uploads, status page). Admin dashboard, applications, approve, reject, request info, direct create with Owner invite, mandal search, activate and suspend, plans, plan assignment and validity, trial on approval, plan expiry job and reminders, payment mode and fee fields, staff management, feature flags, announcements, support "view as mandal", audit log viewer. Mandal side: members and roles, campaigns, settings, Owner audit log. Notices use the console and Mailpit until Phase 4.
- Tests: permission matrix (Support blocked from approvals, plans and payments), status transitions, expiry, isolation.
- You need: nothing new.

**Phase 3: Donations**
- Build: PaymentProvider with Razorpay and Fake implementations; gateway connection screen; donor page; Checkout; verify endpoint; thank-you page; receipt page and PDF; webhook pipeline (captured, order.paid, failed, refunds); late and duplicate payments; Treasurer refunds; consent text plus privacy and terms pages with placeholder legal text; Turnstile; subscription checkout and GST invoices on the platform account; Mode B behind the OFF flag.
- Tests: signatures (valid, invalid, rotated secret), duplicate and concurrent events, out-of-order events, late payment, refund, gap-free receipts, isolation, E2E donor flow on the fake provider, bundle-size budget.
- You need: a Razorpay account in test mode, cloudflared, Turnstile keys, and your business and GST details for invoices (placeholders are fine at first).

**Phase 4: Notifications**
- Build: all providers, the notifications queue with retries, logs, WhatsApp status webhook with SMS fallback, template management in admin, default templates from the spec, Web Push, member preferences and daily summary, mandal notices in the mandal's language.
- Tests: fallback chain, retries, logging, template rendering in three languages.
- You need: a Meta developer app with the WhatsApp test number (free, up to 5 test recipients) and the production domain for the template URL button. SMS needs DLT registration and an SMS provider, which cost money, so it waits for your OK.

**Phase 5: Collection and dashboard**
- Build: live dashboard (today and campaign totals, donor count, UPI vs cash, cash pending, target progress, feed, collector-wise and area-wise totals, daily chart); collector QR with the green confirmation; payment links; counter QR with add-donor; cash and cheque entry and handover; donor list with filters; Excel and PDF exports; A4 and A5 posters; transparency page and donor wall.
- Tests: events only after commit, masking per role, handover sums, exports, E2E collector flow on the fake provider, isolation.
- You need: QR Codes, and ideally `qr_image_content`, enabled on your Razorpay test account by Razorpay support.

**Phase 6: Android app (Expo)**
- Build: OTP login, mandal switcher, live dashboard, collector QR, cash entry with an offline queue that syncs later, push notifications, three languages, Android build.
- You need: an Expo account and a Firebase project for push (both free), and an Android phone or emulator.

**Phase 7: Hardening**
- Build: security review, isolation test sweep, rate-limit tuning, daily reconciliation, DPDP erasure flow, backups, Sentry, a load test of a festival rush, and a production deployment guide for an India region.
- You need: a hosting decision (paid; we pick together), a MongoDB Atlas tier with backups (the free M0 tier has none), a Sentry account (free tier), a domain and DNS, and a lawyer's review of the privacy policy and terms.

---

## 9. Questions (defaults apply until answered)

1. **Receipt prefix per campaign.** A "Both" mandal runs two campaigns a year, so NMM-2027-000123 would repeat. Default: the first campaign of a year gets NMM-2027 and a second one gets NMM-N2027. The prefix is editable until the first receipt.
2. **Razorpay OAuth.** It needs the platform approved as a Razorpay Technology Partner. Default until then: Owners paste their Razorpay keys, which are stored encrypted, and a guided screen shows how to add our webhook.
3. **Mode B timing.** Razorpay's Route page now limits Route to businesses that meet a minimum turnover and RBI's September 2025 payer-payee transparency rules. Default: build Mode B in Phase 3 behind the OFF flag, as the spec says. The alternative is to wait until Razorpay confirms you qualify.
4. **Billing phase.** Online subscription payment and GST invoices are not in any phase. Default: manual plan assignment in Phase 2, online checkout and invoices at the end of Phase 3.
5. **Platform fee.** Default: a percentage kept only in Mode B through Route. In Mode A the platform earns from subscriptions alone.
6. **Areas.** Default: the Owner keeps a list of areas (wadi, galli, society) that donors and collectors pick from, with building and flat as free text. Free text alone makes area-wise totals messy.
7. **Offline cash in the Android app.** Default: gap-free numbering means an offline entry gets its receipt number when it syncs, and the donor's receipt goes out then. Number blocks reserved per phone would leave gaps when unused.
8. **Trial on approval.** Default: approving a mandal starts the free trial plan automatically, 30 days by default.

---

## 10. Assumptions

- Donations are whole rupees. Online payments are ₹1 to ₹1,00,000 each.
- Cash from one donor is capped below ₹2 lakh per campaign. Section 269ST of the Income Tax Act bars accepting ₹2 lakh or more in cash from one person for one event.
- Mobile numbers are Indian (+91) only. Each person has one role per mandal.
- Collectors see masked numbers, like Viewers. Only the Owner and Treasurer see full numbers and can export.
- Voids are Owner or Treasurer. Refunds and cash handovers are Treasurer only, as the spec says.
- "Donor count" means the number of successful receipts in the campaign.
- Support staff can search, read and use "view as mandal". That mode is read-only, lasts 30 minutes by default, blocks exports, and the Owner sees every session.
- The admin portal is also in Marathi, Hindi and English.
- Collector QR and counter QR need Razorpay to enable QR Codes on each mandal's account. Mandals without it use the donation link and payment links.
- Logo-free posters need the raw UPI string, from Razorpay's `qr_image_content` feature or from decoding their QR image once. This gets confirmed with Razorpay during Phase 5.
- Razorpay cannot reopen a closed QR. After a suspension, a mandal must reprint its counter QR poster. The link QR keeps working because it is our own URL.
- Raw webhook events are deleted after 13 months. The ledger is kept forever and anonymised on request.
- The API lives on its own subdomain with a CORS allowlist. Refresh cookies are host-only on that subdomain.
- Privacy and terms pages ship with placeholder text for a lawyer to review.
- Seed data uses clearly fake demo mandals and phone numbers.
- The app name comes from one config value, so renaming later is easy.

---

## 11. Setup checklist

| When | Item | Cost |
|---|---|---|
| Before trying Phase 1 | Docker Desktop (WSL 2 is already installed on the dev PC) | free for personal use and small businesses |
| Phase 1 (done by Claude) | pnpm, installed through npm without admin rights | free |
| Phase 3 | Razorpay account in test mode, cloudflared, Cloudflare Turnstile keys | free |
| Phase 3 | business name, address and GSTIN for invoices | none |
| Phase 4 | Meta developer app and WhatsApp test number; production domain | free; domain is paid |
| Phase 4, only with your OK | DLT registration and SMS provider; production email provider | paid |
| Phase 5 | Razorpay support enables QR Codes and `qr_image_content` | free |
| Phase 6 | Expo account, Firebase project, Android phone or emulator | free |
| Phase 7 | hosting in India, Atlas tier with backups, Sentry, legal review | hosting and Atlas are paid; Sentry has a free tier |

---

## 12. Razorpay facts checked on 28/11/2026

- **Webhooks** ([validate and test](https://razorpay.com/docs/webhooks/validate-test/), [best practices](https://razorpay.com/docs/webhooks/best-practices/)): `X-Razorpay-Signature` is HMAC-SHA256 of the raw body with the webhook secret. `x-razorpay-event-id` identifies each event for deduplication. The endpoint must return 2xx within 5 seconds. Failed deliveries are retried with exponential backoff for 24 hours, and a webhook that keeps failing for 24 hours is disabled. Delivery is at-least-once, with no ordering guarantee. Test and live webhooks are configured separately; creating a test-mode webhook asks for OTP 754081. Payloads have top-level `account_id`, `created_at`, `event`, `contains` and `payload`. Razorpay's own Node example re-serialises the body, which contradicts their raw-body rule; we verify the raw bytes.
- **QR Codes** ([create](https://razorpay.com/docs/api/qr-codes/create/), [image content entity](https://razorpay.com/docs/api/qr-codes/image-content/entity/), [webhooks](https://razorpay.com/docs/webhooks/qr-codes/)): `POST /v1/payments/qr_codes` with `type: upi_qr`, `usage`, `fixed_amount`, `payment_amount` in paise, `close_by`, and up to 15 `notes` of 256 characters. Single-use QRs require `fixed_amount: true`. Only single-use QRs take `close_by`; the docs say 2 minutes to 2 hours in one place, and 15 minutes minimum or 45 days in others. Multi-use QRs do not expire. Close with `POST /v1/payments/qr_codes/{id}/close`; list payments with `GET /v1/payments/qr_codes/{id}/payments`. Events: `qr_code.created`, `qr_code.credited`, `qr_code.closed` (manual close only). The credited payload contains the payment (with `vpa`, `acquirer_data.rrn`, `notes`) and the QR. The feature is enabled on request. `image_content`, the raw `upi://` string, needs the `qr_image_content` feature. Test-mode behaviour is not documented.
- **Payment Links** ([create](https://razorpay.com/docs/api/payments/payment-links/create-standard/)): `POST /v1/payment_links` with amount of at least 100 paise, `reference_id` up to 40 characters and unique, `expire_by` at least 15 minutes ahead and at most 6 months, `notify`, `callback_url` with `callback_method: get`, and `notes`. Cancel with `POST /v1/payment_links/{id}/cancel`. Events: `payment_link.paid`, `payment_link.partially_paid`, `payment_link.expired`, `payment_link.cancelled`. The payment carries the link's `order_id`.
- **Route, Mode B** ([Route](https://razorpay.com/docs/payments/route/)): linked accounts via `POST /v2/accounts`, as one composite request with the settlement bank account; PAN is required for trusts and societies. The split is a `transfers` array on the order. New linked accounts have a 24-hour cooling period. Razorpay must enable Route on the parent account, and eligibility now needs minimum turnover and RBI payer-payee transparency proof. Bank-account linked accounts work in test mode.
- **Settlements** ([settlements API](https://razorpay.com/docs/api/settlements/)): `GET /v1/settlements` (from, to, count up to 100, skip) and `GET /v1/settlements/recon/combined` (year, month, day), which returns per-transaction fee, tax, settlement id, settled time, order id and method.
- **OAuth** ([integrate OAuth](https://razorpay.com/docs/partners/platform/onboard-businesses/integrate-oauth)): needs a Razorpay partner account switched to Technology Partner. Access tokens last 90 days and refresh tokens 180 days. Partners can create webhooks on a connected account by API. Subscribe to `account.app.authorization_revoked`.

---

## 13. Decision log

Answers to section 9 and any later changes are recorded here.

- **29/11/2026: plan approved.** The user replied "continue" to the plan, so all eight defaults in section 9 apply: per-campaign receipt prefixes, API keys until OAuth partner approval, Mode B in Phase 3 behind the OFF flag, billing at the end of Phase 3, platform fee in Mode B only, a predefined area list, receipt numbers assigned on sync for offline cash, and a 30-day trial on approval.
- **29/11/2026: TypeScript 6.0, not 7.** TypeScript 7 (the native Go compiler) is out, but typescript-eslint supports only TypeScript below 6.1. We use TypeScript 6.0 until typescript-eslint catches up.
