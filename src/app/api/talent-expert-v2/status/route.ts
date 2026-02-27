import { NextResponse } from "next/server";
import { checkApifyRun, getApifyV2Results, type ApifyV2Profile } from "@/lib/apify-client";
import type { SearchFilters, SearchCriterion } from "@/lib/jd-parser";

// ─── Scoring Engine ─────────────────────────────────────────────────

interface ScoredCandidate {
  // Profile data
  name: string;
  headline: string;
  location: string;
  url: string;
  profileId: string;
  interest: string;
  email: string;
  phone: string;
  currentCompany: string;
  experience: ApifyV2Profile["experience"];
  skills: string[];
  education: ApifyV2Profile["education"];
  estimatedYearsExp: number;
  imageUrl: string;
  // Scoring
  score: number;
  tier: "top" | "strong" | "mid";
  matchReasons: string[];
  fitBreakdown: {
    skills: number;
    industry: number;
    tools: number;
    seniority: number;
    culture: number;
    stability: number;
    margin: number;
    total: number;
  };
  marginEstimate: {
    estimatedPay: number;
    billRate: number;
    gpMonthly: number;
    marginPct: number;
    annualGP: number;
    tier: "high" | "solid" | "risk";
  };
}

// ─── Pay Estimation (by location) ───────────────────────────────────

function estimatePayRate(location: string, yearsExp: number): number {
  const loc = (location || "").toLowerCase();
  const seniorityMult = yearsExp >= 10 ? 1.6 : yearsExp >= 6 ? 1.3 : yearsExp >= 3 ? 1.0 : 0.8;

  if (loc.includes("philippines") || loc.includes("manila") || loc.includes("cebu") || loc.includes("davao") || loc.includes("makati")) {
    return Math.round(1200 * seniorityMult);
  }
  if (loc.includes("colombia") || loc.includes("mexico") || loc.includes("argentina") || loc.includes("brazil") || loc.includes("chile") || loc.includes("peru") || loc.includes("costa rica") || loc.includes("bogot") || loc.includes("medell")) {
    return Math.round(2200 * seniorityMult);
  }
  if (loc.includes("india") || loc.includes("pakistan") || loc.includes("bangladesh") || loc.includes("mumbai") || loc.includes("bangalore") || loc.includes("delhi")) {
    return Math.round(1500 * seniorityMult);
  }
  if (loc.includes("ukraine") || loc.includes("poland") || loc.includes("romania") || loc.includes("hungary") || loc.includes("czech") || loc.includes("serbia") || loc.includes("bulgaria")) {
    return Math.round(3000 * seniorityMult);
  }
  if (loc.includes("south africa") || loc.includes("kenya") || loc.includes("nigeria") || loc.includes("cape town") || loc.includes("nairobi")) {
    return Math.round(1800 * seniorityMult);
  }
  // US / Canada / Western Europe / Australia
  return Math.round(6000 * seniorityMult);
}

