# COSTUM TAILOR

Bespoke tailoring platform for men and women: a customer website, admin and workshop dashboards, and one Supabase (Postgres) backend. Built for Morocco first: MAD, French / Arabic (RTL) / English, cm or inches.

| Part | Path | Stack |
|---|---|---|
| Database, security, business logic | `supabase/` | Postgres 15+, Row Level Security, SQL functions (RPC) |
| Shared code (types, i18n, pricing display, measurement checks) | `packages/shared` | TypeScript, zod, vitest |
| Web: customer site, `/admin`, `/workshop` | `apps/web` | Next.js 16, React 19, Tailwind 4, @supabase/ssr |
| Mobile (iOS / Android) | `apps/mobile` | Expo SDK 58, expo-router, same Supabase backend |

Key rules the code enforces:
- **Prices are never computed in the browser.** `price_quote` and `place_order` (SQL) validate every option and fabric and compute totals on the server.
- **Measurements and photos are private personal data** (law 09-08, CNDP). Only the customer, and staff with the right permission or an assigned order, can read them. They are never exported in bulk.
- **No card data is stored.** Online card payment (CMI, Stripe) is disabled until merchant credentials are configured and tested.
- **Demo data is labelled.** Everything loaded by `supabase/demo.sql` has `is_demo = true` and shows a "Démo" badge.

## 1. Local setup

Requirements: Node 20+, pnpm 10, and (for database tests) PostgreSQL 15+ binaries.

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # then fill in the two Supabase values
pnpm dev                                       # http://localhost:3000
```

### Environment variables (`apps/web/.env.local`, and Vercel project settings)

| Name | Value | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **publishable** key (`sb_publishable_…`) | No (public by design, protected by RLS) |
| `NEXT_PUBLIC_SITE_URL` | public URL of the site, e.g. `https://costum-tailor.vercel.app` | No |

Never put the Supabase **secret / service_role** key in the web app or in this repository. The app does not need it.

## 2. Database

Migrations live in `supabase/migrations/`, reference data in `supabase/seed.sql`, demo catalogue in `supabase/demo.sql`.

**Deploy (GitHub Actions)**: `.github/workflows/supabase-deploy.yml` runs the database tests, then `supabase db push`.
- Repository secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
- Optional repository variable: `SUPABASE_PROJECT_REF` (defaults to the current project).
- Runs on every push that changes `supabase/**`, or manually (Actions → Supabase deploy → Run workflow, with "load demo catalogue" on or off).

**Tests**: `pnpm db:test` starts a throwaway local Postgres, applies a small Supabase stub (auth, storage), all migrations and seeds, then runs `supabase/tests/rls_and_flows.sql`.

**First administrator**: create an account on the site, then in the Supabase dashboard → SQL editor:
```sql
update public.profiles set role = 'super_admin' where email = 'you@example.com';
```
After that, add team members from `/admin/employees` (they first sign up as customers).

**Clients who come to the shop**: `/admin/customers` → *Nouveau client (boutique)* registers a client with no online account (consent required). Staff then enter the measurements and can place an in-shop order from the client's page.

**Supabase Auth settings** (dashboard → Authentication → URL configuration):
- Site URL: your public site URL.
- Redirect URLs: `https://<your-domain>/auth/callback` (and `http://localhost:3000/auth/callback` for local work).

## 3. Web deployment (Vercel)

1. vercel.com/new → import the GitHub repository.
2. **Root Directory: `apps/web`**. Framework is detected as Next.js; pnpm is detected from the root lockfile.
3. Add the environment variables above, then Deploy.
4. Put the Vercel URL in Supabase Auth settings (section 2).

### Alternative: Hostinger (Web App)

The workflow `.github/workflows/hostinger-branch.yml` publishes a self-contained copy of the web app (npm, no workspace) to the **`hostinger`** branch on every push to `main`.
In Hostinger: Websites → Create site → **Web App** → Import Git repository → this repo, branch **`hostinger`**, framework **Next.js**, root directory `/`, package manager **npm**, Node **22**, and the three environment variables above. Auto-deployment then follows every push. `NEXT_PUBLIC_*` variables need a redeploy after a change.

## 4. Mobile app (Expo)

Version 1 covers: catalogue (men / women), product details with fabrics and needed measurements, sign-in and sign-up, order tracking with the status timeline, measurement profiles (read), language switch FR / AR / EN, sign-out. Customizing a garment, editing measurements and booking appointments open the matching page of the website in an in-app browser, so pricing stays server-side and there is one configurator to maintain.

```bash
cp apps/mobile/.env.example apps/mobile/.env.local   # same Supabase URL + publishable key, plus the public site URL
pnpm --filter @ct/mobile start                       # scan the QR code with Expo Go
```

Store builds use EAS (needs an Expo account, an Apple Developer account for iOS and a Google Play account for Android):
`npx eas-cli@latest build --platform all`. Bundle id / package: `ma.costumtailor.app` (change in `app.json` if needed).

## 5. Roles and permissions

| Role | Can do |
|---|---|
| customer | own profile, measurements, orders, appointments |
| support | see all orders and customers, manage appointments, see payments |
| tailor | workshop: only orders assigned to them, measurement review, notes, task status |
| workshop_manager | all orders, assign work, verify measurements, appointments, customers |
| admin / super_admin | everything, including catalogue, payments, team, settings |

Permissions are checked in the database (RLS policies and SQL functions), not only in the UI. A role can never be raised above the rank of the person changing it.

Order workflow (12 statuses, transitions and allowed roles configurable in `order_status_transitions`):
received → measurements pending → measurements approved → fabric preparation → in production → quality control → fitting → (alterations required) → ready → shipped → delivered, plus cancelled.

## 6. Integrations that still need credentials or decisions

Nothing below is simulated. Each one is off until configured.

| Integration | Status | What is needed |
|---|---|---|
| CMI (Moroccan card payment) | Disabled ("requires configuration") | Merchant contract with a Moroccan bank, CMI client ID + store key, a server-side callback route with hash verification. Then enable in `/admin/settings`. |
| Stripe | Disabled | Stripe availability for a Moroccan entity must be confirmed (Stripe does not list Morocco as a supported business country at the time of writing; usually requires a foreign entity). Then keys + webhook route. |
| Transactional email (order updates) | Supabase default auth emails only | SMTP provider (e.g. Brevo, Postmark, Resend) set in Supabase Auth → SMTP, and an email sender for order notifications. In-app notifications already work. |
| WhatsApp / SMS notifications | Not built | WhatsApp Business API provider account. |
| Conversion-rate analytics | Shown as "not configured" | A traffic analytics tool (e.g. Plausible, GA4). Every other KPI is computed from real orders. |
| Invoice legal identifiers | Empty | Fill ICE, IF, RC, Patente in `/admin/settings`. Until then the PDF says it is not a valid tax invoice. VAT breakdown to confirm with an accountant. |
| CNDP declaration | To file | Processing of body measurements and customer photos must be declared to the CNDP before launch. The privacy and terms pages are drafts to review with a lawyer. |
| Product photography | Demo SVG illustrations | Real photos: upload from `/admin/products/<id>`. |
| Real catalogue (fabrics, prices) | Demo only | Replace demo products and fabrics, then run the deploy workflow without the demo option (or set demo items inactive). |

## 7. Project scripts

```bash
pnpm dev          # web dev server
pnpm build        # production build of the web app
pnpm typecheck    # TypeScript in every package
pnpm test         # unit tests (packages/shared)
pnpm db:test      # database security and flow tests (needs Postgres binaries)
```

See `docs/TEST-REPORT.md` for what is tested and what still needs a live check.
