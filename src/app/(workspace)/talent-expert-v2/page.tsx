"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  Search,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileText,
  Target,
  MapPin,
  Filter,
  Users,
  ChevronDown,
  ChevronUp,
  Briefcase,
  Building2,
  Mail,
  Phone,
  Sparkles,
  TrendingUp,
  DollarSign,
  ExternalLink,
  ThumbsUp,
  ThumbsDown,
  Star,
  Clock,
  Award,
  BarChart3,
  Zap,
  Globe,
} from "lucide-react";
import { REGION_GROUPS } from "@/lib/query-builder";

// ─── Types ──────────────────────────────────────────────────────────

interface Candidate {
  name: string;
  headline: string;
  location: string;
  url: string;
  profileId: string;
  interest: string;
  email: string;
  phone: string;
  currentCompany: string;
  experience: Array<{
    title: string;
    company: string;
    duration: string;
    description: string;
    companyIndustry?: string;
    companySize?: string;
  }>;
  skills: string[];
  education: Array<{ school: string; degree: string; field: string }>;
  estimatedYearsExp: number;
  imageUrl: string;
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

interface ParsedJDSummary {
  roleTitle: string;
  seniorityLevel: string;
  industry: string;
  mustHaveSkills: string[];
  niceToHaveSkills: string[];
  technicalSkills: string[];
  tools: string[];
  yearsOfExperience: string;
  location: string;
  remotePolicy: string;
}

interface QueryVariation {
  query: string;
  reasoning: string;
  estimatedVolume: string;
}

interface RunStatus {
  runId: string;
  query: string;
  status: string;
  profileCount: number;
}

type PageView = "input" | "searching" | "results";

// ─── Main Component ─────────────────────────────────────────────────

export default function TalentExpertV2Page() {
  // Input state
  const [client, setClient] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [jd, setJd] = useState("");
  const [excludeCompanies, setExcludeCompanies] = useState("");
  const [selectedRegions, setSelectedRegions] = useState<string[]>(["United States"]);
  const [regionDropdownOpen, setRegionDropdownOpen] = useState(false);

  // Search state
  const [pageView, setPageView] = useState<PageView>("input");
  const [searchId, setSearchId] = useState("");
  const [parsedJD, setParsedJD] = useState<ParsedJDSummary | null>(null);
  const [fullParsedJD, setFullParsedJD] = useState<Record<string, unknown> | null>(null);
  const [searchRuns, setSearchRuns] = useState<Array<{ runId: string; query: string; status: string }>>([]);
  const [searchClient, setSearchClient] = useState("");
  const [searchExcludeCompanies, setSearchExcludeCompanies] = useState<string[]>([]);
  const [completedRunIds, setCompletedRunIds] = useState<string[]>([]);
  const [queryVariations, setQueryVariations] = useState<QueryVariation[]>([]);
  const [runStatuses, setRunStatuses] = useState<RunStatus[]>([]);
  const [error, setError] = useState("");

  // Results state
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [totalFound, setTotalFound] = useState(0);
  const [tierCounts, setTierCounts] = useState({ top: 0, strong: 0, mid: 0 });
  const [avgScore, setAvgScore] = useState(0);
  const [runsComplete, setRunsComplete] = useState(0);
  const [runsTotal, setRunsTotal] = useState(0);

  // UI state
  const [expandedCandidate, setExpandedCandidate] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<"all" | "top" | "strong" | "mid">("all");
  const [ratings, setRatings] = useState<Record<string, "up" | "down" | "star">>({});
  const [searchFilter, setSearchFilter] = useState("");

  const pollRef = useRef<NodeJS.Timeout | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 400) + "px";
    }
  }, [jd]);

  // ─── Start Search ───────────────────────────────────────────────

  const startSearch = useCallback(async () => {
    if (!client.trim() || !jd.trim()) return;

    setError("");
    setPageView("searching");
    setCandidates([]);
    setTotalFound(0);
    setTierCounts({ top: 0, strong: 0, mid: 0 });

    try {
      const resp = await fetch("/api/talent-expert-v2/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client: client.trim(),
          roleTitle: roleTitle.trim() || undefined,
          jd: jd.trim(),
          regions: selectedRegions,
          excludeCompanies: excludeCompanies.trim() || undefined,
        }),
      });

      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.error || "Search failed");
      }

      const data = await resp.json();
      setSearchId(data.searchId);
      setParsedJD(data.parsedJD);
      setFullParsedJD(data.parsedJD);
      setSearchRuns(data.runs || []);
      setSearchClient(data.client || client.trim());
      const parsedExcludes = excludeCompanies.trim()
        ? excludeCompanies.split(",").map((c: string) => c.trim().toLowerCase()).filter(Boolean)
        : [];
      setSearchExcludeCompanies(parsedExcludes);
      setCompletedRunIds([]);
      setQueryVariations(data.queryVariations || []);
      setRunsTotal(data.totalRuns);
      setRunsComplete(0);

      // Start polling for results
      startPolling(data.searchId, data.runs, data.parsedJD, data.client || client.trim(), parsedExcludes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
      setPageView("input");
    }
  }, [client, roleTitle, jd, selectedRegions]);

  // ─── Poll for Results ───────────────────────────────────────────

  // Track completed run IDs across polls with a ref to avoid stale closures
  const completedRunIdsRef = useRef<string[]>([]);
  // Track accumulated candidates across polls (since each poll only returns newly completed run results)
  const accumulatedCandidatesRef = useRef<Candidate[]>([]);

  const startPolling = useCallback((
    sid: string,
    runs: Array<{ runId: string; query: string; status: string }>,
    pJD: Record<string, unknown>,
    clientName: string,
    excCompanies: string[] = []
  ) => {
    if (pollRef.current) clearInterval(pollRef.current);
    completedRunIdsRef.current = [];
    accumulatedCandidatesRef.current = [];

    const poll = async () => {
      try {
        const resp = await fetch("/api/talent-expert-v2/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            searchId: sid,
            runs,
            parsedJD: pJD,
            client: clientName,
            excludeCompanies: excCompanies,
            completedRunIds: completedRunIdsRef.current,
          }),
        });
        if (!resp.ok) return;

        const data = await resp.json();

        // Track which runs have completed
        if (data.completedRunIds) {
          completedRunIdsRef.current = data.completedRunIds;
          setCompletedRunIds(data.completedRunIds);
        }

        setRunStatuses(data.runStatuses || []);
        setRunsComplete(data.runsComplete || 0);

        // Accumulate candidates from newly completed runs
        if (data.candidates && data.candidates.length > 0) {
          // Merge new candidates with existing ones, deduplicating by profileId
          const existingMap = new Map(accumulatedCandidatesRef.current.map((c: Candidate) => [c.profileId, c]));
          for (const c of data.candidates) {
            if (!existingMap.has(c.profileId) || c.score > (existingMap.get(c.profileId)?.score || 0)) {
              existingMap.set(c.profileId, c);
            }
          }
          const merged = Array.from(existingMap.values()).sort((a, b) => b.score - a.score);
          accumulatedCandidatesRef.current = merged;
          setCandidates(merged);
          setTotalFound(merged.length);

          const tc = {
            top: merged.filter((p) => p.tier === "top").length,
            strong: merged.filter((p) => p.tier === "strong").length,
            mid: merged.filter((p) => p.tier === "mid").length,
          };
          setTierCounts(tc);
          setAvgScore(merged.length > 0 ? Math.round(merged.reduce((s, p) => s + p.score, 0) / merged.length) : 0);
        }

        if (data.status === "complete" || data.status === "error") {
          if (pollRef.current) clearInterval(pollRef.current);
          setPageView("results");
          if (data.status === "error" && accumulatedCandidatesRef.current.length === 0) {
            setError("Search completed with errors. No candidates found.");
          }
        }
      } catch {
        // Silently retry
      }
    };

    poll(); // First poll immediately
    pollRef.current = setInterval(poll, 4000); // Then every 4 seconds
  }, []);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // ─── Toggle region ──────────────────────────────────────────────

  const toggleRegion = (region: string) => {
    setSelectedRegions((prev) =>
      prev.includes(region) ? prev.filter((r) => r !== region) : [...prev, region]
    );
  };

  // ─── Filter candidates ─────────────────────────────────────────

  const filteredCandidates = candidates.filter((c) => {
    if (tierFilter !== "all" && c.tier !== tierFilter) return false;
    if (searchFilter) {
      const q = searchFilter.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.headline.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.currentCompany.toLowerCase().includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // ─── Tier badge color ──────────────────────────────────────────

  const tierColor = (tier: string) => {
    switch (tier) {
      case "top": return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
      case "strong": return "bg-blue-500/20 text-blue-400 border-blue-500/30";
      case "mid": return "bg-amber-500/20 text-amber-400 border-amber-500/30";
      default: return "bg-gray-500/20 text-gray-400 border-gray-500/30";
    }
  };

  // Map location text to country flag emoji
  const countryFlag = (location: string): string => {
    if (!location) return "";
    const l = location.toLowerCase();
    const flags: Record<string, string> = {
      "united states": "\u{1F1FA}\u{1F1F8}", "usa": "\u{1F1FA}\u{1F1F8}", "us": "\u{1F1FA}\u{1F1F8}",
      "philippines": "\u{1F1F5}\u{1F1ED}", "india": "\u{1F1EE}\u{1F1F3}", "mexico": "\u{1F1F2}\u{1F1FD}",
      "brazil": "\u{1F1E7}\u{1F1F7}", "argentina": "\u{1F1E6}\u{1F1F7}", "colombia": "\u{1F1E8}\u{1F1F4}",
      "chile": "\u{1F1E8}\u{1F1F1}", "peru": "\u{1F1F5}\u{1F1EA}", "costa rica": "\u{1F1E8}\u{1F1F7}",
      "uruguay": "\u{1F1FA}\u{1F1FE}", "ecuador": "\u{1F1EA}\u{1F1E8}", "panama": "\u{1F1F5}\u{1F1E6}",
      "south africa": "\u{1F1FF}\u{1F1E6}", "jordan": "\u{1F1EF}\u{1F1F4}",
      "indonesia": "\u{1F1EE}\u{1F1E9}", "vietnam": "\u{1F1FB}\u{1F1F3}", "thailand": "\u{1F1F9}\u{1F1ED}",
      "malaysia": "\u{1F1F2}\u{1F1FE}", "singapore": "\u{1F1F8}\u{1F1EC}",
      "united kingdom": "\u{1F1EC}\u{1F1E7}", "uk": "\u{1F1EC}\u{1F1E7}", "canada": "\u{1F1E8}\u{1F1E6}",
      "australia": "\u{1F1E6}\u{1F1FA}", "germany": "\u{1F1E9}\u{1F1EA}", "france": "\u{1F1EB}\u{1F1F7}",
      "spain": "\u{1F1EA}\u{1F1F8}", "italy": "\u{1F1EE}\u{1F1F9}", "netherlands": "\u{1F1F3}\u{1F1F1}",
      "poland": "\u{1F1F5}\u{1F1F1}", "portugal": "\u{1F1F5}\u{1F1F9}", "romania": "\u{1F1F7}\u{1F1F4}",
      "ukraine": "\u{1F1FA}\u{1F1E6}", "nigeria": "\u{1F1F3}\u{1F1EC}", "kenya": "\u{1F1F0}\u{1F1EA}",
      "pakistan": "\u{1F1F5}\u{1F1F0}", "bangladesh": "\u{1F1E7}\u{1F1E9}", "japan": "\u{1F1EF}\u{1F1F5}",
      "china": "\u{1F1E8}\u{1F1F3}", "korea": "\u{1F1F0}\u{1F1F7}", "taiwan": "\u{1F1F9}\u{1F1FC}",
      "hong kong": "\u{1F1ED}\u{1F1F0}", "cambodia": "\u{1F1F0}\u{1F1ED}", "myanmar": "\u{1F1F2}\u{1F1F2}",
      "sri lanka": "\u{1F1F1}\u{1F1F0}",
      "israel": "\u{1F1EE}\u{1F1F1}", "turkey": "\u{1F1F9}\u{1F1F7}", "egypt": "\u{1F1EA}\u{1F1EC}",
    };
    for (const [key, flag] of Object.entries(flags)) {
      if (l.includes(key)) return flag;
    }
    return "\u{1F30D}";
  };

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="mx-auto max-w-7xl">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600">
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">Talent Expert v2</h1>
          <p className="text-sm text-brand-dim">Automated candidate sourcing powered by Apify</p>
        </div>
        {pageView !== "input" && (
          <button
            onClick={() => {
              if (pollRef.current) clearInterval(pollRef.current);
              setPageView("input");
              setError("");
            }}
            className="ml-auto rounded-lg border border-brand-border px-3 py-1.5 text-sm text-brand-muted hover:bg-white/5 hover:text-white"
          >
            New Search
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ─── INPUT VIEW ──────────────────────────────────────────── */}
      {pageView === "input" && (
        <div className="flex gap-6">
          {/* Main input */}
          <div className="min-w-0 flex-1 space-y-4">
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-6">
              <div className="mb-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-brand-dim">
                    Client Name *
                  </label>
                  <input
                    type="text"
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="e.g. True Classic, Kitsch, Glamnetic"
                    className="w-full rounded-lg border border-brand-border bg-brand-navy px-3 py-2.5 text-sm text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-brand-dim">
                    Role Title <span className="text-brand-dim/50">(optional — auto-extracted from JD)</span>
                  </label>
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Senior DTC Marketing Manager"
                    className="w-full rounded-lg border border-brand-border bg-brand-navy px-3 py-2.5 text-sm text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-brand-dim">
                  Exclude Companies <span className="text-brand-dim/50">(comma-separated)</span>
                </label>
                <input
                  type="text"
                  value={excludeCompanies}
                  onChange={(e) => setExcludeCompanies(e.target.value)}
                  placeholder="e.g. Activate Talent, Upwork, Fiverr"
                  className="w-full rounded-lg border border-brand-border bg-brand-navy px-3 py-2.5 text-sm text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-brand-dim">
                  Job Description *
                </label>
                <textarea
                  ref={textareaRef}
                  value={jd}
                  onChange={(e) => setJd(e.target.value)}
                  placeholder="Paste the full job description here..."
                  rows={8}
                  className="w-full resize-none rounded-lg border border-brand-border bg-brand-navy px-3 py-2.5 text-sm text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
                />
              </div>

              <button
                onClick={startSearch}
                disabled={!client.trim() || !jd.trim()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-3 text-sm font-semibold text-white transition-all hover:from-violet-500 hover:to-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Search className="h-4 w-4" />
                Find Candidates
              </button>
            </div>
          </div>

          {/* Region selector */}
          <div className="w-80 shrink-0 rounded-xl border border-brand-border bg-brand-navy-secondary p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-white">
              <Globe className="h-4 w-4 text-brand-blue" />
              Search Regions
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {selectedRegions.map((r) => (
                <span
                  key={r}
                  className="inline-flex items-center gap-1 rounded-full bg-brand-blue/15 px-2.5 py-1 text-xs text-brand-blue"
                >
                  {r}
                  <button onClick={() => toggleRegion(r)} className="hover:text-white">&times;</button>
                </span>
              ))}
            </div>

            {/* Preset buttons */}
            <div className="mb-3 flex gap-2">
              <button
                onClick={() => setSelectedRegions([
                  "Mexico", "Brazil", "Argentina", "Colombia", "Chile", "Peru", "Costa Rica", "Uruguay", "Ecuador", "Panama",
                  "South Africa",
                  "Philippines", "Indonesia", "Vietnam", "Thailand", "Malaysia",
                  "Jordan",
                ])}
                className="flex-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20"
              >
                Outsource
              </button>
              <button
                onClick={() => setSelectedRegions(["United States"])}
                className="flex-1 rounded-lg border border-brand-border bg-white/5 px-3 py-2 text-xs font-semibold text-brand-muted transition-colors hover:bg-white/10 hover:text-white"
              >
                US Only
              </button>
              <button
                onClick={() => setSelectedRegions([])}
                className="rounded-lg border border-brand-border bg-white/5 px-2 py-2 text-xs text-brand-dim transition-colors hover:bg-white/10 hover:text-white"
              >
                Clear
              </button>
            </div>

            {/* Custom region input */}
            <div className="mb-3">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Add custom region..."
                  className="flex-1 rounded-lg border border-brand-border bg-brand-navy px-2.5 py-1.5 text-xs text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const val = (e.target as HTMLInputElement).value.trim();
                      if (val && !selectedRegions.includes(val)) {
                        setSelectedRegions((prev) => [...prev, val]);
                        (e.target as HTMLInputElement).value = "";
                      }
                    }
                  }}
                />
                <button
                  onClick={() => {
                    const input = document.querySelector<HTMLInputElement>('[placeholder="Add custom region..."]');
                    if (input) {
                      const val = input.value.trim();
                      if (val && !selectedRegions.includes(val)) {
                        setSelectedRegions((prev) => [...prev, val]);
                        input.value = "";
                      }
                    }
                  }}
                  className="rounded-lg border border-brand-border bg-white/5 px-2.5 py-1.5 text-xs text-brand-dim hover:bg-white/10 hover:text-white"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="max-h-[500px] space-y-3 overflow-y-auto pr-1">
              {REGION_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wider text-brand-dim">
                    {group.label}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {group.options.map((opt) => {
                      const selected = selectedRegions.includes(opt);
                      return (
                        <button
                          key={opt}
                          onClick={() => toggleRegion(opt)}
                          className={`rounded-md px-2 py-1 text-xs transition-colors ${
                            selected
                              ? "bg-brand-blue/20 text-brand-blue border border-brand-blue/30"
                              : "bg-white/5 text-brand-dim hover:bg-white/10 hover:text-white border border-transparent"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─── SEARCHING VIEW ──────────────────────────────────────── */}
      {pageView === "searching" && (
        <div className="space-y-4">
          {/* Progress card */}
          <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-6">
            <div className="mb-4 flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
              <div>
                <p className="font-medium text-white">Searching for candidates...</p>
                <p className="text-sm text-brand-dim">
                  {runsComplete}/{runsTotal} queries complete &middot; {totalFound} candidates found
                </p>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-purple-500 transition-all duration-500"
                style={{ width: `${runsTotal > 0 ? (runsComplete / runsTotal) * 100 : 0}%` }}
              />
            </div>

            {/* Run statuses */}
            <div className="space-y-2">
              {runStatuses.map((run, i) => (
                <div key={run.runId} className="flex items-center gap-2 text-sm">
                  {run.status === "SUCCEEDED" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : run.status === "FAILED" || run.status === "ABORTED" ? (
                    <AlertCircle className="h-4 w-4 text-red-400" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-brand-dim" />
                  )}
                  <span className="text-brand-muted">Query {i + 1}:</span>
                  <span className="truncate text-white">{run.query}</span>
                  {run.profileCount > 0 && (
                    <span className="ml-auto text-emerald-400">{run.profileCount} profiles</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Parsed JD summary (shown while searching) */}
          {parsedJD && (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-brand-dim">
                  <Target className="h-3.5 w-3.5" /> Role
                </div>
                <p className="text-sm font-medium text-white">{parsedJD.roleTitle}</p>
                <p className="text-xs text-brand-dim">{parsedJD.seniorityLevel} &middot; {parsedJD.yearsOfExperience}</p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-brand-dim">
                  <Building2 className="h-3.5 w-3.5" /> Industry
                </div>
                <p className="text-sm font-medium text-white">{parsedJD.industry || "General"}</p>
                <p className="text-xs text-brand-dim">{parsedJD.remotePolicy} &middot; {parsedJD.location}</p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-brand-dim">
                  <Award className="h-3.5 w-3.5" /> Must-Have Skills
                </div>
                <div className="flex flex-wrap gap-1">
                  {(parsedJD.mustHaveSkills || []).slice(0, 6).map((s) => (
                    <span key={s} className="rounded-full bg-violet-500/15 px-2 py-0.5 text-xs text-violet-300">{s}</span>
                  ))}
                  {parsedJD.technicalSkills?.slice(0, 4).map((s) => (
                    <span key={s} className="rounded-full bg-blue-500/15 px-2 py-0.5 text-xs text-blue-300">{s}</span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Live candidate preview */}
          {candidates.length > 0 && (
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-4">
              <p className="mb-3 text-sm font-medium text-white">
                Candidates found so far ({candidates.length})
              </p>
              <div className="space-y-2">
                {candidates.slice(0, 5).map((c) => (
                  <div key={c.profileId} className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2">
                    <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${tierColor(c.tier)}`}>
                      {c.score}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{c.name}</p>
                      <p className="truncate text-xs text-brand-dim">
                        {c.experience?.[0]?.title}{c.experience?.[0]?.title && c.currentCompany ? " at " : ""}{c.currentCompany}
                      </p>
                    </div>
                    <span className="text-xs text-brand-dim">{countryFlag(c.location)} {c.location}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── RESULTS VIEW ────────────────────────────────────────── */}
      {pageView === "results" && (
        <div className="space-y-4">
          {/* Summary stats */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-3 text-center">
              <p className="text-2xl font-bold text-white">{totalFound}</p>
              <p className="text-xs text-brand-dim">Total Found</p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-3 text-center">
              <p className="text-2xl font-bold text-emerald-400">{tierCounts.top}</p>
              <p className="text-xs text-brand-dim">Top Tier</p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-3 text-center">
              <p className="text-2xl font-bold text-blue-400">{tierCounts.strong}</p>
              <p className="text-xs text-brand-dim">Strong</p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-3 text-center">
              <p className="text-2xl font-bold text-amber-400">{tierCounts.mid}</p>
              <p className="text-xs text-brand-dim">Mid Tier</p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-navy-secondary p-3 text-center">
              <p className="text-2xl font-bold text-violet-400">{avgScore}</p>
              <p className="text-xs text-brand-dim">Avg Score</p>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-brand-border">
              {(["all", "top", "strong", "mid"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    tierFilter === t
                      ? "bg-brand-blue/15 text-brand-blue"
                      : "text-brand-dim hover:text-white"
                  }`}
                >
                  {t === "all" ? "All" : t} {t !== "all" && `(${tierCounts[t]})`}
                </button>
              ))}
            </div>
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-dim" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter by name, skills, company..."
                className="w-full rounded-lg border border-brand-border bg-brand-navy pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-brand-dim/50 focus:border-brand-blue focus:outline-none"
              />
            </div>
          </div>

          {/* Candidate cards */}
          <div className="space-y-3">
            {filteredCandidates.map((c) => {
              const isExpanded = expandedCandidate === c.profileId;
              return (
                <div
                  key={c.profileId}
                  className="rounded-xl border border-brand-border bg-brand-navy-secondary transition-colors hover:border-brand-blue/30"
                >
                  {/* Card header */}
                  <div
                    className="flex cursor-pointer items-center gap-4 p-4"
                    onClick={() => setExpandedCandidate(isExpanded ? null : c.profileId)}
                  >
                    {/* Score badge */}
                    <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-lg font-bold ${tierColor(c.tier)}`}>
                      {c.score}
                    </div>

                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {c.url ? (
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="truncate font-medium text-white hover:text-brand-blue hover:underline"
                          >
                            {c.name}
                          </a>
                        ) : (
                          <p className="truncate font-medium text-white">{c.name}</p>
                        )}
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${tierColor(c.tier)}`}>
                          {c.tier}
                        </span>
                        {c.interest && (
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400">
                            {c.interest}
                          </span>
                        )}
                      </div>
                      {/* Current Title & Company */}
                      <div className="flex items-center gap-1.5 text-sm text-brand-muted">
                        {c.experience?.[0]?.title && (
                          <span className="truncate">{c.experience[0].title}</span>
                        )}
                        {c.experience?.[0]?.title && c.currentCompany && (
                          <span className="text-brand-dim">at</span>
                        )}
                        {c.currentCompany && (
                          <span className="truncate font-medium text-brand-muted">{c.currentCompany}</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-brand-dim">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {countryFlag(c.location)} {c.location}
                        </span>
                        {c.estimatedYearsExp > 0 && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {c.estimatedYearsExp}y exp
                          </span>
                        )}
                        {c.email && (
                          <span className="flex items-center gap-1 text-emerald-400">
                            <Mail className="h-3 w-3" /> Has email
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); setRatings((prev) => ({ ...prev, [c.profileId]: "up" })); }}
                        className={`rounded-lg p-2 transition-colors ${ratings[c.profileId] === "up" ? "bg-emerald-500/20 text-emerald-400" : "text-brand-dim hover:bg-white/5 hover:text-white"}`}
                      >
                        <ThumbsUp className="h-4 w-4" />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setRatings((prev) => ({ ...prev, [c.profileId]: "down" })); }}
                        className={`rounded-lg p-2 transition-colors ${ratings[c.profileId] === "down" ? "bg-red-500/20 text-red-400" : "text-brand-dim hover:bg-white/5 hover:text-white"}`}
                      >
                        <ThumbsDown className="h-4 w-4" />
                      </button>
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg p-2 text-brand-dim hover:bg-white/5 hover:text-brand-blue"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-brand-dim" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-brand-dim" />
                      )}
                    </div>
                  </div>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="border-t border-brand-border px-4 pb-4 pt-3">
                      <div className="grid gap-4 lg:grid-cols-3">
                        {/* Fit breakdown */}
                        <div>
                          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-brand-dim">Fit Breakdown</p>
                          <div className="space-y-1.5">
                            {Object.entries(c.fitBreakdown)
                              .filter(([k]) => k !== "total" && k !== "margin")
                              .map(([k, v]) => {
                                const max = k === "skills" ? 25 : k === "industry" || k === "tools" ? 15 : 10;
                                return (
                                  <div key={k} className="flex items-center gap-2 text-xs">
                                    <span className="w-16 capitalize text-brand-dim">{k}</span>
                                    <div className="flex-1 h-1.5 rounded-full bg-white/10">
                                      <div
                                        className="h-full rounded-full bg-violet-500"
                                        style={{ width: `${(v / max) * 100}%` }}
                                      />
                                    </div>
                                    <span className="w-8 text-right text-brand-muted">{v}/{max}</span>
                                  </div>
                                );
                              })}
                          </div>
                        </div>

                        {/* Contact */}
                        <div>
                          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-brand-dim">Contact</p>
                          <div className="space-y-2 text-sm">
                            {c.email && (
                              <div className="flex items-center gap-2 text-brand-muted">
                                <Mail className="h-3.5 w-3.5 text-emerald-400" />
                                <span className="text-white">{c.email}</span>
                              </div>
                            )}
                            {c.phone && (
                              <div className="flex items-center gap-2 text-brand-muted">
                                <Phone className="h-3.5 w-3.5 text-blue-400" />
                                <span className="text-white">{c.phone}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Skills & match reasons */}
                        <div>
                          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-brand-dim">Skills</p>
                          <div className="mb-3 flex flex-wrap gap-1">
                            {c.skills.slice(0, 15).map((s) => (
                              <span key={s} className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-brand-muted">{s}</span>
                            ))}
                            {c.skills.length > 15 && (
                              <span className="text-xs text-brand-dim">+{c.skills.length - 15} more</span>
                            )}
                          </div>
                          <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-brand-dim">Match Reasons</p>
                          <div className="space-y-1">
                            {c.matchReasons.map((r, i) => (
                              <div key={i} className="flex items-center gap-1.5 text-xs text-brand-muted">
                                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                {r}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Work history */}
                      {c.experience.length > 0 && (
                        <div className="mt-4">
                          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-brand-dim">Work History</p>
                          <div className="space-y-2">
                            {c.experience.slice(0, 5).map((exp, i) => (
                              <div key={i} className="flex gap-3 rounded-lg bg-white/5 p-2.5 text-xs">
                                <Briefcase className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-dim" />
                                <div>
                                  <p className="font-medium text-white">{exp.title}</p>
                                  <p className="text-brand-muted">
                                    {exp.company} &middot; {exp.duration}
                                  </p>
                                  {exp.description && (
                                    <p className="mt-1 line-clamp-2 text-brand-dim">{exp.description}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredCandidates.length === 0 && candidates.length > 0 && (
              <div className="py-12 text-center text-sm text-brand-dim">
                No candidates match your filters. Try adjusting the tier or search filter.
              </div>
            )}

            {candidates.length === 0 && pageView === "results" && (
              <div className="py-12 text-center text-sm text-brand-dim">
                No candidates found. Try broadening your search regions or adjusting the JD.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
