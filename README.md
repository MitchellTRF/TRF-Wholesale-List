# TRF Wholesale List

Weekly wholesale availability builder for Twisted River Farm.
Live: https://mitchelltrf.github.io/TRF-Wholesale-List/

React + Vite + Supabase (project MitchellTRF). Rebuilt Dec 2026 from the
published build's source map (the original CRA project wasn't in the repo).

## Run / deploy (on the Mac)
    npm install        # first time only
    npm run dev        # local preview at http://localhost:5173/TRF-Wholesale-List/
    npm run deploy     # builds and pushes to the gh-pages branch

## Database changes
SQL files in `supabase/` are run by hand, in order, in the Supabase
dashboard: SQL Editor > New query > paste > Run. Each file says what to do
before running it.

- 001_lockdown_and_saved_weeks.sql — login required for everything,
  items archive instead of delete, each week's list is saved and starts as a
  copy of the previous week.
- 002_accounts_and_orders.sql — buyer accounts with private order codes,
  online orders (buyers go only through get_order_form / submit_order),
  prices as numbers, a real cutoff time per week (Sunday noon before delivery).

## Buyer ordering
Each account has an order code. Its link is `<app>/?o=<code>`. Put the code
in each wholesale contact's Mailchimp merge field ORDERCODE; the weekly text
uses `*|ORDERCODE|*`. Ordering opens when a week is marked sent and closes
at that week's cutoff.

## Roadmap
1. Saved weekly list + lock-down — v2.0
2. Buyer accounts, order page, orders view, numeric prices — v3.0
3. Order notification emails (to Steve, confirmation to buyer)
4. Crops grouped with pack sizes, "usual months" sorting
5. App-built HTML email with "Order this week" / "Reply with order" buttons
