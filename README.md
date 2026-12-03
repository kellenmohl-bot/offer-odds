# Offer Odds

An investment banking recruiting pipeline planner. It estimates your odds of landing at least one offer and finds the best way to split limited weekly hours between cold applications and networking across firm tiers.

Built by Kellen Mohl for the TO 301 optional AI project (Ross School of Business, Fall 2026).

**Live site:** https://kellenmohl-bot.github.io/offer-odds/

## TO 301 concepts used
| Concept | Where |
|---|---|
| Conditional probability (M2D2) | Funnel tab: P(offer) = P(1st round) x P(superday given 1st round) x P(offer given superday) |
| Independence (M2D3) | Applications treated as independent trials |
| Binomial distribution (M3D1, M3D2) | Offer Odds tab: P(X >= 1) = 1 - (1 - p)^n, E[X], SD, apps needed for a target |
| Integer programming (M1D4) | Optimizer tab: integer numbers of cold and networked applications per tier, within an hours budget |
| Sensitivity analysis (M1D3, M1D4) | Sensitivity tab: re-solves across weekly hour budgets, like Solver Table |

## Files
- `index.html`: the app
- `style.css`: styling
- `app.js`: reads inputs, draws tables and charts
- `math.js`: all math (pure functions, no page code)
- `tests.js` + `tests.html`: validation tests (open `tests.html` in a browser)
- `lib/`: Chart.js 4.6.2 and javascript-lp-solver 1.2.0, bundled so the site works offline

## Validation
`tests.html` checks `math.js` against worked examples from the M3D2 slides (for example, n = 50 and p = 0.2 gives P(X >= 5) = 0.9815) and checks the optimizer against brute-force enumeration of every possible plan on small cases. All 24 tests pass.

## Run it
Double-click `index.html`. No install, no server.

## Deploy (GitHub Pages)
1. Create a public GitHub repo called `offer-odds` and upload every file in this folder (keep the `lib` folder).
2. In the repo, go to Settings, then Pages. Under "Build and deployment", pick "Deploy from a branch", branch `main`, folder `/ (root)`, and save.
3. After a minute your site is live at `https://<your-username>.github.io/offer-odds/`.
