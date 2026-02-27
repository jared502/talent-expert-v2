/**
 * Advanced JD Parser — extracts every detail from a full job description
 * Used by Talent Expert to power intelligent LinkedIn Recruiter sourcing
 */

/**
 * PeopleGPT-style search filters — structured facets extracted from the JD
 * that define WHO to search for (job titles, experience, locations, industries).
 */
export interface SearchFilters {
  /** Suggested job titles to search for (e.g. "Brand Growth Director", "Director of Brand Marketing") */
  jobTitles: string[];
  /** Experience level filter (e.g. "8+ years", "5-10 years") */
  experienceRange: string;
  /** Target locations */
  locations: string[];
  /** Target industries / company types (e.g. "DTC", "Beauty", "CPG") */
  industries: string[];
  /** Company size preferences */
  companySizes: string[];
  /** Education requirements */
  education: string;
  /** Employment type */
  employmentType: string;
}

/**
 * PeopleGPT-style search criteria — scored dimensions that define
 * HOW to evaluate candidates (weighted competency areas).
 * Each criterion maps to responsibilities/skills extracted from the JD.
 */
export interface SearchCriterion {
  /** Dimension name (e.g. "Brand Strategy", "Influencer Marketing") */
  name: string;
  /** Weight / importance: "critical" | "important" | "nice-to-have" */
  weight: "critical" | "important" | "nice-to-have";
  /** Specific signals to look for in candidate profiles */
  signals: string[];
  /** Icon/emoji for UI display */
  icon: string;
}

export interface ParsedJD {
  // Core role info
  roleTitle: string;
  seniorityLevel: string;
  department: string;
  employmentType: string;

  // Company / client
  client: string;
  industry: string;
  companySize: string;

  // Location
  location: string;
  remotePolicy: "remote" | "hybrid" | "onsite" | "flexible" | "";
  timezone: string;

  // Compensation
  salaryRange: string;
  currency: string;

  // Requirements
  mustHaveSkills: string[];
  niceToHaveSkills: string[];
  yearsOfExperience: string;
  educationRequirement: string;
  certifications: string[];

  // Detailed criteria
  technicalSkills: string[];
  softSkills: string[];
  tools: string[];
  languages: string[];
  responsibilities: string[];
  benefits: string[];

  // Category for search refinement
  jobCategory: string;

  // Raw text for reference
  rawText: string;

  // Search keywords derived from all parsed fields
  searchKeywords: string[];

  // LinkedIn Recruiter search URL
  linkedinSearchUrl: string;

  // PeopleGPT-style structured search output
  searchFilters: SearchFilters;
  searchCriteria: SearchCriterion[];
}

const SENIORITY_KEYWORDS: Record<string, string[]> = {
  "C-Level": ["ceo", "cfo", "cto", "coo", "cmo", "cpo", "chief"],
  "VP": ["vp", "vice president"],
  "Director": ["director", "head of"],
  "Senior Manager": ["senior manager", "sr. manager"],
  "Manager": ["manager", "team lead", "team leader"],
  "Senior": ["senior", "sr.", "sr ", "lead", "staff", "principal"],
  "Mid-Level": ["mid", "mid-level", "intermediate", "ii", "iii"],
  "Junior": ["junior", "jr.", "jr ", "associate", "entry"],
  "Intern": ["intern", "internship", "co-op", "apprentice"],
};

const REMOTE_KEYWORDS: Record<string, string[]> = {
  remote: ["fully remote", "100% remote", "remote position", "remote role", "remote work", "work from home", "wfh", "work from anywhere", "distributed team"],
  hybrid: ["hybrid", "partial remote", "2 days in office", "3 days in office", "in-office 2", "in-office 3"],
  onsite: ["onsite", "on-site", "in-office", "in office", "on site", "office-based"],
  flexible: ["remote or hybrid", "remote/hybrid", "your choice", "employee choice", "flexible location"],
};

// Fallback: check for standalone "remote" with word boundary (avoids "remote control" etc.)
const REMOTE_STANDALONE_REGEX = /\bremote\b/i;

// Skills that need word-boundary matching to avoid false positives
// (e.g. "go" shouldn't match "going", "ai" shouldn't match "maintain")
const TECH_SKILLS_STRICT = [
  "go", "ml", "ai", "css", "sql", "nosql", "api", "sdk", "sso", "oauth",
  "seo", "sem", "ppc", "dbt", "etl", "nlp", "llm", "ios", "rest", "grpc",
  "vue", "php", "k8s", "gcp", "sap", "meta", "scala", "rust", "sass",
  "spark", "flask",
];

// Skills safe for substring matching (long enough to avoid false positives)
const TECH_SKILLS_LOOSE = [
  "react", "next.js", "nextjs", "angular", "svelte", "typescript",
  "javascript", "python", "java", "golang", "c++", "c#",
  "ruby", "swift", "kotlin", "node.js", "nodejs", "deno",
  "express", "fastify", "django", "flask", "spring boot", "rails",
  "aws", "azure", "google cloud", "docker", "kubernetes",
  "terraform", "ansible", "jenkins", "ci/cd", "github actions",
  "postgresql", "postgres", "mysql", "mongodb", "redis", "elasticsearch", "dynamodb",
  "graphql", "kafka", "rabbitmq",
  "tailwind", "html", "figma", "sketch",
  "machine learning", "deep learning",
  "data engineering", "airflow",
  "salesforce", "hubspot", "shopify", "stripe", "twilio",
  "android", "react native", "flutter",
  "microservices", "distributed systems", "system design",
  "agile", "scrum", "kanban", "jira", "confluence", "notion",
  "tiktok", "google ads", "analytics",
  "tableau", "power bi", "looker", "mixpanel", "amplitude",
  "photoshop", "illustrator", "after effects", "premiere",
  "excel", "google sheets", "quickbooks", "netsuite",
];

