# Vargani: original product spec

Saved verbatim from the original brief on 28/11/2026. Decisions and clarifications live in docs/PLAN.md.

---

You are a senior full-stack engineer. Build "Vargani" (working name): a multi-tenant SaaS for Ganpati and Devi (Navratri) mandals in India, in Marathi, Hindi and English, on the MERN stack (MongoDB, Express, React, Node.js). One Node.js API and one MongoDB database serve:

1. Donor pages (public web, no login, no app install): donors pay vargani by UPI and get a thank-you message plus a digital pavti (receipt).
2. Mandal app (React web app, installable as a PWA): members collect by QR or cash and watch collections live.
3. Super Admin portal (a separate React app): for me, the platform owner, to approve or suspend mandals and sell this as a paid service.
4. Android app for mandal members (React Native with Expo), in a later phase.

HOW TO WORK
- First save this whole spec to docs/SPEC.md. Then reply with:
  - the architecture and folder structure;
  - the MongoDB collections with their fields and indexes;
  - the API route list;
  - your questions and assumptions.
  Wait for my approval before coding.
- Build in the phases listed at the end. After each phase:
  - run the tests and commit to git;
  - give me simple steps to try it;
  - list anything I must set up (accounts, keys);
  - then STOP until I say "next".
- Use test/sandbox modes and free tiers only. Ask before adding any paid service. Keep the code simple and well commented, because we are a small team.

TECH STACK (suggest changes in your plan only if you have strong reasons)
- Monorepo with pnpm workspaces + Turborepo, TypeScript everywhere:
  - apps/api: Node.js (LTS) + Express + Mongoose. It runs the REST API, payment webhooks, Socket.IO and the background workers.
  - apps/web: React + Vite + React Router + TanStack Query + Tailwind + shadcn/ui + react-i18next. It serves the donor pages and the mandal dashboard, installable as a PWA (vite-plugin-pwa). Code-split so donor pages never load dashboard code.
  - apps/admin: a separate React + Vite app for the Super Admin portal, on its own subdomain.
  - apps/mobile: Expo (React Native), Android first.
  - packages/shared: zod schemas used by the API and all frontends, TypeScript types, money and number-to-words utilities, and the mr/hi/en translation files.
- MongoDB with Mongoose:
  - Run MongoDB as a replica set, because multi-document transactions need one. Use a single-node replica set in Docker locally and MongoDB Atlas in an India region in production.
  - Store money as integer paise, never floats.
  - Every tenant collection has mandalId, and its compound indexes start with mandalId.
- Redis: BullMQ queues (notifications, reconciliation, plan expiry), OTP storage with expiry, rate limiting, and the Socket.IO Redis adapter.
- Realtime: Socket.IO with JWT-authenticated connections and one room per mandal. Emit events only after the database transaction commits.
- Auth:
  - Members log in with mobile number + OTP. Send OTPs through an OtpProvider interface (e.g., MSG91 SMS/WhatsApp OTP), with a console provider for development.
  - Super Admin and Support staff log in separately with email + password (argon2 or bcrypt) + TOTP 2FA.
  - Use short-lived JWT access tokens and rotating refresh tokens in httpOnly, Secure cookies.
- Files: S3-compatible storage (MinIO locally), with a private bucket and signed URLs for documents.
- Exports: exceljs for Excel. PDFs are rendered from HTML with headless Chromium (Playwright or Puppeteer).
- Security middleware: helmet, CORS limited to our own domains, Redis-backed rate limiting, zod validation on every request, and Mongoose sanitizeFilter to block NoSQL operator injection.
- Local development: Docker Compose (MongoDB replica set, Redis, MinIO, api, web, admin) and an .env.example that explains every variable.
- Seed script: 2 demo mandals (1 Ganpati, 1 Devi), users for every role, and about 50 donations.
- Tests: Vitest + Supertest for the API, mongodb-memory-server in replica-set mode so transactions work in tests, and Playwright for E2E.

