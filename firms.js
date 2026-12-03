/*
 * Offer Odds: built-in firm profiles (data only, no logic)
 *
 * IMPORTANT: these are illustrative estimates based on general reputation, NOT data.
 * No bank publishes its interview or offer rates. Edit them in the app.
 *
 *   tier       which tier's base odds the firm starts from (must match a tier name)
 *   difficulty 1 (easier than the tier average) to 5 (much harder); 3 = tier average
 *   network    how much networking moves the needle here: "Low" | "Medium" | "High"
 *   note       one-line profile
 */
(function (root) {
  const BB = "Bulge Bracket", EB = "Elite Boutique", MM = "Middle Market", RB = "Regional Boutique";
  const f = (name, tier, difficulty, network, note) => ({ name, tier, difficulty, network, note });

  root.FIRM_DB = [
    // Bulge brackets
    f("Goldman Sachs", BB, 5, "High", "Most selective BB; heavy applicant volume, networking and referrals matter a lot."),
    f("Morgan Stanley", BB, 5, "High", "Top-tier BB with very high applicant volume; strong group fit matters."),
    f("J.P. Morgan", BB, 4, "Medium", "Largest IB class among BBs, but still extremely competitive."),
    f("Bank of America", BB, 3, "Medium", "Large analyst class across many groups; more seats than most."),
    f("Citi", BB, 3, "Medium", "Large class with broad group coverage; structured recruiting process."),
    f("Barclays", BB, 3, "Medium", "Strong in certain sectors; slightly less applicant pressure than US BBs."),
    f("Deutsche Bank", BB, 2, "Medium", "Smaller US IB presence than peers; somewhat more accessible."),
    f("UBS", BB, 2, "Medium", "Smaller US IB footprint; group placement varies a lot."),
    f("Wells Fargo", BB, 2, "Medium", "Growing IB platform; often viewed as more accessible than the top BBs."),

    // Elite boutiques
    f("Centerview Partners", EB, 5, "High", "Tiny analyst class and elite advisory brand; one of the hardest offers to get."),
    f("PJT Partners", EB, 5, "High", "Small class, strong restructuring and M&A; very selective."),
    f("Evercore", EB, 4, "High", "Top independent advisory firm; small classes and heavy networking culture."),
    f("Lazard", EB, 4, "High", "Prestigious global advisory firm; strong restructuring practice."),
    f("Qatalyst Partners", EB, 5, "High", "Tech-focused and very small; extremely selective."),
    f("Moelis & Company", EB, 3, "High", "Larger than most boutiques, entrepreneurial culture; networking-driven."),
    f("Perella Weinberg Partners", EB, 4, "High", "Small, prestigious advisory and restructuring firm."),
    f("Guggenheim Securities", EB, 3, "High", "Mid-sized advisory platform; strong in certain sectors."),
    f("Rothschild & Co", EB, 3, "High", "Global advisory brand with restructuring strength; smaller US classes."),
    f("LionTree", EB, 5, "High", "Media and telecom specialist; very small class."),
    f("Ducera Partners", EB, 4, "High", "Restructuring-focused boutique with small classes."),
    f("Houlihan Lokey", EB, 2, "Medium", "Large class, leader in restructuring and middle-market M&A; more seats."),

    // Middle market (including large non-BB banks)
    f("Jefferies", MM, 4, "Medium", "Large and fast-growing; recruits more like a BB and is competitive."),
    f("RBC Capital Markets", MM, 3, "Medium", "Large Canadian bank with a sizable US IB platform."),
    f("BMO Capital Markets", MM, 3, "Medium", "Canadian bank with a solid US presence, strong in Chicago."),
    f("Mizuho", MM, 3, "Medium", "Japanese bank growing its US advisory business."),
    f("Nomura", MM, 3, "Medium", "Japanese bank with a smaller US IB footprint."),
    f("HSBC", MM, 3, "Medium", "Global bank with a modest US IB presence."),
    f("BNP Paribas", MM, 3, "Medium", "European bank with a smaller US advisory team."),
    f("TD Securities", MM, 3, "Medium", "Includes the former Cowen platform; healthcare and tech strength."),
    f("William Blair", MM, 3, "High", "Chicago-based, strong Midwest network; relationships matter."),
    f("Harris Williams", MM, 4, "High", "Top sell-side M&A shop for private companies; selective."),
    f("Robert W. Baird", MM, 3, "Medium", "Milwaukee-based, strong Midwest recruiting presence."),
    f("Lincoln International", MM, 2, "Medium", "Middle-market M&A with offices in Chicago and beyond."),
    f("Piper Sandler", MM, 2, "Medium", "Minneapolis-based, strong in healthcare and financials."),
    f("Raymond James", MM, 2, "Medium", "Broad middle-market platform with many groups."),
    f("Stifel", MM, 2, "Medium", "Large middle-market platform; recruits widely."),
    f("KeyBanc Capital Markets", MM, 2, "Medium", "Cleveland-based, strong Midwest presence."),
    f("Truist Securities", MM, 2, "Medium", "Atlanta-based, broad coverage groups."),
    f("Citizens JMP", MM, 2, "Medium", "Growing middle-market advisory platform."),
    f("Fifth Third Securities", MM, 2, "Medium", "Midwest bank with a middle-market advisory group."),
    f("Cantor Fitzgerald", MM, 3, "Medium", "Growing IB division within a trading-focused firm."),
    f("Oppenheimer", MM, 2, "Medium", "Mid-sized platform, strong in healthcare and tech."),
    f("Needham & Company", MM, 2, "Medium", "Tech and healthcare growth company specialist."),

    // Regional boutiques
    f("Stephens", RB, 3, "High", "Little Rock-based, prestigious regional bank with strong culture."),
    f("D.A. Davidson", RB, 2, "Medium", "Pacific Northwest based, consumer and industrial focus."),
    f("Janney Montgomery Scott", RB, 2, "Medium", "Philadelphia-based regional firm."),
    f("Capstone Partners", RB, 2, "Medium", "Middle-market M&A advisory with many regional offices."),
    f("Brown Gibbons Lang", RB, 2, "High", "Cleveland and Chicago based M&A boutique."),
    f("Headwaters MB", RB, 2, "High", "Denver-based middle-market advisory firm."),
    f("Cascadia Capital", RB, 2, "High", "Seattle-based middle-market advisory firm."),
    f("Edgemont Partners", RB, 3, "High", "Healthcare-focused boutique."),
    f("Hovde Group", RB, 2, "High", "Specializes in financial institutions."),
    f("Petsky Prunier", RB, 2, "High", "Media, marketing and tech focused boutique."),
    f("Lake Street Capital", RB, 2, "High", "Minneapolis-based growth company boutique."),
    f("Craig-Hallum", RB, 2, "High", "Minneapolis-based small-cap growth specialist."),
    f("Bailey Southwell", RB, 1, "High", "Southeast regional M&A advisory."),
    f("Comerica Securities", RB, 1, "Medium", "Michigan-rooted bank with a capital markets group."),
    f("P&M Corporate Finance", RB, 1, "High", "Detroit-area middle-market M&A firm."),
    f("Ziegler", RB, 1, "Medium", "Milwaukee-based healthcare and senior living specialist."),
    f("Generational Equity", RB, 1, "Low", "Lower-middle-market sell-side advisory."),
    f("Benchmark International", RB, 1, "Low", "Lower-middle-market sell-side advisory."),
    f("Mesirow", RB, 2, "High", "Chicago-based financial services firm with an advisory practice."),
    f("Duff & Phelps (Kroll)", RB, 2, "Medium", "Valuation and advisory firm with an M&A group."),
  ];
})(typeof self !== "undefined" ? self : this);
