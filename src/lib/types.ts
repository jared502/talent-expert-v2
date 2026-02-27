export interface HubSpotDeal {
  id: string;
  properties: {
    dealname: string;
    job_description: string;
    job_title: string;
    job_category: string;
    client: string;
    company: string;
    dealstage: string;
    pipeline: string;
    createdate: string;
    hs_lastmodifieddate: string;
    hubspot_owner_id: string;
    dealtype: string;
  };
}

export interface ParsedJD {
  normalizedTitle: string;
  seniorityLevel: string;
  coreSkills: string[];
  requiredExperience: string;
  industryVertical: string;
  companyContext: string;
  locationPreference: string;
  timezone: string;
  keyQualifications: string[];
  booleanSearchString: string;
  titleVariations: string[];
}

export interface CompetitorResult {
  directCompetitors: string[];
  adjacentCompanies: string[];
  enterpriseCompanies: string[];
  agencies: string[];
}

export interface LinkedInSearch {
  label: string;
  description: string;
  url: string;
  type: "exact" | "broad" | "title_variations" | "open";
}

export interface JobAnalysis {
  parsedJD: ParsedJD;
  competitors: CompetitorResult;
  searches: LinkedInSearch[];
}

export const DEAL_STAGES: Record<string, string> = {
  "1056534188": "Sourcing",
  "1056534190": "Client Endorsement",
  "1082330281": "Endorsement Feedback",
  "1121199395": "Client Assessment",
  "1056534191": "Client Interview",
  "1082330282": "Interview Feedback",
  "1056534192": "Offer",
  "1056534193": "Hired",
  "1056567302": "On-Hold",
  "1056567303": "Cancelled",
  "1056567304": "Contract Terminated",
};

export const PIPELINE_ID = "724578112";
export const SOURCING_STAGE_ID = "1056534188";
