/**
 * LinkedIn Recruiter Query Builder
 *
 * Converts parsed JD data into optimized LinkedIn Recruiter keyword searches.
 * Based on patterns validated across 10 real JD tests (Feb 2026):
 *
 * Optimal pattern: 1 exact-phrase quote + 3-4 unquoted keywords
 * - Targets 50-600 result sweet spot for high-quality sourcing
 * - Avoids OR operators (trigger AI search mode)
 * - Avoids multiple exact-phrase quotes (too narrow, <5 results)
 * - Includes industry + tool + seniority terms for context
 *
 * Test results:
 * | Query Pattern                                         | Results |
 * |------------------------------------------------------|---------|
 * | "organic content" "community" beauty                  | 2,900+  |
 * | "tiktok shop" affiliate creator DTC                   | 526     |
 * | AppLovin "media buyer" DTC "paid social"              | 21      |
 * | "operations manager" "supply chain" beauty DTC        | 402     |
 * | "customer success" beauty cosmetics DTC ecommerce     | 50      |
 * | growth marketing "paid media" fashion DTC apparel     | 601     |
 */

import type { ParsedJD } from "./jd-parser";

/**
 * LinkedIn Geo IDs for regions.
 * These are the urn:li:geo:XXXXXXX identifiers used in LinkedIn Recruiter location filters.
 * Verified against LinkedIn Recruiter URL parameters (Feb 2026).
 */
export const REGION_GEO_IDS: Record<string, string> = {
  // US Broad
  "United States": "103644278",

  // US Regions / Metro Areas
  "Greater New York": "90000070",
  "Greater Los Angeles": "90000049",
  "San Francisco Bay Area": "90000084",
  "Greater Chicago": "90000025",
  "Greater Boston": "90000013",
  "Greater Seattle": "90000086",
  "Greater Miami": "90000058",
  "Greater Dallas": "90000031",
  "Greater Houston": "90000040",
  "Greater Atlanta": "90000005",
  "Greater Denver": "90000034",
  "Greater Austin": "90000006",
  "Greater Nashville": "90000066",
  "Greater Phoenix": "90000076",
  "Greater Portland": "90000078",
  "Greater San Diego": "90000083",
  "Greater Minneapolis": "90000060",
  "Greater Detroit": "90000035",
  "Greater Philadelphia": "90000075",
  "Greater Washington DC": "90000097",
  "Greater Charlotte": "90000022",
  "Greater Raleigh-Durham": "90000079",

  // US States (commonly used)
  "California": "102095887",
  "New York State": "105080838",
  "Texas": "102748797",
  "Florida": "101318387",
  "Illinois": "103773665",
  "Massachusetts": "105765271",
  "Washington State": "103022142",
  "Colorado": "105763813",
  "Georgia": "101975228",
  "North Carolina": "102523279",

  // International — Europe
  "Canada": "101174742",
  "United Kingdom": "101165590",
  "Germany": "101282230",
  "France": "105015875",
  "Netherlands": "102890719",
  "Ireland": "104738515",
  "Spain": "105646813",
  "Italy": "103350119",
  "Portugal": "100364837",
  "Sweden": "105117694",
  "Switzerland": "106693272",
  "Poland": "105072130",

  // International — Latin America
  "Brazil": "106057199",
  "Mexico": "103323778",
  "Argentina": "100446943",
  "Colombia": "100876405",
  "Chile": "104621616",
  "Peru": "102927786",
  "Costa Rica": "100669815",
  "Uruguay": "100867946",
  "Ecuador": "106373048",
  "Panama": "100808673",

  // International — Africa
  "South Africa": "104035573",
  "Nigeria": "105365761",
  "Kenya": "100710510",
  "Ghana": "105765169",
  "Egypt": "106155005",
  "Morocco": "102787409",
  "Tanzania": "100932764",
  "Rwanda": "107744634",

  // International — Asia Pacific
  "Australia": "101452733",
  "India": "102713980",
  "Singapore": "102454443",
  "Philippines": "103121230",
  "Japan": "101355337",
  "South Korea": "105149562",
  "Indonesia": "102478259",
  "Vietnam": "104195383",
  "Thailand": "105146118",
  "Malaysia": "106808692",
  "New Zealand": "104107862",
  "Taiwan": "104187078",
  "Hong Kong": "102190843",
  "Cambodia": "104583726",
  "Myanmar": "106009438",
  "Bangladesh": "106442437",
  "Sri Lanka": "100446525",
  "Pakistan": "101022442",
  "China": "102890883",

  // International — Middle East
  "Israel": "101620260",
  "United Arab Emirates": "104305776",
  "Saudi Arabia": "100459316",
  "Turkey": "102105699",
  "Jordan": "100994331",

  "Remote": "", // Special case — handled separately
};

