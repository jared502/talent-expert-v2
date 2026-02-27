/**
 * Apify LinkedIn People Search Integration
 *
 * Uses the HarvestAPI LinkedIn Profile Search actor to find
 * candidates by role/keywords — no cookies, no login needed.
 *
 * Flow:
 *  1. triggerApifySearch() starts an async actor run
 *  2. Apify runs the search in the cloud (1-5 min)
 *  3. When complete, Apify calls our webhook at /api/webhooks/apify-results
 *  4. We score the profiles and post to Slack
 */

const APIFY_TOKEN = process.env.APIFY_API_TOKEN || "";

// HarvestAPI LinkedIn Profile Search - best for keyword-based people search
const ACTOR_ID = "harvestapi~linkedin-profile-search";

// Our app URL for the webhook callback
const APP_URL =
  process.env.NEXTAUTH_URL || "https://activate-talent-workspace.vercel.app";

export interface ApifySearchParams {
  role: string;
  client?: string;
  dealId?: string;
  category?: string;
  type?: string;
  channel?: string;
  thread_ts?: string;
  searchId?: string;
  location?: string;
  searchKeywords?: string[];
}

export interface ApifyRunResult {
  runId: string;
  datasetId: string;
  status: string;
}

/**
 * Trigger an Apify LinkedIn people search
 * Returns immediately with the run ID — results come async via webhook
 */
export async function triggerApifySearch(
  params: ApifySearchParams
): Promise<ApifyRunResult> {
  if (!APIFY_TOKEN) {
    throw new Error("APIFY_API_TOKEN not configured");
  }

  // Build the LinkedIn search URL from role + location
  const keywords = params.role;
  const searchParts = [`keywords=${encodeURIComponent(keywords)}`];

  if (params.location) {
    searchParts.push(
      `geoUrn=${encodeURIComponent(params.location)}`
    );
  }

  const searchUrl = `https://www.linkedin.com/search/results/people/?${searchParts.join("&")}&origin=GLOBAL_SEARCH_HEADER`;

  // Actor input for HarvestAPI LinkedIn Profile Search
  const actorInput = {
    searchUrl,
    scrapeMode: "FULL", // Get full profile data (headline, location, experience)
    maxResults: 25, // Top 25 candidates
    startPage: 1,
  };

  // Build the webhook URL that Apify will call when the run finishes
  // We pass metadata as query params so we can route results to the right Slack thread
  const meta = encodeURIComponent(
    JSON.stringify({
      role: params.role,
      client: params.client || "",
      dealId: params.dealId || "",
      category: params.category || "",
      type: params.type || "",
      channel: params.channel || "",
      thread_ts: params.thread_ts || "",
      searchId: params.searchId || "",
    })
  );

  const webhookUrl = `${APP_URL}/api/webhooks/apify-results?meta=${meta}`;

  // Start the actor run (async — returns immediately)
  const resp = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR_ID}/runs?token=${APIFY_TOKEN}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(actorInput),
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Apify API error (${resp.status}): ${errText}`);
  }

  const runData = await resp.json();
  const runId = runData.data?.id || "";
  const datasetId = runData.data?.defaultDatasetId || "";

  // Register the webhook for this run
  if (runId) {
    try {
      await fetch(
        `https://api.apify.com/v2/webhooks?token=${APIFY_TOKEN}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventTypes: ["ACTOR.RUN.SUCCEEDED", "ACTOR.RUN.FAILED"],
            condition: { actorRunId: runId },
            requestUrl: webhookUrl,
            payloadTemplate: `{"runId": "{{runId}}", "datasetId": "{{defaultDatasetId}}", "status": "{{status}}"}`,
          }),
        }
      );
    } catch (err) {
      console.error("[apify-client] Failed to register webhook:", err);
      // Non-fatal — we can poll as fallback
    }
  }

  return {
    runId,
    datasetId,
    status: runData.data?.status || "RUNNING",
  };
}

/**
 * Fetch results from a completed Apify run
 */
