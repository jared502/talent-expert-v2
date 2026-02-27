import { NextResponse } from "next/server";
import { parseJobDescription } from "@/lib/jd-parser";
import { buildQueryVariations } from "@/lib/query-builder";
import {
  triggerApifyV2Search,
  type ApifyRunResult,
} from "@/lib/apify-client";

// Search metadata is returned to the frontend and passed back with status polls.
// No server-side in-memory state needed — works correctly on serverless.

/**
 * POST /api/talent-expert-v2/search
 *
 * Accepts { client, roleTitle, jd, regions } and:
 * 1. Parses the JD
 * 2. Generates query variations
 * 3. Triggers parallel Apify searches
 * 4. Returns searchId for polling
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { client, roleTitle, jd, regions } = body;

    if (!jd || !client) {
      return NextResponse.json(
        { error: "client and jd are required" },
        { status: 400 }
      );
    }

    const searchId = `v2-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // 1. Parse the JD
    const parsedJD = parseJobDescription(jd, client);
    // Override role title if user provided one explicitly
    if (roleTitle) {
      parsedJD.roleTitle = roleTitle;
    }

    // 2. Generate query variations
    const variations = buildQueryVariations(parsedJD, client, regions || ["United States"]);

    // 3. Trigger Apify searches for each variation (parallel)
    const runPromises = variations.slice(0, 3).map(async (v) => {
      try {
        const result = await triggerApifyV2Search({
          searchQuery: v.query,
          maxItems: 25,
          profileScraperMode: "Full + email search",
          locations: regions || ["United States"],
          // Don't send currentJobTitles — it's a strict LinkedIn facet filter
          // that requires exact match on the person's current title. Too restrictive.
          // Our scoring engine handles title relevance instead.
          searchId,
          role: parsedJD.roleTitle,
          client,
        });
        return { ...result, query: v.query };
      } catch (err) {
        console.error(`[v2-search] Failed to trigger variation: ${v.query}`, err);
        return null;
      }
    });

    const results = await Promise.all(runPromises);
    const successfulRuns = results.filter(Boolean) as Array<ApifyRunResult & { query: string }>;

    if (successfulRuns.length === 0) {
      return NextResponse.json(
        { error: "All Apify search runs failed to start" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      searchId,
      role: parsedJD.roleTitle,
      client,
      parsedJD: {
        roleTitle: parsedJD.roleTitle,
        seniorityLevel: parsedJD.seniorityLevel,
        industry: parsedJD.industry,
        mustHaveSkills: parsedJD.mustHaveSkills,
        niceToHaveSkills: parsedJD.niceToHaveSkills,
        technicalSkills: parsedJD.technicalSkills,
        tools: parsedJD.tools,
        languages: parsedJD.languages,
        yearsOfExperience: parsedJD.yearsOfExperience,
        location: parsedJD.location,
        remotePolicy: parsedJD.remotePolicy,
        searchFilters: parsedJD.searchFilters,
        searchCriteria: parsedJD.searchCriteria,
      },
      queryVariations: variations.map((v) => ({
        query: v.query,
        reasoning: v.reasoning,
        estimatedVolume: v.estimatedVolume,
      })),
      runs: successfulRuns.map((r) => ({
        runId: r.runId,
        query: r.query,
        status: r.status,
      })),
      totalRuns: successfulRuns.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[v2-search] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