function scoreCandidate(
  profile: ApifyV2Profile,
  filters: SearchFilters,
  criteria: SearchCriterion[],
  clientName: string
): ScoredCandidate {
  // Skip candidates currently at the client company
  const isAtClient = clientName &&
    profile.currentCompany.toLowerCase().includes(clientName.toLowerCase());

  // ── Fit Scoring ──
  let skills = 0, industry = 0, tools = 0, seniority = 0, culture = 0, stability = 0, margin = 0;

  // Skills (0-25)
  const allSignals = criteria.flatMap((cr) => cr.signals.map((s) => s.toLowerCase()));
  const cSkills = profile.skills.map((s) => s.toLowerCase());
  const headlineWords = profile.headline.toLowerCase().split(/\s+/);
  const allCandidateTerms = [...cSkills, ...headlineWords];
  const skillMatches = allCandidateTerms.filter((s) =>
    allSignals.some((sig) => s.includes(sig) || sig.includes(s))
  ).length;
  skills = Math.min(25, skillMatches * 4);

  // Industry (0-15)
  const targetIndustries = (filters.industries || []).map((i) => i.toLowerCase());
  const allExpText = profile.experience.map((e) =>
    `${e.title} ${e.company} ${e.description} ${e.companyIndustry || ""}`.toLowerCase()
  ).join(" ");
  const industryHits = targetIndustries.filter((ti) => allExpText.includes(ti)).length;
  industry = Math.min(15, industryHits * 5);
  if (allExpText.includes("dtc") || allExpText.includes("ecommerce") || allExpText.includes("shopify") || allExpText.includes("d2c")) {
    industry = Math.min(15, industry + 5);
  }

  // Tools (0-15)
  const criticalSignals = criteria
    .filter((cr) => cr.weight === "critical")
    .flatMap((cr) => cr.signals.map((s) => s.toLowerCase()));
  const toolHits = allCandidateTerms.filter((s) =>
    criticalSignals.some((cs) => s.includes(cs) || cs.includes(s))
  ).length;
  tools = Math.min(15, toolHits * 4);

  // Seniority (0-10)
  const yrs = profile.estimatedYearsExp || 0;
  const expRange = filters.experienceRange || "";
  const rangeMatch = expRange.match(/(\d+)/);
  const targetYears = rangeMatch ? parseInt(rangeMatch[1]) : 5;
  if (yrs >= targetYears && yrs <= targetYears + 5) seniority = 10;
  else if (yrs >= targetYears - 2) seniority = 7;
  else if (yrs >= 2) seniority = 4;

  // Culture (0-10) — boost outsourced-friendly locations
  const loc = (profile.location || "").toLowerCase();
  if (loc.includes("philippines") || loc.includes("manila")) culture += 6;
  else if (loc.includes("colombia") || loc.includes("mexico") || loc.includes("argentina") || loc.includes("brazil")) culture += 5;
  else if (loc.includes("india") || loc.includes("pakistan")) culture += 4;
  else if (loc.includes("ukraine") || loc.includes("poland") || loc.includes("romania")) culture += 4;
  else if (loc.includes("south africa") || loc.includes("kenya")) culture += 4;

  if (profile.interest?.toLowerCase().includes("open to work")) culture += 3;
  if (allExpText.includes("us hours") || allExpText.includes("us clients") || allExpText.includes("remote")) culture += 1;
  culture = Math.min(10, culture);

  // Stability (0-10)
  const tenures = profile.experience.map((e) => {
    const years = e.duration?.match(/(\d{4})/g);
    if (years && years.length >= 2) return parseInt(years[years.length - 1]) - parseInt(years[0]);
    if (e.duration?.toLowerCase().includes("present")) return 2;
    return 1;
  });
  const shortStints = tenures.filter((t) => t < 1).length;
  const longTenures = tenures.filter((t) => t >= 2).length;
  stability = 10;
  if (shortStints >= 3) stability -= 6;
  else if (shortStints >= 2) stability -= 4;
  else if (shortStints >= 1) stability -= 2;
  if (longTenures >= 2) stability = Math.min(10, stability + 2);
  stability = Math.max(0, stability);

  // Margin (0-15)
  const pay = estimatePayRate(profile.location, yrs);
  const billRate = Math.round(pay * 2.0);
  const gp = billRate - pay;
  const marginPct = billRate > 0 ? Math.round((gp / billRate) * 100) : 0;
  const annualGP = gp * 12;
  const marginTier: "high" | "solid" | "risk" = marginPct >= 50 ? "high" : marginPct >= 40 ? "solid" : "risk";

  if (marginPct >= 55) margin = 15;
  else if (marginPct >= 50) margin = 12;
  else if (marginPct >= 45) margin = 9;
  else if (marginPct >= 40) margin = 6;
  else margin = 3;

  let total = Math.min(100, skills + industry + tools + seniority + culture + stability + margin);

  // Penalize if at client company
  if (isAtClient) total = Math.max(0, total - 30);

  // Role-relevance penalty — heavily penalize candidates whose title has
  // zero overlap with the searched role. This prevents "social media manager"
  // from appearing in a "customer support" search.
  const roleKeywords = (filters.jobTitles || [])
    .flatMap((t) => t.toLowerCase().split(/\s+/))
    .filter((w) => w.length > 3); // skip short words like "of", "and", "the"
  const candidateTitle = (profile.experience?.[0]?.title || profile.headline || "").toLowerCase();
  const hasRoleOverlap = roleKeywords.some((kw) =>
    candidateTitle.includes(kw) || kw.includes(candidateTitle.split(/\s+/).find((w) => w.length > 3) || "___")
  );
  const offRolePenalty = !hasRoleOverlap && roleKeywords.length > 0;
  if (offRolePenalty) {
    total = Math.max(0, total - 20);
  }

  // Build match reasons
  const matchReasons: string[] = [];
  if (skillMatches > 0) matchReasons.push(`${skillMatches} skill matches`);
  if (industryHits > 0) matchReasons.push("Industry experience");
  if (profile.email) matchReasons.push("Email available");
  if (profile.interest?.includes("Open")) matchReasons.push("Open to work");
  if (yrs >= targetYears) matchReasons.push(`${yrs}+ years experience`);
  if (marginPct >= 50) matchReasons.push(`High margin (${marginPct}%)`);
  if (isAtClient) matchReasons.push(`Currently at ${clientName} (excluded)`);
  if (offRolePenalty) matchReasons.push("Off-role title (-20)");

  const tier: "top" | "strong" | "mid" = total >= 75 ? "top" : total >= 55 ? "strong" : "mid";

  return {
    name: profile.name,
    headline: profile.headline,
    location: profile.location,
    url: profile.url,
    profileId: profile.profileId,
    interest: profile.interest,
    email: profile.email,
    phone: profile.phone,
    currentCompany: profile.currentCompany,
    experience: profile.experience,
    skills: profile.skills,
    education: profile.education,
    estimatedYearsExp: profile.estimatedYearsExp,
    imageUrl: profile.imageUrl,
    score: total,
    tier,
    matchReasons,
    fitBreakdown: { skills, industry, tools, seniority, culture, stability, margin, total },
    marginEstimate: {
      estimatedPay: pay,
      billRate,
      gpMonthly: gp,
      marginPct,
      annualGP,
      tier: marginTier,
    },
  };
}