export async function getApifyResults(
  datasetId: string
): Promise<ApifyProfile[]> {
  if (!APIFY_TOKEN) throw new Error("APIFY_API_TOKEN not configured");

  const resp = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_TOKEN}&format=json&limit=50`,
    { signal: AbortSignal.timeout(15000) }
  );

  if (!resp.ok) {
    throw new Error(`Failed to fetch Apify dataset: ${resp.status}`);
  }

  const items = await resp.json();
  return normalizeApifyProfiles(items);
}

/**
 * Check the status of an Apify run
 */
export async function checkApifyRun(
  runId: string
): Promise<{ status: string; datasetId: string }> {
  if (!APIFY_TOKEN) throw new Error("APIFY_API_TOKEN not configured");

  const resp = await fetch(
    `https://api.apify.com/v2/actor-runs/${runId}?token=${APIFY_TOKEN}`,
    { signal: AbortSignal.timeout(10000) }
  );

  if (!resp.ok) {
    throw new Error(`Failed to check Apify run: ${resp.status}`);
  }

  const data = await resp.json();
  return {
    status: data.data?.status || "UNKNOWN",
    datasetId: data.data?.defaultDatasetId || "",
  };
}

// ── V2: Direct harvestapi input schema (no URL construction needed) ──

export interface ApifyV2SearchParams {
  searchQuery: string;
  maxItems?: number;
  profileScraperMode?: "Short" | "Full" | "Full + email search";
  locations?: string[];
  currentJobTitles?: string[];
  searchId: string;
  role: string;
  client: string;
}

/**
 * Trigger an Apify LinkedIn search using harvestapi's native input schema.
 * Returns immediately with run metadata — poll checkApifyRun() for completion.
 */
export async function triggerApifyV2Search(
  params: ApifyV2SearchParams
): Promise<ApifyRunResult> {
  if (!APIFY_TOKEN) {
    throw new Error("APIFY_API_TOKEN not configured");
  }

  const actorInput: Record<string, unknown> = {
    searchQuery: params.searchQuery,
    maxItems: params.maxItems || 25,
    profileScraperMode: params.profileScraperMode || "Full + email search",
  };

  if (params.locations?.length) {
    actorInput.locations = params.locations;
  }
  if (params.currentJobTitles?.length) {
    actorInput.currentJobTitles = params.currentJobTitles;
  }

  console.log(`[apify-v2] Starting search: "${params.searchQuery}" (${params.maxItems || 25} max)`);

  const resp = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR_ID}/runs?token=${APIFY_TOKEN}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(actorInput),
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Apify API error (${resp.status}): ${errText}`);
  }

  const runData = await resp.json();
  const runId = runData.data?.id || "";
  const datasetId = runData.data?.defaultDatasetId || "";

  console.log(`[apify-v2] Run started: ${runId} dataset: ${datasetId}`);

  return {
    runId,
    datasetId,
    status: runData.data?.status || "RUNNING",
  };
}

/**
 * Fetch enriched results from a completed v2 run.
 * Returns full profile data including experience, skills, and email.
 */
export async function getApifyV2Results(
  datasetId: string
): Promise<ApifyV2Profile[]> {
  if (!APIFY_TOKEN) throw new Error("APIFY_API_TOKEN not configured");

  const resp = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_TOKEN}&format=json&limit=100`,
    { signal: AbortSignal.timeout(20000) }
  );

  if (!resp.ok) {
    throw new Error(`Failed to fetch Apify v2 dataset: ${resp.status}`);
  }

  const items = await resp.json();
  return normalizeApifyV2Profiles(items);
}

/** Enriched profile from harvestapi "Full + email search" mode */
export interface ApifyV2Profile {
  name: string;
  headline: string;
  location: string;
  url: string;
  profileId: string;
  interest: string;
  summary: string;
  currentCompany: string;
  connectionDegree: string;
  email: string;
  phone: string;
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
}

