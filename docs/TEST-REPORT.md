# Test report

Date: 2026-12-04. Commit: see `git log`.

## Automated, passing

**Database (`pnpm db:test`, also run in CI before every deploy): all passing**
1. Anonymous visitor: can read the active catalogue and public settings. Cannot read customers, orders or measurements, or call staff functions. Can only subscribe to the newsletter (email + language).
2. Customer measurements: range checks, gender checks, history recorded, a customer edit removes the "verified" flag, customers cannot verify themselves.
3. Pricing engine: base price + fabric + option supplements; rejects unknown products, inactive fabrics, fabrics not offered for the product, missing required options, too many values, text over the limit.
4. Placing an order: prices recomputed on the server, measurement snapshot frozen per item, missing measurements rejected, disabled payment methods rejected, deposit and estimated date set, history and notification written.
5. Isolation: a second customer sees nothing of the first one (orders, items, measurements, snapshots, payments, notifications).
6. Workshop: a tailor sees only orders assigned to them, cannot jump statuses, cannot approve production before measurements are approved.
7. Customer view of progress follows status changes.
8. Payments: only staff with `payments.manage`, cannot exceed the balance, refunds cannot exceed what was paid, paid totals kept in sync, invoice numbering.
9. Appointments: only free slots inside opening hours, at least 2 hours ahead, no double booking, at most 3 upcoming per customer, customer can cancel own appointment.
10. Roles and storage: no self-promotion, no promotion above own rank, private storage files only readable by their owner.
11. Shop (walk-in) clients: only staff with `measurements.manage` can register one, and only with the client's recorded consent. Staff enter their measurements. Only staff with `orders.manage` can place an in-shop order, priced on the server and only with that client's own profile. Customers and tailors without permission cannot see these clients.

**Shared package (`pnpm test`): 7 / 7 passing**: measurement range and unit conversion, money formatting in MAD for FR/AR/EN, RPC error mapping, and a check that the FR, AR and EN dictionaries have exactly the same keys.

**Type checking and build**: `tsc --noEmit` clean in every package, `next build` succeeds (51 routes).

**Mobile**: `tsc --noEmit` clean, Android JavaScript bundle exports successfully (`expo export`). Not yet run on a device.

## Deployed

- Database schema, seed and labelled demo catalogue deployed to the Supabase project through GitHub Actions (green).

## Not yet verified (needs the deployed site)

The build environment used for development cannot reach supabase.co, so the web app has not yet been clicked through against the live database. To check on the Vercel deployment:
- Sign-up, email confirmation, sign-in, password reset (depends on Supabase Auth URL settings).
- Configurator live price, bag, checkout, order confirmation.
- Measurement profile creation in guided and manual modes.
- Appointment booking.
- Admin: create product with photo upload, change order status, record payment, issue invoice and open the PDF, CSV export.
- Workshop: assigned order view, measurement review, technical sheet PDF.
- Arabic (RTL) layout on mobile.

Online card payments, emails and WhatsApp are not tested because they are not configured (see README section 6).