/** Grouped regions for the dropdown UI */
export const REGION_GROUPS = [
  {
    label: "US — Broad",
    options: ["United States"],
  },
  {
    label: "US — Metro Areas",
    options: [
      "Greater New York",
      "Greater Los Angeles",
      "San Francisco Bay Area",
      "Greater Chicago",
      "Greater Boston",
      "Greater Seattle",
      "Greater Miami",
      "Greater Dallas",
      "Greater Houston",
      "Greater Atlanta",
      "Greater Denver",
      "Greater Austin",
      "Greater Nashville",
      "Greater Phoenix",
      "Greater Portland",
      "Greater San Diego",
      "Greater Minneapolis",
      "Greater Detroit",
      "Greater Philadelphia",
      "Greater Washington DC",
      "Greater Charlotte",
      "Greater Raleigh-Durham",
    ],
  },
  {
    label: "US — States",
    options: [
      "California",
      "New York State",
      "Texas",
      "Florida",
      "Illinois",
      "Massachusetts",
      "Washington State",
      "Colorado",
      "Georgia",
      "North Carolina",
    ],
  },
  {
    label: "Americas",
    options: [
      "Canada",
      "Mexico",
      "Brazil",
      "Argentina",
      "Colombia",
      "Chile",
      "Peru",
      "Costa Rica",
      "Uruguay",
      "Ecuador",
      "Panama",
    ],
  },
  {
    label: "Europe",
    options: [
      "United Kingdom",
      "Germany",
      "France",
      "Netherlands",
      "Ireland",
      "Spain",
      "Italy",
      "Portugal",
      "Sweden",
      "Switzerland",
      "Poland",
    ],
  },
  {
    label: "Africa",
    options: [
      "South Africa",
      "Nigeria",
      "Kenya",
      "Ghana",
      "Egypt",
      "Morocco",
      "Tanzania",
      "Rwanda",
    ],
  },
  {
    label: "Asia Pacific",
    options: [
      "Australia",
      "New Zealand",
      "India",
      "Pakistan",
      "Bangladesh",
      "Sri Lanka",
      "Singapore",
      "Philippines",
      "Japan",
      "South Korea",
      "China",
      "Taiwan",
      "Hong Kong",
      "Indonesia",
      "Vietnam",
      "Thailand",
      "Malaysia",
      "Cambodia",
      "Myanmar",
    ],
  },
  {
    label: "Middle East",
    options: [
      "Israel",
      "United Arab Emirates",
      "Saudi Arabia",
      "Turkey",
      "Jordan",
    ],
  },
];

export interface QueryResult {
  /** The optimized LinkedIn Recruiter keyword query */
  query: string;
  /** Estimated result volume: "narrow" (<100), "targeted" (100-600), "broad" (600+) */
  estimatedVolume: "narrow" | "targeted" | "broad";
  /** Explanation of query construction for logging */
  reasoning: string;
  /** Fallback query if primary returns too few results */
  fallbackQuery: string;
  /** LinkedIn Recruiter search URL with query pre-populated */
  searchUrl: string;
}