const ALL_TECH_SKILLS = [...TECH_SKILLS_STRICT, ...TECH_SKILLS_LOOSE];

const SOFT_SKILLS = [
  "leadership", "communication", "collaboration", "problem-solving",
  "critical thinking", "teamwork", "adaptability", "time management",
  "project management", "stakeholder management", "mentoring",
  "strategic thinking", "analytical", "presentation", "negotiation",
  "cross-functional", "self-starter", "detail-oriented", "organized",
  "creative", "innovative", "proactive", "empathetic", "customer-focused",
];

// Tools that need word-boundary matching (short/common words)
const TOOLS_STRICT = ["miro", "linear", "braze", "segment"];

// Tools safe for substring matching
const TOOLS_LOOSE = [
  "slack", "zoom", "microsoft teams", "google workspace", "gsuite", "microsoft office",
  "asana", "monday.com", "trello", "clickup", "basecamp",
  "figma", "sketch", "invision", "lucidchart",
  "github", "gitlab", "bitbucket", "vs code", "intellij",
  "datadog", "new relic", "splunk", "grafana", "pagerduty",
  "zendesk", "intercom", "freshdesk", "gorgias", "kustomer",
  "mailchimp", "klaviyo", "sendgrid", "iterable",
  "google analytics", "hotjar", "fullstory",
];

const ALL_TOOLS = [...TOOLS_STRICT, ...TOOLS_LOOSE];

export function parseJobDescription(text: string, clientName?: string): ParsedJD {
  const result: ParsedJD = {
    roleTitle: "",
    seniorityLevel: "",
    department: "",
    employmentType: "Full-time",
    client: clientName || "",
    industry: "",
    companySize: "",
    location: "",
    remotePolicy: "",
    timezone: "",
    salaryRange: "",
    currency: "USD",
    mustHaveSkills: [],
    niceToHaveSkills: [],
    yearsOfExperience: "",
    educationRequirement: "",
    certifications: [],
    technicalSkills: [],
    softSkills: [],
    tools: [],
    languages: [],
    responsibilities: [],
    benefits: [],
    jobCategory: "",
    rawText: text,
    searchKeywords: [],
    linkedinSearchUrl: "",
    searchFilters: {
      jobTitles: [],
      experienceRange: "",
      locations: [],
      industries: [],
      companySizes: [],
      education: "",
      employmentType: "Full-time",
    },
    searchCriteria: [],
  };

  if (!text || !text.trim()) return result;

  const lower = text.toLowerCase();
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  // === ROLE TITLE ===
  result.roleTitle = extractRoleTitle(text, lines);

  // === CLIENT / COMPANY ===
  if (!result.client) {
    result.client = extractClient(text);
  }

  // === SENIORITY ===
  result.seniorityLevel = extractSeniority(lower, result.roleTitle);

  // === EMPLOYMENT TYPE ===
  result.employmentType = extractEmploymentType(lower);

  // === LOCATION ===
  result.location = extractLocation(text);

  // === REMOTE POLICY ===
  result.remotePolicy = extractRemotePolicy(lower);

  // === TIMEZONE ===
  result.timezone = extractTimezone(text);

  // === SALARY ===
  result.salaryRange = extractSalary(text);

  // === YEARS OF EXPERIENCE ===
  result.yearsOfExperience = extractYearsOfExperience(text);

  // === EDUCATION ===
  result.educationRequirement = extractEducation(lower);

  // === SKILLS ===
  const { must, nice, technical, soft, tools } = extractSkills(text, lower);
  result.mustHaveSkills = must;
  result.niceToHaveSkills = nice;
  result.technicalSkills = technical;
  result.softSkills = soft;
  result.tools = tools;

  // === CERTIFICATIONS ===
  result.certifications = extractCertifications(text);

  // === LANGUAGES ===
  result.languages = extractLanguages(lower);

  // === RESPONSIBILITIES ===
  result.responsibilities = extractResponsibilities(text);

  // === BENEFITS ===
  result.benefits = extractBenefits(text);

  // === JOB CATEGORY ===
  result.jobCategory = inferCategory(result.roleTitle, result.technicalSkills);

  // === INDUSTRY ===
  result.industry = extractIndustry(lower);

  // === SEARCH KEYWORDS ===
  result.searchKeywords = buildSearchKeywords(result);

  // === LINKEDIN SEARCH URL ===
  const searchTerms = result.roleTitle || result.searchKeywords.slice(0, 3).join(" ");
  result.linkedinSearchUrl = `https://www.linkedin.com/talent/search?keywords=${encodeURIComponent(searchTerms)}&start=0&uiOrigin=GLOBAL_SEARCH_HEADER`;

  // === SEARCH FILTERS (PeopleGPT-style) ===
  result.searchFilters = buildSearchFilters(result);

  // === SEARCH CRITERIA (PeopleGPT-style scoring dimensions) ===
  result.searchCriteria = buildSearchCriteria(result);

  return result;
}