function normalizeApifyV2Profiles(items: Record<string, unknown>[]): ApifyV2Profile[] {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      // Name: harvestapi uses firstName/lastName
      const name =
        (item.fullName as string) ||
        (item.name as string) ||
        `${(item.firstName as string) || ""} ${(item.lastName as string) || ""}`.trim() ||
        "Unknown";

      const headline =
        (item.headline as string) ||
        (item.title as string) ||
        (item.occupation as string) ||
        "";

      // Location: harvestapi returns { linkedinText, parsed: { text, country, city } }
      let location = "";
      const locField = item.location;
      if (typeof locField === "string") {
        location = locField;
      } else if (locField && typeof locField === "object") {
        const locObj = locField as Record<string, unknown>;
        const parsed = locObj.parsed as Record<string, unknown> | undefined;
        location = (parsed?.text as string) || (locObj.linkedinText as string) || "";
      }

      // URL: harvestapi uses linkedinUrl
      const url =
        (item.linkedinUrl as string) ||
        (item.profileUrl as string) ||
        (item.profile_link as string) ||
        (item.url as string) ||
        "";

      const profileId =
        (item.publicIdentifier as string) ||
        (item.profileId as string) ||
        (url ? `li-${url.split("/in/")[1]?.replace(/\//g, "") || name.replace(/\s/g, "-").toLowerCase()}` : `li-${name.replace(/\s/g, "-").toLowerCase()}-${Date.now()}`);

      const summary =
        (item.about as string) ||
        (item.summary as string) ||
        (item.description as string) ||
        "";

      // Experience: harvestapi uses { position, companyName, duration, dateRange: { start, end } }
      const rawExp = (item.experience as Record<string, unknown>[] | undefined) ||
        (item.positions as Record<string, unknown>[] | undefined) || [];
      const experience = rawExp.map((e) => {
        // Build duration string from dateRange if duration is short (e.g. "9 mos")
        let duration = (e.duration as string) || "";
        const dateRange = e.dateRange as Record<string, unknown> | undefined;
        if (dateRange) {
          const start = dateRange.start as Record<string, unknown> | undefined;
          const end = dateRange.end as Record<string, unknown> | undefined;
          const startYear = start?.year as number | undefined;
          const startMonth = start?.month as number | undefined;
          const endYear = end?.year as number | undefined;
          const endMonth = end?.month as number | undefined;
          const startStr = startYear ? `${startMonth || 1}/${startYear}` : "";
          const endStr = endYear ? `${endMonth || 1}/${endYear}` : "Present";
          if (startStr) {
            duration = `${startStr} - ${endStr}` + (duration ? ` (${duration})` : "");
          }
        }
        if (!duration) {
          const period = (e.period as string) || (e.timePeriod as string) || "";
          if (period) duration = period;
        }

        return {
          title: (e.position as string) || (e.title as string) || "",
          company: (e.companyName as string) || (e.company as string) || "",
          duration,
          description: (e.description as string) || "",
          companyIndustry: (e.companyIndustry as string) || (e.industry as string) || "",
          companySize: (e.companySize as string) || "",
        };
      });

      // Current company: harvestapi has currentPosition array
      let currentCompany = "";
      if (item.currentCompany && typeof item.currentCompany === "string") {
        currentCompany = item.currentCompany;
      } else if (Array.isArray(item.currentPosition) && (item.currentPosition as Record<string, unknown>[]).length > 0) {
        currentCompany = ((item.currentPosition as Record<string, unknown>[])[0].companyName as string) || "";
      }
      if (!currentCompany && experience.length > 0) {
        currentCompany = experience[0].company;
      }

      // Skills: harvestapi returns [{ name: string, ... }]
      const rawSkills = (item.skills as unknown[] | undefined) || [];
      // Also include topSkills string if present
      const topSkillsStr = (item.topSkills as string) || "";
      const skills = [
        ...rawSkills.map((s) =>
          typeof s === "string" ? s : (s as Record<string, unknown>)?.name as string || ""
        ),
        ...topSkillsStr.split(" \u2022 ").map(s => s.trim()),
      ].filter(Boolean);
      // Deduplicate skills
      const uniqueSkills = [...new Set(skills.map(s => s.toLowerCase()))].map(
        lower => skills.find(s => s.toLowerCase() === lower) || lower
      );

      // Education: harvestapi uses schoolName, degree, fieldOfStudy, period
      const rawEdu = (item.education as Record<string, unknown>[] | undefined) || [];
      const education = rawEdu.map((e) => ({
        school: (e.schoolName as string) || (e.school as string) || "",
        degree: (e.degree as string) || (e.degreeName as string) || "",
        field: (e.fieldOfStudy as string) || (e.field as string) || "",
      }));

      // Email: harvestapi returns emails array [{ email: string, ... }]
      let email = "";
      if (typeof item.email === "string") {
        email = item.email;
      } else if (Array.isArray(item.emails) && (item.emails as Record<string, unknown>[]).length > 0) {
        email = ((item.emails as Record<string, unknown>[])[0].email as string) || "";
      }
      const phone = (item.phone as string) || (item.phoneNumber as string) || "";

      // Estimate years of experience from experience entries
      let estimatedYearsExp = 0;
      if (rawExp.length > 0) {
        // Extract all years from dateRange objects
        const allYears: number[] = [];
        for (const e of rawExp) {
          const dateRange = e.dateRange as Record<string, unknown> | undefined;
          if (dateRange) {
            const start = dateRange.start as Record<string, unknown> | undefined;
            const end = dateRange.end as Record<string, unknown> | undefined;
            if (start?.year) allYears.push(start.year as number);
            if (end?.year) allYears.push(end.year as number);
          }
          // Also try parsing from period/duration strings
          const dur = (e.duration as string) || (e.period as string) || "";
          const yearMatches = dur.match(/(\d{4})/g);
          if (yearMatches) allYears.push(...yearMatches.map(Number));
        }
        if (allYears.length >= 2) {
          estimatedYearsExp = Math.max(...allYears) - Math.min(...allYears);
        } else {
          estimatedYearsExp = rawExp.length * 2; // rough estimate
        }
      }

      // Interest/openness
      let interest = "";
      if (item.openToWork) interest = "Open to work";
      else if (item.isOpenToWork) interest = "Open to work";
      else if (item.premium) interest = "Premium member";

      // Profile picture: harvestapi returns { url, sizes } object
      let imageUrl = "";
      const picField = item.profilePicture;
      if (typeof picField === "string") {
        imageUrl = picField;
      } else if (picField && typeof picField === "object") {
        imageUrl = (picField as Record<string, unknown>).url as string || "";
      }
      if (!imageUrl) {
        imageUrl = (item.imageUrl as string) || (item.profileImageUrl as string) || "";
      }

      return {
        name,
        headline,
        location,
        url,
        profileId,
        interest,
        summary,
        currentCompany,
        connectionDegree: (item.connectionDegree as string) || "",
        email,
        phone,
        experience,
        skills: uniqueSkills,
        education,
        estimatedYearsExp,
        imageUrl,
      };
    })
    .filter((p) => {
      // Exclude unknowns
      if (p.name === "Unknown" && !p.url) return false;
      // Exclude candidates with "freelance" as current title
      const currentTitle = (p.experience?.[0]?.title || p.headline || "").toLowerCase();
      if (currentTitle.includes("freelance") || currentTitle.includes("freelancer")) return false;
      return true;
    });
}