/** Industry keyword banks for context enrichment */
const INDUSTRY_KEYWORDS: Record<string, string[]> = {
  beauty: ["beauty", "cosmetics", "skincare", "haircare", "personal care", "wellness"],
  fashion: ["fashion", "apparel", "clothing", "retail", "luxury", "accessories"],
  dtc: ["DTC", "ecommerce", "direct-to-consumer", "Shopify", "D2C"],
  food: ["food", "beverage", "CPG", "grocery", "consumer packaged goods"],
  health: ["healthcare", "wellness", "medical", "health tech", "fitness"],
  tech: ["SaaS", "software", "platform", "technology", "startup"],
  finance: ["finance", "accounting", "fintech", "banking", "financial services"],
};

/** Role-specific keyword boosters */
const ROLE_BOOSTERS: Record<string, string[]> = {
  "tiktok shop": ["affiliate", "creator", "DTC", "ecommerce"],
  "media buyer": ["paid media", "Meta", "Google", "DTC", "performance"],
  "growth": ["paid media", "DTC", "performance marketing", "Meta"],
  "operations": ["supply chain", "logistics", "planning", "inventory"],
  "customer success": ["CX", "retention", "NPS", "ecommerce", "team"],
  "customer support": ["CX", "ecommerce", "helpdesk", "zendesk", "team lead"],
  "support": ["customer service", "helpdesk", "CX", "ecommerce"],
  "social media": ["content", "strategy", "community", "brand"],
  "content": ["organic", "community", "brand", "social", "strategy"],
  "accounts payable": ["NetSuite", "ecommerce", "DTC"],
  "affiliate": ["creator", "outreach", "influencer", "TikTok", "partnerships"],
  "director of brand": ["influencer", "omnichannel", "retail", "DTC", "beauty"],
  "director brand": ["influencer", "omnichannel", "retail", "DTC", "beauty"],
  "brand director": ["influencer", "omnichannel", "retail", "DTC", "beauty"],
  "head of brand": ["influencer", "omnichannel", "retail", "DTC", "beauty"],
  "brand": ["strategy", "creative", "marketing", "DTC", "omnichannel"],
  "influencer": ["creator", "partnerships", "brand", "DTC", "beauty"],
  "product manager": ["roadmap", "agile", "ecommerce", "data-driven"],
  "data": ["analytics", "SQL", "Python", "visualization", "insights"],
  "engineer": ["software", "full-stack", "backend", "frontend", "cloud"],
  "retention": ["lifecycle", "CRM", "email marketing", "customer retention", "loyalty"],
  "account manager": ["client management", "retention", "revenue", "ecommerce"],
  "recruiter": ["talent acquisition", "sourcing", "hiring", "ATS"],
  "designer": ["UI", "UX", "creative", "Figma", "branding"],
  "buyer": ["purchasing", "merchandising", "vendor", "procurement", "retail"],
  "planner": ["inventory", "demand planning", "supply chain", "forecasting"],
};

/** Role synonym expansions — different titles for the same function */
const ROLE_SYNONYMS: Record<string, string[]> = {
  "retention": ["retention", "lifecycle", "CRM", "customer retention", "loyalty"],
  "growth": ["growth", "acquisition", "performance marketing", "demand generation"],
  "brand": ["brand", "brand marketing", "brand strategy"],
  "content": ["content", "editorial", "content marketing"],
  "social media": ["social media", "community", "social strategy"],
  "operations": ["operations", "supply chain", "logistics"],
  "customer success": ["customer success", "client success", "customer experience"],
  "customer support": ["customer support", "customer service", "client support", "helpdesk", "CX support"],
  "support": ["support", "customer service", "helpdesk", "client support"],
  "product": ["product", "product management"],
  "engineering": ["engineering", "software engineering", "development"],
  "marketing": ["marketing", "digital marketing", "growth marketing"],
  "ecommerce": ["ecommerce", "e-commerce", "digital commerce", "DTC"],
  "account manager": ["account manager", "client manager", "relationship manager"],
  "recruiter": ["recruiter", "talent acquisition", "sourcing specialist"],
  "buyer": ["buyer", "purchasing", "procurement", "merchandising"],
};