LANGUAGES
- Every screen, message, receipt and PDF is in mr / hi / en. No hard-coded strings. Put a language switcher everywhere and remember the choice. On the donor page, use the browser language if it is mr/hi/en, otherwise the mandal's default (Marathi unless changed).
- Use Devanagari fonts (Noto Sans Devanagari or Mukta) and check that conjuncts render correctly (श्री, क्ष, ज्ञ, द्ध).
- Use Indian formats: ₹1,25,001 (en-IN grouping), DD/MM/YYYY, IST.
- Store each mandal name in Devanagari (used for mr and hi) and in English.
- Use big buttons and simple flows. Many users are elderly or have cheap Android phones on slow internet, so the donation page must load fast.

ROLES
- Platform: Super Admin and Support staff use the admin portal only.
- Mandal: Owner (Adhyaksha), Treasurer (Khajindar), Collector (Karyakarta), Viewer (member). They log in with mobile number + OTP. One person can belong to several mandals.
- Donor: no account.

MANDAL FEATURES
1. Onboarding. A mandal applies with:
   - name and type (Ganpati / Devi / Both / Other);
   - established year and address, city, district, pincode;
   - president and treasurer details, and a logo;
   - registration or collection-permission details with a document upload (in Maharashtra, the Charity Commissioner permission or registration number).
   The status stays PENDING until a Super Admin approves it. The Owner invites members by mobile number and assigns their roles.
2. Campaigns: one per festival per year (e.g., "Ganeshotsav 2027", "Navratri 2027"), with an optional target and dates.
3. Three ways to collect:
   a) Donation link + QR, for posters and WhatsApp groups. The QR opens /m/{slug}.
      - The donor sees the logo, mandal name, festival and a progress bar.
      - The donor enters name and mobile, plus optional area/building/flat.
      - The donor picks an amount. The mandal sets the chips (default ₹101, ₹251, ₹501, ₹1001, ₹2101), and a custom amount is allowed.
      - The donor ticks consent and pays through gateway checkout (UPI intent on mobile, plus cards and netbanking).
      - The donor lands on a thank-you page with the receipt.
   b) Door-to-door dynamic QR.
      - The collector enters the donor's name, mobile, area and amount.
      - The app shows a single-use, fixed-amount UPI QR that expires in about 15 minutes.
      - The donor scans it with any UPI app.
      - Within seconds, the collector's screen turns green: "₹501 received ✓".
      - The receipt goes to the donor automatically.
      - Alternative: send a payment link on WhatsApp (this needs its own approved template).
   c) Cash or cheque entry by the collector. A receipt number is issued and the donor gets the same thank-you and receipt, marked "cash, received by {collector}". The cash stays "with collector" until the Treasurer confirms handover. Show cash pending per collector.
4. Counter UPI QR (optional): a multi-use, any-amount UPI QR for the pandal counter that works from any UPI app's scanner. These payments are recorded automatically with the payer's UPI ID. A member can then add the donor's name and mobile from the live feed, which triggers the receipt.
5. Printable A4/A5 posters for the link QR and the counter QR: mandal logo and name, and "scan to contribute" in all 3 languages. No third-party logos.
6. Live dashboard for all members, updating without refresh via Socket.IO:
   - total today and for the campaign, donor count, UPI vs cash;
   - cash pending, target progress and a live feed;
   - collector-wise and area-wise totals, and a daily chart.
   Viewers see phone numbers masked (98XXXXX210); only the Owner and Treasurer see full numbers.
7. Donor list with search and filters; export to Excel and PDF.
8. Push notifications to members on new donations. Each member chooses: every donation / above ₹X / daily summary / off.
9. Optional public transparency page: the campaign total and a donor wall showing only donors who chose "show my name".
10. Settings: logo, colours, default language, amount chips, receipt footer, template choice, members and roles.
11. Ledger rules:
   - A confirmed donation can never be edited or deleted.
   - Corrections are made by voiding the entry with a reason (Owner/Treasurer only) and adding a new entry.
   - Every sensitive action goes to an audit log that the Owner can see.

RECEIPTS (PAVTI)
- Receipt numbers are sequential per mandal per campaign, with no gaps (e.g., NMM-2027-000123). Assign a number only once the payment is confirmed. Do all of this in one MongoDB transaction:
  - increment the counter document (findOneAndUpdate with $inc);
  - mark the donation successful with that number;
  - update the campaign's running totals (see DASHBOARD SPEED).
