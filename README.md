# Talent Expert v2

Automated LinkedIn candidate sourcing tool. Paste a job description, select target regions, and get scored + ranked candidates from LinkedIn via Apify.

## Features

- **JD Parsing** - Extracts role title, skills, languages, seniority, and industries from any job description
- **Smart Query Builder** - Generates 3 LinkedIn search variations (primary, skills-focused, broad) to maximize coverage
- **7-Dimension Scoring** - Scores candidates on skills, industry, tools, seniority, culture fit, stability, and margin
- **Region Targeting** - Pre-built region groups (US metros, Outsource hubs, LATAM, APAC, etc.) plus custom regions
- **Exclude Companies** - Filter out candidates from specific companies
- **Saved Searches** - Resume previous searches without re-running

## Prerequisites

- Node.js 18+
- An [Apify](https://apify.com) account with API token
- The **harvestapi/linkedin-profile-search** actor on Apify (pay-per-result, no LinkedIn cookies needed)

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Create your env file
cp .env.example .env.local

# 3. Add your Apify token to .env.local
# APIFY_API_TOKEN=apify_api_your_token_here

# 4. Run the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) - it redirects to the Talent Expert v2 page.

## Deploy to Vercel

```bash
# One-click deploy
npx vercel

# Set the env var
npx vercel env add APIFY_API_TOKEN production
# paste your token

# Deploy to production
npx vercel --prod
```

## How It Works

1. **Enter client name + paste JD** into the search form
2. **Select regions** (or add custom ones)
3. **Click "Find Candidates"** - the app:
   - Parses the JD (extracts title, skills, languages, industries)
   - Builds 3 search query variations
   - Kicks off Apify LinkedIn searches (1-3 min each)
   - Polls for results, scores, deduplicates, and ranks candidates
4. **Review results** - candidates show with score, fit breakdown, experience, contact info

## Project Structure

```
src/
  app/
    (workspace)/
      talent-expert-v2/
        page.tsx          # Main UI - search form + results
      layout.tsx          # Sidebar + topbar wrapper
    api/
      talent-expert-v2/
        search/route.ts   # POST - parses JD, starts Apify runs
        status/route.ts   # POST - polls runs, scores candidates
    layout.tsx            # Root layout (fonts, metadata)
    globals.css           # Tailwind theme + brand colors
  lib/
    jd-parser.ts          # JD parsing engine (titles, skills, languages)
    query-builder.ts      # LinkedIn query generator (3 variations)
    apify-client.ts       # Apify API integration
    types.ts              # Shared TypeScript types
  components/
    layout/
      Sidebar.tsx         # Navigation sidebar
      Topbar.tsx          # Top header bar
```

## Customization

- **Brand colors**: Edit `src/app/globals.css` (CSS theme variables)
- **Scoring weights**: Edit the `scoreCandidate()` function in `src/app/api/talent-expert-v2/status/route.ts`
- **Region presets**: Edit `REGION_GEO_IDS` and `REGION_GROUPS` in `src/lib/query-builder.ts`
- **Role synonyms**: Edit `ROLE_SYNONYMS` in `src/lib/query-builder.ts`
- **Sidebar branding**: Edit `src/components/layout/Sidebar.tsx`

## Tech Stack

- **Next.js 16** (App Router, server actions)
- **Tailwind CSS v4**
- **Lucide React** icons
- **Apify** (harvestapi/linkedin-profile-search actor)
- **TypeScript**