/**
 * Build an optimized LinkedIn Recruiter keyword query from a parsed JD.
 *
 * Strategy (validated across 10 tests):
 * 1. Pick the strongest exact-phrase match (role title or primary skill)
 * 2. Add 3-4 unquoted context keywords (industry, tools, seniority)
 * 3. Keep total to 5-7 terms for the 50-600 result sweet spot
 */
export function buildRecruiterQuery(parsed: ParsedJD, clientName?: string, regions?: string[]): QueryResult {
  const roleTitle = parsed.roleTitle.toLowerCase();
  const industry = detectIndustry(parsed);
  const boosterKeys = Object.keys(ROLE_BOOSTERS);

  // Step 1: Build the exact-phrase component
  let exactPhrase = "";
  let remainingKeywords: string[] = [];

  // Try to extract a good 2-3 word exact phrase from the role title
  exactPhrase = extractBestPhrase(parsed.roleTitle);

  // Step 2: Gather context keywords
  const contextPool: string[] = [];

  // Add language requirements FIRST — critical differentiator for bilingual/multilingual roles
  const importantLanguages = (parsed.languages || []).filter(l => l.toLowerCase() !== "english");
  if (importantLanguages.length > 0) {
    contextPool.push(...importantLanguages.slice(0, 2));
  }

  // Add industry keywords (pick top 2)
  const industryKeywords = INDUSTRY_KEYWORDS[industry] || [];
  contextPool.push(...industryKeywords.slice(0, 2));

  // Add role-specific boosters
  for (const [key, boosters] of Object.entries(ROLE_BOOSTERS)) {
    if (roleTitle.includes(key)) {
      contextPool.push(...boosters);
      break;
    }
  }

  // Add must-have technical skills (top 2)
  const techSkills = parsed.technicalSkills
    .filter(s => !exactPhrase.toLowerCase().includes(s.toLowerCase()))
    .slice(0, 2);
  contextPool.push(...techSkills);

  // Add tools if mentioned (top 1)
  const tools = parsed.tools
    .filter(t => !exactPhrase.toLowerCase().includes(t.toLowerCase()))
    .slice(0, 1);
  contextPool.push(...tools);

  // Step 3: Deduplicate and filter out words already in the exact phrase
  const phraseWords = new Set(exactPhrase.toLowerCase().split(/\s+/));
  const uniqueContext = [...new Set(contextPool)]
    .filter(kw => {
      const kwLower = kw.toLowerCase();
      // Skip if word is already in exact phrase
      if (phraseWords.has(kwLower)) return false;
      // Skip if too generic
      if (["the", "and", "for", "with", "a", "an"].includes(kwLower)) return false;
      return true;
    })
    .slice(0, 5);

  // Step 4: Assemble the query
  const queryParts: string[] = [];
  if (exactPhrase) {
    queryParts.push(`"${exactPhrase}"`);
  }
  queryParts.push(...uniqueContext);

  // Ensure we have at least 3 terms total
  if (queryParts.length < 3 && parsed.searchKeywords.length > 0) {
    for (const kw of parsed.searchKeywords) {
      if (!queryParts.some(q => q.toLowerCase().includes(kw.toLowerCase()))) {
        queryParts.push(kw);
        if (queryParts.length >= 5) break;
      }
    }
  }

  const query = queryParts.join(" ");

  // Step 5: Estimate volume
  const numExactPhrases = (query.match(/"/g) || []).length / 2;
  const numTerms = queryParts.length;
  let estimatedVolume: QueryResult["estimatedVolume"];

  if (numExactPhrases >= 2 || numTerms >= 7) {
    estimatedVolume = "narrow";
  } else if (numTerms <= 3 && numExactPhrases === 0) {
    estimatedVolume = "broad";
  } else {
    estimatedVolume = "targeted";
  }

  // Step 6: Build fallback (broader query)
  const fallbackParts = [exactPhrase || parsed.roleTitle];
  if (industryKeywords.length > 0) fallbackParts.push(industryKeywords[0]);
  if (parsed.location && !["Remote", "Global", "US"].includes(parsed.location)) {
    fallbackParts.push(parsed.location);
  }
  const fallbackQuery = fallbackParts.join(" ");

  // Step 7: Build LinkedIn Recruiter URL
  let searchUrl = `https://www.linkedin.com/talent/search?searchKeyword=${encodeURIComponent(query)}&start=0&uiOrigin=GLOBAL_SEARCH_HEADER`;

  // Add location filters if regions specified
  if (regions && regions.length > 0) {
    // LinkedIn Recruiter uses geoUrn parameters for location filtering
    // Format: &locationUnion=(geoUrn:urn%3Ali%3Ago%3A103644278)
    // Multiple: &locationUnion=(geoUrn:urn%3Ali%3Ago%3A103644278,geoUrn:urn%3Ali%3Ago%3A101165590)
    const geoUrns = regions
      .map((r) => REGION_GEO_IDS[r])
      .filter(Boolean)
      .map((id) => `geoUrn:urn%3Ali%3Ago%3A${id}`)
      .join(",");
    if (geoUrns) {
      searchUrl += `&locationUnion=(${geoUrns})`;
    }
  }

  const regionInfo = regions && regions.length > 0 ? ` | Regions: ${regions.join(", ")}` : "";

  return {
    query,
    estimatedVolume,
    reasoning: `Exact phrase: "${exactPhrase}" | Context: ${uniqueContext.join(", ")} | Industry: ${industry} | Est. volume: ${estimatedVolume}${regionInfo}`,
    fallbackQuery,
    searchUrl,
  };
}

/**
 * Extract the best 2-3 word exact phrase from a role title.
 * Prioritizes specific compound nouns over single words.
 */
function extractBestPhrase(roleTitle: string): string {
  if (!roleTitle) return "";

  const title = roleTitle.toLowerCase().trim();

  // Known compound role phrases (most specific first)
  const knownPhrases = [
    "tiktok shop", "media buyer", "paid media", "paid social",
    "customer success", "accounts payable", "accounts receivable",
    "social media manager", "social media", "content marketing",
    "growth marketing", "product manager", "project manager",
    "operations manager", "brand manager", "brand marketing",
    "director of brand", "director brand", "brand director",
    "head of brand", "head of marketing", "head of growth",
    "director of marketing", "director of operations", "director of sales",
    "community manager", "influencer marketing",
    "supply chain", "data engineer", "data analyst", "data scientist",
    "software engineer", "full stack", "machine learning",
    "business development", "sales development", "account executive",
    "talent acquisition", "human resources", "people operations",
    "creative director", "art director", "ux designer", "ui designer",
    "organic content", "affiliate manager", "partnership manager",
    "customer experience", "client success", "account manager",
    "financial controller", "finance manager", "marketing manager",
    "ecommerce manager", "digital marketing", "performance marketing",
    "retention manager", "retention marketing", "lifecycle marketing",
    "director of retention", "head of retention", "crm manager",
    "customer support", "customer service", "technical support",
    "customer support manager", "customer support specialist",
    "customer service manager", "client support",
    "bilingual customer support", "bilingual customer service",
    "talent acquisition", "recruiter", "sourcing specialist",
    "executive assistant", "virtual assistant",
  ];

  for (const phrase of knownPhrases) {
    if (title.includes(phrase)) {
      return phrase;
    }
  }

  // Fall back to first 2-3 significant words of the title
  const words = title
    .replace(/[-—–/|]/g, " ")
    .split(/\s+/)
    .filter(w => !["the", "a", "an", "and", "or", "for", "at", "in", "of", "-", "–"].includes(w));

  if (words.length >= 2) {
    return words.slice(0, 3).join(" ");
  }
  if (words.length === 1) {
    return words[0];
  }

  return roleTitle.trim();
}

/**
 * Detect the primary industry from parsed JD data.
 * Returns a key from INDUSTRY_KEYWORDS.
 */
function detectIndustry(parsed: ParsedJD): string {
  const text = `${parsed.roleTitle} ${parsed.industry} ${parsed.rawText}`.toLowerCase();

  // Priority order: most specific industries first
  const checks: [string, RegExp][] = [
    ["beauty", /beauty|cosmetic|skincare|haircare|personal care|makeup|nail|lash|fragrance/],
    ["fashion", /fashion|apparel|clothing|garment|retail.*(?:cloth|wear|style)|luxury.*(?:brand|good)/],
    ["health", /healthcare|medical|wellness|fitness|health tech|pharma|biotech|clinical/],
    ["food", /food|beverage|cpg|consumer packaged|grocery|snack|restaurant/],
    ["dtc", /\bdtc\b|\bd2c\b|direct.to.consumer|ecommerce|e-commerce|shopify/],
    ["finance", /finance|account|fintech|banking|insurance|investment/],
    ["tech", /saas|software|platform|technology|startup|developer|engineer/],
  ];

  for (const [key, regex] of checks) {
    if (regex.test(text)) return key;
  }

  return "dtc"; // Default to DTC for Activate Talent's typical clients
}

/**
 * Build 2-3 query variations that approach the role from different angles.
 * This ensures we get a diverse candidate pool instead of just the first 25 results.
 *
 * Strategy:
 *   Variation 1 (Primary): Exact role phrase + industry context (current behavior)
 *   Variation 2 (Skills-focused): Different exact phrase (key skill) + role context
 *   Variation 3 (Broader): Role keywords without exact phrase + industry + seniority
 *
 * Each variation targets different LinkedIn search results, giving us
 * 3 pools of ~25 candidates that get merged and deduped into 50.
 */
export function buildQueryVariations(
  parsed: ParsedJD,
  clientName?: string,
  regions?: string[]
): QueryResult[] {
  const variations: QueryResult[] = [];
  const roleTitle = parsed.roleTitle.toLowerCase();
  const industry = detectIndustry(parsed);
  const industryKeywords = INDUSTRY_KEYWORDS[industry] || [];

  // ── Variation 1: Primary (standard query — current behavior) ──
  const primary = buildRecruiterQuery(parsed, clientName, regions);
  variations.push({ ...primary, reasoning: `[Primary] ${primary.reasoning}` });

  // Languages — critical for bilingual/multilingual role searches
  const importantLanguages = (parsed.languages || []).filter(l => l.toLowerCase() !== "english");

  // ── Variation 2: Skills-focused angle ──
  // Use a different exact phrase (top skill or tool) + role context keywords
  const skillPhrase = pickAlternatePhrase(parsed, primary.query);
  if (skillPhrase) {
    const v2Parts: string[] = [`"${skillPhrase}"`];

    // Add role words NOT in the skill phrase
    const skillWords = new Set(skillPhrase.toLowerCase().split(/\s+/));
    const roleWords = parsed.roleTitle
      .toLowerCase()
      .replace(/[-—–/|]/g, " ")
      .split(/\s+/)
      .filter(w => !["the", "a", "an", "and", "or", "for", "at", "in", "of", "-", "–"].includes(w))
      .filter(w => !skillWords.has(w));

    if (roleWords.length > 0) v2Parts.push(roleWords[0]);

    // Add language requirements (if not already in skill phrase)
    for (const lang of importantLanguages) {
      if (!v2Parts.some(p => p.toLowerCase().includes(lang.toLowerCase()))) {
        v2Parts.push(lang);
        break; // Just add the primary language
      }
    }

    // Add industry keyword not already present
    for (const kw of industryKeywords) {
      if (!v2Parts.some(p => p.toLowerCase().includes(kw.toLowerCase()))) {
        v2Parts.push(kw);
        break;
      }
    }

    // Add a tool or technical skill
    const unusedSkills = parsed.technicalSkills
      .filter(s => !v2Parts.some(p => p.toLowerCase().includes(s.toLowerCase())))
      .slice(0, 1);
    v2Parts.push(...unusedSkills);

    const unusedTools = parsed.tools
      .filter(t => !v2Parts.some(p => p.toLowerCase().includes(t.toLowerCase())))
      .slice(0, 1);
    v2Parts.push(...unusedTools);

    // Cap at 6 terms
    const v2Query = v2Parts.slice(0, 6).join(" ");

    if (v2Query !== primary.query) {
      let v2Url = `https://www.linkedin.com/talent/search?searchKeyword=${encodeURIComponent(v2Query)}&start=0&uiOrigin=GLOBAL_SEARCH_HEADER`;
      if (regions && regions.length > 0) {
        const geoUrns = regions
          .map((r) => REGION_GEO_IDS[r])
          .filter(Boolean)
          .map((id) => `geoUrn:urn%3Ali%3Ago%3A${id}`)
          .join(",");
        if (geoUrns) v2Url += `&locationUnion=(${geoUrns})`;
      }

      variations.push({
        query: v2Query,
        estimatedVolume: "targeted",
        reasoning: `[Skills angle] Exact: "${skillPhrase}" + role context | Industry: ${industry}`,
        fallbackQuery: primary.fallbackQuery,
        searchUrl: v2Url,
      });
    }
  }

  // ── Variation 3: Broader — use role synonyms, fewer specific terms ──
  const v3Parts: string[] = [];

  // Find a synonym phrase for the core role function
  const roleLower = parsed.roleTitle.toLowerCase();
  let synonymPhrase = "";
  for (const [key, synonyms] of Object.entries(ROLE_SYNONYMS)) {
    if (roleLower.includes(key)) {
      // Pick a synonym that's NOT the original word
      const alternate = synonyms.find(s => !roleLower.includes(s.toLowerCase()) && !primary.query.toLowerCase().includes(s.toLowerCase()));
      if (alternate) {
        synonymPhrase = alternate;
        break;
      }
    }
  }

  if (synonymPhrase) {
    v3Parts.push(`"${synonymPhrase}"`);
  } else {
    // Fall back to role title words unquoted
    const roleParts = parsed.roleTitle
      .toLowerCase()
      .replace(/[-—–/|]/g, " ")
      .split(/\s+/)
      .filter(w => !["the", "a", "an", "and", "or", "for", "at", "in", "of", "-", "–"].includes(w))
      .slice(0, 2);
    v3Parts.push(...roleParts);
  }

  // Add seniority indicator if not already there
  const seniorityWords = ["senior", "director", "head", "lead", "manager", "vp", "chief"];
  const hasSeniority = v3Parts.some(w => seniorityWords.includes(w.replace(/"/g, "").toLowerCase()));
  if (!hasSeniority && parsed.seniorityLevel) {
    const seniorityMap: Record<string, string> = {
      "senior": "senior",
      "manager": "manager",
      "director": "director",
      "vp": "VP",
      "c-suite": "VP",
      "lead": "lead",
      "mid": "senior",
    };
    const seniorityTerm = seniorityMap[parsed.seniorityLevel.toLowerCase()] || "";
    if (seniorityTerm) {
      v3Parts.push(seniorityTerm);
    }
  }

  // NOTE: Intentionally NOT adding language to V3 — it's the "broader recall" variation.
  // V1 and V2 already filter by language. V3 casts a wider net for more results.

  // Add just 1-2 broad industry keywords (keep it simple for wider results)
  const primaryLower = primary.query.toLowerCase();
  for (const kw of industryKeywords.slice(0, 2)) {
    if (!primaryLower.includes(kw.toLowerCase()) && !v3Parts.some(p => p.toLowerCase().includes(kw.toLowerCase()))) {
      v3Parts.push(kw);
    }
    if (v3Parts.length >= 5) break;
  }

  const v3Query = v3Parts.slice(0, 5).join(" ");
  if (v3Query !== primary.query && v3Query !== variations[1]?.query) {
    let v3Url = `https://www.linkedin.com/talent/search?searchKeyword=${encodeURIComponent(v3Query)}&start=0&uiOrigin=GLOBAL_SEARCH_HEADER`;
    if (regions && regions.length > 0) {
      const geoUrns = regions
        .map((r) => REGION_GEO_IDS[r])
        .filter(Boolean)
        .map((id) => `geoUrn:urn%3Ali%3Ago%3A${id}`)
        .join(",");
      if (geoUrns) v3Url += `&locationUnion=(${geoUrns})`;
    }

    variations.push({
      query: v3Query,
      estimatedVolume: "broad",
      reasoning: `[Broader angle] Unquoted keywords: ${v3Parts.join(", ")} | Industry: ${industry}`,
      fallbackQuery: primary.fallbackQuery,
      searchUrl: v3Url,
    });
  }

  return variations;
}

/**
 * Pick an alternate exact phrase for Variation 2.
 * CRITICAL: Must stay role-relevant. Prioritizes role synonyms and job title
 * variants over random JD skills to avoid returning off-topic candidates.
 * e.g. for "customer support" role, prefer "customer service" over "social media"
 */
function pickAlternatePhrase(parsed: ParsedJD, primaryQuery: string): string | null {
  const primaryLower = primaryQuery.toLowerCase();
  const roleLower = parsed.roleTitle.toLowerCase();

  // 1. FIRST: Try role synonyms — keeps V2 on-topic
  for (const [key, synonyms] of Object.entries(ROLE_SYNONYMS)) {
    if (roleLower.includes(key)) {
      // Prefer compound (multi-word) synonyms
      for (const syn of synonyms) {
        if (syn.includes(" ") && !primaryLower.includes(syn.toLowerCase())) {
          return syn;
        }
      }
      // Then single-word synonyms
      for (const syn of synonyms) {
        if (!primaryLower.includes(syn.toLowerCase())) {
          return syn;
        }
      }
    }
  }

  // 2. Try job title variants from the parser's search filters
  const titleVariants = parsed.searchFilters?.jobTitles || [];
  for (const tv of titleVariants.slice(1)) { // Skip first (same as role title)
    const phrase = extractBestPhrase(tv);
    if (phrase && !primaryLower.includes(phrase.toLowerCase())) {
      return phrase;
    }
  }

  // 3. Only then try must-have skills (compound terms only)
  const compoundSkills = parsed.mustHaveSkills.filter(s => s.includes(" ") && !primaryLower.includes(s.toLowerCase()));
  if (compoundSkills.length > 0) return compoundSkills[0];

  // 4. Fall back to a single important skill
  const unusedSkill = parsed.mustHaveSkills.find(s => !primaryLower.includes(s.toLowerCase()));
  if (unusedSkill) return unusedSkill;

  return null;
}

/**
 * Process a batch of JDs and generate queries for all.
 */
export function buildBatchQueries(
  jds: Array<{ parsed: ParsedJD; client: string; dealId: string }>
): Array<QueryResult & { client: string; dealId: string; roleTitle: string }> {
  return jds.map(({ parsed, client, dealId }) => ({
    ...buildRecruiterQuery(parsed, client),
    client,
    dealId,
    roleTitle: parsed.roleTitle,
  }));
}
