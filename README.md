# Offer Odds

An investment banking recruiting planner. You answer five quick questions, and the algorithm builds a networking-first bank list with rough estimated odds of landing at least one offer.

Built by Kellen Mohl.

**Live app:** https://offer-odds.lovable.app/

These are rough illustrative estimates of where a typical candidate with your profile stands, not a prediction to bank on. No bank publishes its interview or offer rates.

## How it works
1. **About you (predict):** school type, GPA, year, best experience, and hours per week. The first four go into a multiple regression (dummy variables, ln of first-round rate) fitted on 1,500 **simulated** candidates. Each answer's multiplier is e^b versus the average applicant (1.0×), and the product is capped between 0.3× and 2.5×.
2. **Your target list:** the algorithm picks which of 63 built-in banks to network with and apply to, to maximize expected offers within your hours (12 weeks, 1.5 hours per application plus each bank's networking hours). Every recommended application includes networking. Nothing is cold.
3. **Your odds:** My Plan shows the chance of at least one offer for the banks you pin. With nothing pinned it asks you to pin banks, and if your pinned banks need more hours than you have it warns you.
4. **Adjust it:** pin banks you want to keep, remove ones you don't, and see what's "not this cycle." The What if page shows how more hours or a stronger profile would change your odds.
5. **Log your networking:** for any bank, record the calls you've had (none, 1–3, 4+) and how they went (bad, average, good). That bank's first-round chance is multiplied by 1 + weight × effect, where the weight is bigger at banks where networking matters more. More and better calls help, 1–3 good calls beat 4+ average ones, and bad calls lower your odds. The optimizer re-plans with the new odds.

## Concepts used
| Concept | Where |
|---|---|
| Multiple regression | Prediction model: ln(first-round rate) on school, GPA, year and experience dummies, fitted by least squares on simulated data |
| Conditional probability | P(offer) = P(1st round) × P(superday given 1st round) × P(offer given superday) |
| Independence | Applications treated as independent trials |
| Binomial distribution | P(X ≥ 1) = 1 − (1 − p)^n, E[X], SD, applications needed for a target |
| Integer programming | 0/1 knapsack per bank (network + apply, or skip) within an hours budget |
| Sensitivity analysis | What if page re-solves across weekly hour budgets and profile changes |

## Files
- `index.html`: redirects to the live app
- `math.js`: all math (pure functions). The live app uses this same file.
- `firms.js`: built-in bank profiles (data only, estimates)
- `tests.js` + `tests.html`: validation tests (open `tests.html` in a browser)
- `app.js`, `style.css`: the earlier single-page version (kept for reference)
- `lib/`: Chart.js and javascript-lp-solver, bundled so the tests work offline

## Validation
`tests.html` runs 92 checks: least-squares fits against hand-worked examples, that the regression recovers the effects used to simulate the data (within 10%), textbook binomial examples (for example, n = 50 and p = 0.2 gives P(X ≥ 5) = 0.9815), the optimizer against brute-force enumeration on small cases, the profile multiplier and its caps, that network-only plans never contain a cold application, that pinned and removed banks are respected, that a stronger profile gives higher odds, that logged calls follow the networking rules, that search finds banks by short name and lists bigger banks first, and that the full bank list solves quickly. All tests pass.
