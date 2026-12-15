/*
 * Offer Odds: validation tests
 * Checks math.js against textbook worked examples
 * and checks the integer program solver against brute-force enumeration.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OfferTests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function runTests(M) {
    const results = [];
    function check(name, actual, expected, tol) {
      const pass = Math.abs(actual - expected) <= tol;
      results.push({ name, actual, expected, tol, pass });
    }

    // Textbook example: X ~ Binomial(n = 50, p = 0.2)
    check("Textbook example: P(X = 5), n=50, p=0.2", M.binomPMF(5, 50, 0.2), 0.0295, 0.0005);
    check("Textbook example: P(X <= 5), n=50, p=0.2", M.binomCDF(5, 50, 0.2), 0.0480, 0.0005);
    check("Textbook example: P(X < 5), n=50, p=0.2", M.binomCDF(4, 50, 0.2), 0.0185, 0.0005);
    check("Textbook example: P(X > 5), n=50, p=0.2", 1 - M.binomCDF(5, 50, 0.2), 0.9520, 0.0005);
    check("Textbook example: P(X >= 5), n=50, p=0.2", 1 - M.binomCDF(4, 50, 0.2), 0.9815, 0.0005);

    // Textbook baseball example: n = 6 batters, p = 0.25
    const s = M.binomStats(6, 0.25);
    check("Textbook example: E[X], n=6, p=0.25", s.mean, 1.5, 1e-9);
    check("Textbook example: SD[X], n=6, p=0.25", s.sd, 1.06, 0.005);
    check("Textbook example: P(X >= 3)", 1 - M.binomCDF(2, 6, 0.25), 0.17, 0.005);
    check("Textbook example: P(Y >= 4), n=5, p=0.17", 1 - M.binomCDF(3, 5, 0.17), 0.004, 0.0005);

    // P(at least one) shortcut matches 1 - P(X = 0)
    check("P(X >= 1) = 1 - P(X = 0), n=20, p=0.03", M.probAtLeastOne(20, 0.03), 1 - M.binomPMF(0, 20, 0.03), 1e-12);

    // Applications needed: p = 0.05, target 0.80 -> ln(0.2)/ln(0.95) = 31.38 -> 32
    check("Apps needed for 80% at p=0.05", M.appsNeeded(0.05, 0.8), 32, 0);
    check("32 apps clears 80%", M.probAtLeastOne(32, 0.05) >= 0.8 ? 1 : 0, 1, 0);
    check("31 apps misses 80%", M.probAtLeastOne(31, 0.05) < 0.8 ? 1 : 0, 1, 0);

    // Pipeline with equal probabilities must equal the binomial
    const probs = new Array(12).fill(0.1);
    const dist = M.pipelineDistribution(probs);
    check("Pipeline = binomial: P(K = 2), n=12, p=0.1", dist[2], M.binomPMF(2, 12, 0.1), 1e-12);
    check("Pipeline = binomial: P(K >= 1)", M.pipelineAtLeastOne(probs), M.probAtLeastOne(12, 0.1), 1e-12);
    check("Pipeline distribution sums to 1", dist.reduce((a, b) => a + b, 0), 1, 1e-12);

    // Funnel: 0.2 x 0.4 x 0.3 = 0.024
    const f = M.funnel({ p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3 });
    check("Funnel: networked P(offer per app) = 0.2 x 0.4 x 0.3", f.net, 0.024, 1e-12);
    check("Funnel: cold P(offer per app) = 0.05 x 0.4 x 0.3", f.cold, 0.006, 1e-12);

    // Integer program vs brute force on small hand-checkable cases
    const smallCases = [
      {
        name: "IP case A (2 tiers, 10 hrs)",
        g: { hoursPerWeek: 10, weeks: 1, hoursPerApp: 1 },
        tiers: [
          { firms: 3, p1Cold: 0.1, p1Net: 0.4, pSuperday: 0.5, pOffer: 0.5, netHours: 3, minApps: 0 },
          { firms: 4, p1Cold: 0.2, p1Net: 0.5, pSuperday: 0.5, pOffer: 0.4, netHours: 2, minApps: 0 },
        ],
      },
      {
        name: "IP case B (3 tiers, 14 hrs, min apps)",
        g: { hoursPerWeek: 7, weeks: 2, hoursPerApp: 1.5 },
        tiers: [
          { firms: 3, p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3, netHours: 6, minApps: 1 },
          { firms: 4, p1Cold: 0.08, p1Net: 0.25, pSuperday: 0.45, pOffer: 0.35, netHours: 4, minApps: 0 },
          { firms: 5, p1Cold: 0.12, p1Net: 0.3, pSuperday: 0.5, pOffer: 0.4, netHours: 3, minApps: 0 },
        ],
      },
    ];
    smallCases.forEach((c) => {
      const solver = M.solvePlan(c.tiers, c.g);
      const brute = M.bruteForce(c.tiers, c.g);
      check(c.name + ": solver matches brute force (expected offers)", solver.expected, brute.expected, 1e-9);
      check(c.name + ": plan stays within hours", solver.hoursUsed <= solver.H + 1e-9 ? 1 : 0, 1, 0);
    });

    // Hand check of case A (budget 10 hrs):
    //   Tier 1: cold 0.1 x 0.25 = 0.025 (1 hr), networked 0.4 x 0.25 = 0.10 (4 hrs)
    //   Tier 2: cold 0.2 x 0.20 = 0.040 (1 hr), networked 0.5 x 0.20 = 0.10 (3 hrs)
    //   Best per hour: tier 2 cold (0.040/hr), then upgrading a tier 2 app to networked
    //   (+0.06 for +2 hrs = 0.030/hr). 4 tier 2 apps, 3 of them networked = 10 hrs:
    //   1 x 0.04 + 3 x 0.10 = 0.34 expected offers.
    const a = M.solvePlan(smallCases[0].tiers, smallCases[0].g);
    check("IP case A: hand-checked optimum = 0.34 expected offers", a.expected, 0.34, 1e-9);
    check("IP case A: plan = tier 2, 1 cold + 3 networked", a.plan[1].cold === 1 && a.plan[1].net === 3 && a.plan[0].cold + a.plan[0].net === 0 ? 1 : 0, 1, 0);

    // ---------- Specific firms ----------
    const bb = { name: "BB", firms: 10, p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3, netHours: 6, minApps: 0 };
    const avgFirm = M.firmOdds({ name: "Avg", difficulty: 3, network: "Medium" }, bb);
    check("Firm: difficulty 3 + Medium networking = tier odds (cold)", M.funnel(avgFirm).cold, M.funnel(bb).cold, 1e-12);
    check("Firm: difficulty 3 + Medium networking = tier odds (networked)", M.funnel(avgFirm).net, M.funnel(bb).net, 1e-12);
    const hard = M.firmOdds({ name: "Hard", difficulty: 5, network: "High" }, bb);
    check("Firm: difficulty 5 halves P(1st round, cold): 0.05 x 0.5", hard.p1Cold, 0.025, 1e-12);
    check("Firm: difficulty 5 + High: P(1st round, net) = 0.2 x 0.5 x 1.15", hard.p1Net, 0.115, 1e-12);

    // Empty firm list gives the exact same plan as tier-only mode
    const defTiers = [
      { name: "Bulge Bracket", firms: 10, p1Cold: 0.05, p1Net: 0.2, pSuperday: 0.4, pOffer: 0.3, netHours: 6, minApps: 5 },
      { name: "Elite Boutique", firms: 8, p1Cold: 0.04, p1Net: 0.18, pSuperday: 0.35, pOffer: 0.3, netHours: 6, minApps: 0 },
      { name: "Middle Market", firms: 20, p1Cold: 0.08, p1Net: 0.25, pSuperday: 0.45, pOffer: 0.35, netHours: 4, minApps: 0 },
      { name: "Regional Boutique", firms: 25, p1Cold: 0.12, p1Net: 0.3, pSuperday: 0.5, pOffer: 0.4, netHours: 3, minApps: 0 },
    ];
    const defG = { hoursPerWeek: 8, weeks: 12, hoursPerApp: 1.5 };
    check("No named firms: same expected offers as tier-only",
      M.solvePlan(M.expandForSolver(defTiers, []), defG).expected, M.solvePlan(defTiers, defG).expected, 1e-9);

    // Tiers + named firms vs brute force, with a tier minimum and a must-apply firm
    const fTiers = [
      { name: "T1", firms: 3, p1Cold: 0.1, p1Net: 0.4, pSuperday: 0.5, pOffer: 0.5, netHours: 3, minApps: 2 },
      { name: "T2", firms: 3, p1Cold: 0.2, p1Net: 0.5, pSuperday: 0.5, pOffer: 0.4, netHours: 2, minApps: 0 },
    ];
    const fFirms = [
      { name: "Hard T1 firm", tierIndex: 0, difficulty: 5, network: "High", mustApply: true },
      { name: "Easy T2 firm", tierIndex: 1, difficulty: 1, network: "Medium" },
    ];
    const groups = M.expandForSolver(fTiers, fFirms);
    const fg = { hoursPerWeek: 12, weeks: 1, hoursPerApp: 1 };
    const fs = M.solvePlan(groups, fg), fb = M.bruteForce(groups, fg);
    check("Firms case: solver matches brute force (expected offers)", fs.expected, fb.expected, 1e-9);
    const decisions = M.planByFirm(groups, fs.plan);
    check("Firms case: every named firm gets exactly one decision (skip/cold/net)",
      Object.keys(decisions).length, fFirms.length, 0);
    check("Firms case: must-apply firm gets an application", decisions[0] !== "skip" ? 1 : 0, 1, 0);
    check("Firms case: tier minimum counts named + unnamed firms (T1 >= 2)",
      groups.reduce((a, gr, i) => a + (gr.tierIndex === 0 ? fs.plan[i].cold + fs.plan[i].net : 0), 0) >= 2 ? 1 : 0, 1, 0);
    check("Firms case: named firm uses up one of its tier's firms", groups[1].firms, 2, 0);

    // Identical firms are merged into one group; the optimum must equal one 0/1 pair per firm
    const twins = [0, 1, 2].map((k) => ({ name: "Twin " + k, tierIndex: 1, difficulty: 2, network: "High" }));
    const merged = M.expandForSolver(fTiers, twins);
    const split = [];
    fTiers.forEach((t, i) => {
      twins.filter((f) => f.tierIndex === i).forEach((f) => split.push(Object.assign(M.firmOdds(f, t), { firms: 1, tierIndex: i, minApps: t.minApps })));
      split.push(Object.assign({}, t, { firms: Math.max(0, t.firms - twins.filter((f) => f.tierIndex === i).length), tierIndex: i }));
    });
    check("Merged identical firms = one 0/1 pair per firm (brute force)",
      M.solvePlan(merged, fg).expected, M.bruteForce(split, fg).expected, 1e-9);

    // Full built-in firm list solves (guards against a slow branch-and-bound blow-up)
    if (typeof FIRM_DB !== "undefined") {
      const allFirms = FIRM_DB.map((f) => Object.assign({}, f, { tierIndex: defTiers.findIndex((t) => t.name === f.tier) }));
      const allGroups = M.expandForSolver(defTiers, allFirms);
      const t0 = Date.now();
      let ok = true;
      for (let h = 1; h <= 30; h++) ok = ok && M.solvePlan(allGroups, Object.assign({}, defG, { hoursPerWeek: h })).feasible;
      check("All " + FIRM_DB.length + " built-in firms: 30 solves finish under 2 s", ok && Date.now() - t0 < 2000 ? 1 : 0, 1, 0);
    }

    // ---------- Profile prediction (network for every job) ----------
    check("Profile: average applicant = 1.0x", M.profileMultiplier(M.AVERAGE_PROFILE).multiplier, 1, 1e-12);
    check("Profile: multiplier = product of the four factors (assumed set)",
      M.profileMultiplier({ school: "target", gpa: "3.8+", experience: "ibPe" }, M.PROFILE_FACTORS).multiplier, 1.3 * 1.2 * 1.35, 1e-12);
    const fm = M.FITTED_MODEL.factors;
    check("Profile: default multiplier uses the fitted regression factors",
      M.profileMultiplier({ school: "target", gpa: "3.8+", experience: "ibPe" }).multiplier, fm.school.target * fm.gpa["3.8+"] * fm.experience.ibPe, 1e-12);
    check("Profile: weakest profile is capped at 0.3x",
      M.profileMultiplier({ school: "nonTarget", gpa: "<3.2", year: "sophomore", experience: "none" }).multiplier, 0.3, 1e-12);
    check("Profile: P(1st round) never above 95%", M.predictTiers([{ p1Cold: 0.5, p1Net: 0.6 }], 2.5)[0].p1Net, 0.95, 1e-12);

    // ---------- Regression (prediction model) ----------
    // Textbook-style check: y = 2 + 3x fits exactly
    const lin = M.olsFit([[1, 1], [1, 2], [1, 3], [1, 4]], [5, 8, 11, 14]);
    check("Regression: exact line y = 2 + 3x, intercept", lin.coef[0], 2, 1e-9);
    check("Regression: exact line y = 2 + 3x, slope", lin.coef[1], 3, 1e-9);
    check("Regression: exact fit has R^2 = 1", lin.r2, 1, 1e-9);
    // Least squares on noisy points: x = 1..5, y = 2, 4, 5, 4, 5 -> slope 0.6, intercept 2.2
    const ls = M.olsFit([1, 2, 3, 4, 5].map((x) => [1, x]), [2, 4, 5, 4, 5]);
    check("Regression: least-squares slope = 0.6", ls.coef[1], 0.6, 1e-9);
    check("Regression: least-squares intercept = 2.2", ls.coef[0], 2.2, 1e-9);
    check("Regression: R^2 = 0.6", ls.r2, 0.6, 1e-9);
    // Simulated data are deterministic (same seed -> same data)
    const simA = M.simulateCandidates(50, 1), simB = M.simulateCandidates(50, 1);
    check("Simulated data: same seed gives identical data", JSON.stringify(simA) === JSON.stringify(simB) ? 1 : 0, 1, 0);
    check("Simulated data: 1,500 candidates", M.SIMULATED_DATA.length, 1500, 0);
    // The fitted model recovers the assumed effects within 0.1
    const worst = Math.max(...M.FITTED_MODEL.table.slice(1).map((r) => Math.abs(Math.log(r.multiplier / r.assumed))));
    check("Regression: every fitted multiplier within 10% of the effect used to simulate the data", worst < 0.1 ? 1 : 0, 1, 0);
    check("Regression: fitted baseline rate near the assumed 22%", M.FITTED_MODEL.baseRate, 0.22, 0.03);
    check("Regression: average applicant still = 1.0x", M.profileMultiplier(M.AVERAGE_PROFILE).multiplier, 1, 1e-12);

    // Network-only knapsack vs brute force on a small case (named banks only)
    const nFirms = [
      { name: "A", tierIndex: 0, difficulty: 5, network: "High" },
      { name: "B", tierIndex: 0, difficulty: 3, network: "Medium" },
      { name: "C", tierIndex: 1, difficulty: 2, network: "High" },
      { name: "D", tierIndex: 1, difficulty: 2, network: "High" },
      { name: "E", tierIndex: 1, difficulty: 1, network: "Low", mustApply: true },
    ];
    const nGroups = M.expandForSolver(fTiers, nFirms, { networkOnly: true, namedOnly: true, ignoreTierMins: true });
    const ng = { hoursPerWeek: 11, weeks: 1, hoursPerApp: 1 };
    const ns = M.solvePlan(nGroups, ng);
    check("Network only: solver matches brute force", ns.expected, M.bruteForce(nGroups, ng).expected, 1e-9);
    check("Network only: no cold applications in the plan", ns.plan.every((p) => p.cold === 0) ? 1 : 0, 1, 0);
    check("Network only: no unnamed 'other firms' groups", nGroups.every((gr) => gr.kind === "firm") ? 1 : 0, 1, 0);
    check("Network only: identical banks C and D merged into one group", nGroups.length, 4, 0);
    const nd = M.planByFirm(nGroups, ns.plan);
    check("Network only: pinned bank E is chosen", nd[4] === "net" ? 1 : 0, 1, 0);

    // ---------- Networking you've already done ----------
    const nmul = (net, calls, quality) => M.networkingMultiplier(net, { calls, quality });
    check("Networking: no calls yet = no change (1.0x)", nmul("High", "0", "good"), 1, 1e-12);
    check("Networking: no history = no change (1.0x)", M.networkingMultiplier("High", null), 1, 1e-12);
    check("Networking: 1-3 average calls at a Medium bank = 1.10x", nmul("Medium", "1-3", "average"), 1.1, 1e-12);
    check("Networking: 4+ good calls at a High bank = 1 + 1.5 x 0.45", nmul("High", "4+", "good"), 1.675, 1e-12);
    check("Networking: more calls help (4+ average > 1-3 average)", nmul("Medium", "4+", "average") > nmul("Medium", "1-3", "average") ? 1 : 0, 1, 0);
    check("Networking: more calls help (4+ good > 1-3 good)", nmul("Medium", "4+", "good") > nmul("Medium", "1-3", "good") ? 1 : 0, 1, 0);
    check("Networking: good calls beat average calls", nmul("Medium", "1-3", "good") > nmul("Medium", "1-3", "average") ? 1 : 0, 1, 0);
    check("Networking: 1-3 good calls beat 4+ average calls", nmul("Medium", "1-3", "good") > nmul("Medium", "4+", "average") ? 1 : 0, 1, 0);
    check("Networking: bad calls lower your odds", nmul("Medium", "1-3", "bad") < 1 && nmul("Medium", "4+", "bad") < nmul("Medium", "1-3", "bad") ? 1 : 0, 1, 0);
    check("Networking: effect is bigger where networking matters more (High > Medium > Low)",
      nmul("High", "4+", "good") > nmul("Medium", "4+", "good") && nmul("Medium", "4+", "good") > nmul("Low", "4+", "good") ? 1 : 0, 1, 0);
    // Banks with different call histories must not be merged into one solver group
    const hFirms = [
      { name: "A", tierIndex: 1, difficulty: 2, network: "High", history: { calls: "4+", quality: "good" } },
      { name: "B", tierIndex: 1, difficulty: 2, network: "High" },
      { name: "C", tierIndex: 1, difficulty: 2, network: "High", history: { calls: "1-3", quality: "bad" } },
    ];
    const hGroups = M.expandForSolver(fTiers, hFirms, { networkOnly: true, namedOnly: true, ignoreTierMins: true });
    check("Networking: banks with different call histories stay separate in the solver", hGroups.length, 3, 0);
    const hg = { hoursPerWeek: 7, weeks: 1, hoursPerApp: 1 };
    check("Networking: solver with call histories matches brute force",
      M.solvePlan(hGroups, hg).expected, M.bruteForce(hGroups, hg).expected, 1e-9);

    // Full prediction on the built-in bank list
    if (typeof FIRM_DB !== "undefined") {
      const base = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8);
      const goodGS = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8, { history: { "Goldman Sachs": { calls: "4+", quality: "good" } } });
      const badGS = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8, { history: { "Goldman Sachs": { calls: "1-3", quality: "bad" } } });
      const gsOf = (r) => r.ranked.find((x) => x.name === "Goldman Sachs").pOffer;
      check("Predict: good calls at Goldman raise its offer chance", gsOf(goodGS) > gsOf(base) ? 1 : 0, 1, 0);
      check("Predict: bad calls at Goldman lower its offer chance", gsOf(badGS) < gsOf(base) ? 1 : 0, 1, 0);
      check("Predict: Goldman with 4+ good calls = 1.675x its base offer chance", gsOf(goodGS) / gsOf(base), 1.675, 1e-9);

      // Bank ordering and search
      const names = (r) => r.map((x) => x.name);
      const tierIdx = (r) => r.map((x) => M.TIER_ORDER.indexOf(x.tier));
      const nonDecreasing = (arr) => arr.every((v, i) => i === 0 || v >= arr[i - 1]);
      const all = M.searchBanks(FIRM_DB, "");
      check("Search: empty search lists all 63 banks", all.length, 63, 0);
      check("Search: bigger banks first (Bulge Bracket, Elite Boutique, Middle Market, Regional Boutique)", nonDecreasing(tierIdx(all)) ? 1 : 0, 1, 0);
      check("Search: hardest bulge bracket first (Goldman Sachs)", all[0].name === "Goldman Sachs" ? 1 : 0, 1, 0);
      check("Search: 'gs' finds Goldman Sachs first", M.searchBanks(FIRM_DB, "gs")[0].name === "Goldman Sachs" ? 1 : 0, 1, 0);
      check("Search: 'jp morgan' and 'JPM' find J.P. Morgan", M.searchBanks(FIRM_DB, "jp morgan")[0].name === "J.P. Morgan" && M.searchBanks(FIRM_DB, "JPM")[0].name === "J.P. Morgan" ? 1 : 0, 1, 0);
      check("Search: 'bofa' finds Bank of America", M.searchBanks(FIRM_DB, "bofa")[0].name === "Bank of America" ? 1 : 0, 1, 0);
      check("Search: case-insensitive ('GOLDMAN')", names(M.searchBanks(FIRM_DB, "GOLDMAN")).join() === "Goldman Sachs" ? 1 : 0, 1, 0);
      const eb = M.searchBanks(FIRM_DB, "elite");
      check("Search: 'elite' returns only the 12 elite boutiques", eb.length === 12 && eb.every((x) => x.tier === "Elite Boutique") ? 1 : 0, 1, 0);
      check("Search: matches stay bigger-first ('partners')", nonDecreasing(tierIdx(M.searchBanks(FIRM_DB, "partners"))) ? 1 : 0, 1, 0);
      check("Search: no match returns nothing", M.searchBanks(FIRM_DB, "zzzz").length, 0, 0);

      // Odds for the banks you chose
      const r8 = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8);
      const H8 = 8 * 12;
      const none = M.evaluateSelection(r8.ranked, [], H8);
      check("Selection: no banks chosen = 'empty' (no odds shown)", none.status === "empty" && none.pAtLeastOne === 0 ? 1 : 0, 1, 0);
      const two = M.evaluateSelection(r8.ranked, ["Goldman Sachs", "Stifel"], H8);
      const pg = r8.ranked.find((b) => b.name === "Goldman Sachs").pOffer, ps = r8.ranked.find((b) => b.name === "Stifel").pOffer;
      check("Selection: P(at least one) = 1 - (1-p1)(1-p2)", two.pAtLeastOne, 1 - (1 - pg) * (1 - ps), 1e-12);
      check("Selection: 2 banks fit in 96 hours ('ok')", two.status === "ok" ? 1 : 0, 1, 0);
      const allNames = FIRM_DB.map((b) => b.name);
      const tooMany = M.evaluateSelection(r8.ranked, allNames, H8);
      check("Selection: all 63 banks at 8 hrs/week is 'over' (too many banks)", tooMany.status === "over" && tooMany.hoursShort > 0 ? 1 : 0, 1, 0);
      const chosen = r8.ranked.filter((b) => b.chosen).map((b) => b.name);
      check("Selection: the optimizer's own list matches its solver odds", M.evaluateSelection(r8.ranked, chosen, H8).pAtLeastOne, r8.sol.pAtLeastOne, 1e-9);
      const avg = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8);
      check("Predict: every decision is network or skip (never cold)",
        Object.values(avg.decisions).every((d) => d === "net" || d === "skip") ? 1 : 0, 1, 0);
      const pinRemove = M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, 8, { pinned: ["Goldman Sachs"], removed: ["Stifel"] });
      const gs = pinRemove.ranked.find((r) => r.name === "Goldman Sachs");
      check("Predict: pinned bank is on the list", gs && gs.chosen ? 1 : 0, 1, 0);
      check("Predict: removed bank is gone", pinRemove.ranked.some((r) => r.name === "Stifel") ? 0 : 1, 1, 0);
      const strong = M.predictPlan(FIRM_DB, { school: "target", gpa: "3.8+", experience: "ibPe" }, 8);
      check("Predict: stronger profile gives higher odds", strong.sol.pAtLeastOne > avg.sol.pAtLeastOne ? 1 : 0, 1, 0);
      const t0 = Date.now();
      for (let h = 0; h <= 30; h++) M.predictPlan(FIRM_DB, M.AVERAGE_PROFILE, h);
      check("Predict: 31 full predictions finish under 2 s", Date.now() - t0 < 2000 ? 1 : 0, 1, 0);
    }

    return results;
  }
  return { runTests };
});
