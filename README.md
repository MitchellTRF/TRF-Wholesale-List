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

## Roadmap
1. Saved weekly list + lock-down  ← v2.0 (this)
2. Crops with pack sizes, numeric prices, "usual months"
3. Buyer order page (per-account link) + orders view (harvest totals, pack lists)
4. App-built email with "Order this week" / "Reply with order" buttons