// ─── Deduplicate profiles across query variations ───────────────────

function deduplicateProfiles(profiles: ScoredCandidate[]): ScoredCandidate[] {
  const seen = new Map<string, ScoredCandidate>();

  for (const p of profiles) {
    const key = p.profileId || p.url || p.name.toLowerCase();
    const existing = seen.get(key);
    if (!existing || p.score > existing.score) {
      seen.set(key, p);
    }
  }

  return Array.from(seen.values());
}

/**
 * POST /api/talent-expert-v2/status
 *
 * Receives search metadata from the frontend (runs, parsedJD, client)
 * and polls Apify for results. This avoids relying on in-memory state
 * which doesn't work across serverless function instances.
 *
 * Body: { searchId, runs, parsedJD, client, completedRunIds }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { searchId, runs, parsedJD, client, excludeCompanies = [], completedRunIds = [] } = body;

    if (!searchId || !runs || !parsedJD) {
      return NextResponse.json({ error: "searchId, runs, and parsedJD are required" }, { status: 400 });
    }

    const completedSet = new Set<string>(completedRunIds);
    const allProfiles: ScoredCandidate[] = [];
    let allComplete = true;
    let anyError = false;
    const runStatuses: Array<{ runId: string; query: string; status: string; profileCount: number }> = [];

    // Check each run
    for (const run of runs) {
      if (completedSet.has(run.runId)) {
        runStatuses.push({
          runId: run.runId,
          query: run.query,
          status: "SUCCEEDED",
          profileCount: -1,
        });
        continue;
      }

      try {
        const runStatus = await checkApifyRun(run.runId);

        if (runStatus.status === "SUCCEEDED") {
          // Fetch and score results
          const profiles = await getApifyV2Results(runStatus.datasetId);
          const scored = profiles.map((p) =>
            scoreCandidate(p, parsedJD.searchFilters, parsedJD.searchCriteria, client)
          );

          // Filter out excluded companies
          const excList: string[] = Array.isArray(excludeCompanies) ? excludeCompanies : [];
          const filtered = excList.length > 0
            ? scored.filter((c) => {
                const company = c.currentCompany.toLowerCase();
                return !excList.some((exc: string) => company.includes(exc.toLowerCase()));
              })
            : scored;

          allProfiles.push(...filtered);
          completedSet.add(run.runId);

          runStatuses.push({
            runId: run.runId,
            query: run.query,
            status: "SUCCEEDED",
            profileCount: profiles.length,
          });
        } else if (runStatus.status === "FAILED" || runStatus.status === "ABORTED" || runStatus.status === "TIMED-OUT") {
          completedSet.add(run.runId);
          anyError = true;
          runStatuses.push({
            runId: run.runId,
            query: run.query,
            status: runStatus.status,
            profileCount: 0,
          });
        } else {
          // Still running
          allComplete = false;
          runStatuses.push({
            runId: run.runId,
            query: run.query,
            status: runStatus.status,
            profileCount: 0,
          });
        }
      } catch (err) {
        console.error(`[v2-status] Error checking run ${run.runId}:`, err);
        allComplete = false;
        runStatuses.push({
          runId: run.runId,
          query: run.query,
          status: "ERROR",
          profileCount: 0,
        });
      }
    }

    // Deduplicate and sort
    const deduped = deduplicateProfiles(allProfiles);
    deduped.sort((a, b) => b.score - a.score);

    // Filter out irrelevant candidates (score < 40 means very poor fit)
    const MIN_SCORE = 40;
    const qualified = deduped.filter((c) => c.score >= MIN_SCORE);

    const tierCounts = {
      top: qualified.filter((p) => p.tier === "top").length,
      strong: qualified.filter((p) => p.tier === "strong").length,
      mid: qualified.filter((p) => p.tier === "mid").length,
    };

    return NextResponse.json({
      searchId,
      status: allComplete ? (anyError && qualified.length === 0 ? "error" : "complete") : "running",
      runsComplete: completedSet.size,
      runsTotal: runs.length,
      runStatuses,
      completedRunIds: Array.from(completedSet),
      candidates: qualified.slice(0, 50),
      totalFound: qualified.length,
      totalBeforeFilter: deduped.length,
      tierCounts,
      avgScore: qualified.length > 0 ? Math.round(qualified.reduce((s, p) => s + p.score, 0) / qualified.length) : 0,
    });
  } catch (err) {
    console.error("[v2-status] Error:", err);
    return NextResponse.json({ error: "Status check failed" }, { status: 500 });
  }
}