- Each donation stores a snapshot of the donor's name and mobile and the mandal's name at payment time, so a receipt never changes later.
- Each receipt has a public page with an unguessable ID, plus a PDF. It shows:
  - logo, mandal name, receipt number, date and time, donor name;
  - the amount in figures and in words in the donor's language: "पाचशे एक रुपये फक्त" / "पाँच सौ एक रुपये मात्र" / "Rupees Five Hundred One Only". Marathi and Hindi numbers 1–99 are irregular, so use lookup tables;
  - the payment method with the UPI reference, or "cash";
  - who collected it.
- Render PDFs with headless Chromium so Devanagari shapes correctly. Don't use PDF libraries that lack complex-script shaping.

DONOR NOTIFICATIONS
- On every confirmed payment and cash entry, notify the donor in their language: WhatsApp first, SMS as fallback, and email if they gave one.
- Build a NotificationProvider interface with:
  - WhatsApp (Meta Cloud API or an Indian BSP);
  - SMS (India requires a DLT-registered sender ID and templates; Devanagari SMS is Unicode and uses more segments, so keep it short);
  - email, push, and a console provider for local development.
- WhatsApp needs Meta-approved Utility templates.
  - Keep fixed text at the start and end of each template, because templates with variables at the edges often get rejected.
  - Variables: {{1}} donor name, {{2}} mandal name, {{3}} amount, {{4}} receipt number.
  - Add a URL button that opens the receipt page.
  Defaults for Ganpati mandals:

  mr:
  🙏 गणपती बाप्पा मोरया!
  नमस्कार {{1}},
  {{2}} तर्फे आपले मनःपूर्वक आभार! आपली ₹{{3}} ची वर्गणी मिळाली आहे.
  पावती क्र.: {{4}}
  बाप्पाची कृपा आपल्यावर सदैव राहो!

  hi:
  🙏 गणपति बप्पा मोरया!
  नमस्ते {{1}} जी,
  {{2}} की ओर से आपका हार्दिक धन्यवाद! आपका ₹{{3}} का योगदान प्राप्त हुआ है।
  रसीद क्र.: {{4}}
  बप्पा की कृपा आप पर सदा बनी रहे!

  en:
  🙏 Ganpati Bappa Morya!
  Dear {{1}},
  Heartfelt thanks from {{2}}! We have received your contribution of ₹{{3}}.
  Receipt No: {{4}}
  May Bappa's blessings always be with you!

  Devi mandals get a separate set with a different first and last line:
  - first line: "🙏 उदे गं अंबे उदे!" / "🙏 जय माता दी!" / "🙏 Jai Mata Di!"
  - last line: "आईची कृपा आपल्यावर सदैव राहो!" / "माता रानी की कृपा आप पर सदा बनी रहे!" / "May Mata Rani always bless you!"
- Send notifications through a BullMQ queue with retries, and log every attempt. The thank-you page and receipt must work even if WhatsApp or SMS fail.

PAYMENTS (MOST IMPORTANT)
- The platform must NEVER receive or hold donation money in its own bank account. Money flows from the donor to an RBI-authorised payment gateway to the mandal's bank account.
- Build a PaymentProvider interface. Implement Razorpay first and keep it swappable (Cashfree, PhonePe PG). Super Admin sets one of two modes per mandal:
  - Mode A "Own account" (default): uses the mandal's own gateway account. Connect it through the gateway's partner OAuth if available; otherwise store API keys encrypted. Each mandal gets its own webhook URL and secret.
  - Mode B "Split settlement": uses the platform's account with one Razorpay Route Linked Account per mandal, settled straight to the mandal's bank. Build it behind a feature flag that stays OFF until I confirm with Razorpay and my CA.
- Use:
  - Orders + Checkout for the donation page;
  - the QR Codes API for the collector's single-use QR and the counter multi-use QR;
  - Payment Links for WhatsApp.
  Check every endpoint, field and webhook event against the current Razorpay docs.
