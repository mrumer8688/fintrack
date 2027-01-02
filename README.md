# FinTrack — Smart Personal Finance Platform

Don't just track your money. Understand your financial behavior.

FinTrack is a portfolio personal-finance platform: accounts and wallets,
income/expense tracking, budgets, savings goals, recurring bills, reports,
a spending heatmap, a financial health score, a What-If simulator and an
AI Financial Copilot. No monetization, no bank sync, no shared expenses in v1.

Design: Tangerine Orange (#e85d04) + Amber (#faa307) + Charcoal, warm cream
surfaces, Playfair Display headings, Manrope body. All UI wording is English.

## Structure

```
fintrack/
  client/   React + TypeScript + Vite frontend
  server/   Node.js + Express + TypeScript API
  shared/   Types shared by client and server
```

## Run locally

```bash
# API (http://localhost:5000, health check at /health)
cd server && cp .env.example .env && npm install && npm run dev

# Frontend (http://localhost:5173)
cd client && cp .env.example .env && npm install && npm run dev
```

## Database (Step 2 — done)

MongoDB Atlas free M0 cluster `Cluster0` is created and ACTIVE, Network
Access allows `0.0.0.0/0`, and database user `fintrack_user` exists.
The API connects when `MONGODB_URI` is set; without it (or with the
placeholder) it warns and runs without a database.

To connect locally:

```bash
cd server
cp .env.example .env
# Edit .env: replace <db_password> with the real Atlas password.
# The password lives only in server/.env (gitignored) — never commit it,
# never paste it in chat.
npm run dev            # log should say: [db] MongoDB connected
npm run seed:categories  # seeds 10 default categories (idempotent)
```

On Render (Step 6), set the same `MONGODB_URI` (with the real password)
and `JWT_SECRET` in the service's Environment settings instead of a file.

Local verification without Atlas: `cd server && npm run test:db` runs the
real connection + seed code against an in-memory MongoDB.

## Authentication (Step 3 — done)

Real auth is implemented end to end:

- API: `POST /api/auth/signup|login|logout|forgot-password|reset-password`,
  `GET /api/auth/me`. Passwords are bcrypt-hashed; sessions are stateless
  JWTs sent as `Authorization: Bearer <token>` (7-day expiry), signed with
  `JWT_SECRET` from the environment (dev-only fallback with a warning when
  unset; hard error in production).
- Signup creates the user plus four zero-balance wallets (Bank, Cash,
  JazzCash, EasyPaisa) and ensures the 10 shared default categories exist.
- Login and forgot-password responses never reveal whether an email is
  registered; auth routes are rate-limited.
- Password reset tokens are stored SHA-256-hashed with a 1-hour expiry and
  are single-use. **Email delivery is stubbed** (`server/src/lib/mailer.ts`):
  in development the reset link is logged and kept in an in-memory outbox;
  in production nothing token-like is logged. Real email (e.g. Resend/SMTP)
  is wired in a later step.
- Client: approved auth design ported (full charcoal/orange background,
  headline, coloured stat chips, white floating form card), forms wired to
  the API with validation/loading states, `/app` routes protected, logout
  returns to the landing page. The landing page is a minimal hero port for
  now; the full approved landing page is ported with the screens in Step 4.

Verify locally without Atlas: `cd server && npm run test:auth` runs the real
API against an in-memory MongoDB (16 checks: signup, default accounts and
categories, /me, duplicate email, validation, wrong/unknown login, forgot,
reset, single-use token, new-password login, logout).

## Real data for every screen (Step 4 — done)

All endpoints require `Authorization: Bearer <token>`, are strictly
scoped to the signed-in user (another user's id returns 404, never
403), validate with zod, and return `{ message, fields }` errors.
Money is rounded to 2 decimal places on every balance change.

- Accounts: `GET/POST /api/accounts`, `PUT/DELETE /api/accounts/:id`
  (delete returns 409 while the account has transactions), and
  `POST /api/accounts/transfer`. A transfer moves balances and is
  recorded as one `type: 'transfer'`, category `Transfer` transaction —
  never counted as income or expense. Same-account transfers and
  amounts above the source balance return 400.
- Categories: `GET /api/categories` (10 shared defaults + your own),
  `POST /api/categories` (409 on a duplicate of your own, case-insensitive).
- Transactions: `GET /api/transactions` with `search` (note/merchant/
  category), `type`, `category`, `accountId`, `from`, `to`, `page`,
  `limit`, plus income/expense `totals` over the filtered set
  (transfers excluded). `POST/PUT/DELETE /api/transactions[/:id]` keep
  balances in step: edit reverses the old effect and applies the new
  one (including account changes); delete reverses. Transfers cannot
  be edited (400); deleting one reverses both accounts.
- Budgets: `GET/POST/PUT/DELETE /api/budgets[/:id]`. `spent` is the
  current month's expenses in the category (current week Mon–Sun for
  weekly budgets); status is `safe` under 80%, `warning` at 80–100%,
  `over` above the limit. A budget with category `Overall` counts all
  expenses and is returned both in the list and as `overall`.
- Goals: `GET/POST/PUT/DELETE /api/goals[/:id]` and
  `POST /api/goals/:id/contribute`. **Choice:** contributing without an
  `accountId` only increases the goal's saved amount; with an
  `accountId` that account is deducted and a `type: 'transfer'`,
  category `Goal Contribution` transaction (note `Goal: <name>`) is
  recorded, so it shows in history but never counts as an expense.
  Deleting that transaction reverses both the account and the goal.