function extractRoleTitle(text: string, lines: string[]): string {
  // Helper: check if a line looks like a section header rather than a role title
  const isSectionHeader = (line: string): boolean => {
    const l = line.toLowerCase();
    const headerPatterns = [
      /^job\s*description/i,
      /^scorecard/i,
      /^about\s+(the|this|us|our)/i,
      /^overview/i,
      /^summary/i,
      /^description/i,
      /^responsibilities/i,
      /^qualifications/i,
      /^requirements/i,
      /^benefits/i,
      /^compensation/i,
      /^who\s+(we|you)/i,
      /^what\s+(we|you)/i,
      /^why\s+(join|work|us)/i,
      /^company\s+(overview|description|info)/i,
      /^role\s+(overview|description|summary)/i,
      /^position\s+(overview|description|summary)/i,
      /^the\s+(company|opportunity|team|role)\s*$/i,
      /^apply\b/i,
      /^how\s+to\s+apply/i,
      /^equal\s+opportunity/i,
      /^diversity/i,
    ];
    return headerPatterns.some((p) => p.test(l));
  };

  // Helper: clean up a raw title by truncating at descriptive phrases
  // e.g. "Director of Retention who thinks like an owner" → "Director of Retention"
  const cleanRoleTitle = (raw: string): string => {
    let cleaned = raw.replace(/^[_*~`]+|[_*~`]+$/g, "").trim();
    // Truncate at common descriptive conjunctions/phrases that aren't part of the title
    cleaned = cleaned.replace(/\s+(?:who|that|which|where|\u2013|\u2014|–|—|-\s+\w{3,}|,\s*(?:a|an|the|you|we|our|this|responsible|reporting|based|focused|driven))\b.*/i, "").trim();
    return cleaned;
  };

  // Try first few lines if they look like a title (< 80 chars, no period)
  for (let i = 0; i < Math.min(lines.length, 5); i++) {
    const line = lines[i].replace(/^[#*\-•]+\s*/, "").trim();
    if (line.length < 80 && line.length > 3 && !line.includes(".") && !line.includes("we ") && !line.includes("our ") && !line.toLowerCase().startsWith("mission") && !isSectionHeader(line)) {
      // If it looks like a "Label: Value" format, extract just the value
      const labelValue = line.match(/^(?:Role|Job\s*Title|Position|Title)\s*:\s*(.+)/i);
      if (labelValue) return cleanRoleTitle(labelValue[1]);
      // Only accept non-first lines if they contain a role-like keyword
      if (i === 0) return cleanRoleTitle(line);
      if (/director|manager|head|vp|lead|coordinator|specialist|analyst|executive|chief|president|officer|brand|marketing|operations|engineering|designer|developer|engineer|buyer|planner|assistant|associate|strategist|consultant/i.test(line)) {
        return line;
      }
    }
  }

  // Try structured field — require colon after label to avoid false matches
  const roleField = text.match(/\*?(?:Role|Job\s*Title|Position|Title)\s*:\s*\*?\s*(.+?)(?:\n|$)/i);
  if (roleField) return roleField[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();

  // Try to find a title-like pattern
  const titlePattern = text.match(/(?:hiring|looking for|seeking|open position)[:\s]*(?:a\s+)?(.+?)(?:\n|[.!])/i);
  if (titlePattern) return titlePattern[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();

  // Try "mission of the [ROLE]" pattern (common in JD mission statements)
  const missionPattern = text.match(/mission\s+(?:of\s+)?(?:the\s+)?(.+?)\s+(?:is\s+to|will\s+be|includes|involves)/i);
  if (missionPattern) {
    const candidate = missionPattern[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();
    if (/director|manager|head|vp|lead|coordinator|specialist|analyst|executive|chief|president|officer|brand|marketing|operations|engineering/i.test(candidate) && candidate.length < 60) {
      return candidate;
    }
  }

  // Try "role of [TITLE]" or "position of [TITLE]" pattern
  const roleOfPattern = text.match(/(?:role|position)\s+of\s+(?:the\s+)?(?:a\s+)?(.+?)(?:\s+is|\s+will|\s+includes|\s*[.!,\n])/i);
  if (roleOfPattern) {
    const candidate = roleOfPattern[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();
    if (candidate.length < 60 && candidate.length > 3) {
      return candidate;
    }
  }

  // Broader fallback: scan first 500 chars for known role title patterns
  const firstChunk = text.slice(0, 500).toLowerCase();
  const knownRoles = [
    "director of brand", "director brand", "director of marketing", "director of operations",
    "director of sales", "director of engineering", "director of product", "director of finance",
    "director of hr", "director of people", "director of design", "director of content",
    "vp of marketing", "vp of brand", "vp of sales", "vp of operations",
    "head of brand", "head of marketing", "head of growth", "head of content",
    "brand director", "marketing director", "creative director", "art director",
    "chief marketing officer", "chief brand officer",
    "senior brand manager", "brand manager",
    "social media manager", "social media director",
    "influencer marketing manager", "partnership manager",
  ];
  for (const role of knownRoles) {
    if (firstChunk.includes(role)) {
      return role.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  return "";
}

function extractClient(text: string): string {
  const patterns = [
    /\*?(?:Company|Client|Organization|Employer):?\*?\s*(.+?)(?:\n|$)/i,
    /(?:at|for|with)\s+([A-Z][A-Za-z0-9\s&.]+?)(?:\s*[-—–]|\s*\n|\s*,)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();
  }
  return "";
}

function extractSeniority(lower: string, roleTitle: string): string {
  const combined = (roleTitle + " " + lower).toLowerCase();
  for (const [level, keywords] of Object.entries(SENIORITY_KEYWORDS)) {
    if (keywords.some((k) => combined.includes(k))) {
      return level;
    }
  }
  return "Mid-Level";
}

function extractEmploymentType(lower: string): string {
  if (/\bcontract\b/.test(lower) && /\bhire\b/.test(lower)) return "Contract-to-Hire";
  if (/\bcontract\b/.test(lower) || /\bfreelance\b/.test(lower)) return "Contract";
  if (/\bpart[\s-]?time\b/.test(lower)) return "Part-time";
  if (/\btemp\b/.test(lower) || /\btemporary\b/.test(lower)) return "Temporary";
  return "Full-time";
}

function extractLocation(text: string): string {
  // Try structured field first
  const locField = text.match(/\*?(?:Location|Based in|Office|Geo|Geography):?\*?\s*(.+?)(?:\n|$)/i);
  if (locField) return locField[1].replace(/^[_*~`]+|[_*~`]+$/g, "").trim();

  // City, State pattern (e.g. "Austin, TX")
  const cityState = text.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*[A-Z]{2})\b/);
  if (cityState) return cityState[1];

  // Longer location names first (avoid "US" false positives)
  const longLocs = [
    "United States", "USA", "United Kingdom",
    "New York", "San Francisco", "Los Angeles", "San Diego",
    "Austin", "Seattle", "Denver", "Chicago", "Miami", "Boston",
    "Portland", "Atlanta", "Dallas", "Houston", "Phoenix",
    "Canada", "Europe", "LATAM", "Philippines", "India", "Australia",
    "Global", "Worldwide",
  ];
  for (const loc of longLocs) {
    if (text.includes(loc)) return loc;
  }

  // Word-boundary match for short location codes (avoid "US" matching "focus", "US-based" is fine)
  const shortLocs = ["US", "UK", "EU", "APAC", "EMEA"];
  for (const loc of shortLocs) {
    const regex = new RegExp(`\\b${loc}\\b(?:-based)?`, "i");
    if (regex.test(text)) return loc;
  }

  return "";
}

function extractRemotePolicy(lower: string): ParsedJD["remotePolicy"] {
  for (const [policy, keywords] of Object.entries(REMOTE_KEYWORDS)) {
    if (keywords.some((k) => lower.includes(k))) {
      return policy as ParsedJD["remotePolicy"];
    }
  }
  // Fallback: standalone "remote" anywhere
  if (REMOTE_STANDALONE_REGEX.test(lower)) return "remote";
  return "";
}

function extractTimezone(text: string): string {
  const tzMatch = text.match(/\b((?:US\/)?(?:Eastern|Central|Mountain|Pacific|EST|CST|MST|PST|EDT|CDT|MDT|PDT|UTC|GMT)(?:\s*[-+]\d+)?)\b/i);
  if (tzMatch) return tzMatch[1];
  const overlapMatch = text.match(/(?:overlap|available|hours?).*?(\d{1,2}\s*(?:am|pm)\s*[-–to]+\s*\d{1,2}\s*(?:am|pm)\s*(?:[A-Z]{2,4})?)/i);
  if (overlapMatch) return overlapMatch[1];
  return "";
}

function extractSalary(text: string): string {
  const patterns = [
    /\$[\d,]+(?:k)?(?:\s*[-–to]+\s*\$?[\d,]+(?:k)?)?(?:\s*(?:\/?\s*(?:year|yr|annually|month|mo|hour|hr)))?/i,
    /(?:salary|compensation|pay|rate|budget):?\s*\$?[\d,]+(?:k)?(?:\s*[-–to]+\s*\$?[\d,]+(?:k)?)?/i,
    /(\d{2,3}(?:,\d{3})*(?:\s*[-–to]+\s*\d{2,3}(?:,\d{3})*))\s*(?:USD|usd|per year|annually)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[0].trim();
  }
  return "";
}

function extractYearsOfExperience(text: string): string {
  const patterns = [
    /(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s*)?(?:experience|exp)/i,
    /(?:experience|exp):?\s*(\d+)\+?\s*(?:years?|yrs?)/i,
    /(\d+)\s*[-–to]+\s*(\d+)\s*(?:years?|yrs?)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      if (m[2]) return `${m[1]}-${m[2]} years`;
      return `${m[1]}+ years`;
    }
  }
  return "";
}

function extractEducation(lower: string): string {
  if (/\bph\.?d\b/.test(lower) || /\bdoctorate\b/.test(lower)) return "PhD";
  if (/\bmaster'?s?\b/.test(lower) || /\bmba\b/.test(lower) || /\bm\.s\.?\b/.test(lower)) return "Master's";
  if (/\bbachelor'?s?\b/.test(lower) || /\bb\.s\.?\b/.test(lower) || /\bb\.a\.?\b/.test(lower) || /\bdegree\b/.test(lower)) return "Bachelor's";
  if (/\bassociate'?s?\b/.test(lower)) return "Associate's";
  return "";
}

// Helper: check if a skill appears in text with proper word boundaries
function skillMatchesText(skill: string, text: string, useStrict: boolean): boolean {
  if (useStrict) {
    // Use word boundary regex for short/ambiguous terms
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    return regex.test(text);
  }
  // Simple includes for longer, unambiguous terms
  return text.includes(skill.toLowerCase());
}

function extractSkills(text: string, lower: string) {
  const must: string[] = [];
  const nice: string[] = [];
  const technical: string[] = [];
  const soft: string[] = [];
  const tools: string[] = [];

  // Find "must have" / "required" sections
  const mustSection = text.match(/(?:must[\s-]?hav|require|essential|need|mandatory)[es:]*\s*([\s\S]*?)(?=\n\s*\n|nice[\s-]?to|prefer|bonus|$)/i);
  const niceSection = text.match(/(?:nice[\s-]?to[\s-]?hav|prefer|bonus|desired|plus|ideal)[es:]*\s*([\s\S]*?)(?=\n\s*\n|must|require|$)/i);

  const mustText = mustSection ? mustSection[1].toLowerCase() : lower;
  const niceText = niceSection ? niceSection[1].toLowerCase() : "";

  // Extract technical skills — strict matching for short terms
  for (const skill of TECH_SKILLS_STRICT) {
    if (skillMatchesText(skill, lower, true)) {
      technical.push(skill.toUpperCase()); // Display short acronyms uppercase
      const displayName = skill.toUpperCase();
      if (skillMatchesText(skill, mustText, true)) {
        must.push(displayName);
      } else if (niceText && skillMatchesText(skill, niceText, true)) {
        nice.push(displayName);
      } else {
        must.push(displayName);
      }
    }
  }

  // Extract technical skills — loose matching for longer terms
  for (const skill of TECH_SKILLS_LOOSE) {
    const skillLower = skill.toLowerCase();
    if (lower.includes(skillLower)) {
      technical.push(skill);
      if (mustText.includes(skillLower)) {
        must.push(skill);
      } else if (niceText && niceText.includes(skillLower)) {
        nice.push(skill);
      } else {
        must.push(skill);
      }
    }
  }

  // Extract soft skills (all long enough for safe substring matching)
  for (const skill of SOFT_SKILLS) {
    if (lower.includes(skill.toLowerCase())) {
      soft.push(skill);
    }
  }

  // Extract tools — strict for short, loose for long
  for (const tool of TOOLS_STRICT) {
    if (skillMatchesText(tool, lower, true)) {
      tools.push(tool);
    }
  }
  for (const tool of TOOLS_LOOSE) {
    if (lower.includes(tool.toLowerCase())) {
      tools.push(tool);
    }
  }

  return {
    must: [...new Set(must)],
    nice: [...new Set(nice)],
    technical: [...new Set(technical)],
    soft: [...new Set(soft)],
    tools: [...new Set(tools)],
  };
}

function extractCertifications(text: string): string[] {
  const certs: string[] = [];
  const certPatterns = [
    /\b(AWS\s+(?:Solutions Architect|Developer|SysOps|DevOps)[^\n,]*)/gi,
    /\b(PMP|CAPM|CSM|CSPO|PSM|SAFe)\b/g,
    /\b(CPA|CFA|CFP|CMA|CIA)\b/g,
    /\b(CISSP|CISM|CEH|CompTIA\s+\w+)\b/gi,
    /\b(Google Cloud[^\n,]*(?:Certified|Professional|Associate))/gi,
    /\b(Azure[^\n,]*(?:Certified|Administrator|Developer))/gi,
    /\b(Certified\s+[A-Z][^\n,]{5,40})\b/g,
  ];
  for (const p of certPatterns) {
    let m;
    while ((m = p.exec(text)) !== null) {
      certs.push(m[1].trim());
    }
  }
  return [...new Set(certs)];
}

function extractLanguages(lower: string): string[] {
  const langs: string[] = [];
  const langList = [
    "english", "spanish", "french", "german", "mandarin", "chinese",
    "japanese", "korean", "portuguese", "italian", "russian", "arabic",
    "hindi", "tagalog", "filipino", "vietnamese", "thai", "indonesian", "malay",
    "dutch", "swedish", "norwegian", "danish", "finnish", "polish",
    "turkish", "hebrew", "greek", "czech", "hungarian", "romanian",
    "cantonese", "taiwanese", "hokkien",
  ];
  for (const lang of langList) {
    if (lower.includes(lang)) {
      langs.push(lang.charAt(0).toUpperCase() + lang.slice(1));
    }
  }
  // Detect "bilingual" / "multilingual" as a language signal
  if (/\bbilingual\b/.test(lower) && langs.length === 0) {
    // Try to find what language is required near "bilingual"
    const bilingualMatch = lower.match(/bilingual\s*(?:in\s+)?(\w+)/);
    if (bilingualMatch) {
      const lang = bilingualMatch[1];
      if (langList.includes(lang) && !langs.includes(lang.charAt(0).toUpperCase() + lang.slice(1))) {
        langs.push(lang.charAt(0).toUpperCase() + lang.slice(1));
      }
    }
  }
  return langs;
}

function extractResponsibilities(text: string): string[] {
  const respSection = text.match(
    /(?:responsibilit|what you['']?ll do|key duties|day[\s-]?to[\s-]?day|your role|about the role|scope)[ies:]*\s*([\s\S]*?)(?=\n\s*\n(?:[A-Z#*]|require|qualif|skill|what we|benefit|perk|comp)|$)/i
  );
  if (!respSection) return [];

  return respSection[1]
    .split("\n")
    .map((l) => l.replace(/^[\s•\-*\d.]+/, "").trim())
    .filter((l) => l.length > 10 && l.length < 300)
    .slice(0, 10);
}

function extractBenefits(text: string): string[] {
  const benefitSection = text.match(
    /(?:benefit|perk|what we offer|why join|compensation\s*&?\s*benefit)[s:]*\s*([\s\S]*?)(?=\n\s*\n(?:[A-Z#*])|$)/i
  );
  if (!benefitSection) return [];

  return benefitSection[1]
    .split("\n")
    .map((l) => l.replace(/^[\s•\-*\d.]+/, "").trim())
    .filter((l) => l.length > 5 && l.length < 200)
    .slice(0, 8);
}

function inferCategory(role: string, skills: string[]): string {
  if (!role) return "";
  const r = role.toLowerCase();
  const s = skills.map((sk) => sk.toLowerCase()).join(" ");

  if (/market|media|content|social|seo|growth|brand|creative|affiliate|tiktok|influencer/.test(r + " " + s))
    return "Marketing & Content";
  if (/finance|account|bookkeep|controller|cfo|treasury|tax|audit/.test(r))
    return "Finance & Accounting";
  if (/customer|support|cx|success|helpdesk/.test(r))
    return "Customer Service";
  if (/design|graphic|ui|ux|art|video|editor|animator|motion/.test(r))
    return "Design & Creative";
  if (/engineer|developer|software|devops|data|tech|architect|sre|qa|test/.test(r + " " + s))
    return "Engineering & Technology";
  if (/sale|biz dev|business dev|partnerships|revenue|account exec/.test(r))
    return "Sales & BD";
  if (/ops|operations|project|program|logistics|supply|procurement/.test(r))
    return "Operations";
  if (/hr|people|talent|recruit|hiring/.test(r))
    return "People & HR";
  if (/exec|chief|vp|director|head of|president|founder/.test(r))
    return "Executive";
  if (/legal|compliance|counsel|attorney/.test(r))
    return "Legal & Compliance";
  if (/product|product manager|pm\b/.test(r))
    return "Product";
  return "General";
}

function extractIndustry(lower: string): string {
  const industries: Record<string, string[]> = {
    "E-commerce / DTC": ["ecommerce", "e-commerce", "dtc", "d2c", "direct to consumer", "shopify", "amazon", "retail"],
    "SaaS / Technology": ["saas", "b2b", "software", "platform", "tech company", "startup"],
    "Fintech": ["fintech", "financial technology", "banking", "payments", "lending"],
    "Healthcare": ["health", "medical", "pharma", "biotech", "clinical", "wellness"],
    "Education": ["education", "edtech", "learning", "university", "school"],
    "Media / Entertainment": ["media", "entertainment", "streaming", "gaming", "content"],
    "Real Estate": ["real estate", "property", "proptech"],
    "Logistics": ["logistics", "shipping", "freight", "supply chain", "warehouse"],
    "Consulting": ["consulting", "advisory", "professional services"],
  };
  for (const [industry, keywords] of Object.entries(industries)) {
    if (keywords.some((k) => lower.includes(k))) return industry;
  }
  return "";
}

function buildSearchKeywords(parsed: ParsedJD): string[] {
  const keywords: string[] = [];

  // Break role title into individual words instead of adding it as one string
  // This prevents the full title from being used as a single search keyword
  if (parsed.roleTitle) {
    const titleWords = parsed.roleTitle
      .replace(/[-—–/|]/g, " ")
      .split(/\s+/)
      .filter(w => !["the", "a", "an", "and", "or", "for", "at", "in", "of", "-", "–"].includes(w.toLowerCase()))
      .filter(w => w.length > 1);
    keywords.push(...titleWords.slice(0, 3));
  }
  if (parsed.seniorityLevel && parsed.seniorityLevel !== "Mid-Level") {
    keywords.push(parsed.seniorityLevel);
  }

  // Language requirements (non-English) — critical differentiator for bilingual roles
  const importantLangs = parsed.languages.filter(l => l.toLowerCase() !== "english");
  if (importantLangs.length > 0) {
    keywords.push(...importantLangs.slice(0, 2));
  }

  // Top 5 must-have skills
  keywords.push(...parsed.mustHaveSkills.slice(0, 5));

  // Top 3 technical skills not already included
  for (const ts of parsed.technicalSkills) {
    if (!keywords.includes(ts)) keywords.push(ts);
    if (keywords.length >= 12) break;
  }

  // Location if relevant
  if (parsed.location && parsed.location !== "Remote" && parsed.location !== "Global") {
    keywords.push(parsed.location);
  }

  return [...new Set(keywords)].slice(0, 14);
}

// ============================================================================
// PeopleGPT-Style Search Filters & Criteria Builders
// ============================================================================

/** Title variant patterns for generating alternative search titles */
const TITLE_EXPANSIONS: Record<string, string[]> = {
  "director": ["Director of", "Head of", "VP of", "Senior Director"],
  "manager": ["Manager", "Senior Manager", "Lead", "Head of"],
  "head": ["Head of", "Director of", "VP of"],
  "vp": ["VP of", "Vice President of", "SVP of", "Director of"],
  "lead": ["Lead", "Senior", "Principal", "Staff"],
};

/** Domain keywords for generating functional area variants */
const DOMAIN_VARIANTS: Record<string, string[]> = {
  "brand": ["Brand", "Brand Marketing", "Brand Strategy", "Brand Management"],
  "marketing": ["Marketing", "Growth Marketing", "Digital Marketing", "Performance Marketing"],
  "growth": ["Growth", "Growth Marketing", "Demand Generation", "User Acquisition"],
  "content": ["Content", "Content Marketing", "Content Strategy", "Editorial"],
  "social": ["Social Media", "Social", "Community", "Social Strategy"],
  "operations": ["Operations", "Ops", "Business Operations", "Revenue Operations"],
  "product": ["Product", "Product Management", "Product Strategy"],
  "engineering": ["Engineering", "Software Engineering", "Development"],
  "design": ["Design", "Creative", "Brand Creative", "Art Direction"],
  "data": ["Data", "Analytics", "Data Analytics", "Business Intelligence"],
  "finance": ["Finance", "FP&A", "Accounting", "Financial Planning"],
  "sales": ["Sales", "Business Development", "Revenue", "Partnerships"],
  "customer": ["Customer Success", "Customer Experience", "CX", "Client Success"],
  "influencer": ["Influencer", "Influencer Marketing", "Creator Partnerships", "Creator Economy"],
  "ecommerce": ["Ecommerce", "E-commerce", "Digital Commerce", "DTC"],
  "partnerships": ["Partnerships", "Strategic Partnerships", "Business Development", "Alliances"],
};

/**
 * Build PeopleGPT-style search filters from the parsed JD.
 * These are the structured facets (job titles, experience, locations, industries)
 * that define WHO to search for.
 */
function buildSearchFilters(parsed: ParsedJD): SearchFilters {
  const filters: SearchFilters = {
    jobTitles: [],
    experienceRange: parsed.yearsOfExperience,
    locations: [],
    industries: [],
    companySizes: [],
    education: parsed.educationRequirement,
    employmentType: parsed.employmentType,
  };

  // === Job Title Variants ===
  // Generate 4-6 alternative titles based on the parsed role title
  if (parsed.roleTitle) {
    const baseTitle = parsed.roleTitle;
    filters.jobTitles.push(baseTitle);

    const titleLower = baseTitle.toLowerCase();

    // Detect seniority prefix and domain
    let seniorityPrefix = "";
    let domain = "";

    for (const [key, variants] of Object.entries(TITLE_EXPANSIONS)) {
      if (titleLower.includes(key)) {
        seniorityPrefix = key;
        break;
      }
    }

    for (const [key] of Object.entries(DOMAIN_VARIANTS)) {
      if (titleLower.includes(key)) {
        domain = key;
        break;
      }
    }

    // Generate variants by combining seniority levels with the domain
    if (domain && seniorityPrefix) {
      const domainVariants = DOMAIN_VARIANTS[domain] || [domain];
      const seniorityVariants = TITLE_EXPANSIONS[seniorityPrefix] || [];

      for (const sv of seniorityVariants) {
        for (const dv of domainVariants.slice(0, 2)) {
          const variant = sv.endsWith("of") ? `${sv} ${dv}` : `${sv} ${dv}`;
          if (variant.toLowerCase() !== titleLower && !filters.jobTitles.some(t => t.toLowerCase() === variant.toLowerCase())) {
            filters.jobTitles.push(variant);
          }
          if (filters.jobTitles.length >= 6) break;
        }
        if (filters.jobTitles.length >= 6) break;
      }
    }

    // Add common role synonyms
    if (titleLower.includes("brand") && titleLower.includes("director")) {
      const extras = ["Brand Growth Director", "Director of Brand Marketing", "Senior Brand Director", "VP of Brand", "Head of Brand Strategy"];
      for (const e of extras) {
        if (!filters.jobTitles.some(t => t.toLowerCase() === e.toLowerCase())) {
          filters.jobTitles.push(e);
        }
        if (filters.jobTitles.length >= 6) break;
      }
    }

    // Cap at 6
    filters.jobTitles = filters.jobTitles.slice(0, 6);
  }

  // === Locations ===
  if (parsed.location) {
    filters.locations.push(parsed.location);
  }
  if (parsed.remotePolicy === "remote") {
    if (!filters.locations.includes("Remote")) filters.locations.push("Remote");
  }
  // Check raw text for additional location mentions
  const locationMentions = parsed.rawText.match(/\b(?:New York|Los Angeles|San Francisco|Chicago|Austin|Seattle|Denver|Miami|Boston|Atlanta|Dallas|Houston|Portland|Nashville)\b/gi);
  if (locationMentions) {
    for (const loc of [...new Set(locationMentions.map(l => l.replace(/\b\w/g, c => c.toUpperCase())))]) {
      if (!filters.locations.includes(loc)) filters.locations.push(loc);
      if (filters.locations.length >= 5) break;
    }
  }

  // === Industries ===
  if (parsed.industry) {
    filters.industries.push(parsed.industry);
  }
  // Extract additional industry signals from raw text
  const industrySignals: Record<string, RegExp> = {
    "DTC / E-commerce": /\bdtc\b|\bd2c\b|direct.to.consumer|ecommerce|e-commerce/i,
    "Beauty & Personal Care": /beauty|cosmetic|skincare|haircare|personal care|wellness/i,
    "Fashion & Apparel": /fashion|apparel|clothing|retail|luxury|accessories/i,
    "CPG": /\bcpg\b|consumer packaged|grocery|food|beverage/i,
    "Health & Wellness": /health|fitness|wellness|medical|pharma/i,
    "Technology / SaaS": /saas|software|platform|technology|startup/i,
    "Financial Services": /fintech|banking|finance|insurance|investment/i,
  };
  for (const [label, regex] of Object.entries(industrySignals)) {
    if (regex.test(parsed.rawText) && !filters.industries.includes(label)) {
      filters.industries.push(label);
    }
    if (filters.industries.length >= 4) break;
  }

  // === Company Sizes ===
  const sizePatterns: [string, RegExp][] = [
    ["Startup (1-50)", /startup|early.stage|seed|series.a/i],
    ["Growth (50-200)", /growth.stage|series.b|series.c|scale.up|scaleup/i],
    ["Mid-Market (200-1000)", /mid.market|mid.size|medium.size/i],
    ["Enterprise (1000+)", /enterprise|fortune.500|large.org/i],
  ];
  for (const [label, regex] of sizePatterns) {
    if (regex.test(parsed.rawText)) {
      filters.companySizes.push(label);
    }
  }
  // If no size detected, infer from industry context
  if (filters.companySizes.length === 0) {
    if (/indie|independent|emerging|small brand/i.test(parsed.rawText)) {
      filters.companySizes.push("Startup (1-50)", "Growth (50-200)");
    }
  }

  return filters;
}

/**
 * Criteria dimension templates mapped to JD signal patterns.
 * Each template defines what signals to look for in the raw text
 * and how to label the scoring dimension.
 */
const CRITERIA_TEMPLATES: Array<{
  name: string;
  icon: string;
  patterns: RegExp;
  signals: string[];
}> = [
  {
    name: "Brand Strategy",
    icon: "🎯",
    patterns: /brand\s*strat|brand\s*vision|brand\s*position|brand\s*identity|brand\s*architecture|brand\s*equity|brand\s*story/i,
    signals: ["Brand positioning", "Visual identity", "Brand guidelines", "Go-to-market"],
  },
  {
    name: "Influencer & Creator Marketing",
    icon: "📱",
    patterns: /influencer|creator|ambassador|ugc|user.generated|kol|content\s*creator|nano.influencer|micro.influencer/i,
    signals: ["Influencer partnerships", "Creator programs", "UGC campaigns", "Ambassador management"],
  },
  {
    name: "Digital Marketing",
    icon: "📊",
    patterns: /digital\s*market|paid\s*media|paid\s*social|performance\s*market|meta\s*ads|google\s*ads|facebook\s*ads|programmatic/i,
    signals: ["Paid media management", "ROAS optimization", "Channel strategy", "Budget allocation"],
  },
  {
    name: "Growth & Acquisition",
    icon: "🚀",
    patterns: /growth|acquisition|cac|ltv|conversion|funnel|retention|churn|user\s*acquisition/i,
    signals: ["Growth strategy", "Funnel optimization", "CAC/LTV modeling", "Retention programs"],
  },
  {
    name: "Content & Creative",
    icon: "✏️",
    patterns: /content\s*strat|editorial|copywriting|creative\s*direct|content\s*market|storytelling|content\s*calendar/i,
    signals: ["Content strategy", "Editorial planning", "Creative direction", "Brand voice"],
  },
  {
    name: "Social Media",
    icon: "💬",
    patterns: /social\s*media|community\s*manage|organic\s*social|tiktok|instagram|social\s*strat|community\s*build/i,
    signals: ["Social strategy", "Community management", "Platform expertise", "Engagement growth"],
  },
  {
    name: "Analytics & Data",
    icon: "📈",
    patterns: /analytics|data\s*driven|kpi|roi|measurement|reporting|dashboards|a\/b\s*test|attribution/i,
    signals: ["KPI setting & tracking", "Data-driven decisions", "A/B testing", "Attribution modeling"],
  },
  {
    name: "Partnerships & BD",
    icon: "🤝",
    patterns: /partner|collaboration|co.brand|wholesale|retail\s*partner|distribution|alliance|licensing/i,
    signals: ["Strategic partnerships", "Co-branding", "Retail distribution", "Licensing deals"],
  },
  {
    name: "Omnichannel / Retail",
    icon: "🏪",
    patterns: /omnichannel|retail|wholesale|brick.and.mortar|in.store|point.of.sale|merchandis|planogram/i,
    signals: ["Omnichannel strategy", "Retail execution", "Merchandising", "Trade marketing"],
  },
  {
    name: "E-commerce & DTC",
    icon: "🛒",
    patterns: /ecommerce|e-commerce|shopify|dtc|d2c|direct.to.consumer|online\s*store|conversion\s*rate/i,
    signals: ["DTC operations", "Shopify/ecom platforms", "Conversion optimization", "Online merchandising"],
  },
  {
    name: "Team Leadership",
    icon: "👥",
    patterns: /team\s*lead|manage\s*team|direct\s*report|build\s*team|hire|mentor|people\s*manage|cross.functional\s*lead/i,
    signals: ["Team building & hiring", "Cross-functional leadership", "Mentoring", "Performance management"],
  },
  {
    name: "Operations & Supply Chain",
    icon: "⚙️",
    patterns: /operations|supply\s*chain|logistics|inventory|fulfillment|procurement|vendor\s*manage|warehouse/i,
    signals: ["Supply chain management", "Inventory planning", "Vendor relationships", "Process optimization"],
  },
  {
    name: "Product Management",
    icon: "📦",
    patterns: /product\s*manage|roadmap|product\s*strat|product\s*launch|feature\s*priorit|user\s*research|product\s*develop/i,
    signals: ["Product roadmap", "Feature prioritization", "User research", "Product launches"],
  },
  {
    name: "Engineering & Technical",
    icon: "💻",
    patterns: /software|engineer|developer|architect|devops|backend|frontend|full.stack|infrastructure/i,
    signals: ["System design", "Code quality", "Technical architecture", "DevOps practices"],
  },
  {
    name: "Finance & Budgeting",
    icon: "💰",
    patterns: /budget|p&l|profit|financial\s*plan|forecast|revenue\s*model|cost\s*optim|financial\s*analys/i,
    signals: ["P&L ownership", "Budget management", "Financial modeling", "Cost optimization"],
  },
  {
    name: "Customer Experience",
    icon: "🎧",
    patterns: /customer\s*(?:experience|success|service)|nps|csat|retention|churn|client\s*success|cx\s*strat/i,
    signals: ["Customer satisfaction", "NPS improvement", "Retention strategies", "Voice of customer"],
  },
  {
    name: "SEO & Organic",
    icon: "🔍",
    patterns: /\bseo\b|organic\s*search|search\s*engine|keyword\s*research|backlink|domain\s*authority|serp/i,
    signals: ["SEO strategy", "Keyword research", "Technical SEO", "Content for search"],
  },
  {
    name: "PR & Communications",
    icon: "📣",
    patterns: /public\s*relation|press|media\s*relation|earned\s*media|pr\s*strat|communications|spokesperson/i,
    signals: ["PR strategy", "Media relations", "Press coverage", "Crisis communications"],
  },
];

/**
 * Build PeopleGPT-style search criteria from the parsed JD.
 * Scans the raw JD text against criteria templates and returns
 * the top 5-7 most relevant scoring dimensions with signals.
 */
function buildSearchCriteria(parsed: ParsedJD): SearchCriterion[] {
  const rawText = parsed.rawText;
  const criteria: Array<SearchCriterion & { matchCount: number }> = [];

  for (const template of CRITERIA_TEMPLATES) {
    const matches = rawText.match(new RegExp(template.patterns.source, "gi"));
    if (matches && matches.length > 0) {
      // More mentions = more important
      const weight: SearchCriterion["weight"] =
        matches.length >= 3 ? "critical" :
        matches.length >= 2 ? "important" : "nice-to-have";

      // Customize signals based on what's actually in the JD
      const customSignals = [...template.signals];

      criteria.push({
        name: template.name,
        weight,
        signals: customSignals.slice(0, 4),
        icon: template.icon,
        matchCount: matches.length,
      });
    }
  }

  // Sort by match count (most relevant first) and cap at 7
  criteria.sort((a, b) => b.matchCount - a.matchCount);

  // Ensure at least the top 2 are "critical"
  if (criteria.length >= 2) {
    criteria[0].weight = "critical";
    criteria[1].weight = "critical";
  }

  // Return without matchCount (internal field)
  return criteria.slice(0, 7).map(({ matchCount, ...rest }) => rest);
}