- Webhooks are the source of truth; never rely on the browser callback alone.
  - Verify the signature against the raw request body: mount express.raw() on the webhook route before express.json() runs.
  - Store every raw event. Put unique indexes on the webhook event ID and the gateway payment ID so processing is idempotent, because the same event can arrive twice.
  - Handle captured, failed, QR credited and refunded events.
- Handle late-arriving payments, failures, and refunds (Treasurer only, audited).
- Run a daily reconciliation job that compares our records with gateway payments and settlements and flags mismatches.

DASHBOARD SPEED
- Keep running totals per campaign in a stats document: total, count, UPI, cash, cash pending, per collector and per area.
- Update it with $inc inside the same transaction that confirms a donation, so dashboards stay fast during the festival rush without re-aggregating every donation.
- Use aggregation pipelines only for reports and exports.

SUPER ADMIN PORTAL (apps/admin, separate login)
1. Dashboard: mandals by status (pending / active / suspended / expired), platform-wide collection totals (no donor details), subscription revenue, and new applications.
2. Applications: view details and documents, then approve, reject with a reason, or ask for more info. Notify the mandal in its language. A Super Admin can also create a mandal directly and invite its owner.
3. Mandal control:
   - activate, or suspend with a required reason;
   - set the plan with valid-from and valid-till dates, the payment mode (A/B), and the platform fee.
   When a mandal is suspended or expired:
   - the donation page shows "collection closed" and its links and QRs stop accepting payments;
   - members can still log in read-only and export their data.
   Plans auto-expire at their end date, with reminders 7 days and 1 day before.
4. Plans & billing: create plans (free trial, per festival, yearly) with price, duration, member limit and features. Mandals pay their subscription online into the platform's own account. Keep this completely separate from donation money. Generate GST-ready invoices.
5. Support:
   - Search mandals.
   - Offer a read-only "view as mandal" mode. It requires a reason, is time-limited and audited, and the mandal's Owner can see that it happened.
   - This is the only way platform staff can see donor personal data.
6. Manage WhatsApp/SMS templates per language, announcements to all mandals, and feature flags.
7. Staff roles and an audit-log viewer. Support staff cannot change plans, payment settings or approvals; only Super Admins can.

PRIVACY & SECURITY
- Follow DPDP Act basics:
  - a consent checkbox and short privacy notice in 3 languages on every donor form;
  - use donor data only for receipts and that mandal's updates, and never share donors across mandals;
  - on a deletion request, anonymise personal data but keep the amount and receipt for the accounts;
  - privacy policy and terms pages in 3 languages.
- Tenant isolation:
  - Every query on tenant data must include mandalId.
  - Enforce this in one data-access layer, plus a Mongoose plugin that throws if a tenant-scoped query has no mandalId.
  - Write tests proving a member of mandal A cannot see mandal B.
- Add bot protection (e.g., Cloudflare Turnstile) to the donation form. Encrypt secrets at rest, never store card data, and use HTTPS only.
- Host in an India region, take daily backups (Atlas backups or a mongodump job), and set up error monitoring (Sentry).

PHASES
1. Setup: monorepo, Docker Compose (MongoDB replica set, Redis, MinIO), Mongoose models and indexes, i18n, auth, seed data, README.
2. Super Admin + onboarding: applications; approve, reject and suspend; plans and validity; mandal members and roles; audit log.
3. Donations: donation page, Razorpay test-mode checkout, webhooks, receipts (page + PDF), thank-you page.
4. Notifications: WhatsApp/SMS/email/push providers, BullMQ queue, retries, logs, template management.
5. Collection & dashboard: live dashboard over Socket.IO, collector dynamic QR, counter QR, cash entry and handover, exports, posters, transparency page.
6. Android app (Expo): login, dashboard, collecting by QR or cash, push notifications, all 3 languages. Cash entries work offline and sync later.
7. Hardening: security review, isolation tests, rate limits, reconciliation, backups, monitoring, production deployment guide.

Later (don't build now, but design the collections so they fit): expenses and a final hisab for members, in-kind donations, sponsor/ad bookings.