- Bills: `GET/POST/PUT/DELETE /api/bills[/:id]`, sorted by due date,
  with status `paid` / `overdue` (due before today) / `due-soon` (due
  today to +3 days) / `upcoming`. `POST /api/bills/:id/pay` and
  `/unpay`. **Choice:** paying without an `accountId` only marks the
  bill paid (with `paidAt`); paying with one also creates an expense
  transaction (category = the bill's category or `Bills`, merchant =
  bill name) and deducts that account. The transaction reference is
  stored on the bill, so unpay reverses exactly it; deleting that
  expense transaction manually also un-pays the bill. Paying a
  recurring bill creates next month's unpaid copy once (an
  unpay/re-pay cycle does not duplicate it, and unpay does not remove
  an already-created copy).
- Reports: `GET /api/reports?months=6` (monthly income/expenses/saved
  series, current-month category breakdown, top merchants with
  merchant → note → category fallback, totals over the series) and
  `GET /api/reports/export.csv?from&to` (complete history including
  transfers, amounts positive with a `type` column).
- Insights: `GET /api/insights` — health score, 84-day expense
  heatmap, plain-language insight cards, and last-90-days totals.
  The health score is explainable and weighted (savings rate 35,
  budget control 25, bills on time 20, impulse spending 20) over the
  last 90 days; it returns `not-enough-data` with a null score when
  there are fewer than 5 income/expense transactions or no income.
  Impulse spending is the share of expenses that are small
  Shopping/Entertainment/Food purchases (at or below the median
  expense amount). Exact formulas are documented in
  `server/src/lib/finance.ts`.
- Dashboard: `GET /api/dashboard` (total balance, current-month
  income/expenses/saved, accounts, 5 recent transactions, overall
  budget, goals, next 5 unpaid bills, health summary, category
  breakdown with colours).
- Settings: `GET/PATCH /api/settings` (name, currency, light/dark
  theme, notification toggles; email is read-only).

Verify locally without Atlas: `cd server && npm run test:step4` runs
the real API against an in-memory MongoDB (69 checks: balance maths,
transfers, budgets, goal contributions, bill pay/unpay/recurring,
reports + CSV, health ready/not-enough-data, settings, and two-user
isolation).

Client (Step 4): full approved landing page (Preview-labelled sample
numbers only there) and Dashboard, Transactions, Accounts, Budgets,
Goals, Bills, Reports, Insights and Settings all read/write the real
API with loading/empty/error states, toasts, animated cards, sidebar on
desktop and bottom navigation on mobile. Settings (name, currency,
theme, notifications) persist via `GET/PATCH /api/settings`.

Verify: `cd server && npm run test:step4` (69 checks, in-memory MongoDB)
plus `npm run test:auth` and `npm run test:db`; `cd client && npm run build`.

## Roadmap

1. ✅ Code structure
2. ✅ MongoDB Atlas connection (wiring + seed; real password stays with Umer)
3. ✅ Real authentication (signup / login / forgot + reset password)
4. ✅ Real data for every screen (APIs + full landing page + all 9 app
   screens wired to real data; new users start at zero with empty states)
5. Insights polish + real AI Copilot (done — see below; activates when
   `GEMINI_API_KEY` is set on the server) + real reset email (pending)
6. Go live: GitHub + Vercel (frontend) + Render (API) — only with approval
7. Portfolio entry + case study — only with approval

## AI Copilot (real, Google Gemini + optional Groq fallback)

The Insights screen has a real AI Copilot chat. `POST /api/copilot`
(authenticated, user-scoped, rate-limited) builds a compact summary of
the signed-in user's own data — this/last month income and expenses by
category, budgets, goals, unpaid bills, account balances, health score,
top merchants and savings rate — and sends it with the question to
Google Gemini. The model is instructed to answer only from that summary,
in English, with no invented numbers. The landing page chat stays a
labelled Preview with sample numbers.

The API key is **server-only**: it is read from the `GEMINI_API_KEY`
environment variable and never reaches the browser, the repo, or chat.
Without a key the API returns `503 { code: "AI_NOT_CONFIGURED" }` and
the UI shows an honest setup-needed message — answers are never faked.

To switch it on (free, no card):

1. Go to Google AI Studio (https://aistudio.google.com), sign in, choose
   **Get API key → Create API key**, and copy the key. Keep it private.
2. Locally: put `GEMINI_API_KEY=<key>` in `server/.env`.
   Live: in the Vercel project, open **Settings → Environment Variables**,
   add `GEMINI_API_KEY` with the key as the value, then redeploy.
3. Optional: set `GEMINI_MODEL` to force a specific model first.
   Otherwise the server discovers which models the key can actually
   call (`GET /v1beta/models`, cached ~10 minutes), prefers
   flash-lite/flash models, and falls back through them — with a
   hardcoded chain only if discovery itself fails.
4. Optional free fallback: create a Groq key at
   https://console.groq.com (API Keys, no card for the free tier) and
   set `GROQ_API_KEY` in the same place. If Gemini fails, Groq
   (`llama-3.3-70b-versatile`, override with `GROQ_MODEL`) answers
   instead. Either key alone also works; neither is ever required
   beyond one of them. Keys stay server-only — never in chat.

Verify locally without a real key: `cd server && npm run test:copilot`
runs the endpoint against in-memory MongoDB and a local mock Gemini
server (auth, validation, missing-key 503, grounded payload, provider
success/error, two-user isolation).