// ── V1 Normalize (kept for backward compat) ──

export interface ApifyProfile {
  name: string;
  headline: string;
  location: string;
  url: string;
  profileId: string;
  interest: string;
  summary: string;
  currentCompany: string;
  connectionDegree: string;
}

function normalizeApifyProfiles(items: Record<string, unknown>[]): ApifyProfile[] {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      // HarvestAPI format
      const name =
        (item.fullName as string) ||
        (item.name as string) ||
        `${(item.firstName as string) || ""} ${(item.lastName as string) || ""}`.trim() ||
        "Unknown";

      const headline =
        (item.headline as string) ||
        (item.title as string) ||
        (item.occupation as string) ||
        "";

      const location =
        (item.location as string) ||
        (item.geoLocation as string) ||
        (item.city as string) ||
        "";

      const url =
        (item.profileUrl as string) ||
        (item.profile_link as string) ||
        (item.linkedInUrl as string) ||
        (item.url as string) ||
        "";

      // Generate a stable profile ID from the URL
      const profileId =
        (item.profileId as string) ||
        (url ? `li-${url.split("/in/")[1]?.replace(/\//g, "") || name.replace(/\s/g, "-").toLowerCase()}` : `li-${name.replace(/\s/g, "-").toLowerCase()}-${Date.now()}`);

      const summary =
        (item.summary as string) ||
        (item.about as string) ||
        (item.description as string) ||
        "";

      // Try to extract current company from experience
      let currentCompany = "";
      if (item.currentCompany) {
        currentCompany = item.currentCompany as string;
      } else if (Array.isArray(item.experience) && (item.experience as Record<string, unknown>[]).length > 0) {
        const exp = (item.experience as Record<string, unknown>[])[0];
        currentCompany = (exp.companyName as string) || (exp.company as string) || "";
      }

      const connectionDegree =
        (item.connectionDegree as string) ||
        (item.degree as string) ||
        "";

      // Interest/openness signals
      let interest = "";
      if (item.openToWork) interest = "Open to work";
      else if (item.isOpenToWork) interest = "Open to work";
      else if (item.premium) interest = "Premium member";

      return {
        name,
        headline,
        location,
        url,
        profileId,
        interest,
        summary,
        currentCompany,
        connectionDegree,
      };
    })
    .filter((p) => p.name !== "Unknown" || p.url);
}
