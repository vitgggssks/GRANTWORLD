import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, searchGrants } from "@/lib/store";
import { scoreGrant } from "@/lib/matching";
import { parseNaturalQuery } from "@/lib/nlSearch";
import { tokenizeText, TfidfIndex } from "@/lib/semantic";
import { OrgProfileInput, GrantProgram } from "@/lib/types";

/** POST /api/v1/ai-cofund-search
 *  AI-powered search for grant applications WITH loan co-financing.
 *  Input: project description + business-plan params.
 *  Output: ranked grant matches (local catalog + live official sources),
 *  each flagged for co-financing and loan-combo eligibility.
 *
 *  Layers:
 *   1. Parse the project description with the rule-based NL parser
 *      (countries, amounts, sectors, keywords).
 *   2. Build an org profile and run the hybrid AI matcher
 *      (rule engine 60% + semantic TF-IDF 40%), requesting co-financing.
 *   3. Filter for co-financing-required + loan-combo programs.
 *   4. Additional live search: fetch official sources (EU Funding &
 *      Tenders Portal topic list, Diia) and match by keywords.
 *   5. Merge, dedupe, rank, and return with co-financing/loan details.
 */

interface ReqBody {
  description?: string;
  industry?: string;
  country?: string;
  capex?: string;
  opex?: string;
  ownContrib?: string;
  coFinancingAvailable?: boolean;
  limit?: number;
}

interface LiveResult {
  source: "eu-portal" | "diia" | "local-live";
  title: string;
  url: string;
  summary: string;
  fundingMin: number | null;
  fundingMax: number | null;
  currency: string | null;
  coFinRequired: boolean;
  loanCombo: boolean;
  score: number;
  matchedKeywords: string[];
}

// --- Live source fetching (server-side, official portals) ---

async function fetchEuPortalTopics(): Promise<{ id: string; title: string; url: string }[]> {
  try {
    const res = await fetch(
      "https://ec.europa.eu/info/funding-tenders/opportunities/data/topic-list.html?status=31094501,31094502,31094503&order=DESC&pageNumber=1&pageSize=100",
      { headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" }, next: { revalidate: 3600 } }
    );
    if (!res.ok) return [];
    const html = await res.text();
    // Parse <a href="...topic-details/SLUG">TITLE</a>
    const re = /<a\s+href="([^"]*topic-details\/[^"]+)">([^<]+)<\/a>/gi;
    const out: { id: string; title: string; url: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const url = m[1].startsWith("http") ? m[1] : `https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/${m[1]}`;
      out.push({ id: m[1].split("/").pop() || m[1], title: m[2].trim(), url });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDiiaGrants(): Promise<{ id: string; title: string; url: string }[]> {
  try {
    // Diia business grants page (static-ish HTML)
    const res = await fetch(
      "https://diia.gov.ua/business/services/grant-na-pererobne-pidpriyemstvo",
      { headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" }, next: { revalidate: 3600 } }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const re = /<a\s+href="([^"]*grant[^"]*)"[^>]*>([^<]{5,120})<\/a>/gi;
    const out: { id: string; title: string; url: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const url = m[1].startsWith("http") ? m[1] : `https://diia.gov.ua${m[1]}`;
      out.push({ id: m[1], title: m[2].trim(), url });
    }
    return out.slice(0, 20);
  } catch {
    return [];
  }
}

// --- Scoring live results against project keywords ---

// Generic terms that shouldn't trigger a match (too common / off-topic)
const LIVE_FILTER_NOISE = /tv|television|online|media|cinema|film|music|art|sport|festival|award|prize|fellowship|scholarship/i;

// Terms indicating a grant program is relevant to co-financed manufacturing
const LIVE_RELEVANCE = /manufactur|packag|circular|bio-?based|recycl|green|industri|equipment|production|co-?finan|co-?fund|loan|credit|кредит|співфінансування|sme|small|medium|enterprise|innov|technolog|clean|sustain/i;

function scoreLiveResult(
  title: string,
  summary: string,
  keywords: string[]
): { score: number; matchedKeywords: string[] } {
  const text = `${title} ${summary}`.toLowerCase();
  // Skip obviously off-topic topics
  if (LIVE_FILTER_NOISE.test(title)) return { score: 0, matchedKeywords: [] };
  // Require relevance to co-financed manufacturing/packaging
  if (!LIVE_RELEVANCE.test(title)) return { score: 0, matchedKeywords: [] };
  const matched = keywords.filter((k) => text.includes(k.toLowerCase()));
  // Base score: 18 per matched keyword + relevance bonus
  const score = Math.min(100, matched.length * 18 + (matched.length > 0 ? 15 : 0));
  return { score, matchedKeywords: matched };
}

// --- Loan co-financing heuristic for live results ---

function isLoanCombo(title: string, summary: string): boolean {
  const text = `${title} ${summary}`.toLowerCase();
  return /credit|loan|кредит|кредитн|5-7-9|bank|банк|співфінансування|co-financ|blended|combined/i.test(text);
}

export async function POST(req: NextRequest) {
  await dbReady;
  let body: ReqBody = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const description = (body.description || "").trim();
  const industry = (body.industry || "manufacturing").trim();
  const country = (body.country || "UA").toUpperCase();
  const capexNum = parseFloat(body.capex || "0") || 0;
  const opexNum = parseFloat(body.opex || "0") || 0;
  const ownContrib = parseFloat(body.ownContrib || "0") || 0;
  const coFinancingAvailable = body.coFinancingAvailable !== false;
  const limit = Math.min(50, Math.max(5, body.limit || 15));

  // 1. Parse the project description with the rule-based NL parser
  const parsed = parseNaturalQuery(description || `${industry} ${country} grant loan co-financing`);
  const keywords = [
    ...new Set([
      ...parsed.keywords,
      ...tokenizeText(description || `${industry} ${country}`),
      ...tokenizeText(industry),
    ]),
  ].slice(0, 12);

  // 2. Build org profile for the hybrid AI matcher
  const profile: OrgProfileInput = {
    countryCode: country,
    legalForm: "SME",
    industries: [industry, "Manufacturing", "Packaging", "Circular economy"],
    naceCodes: [],
    employees: null,
    ageMonths: 12,
    annualTurnover: null,
    targetGroups: ["SMEs", "Manufacturing enterprises"],
    fundingMin: Math.max(0, capexNum + opexNum - ownContrib),
    fundingMax: capexNum + opexNum,
    currency: "UAH",
    coFinancingAvailable,
    countriesOfActivity: [country],
    projectSummary: description || `${industry} project with co-financing via grant + loan`,
  };

  // 3. Run hybrid AI matching over the local catalog — search directly for
  //    co-financing-required programs (loan-combo compatibility is checked
  //    separately in the localMatches filter below, since a grant with
  //    co-financing can still be combined with a loan).
  const catalogRes = searchGrants({
    coFinRequired: true,
    country,
    limit: 80,
    all: true,
  });

  // Build semantic index over the filtered catalog for the hybrid score
  const semanticIndex = new TfidfIndex(catalogRes.items.map((gr) => ({
    id: gr.id,
    text: [gr.title, gr.summary, gr.industries.join(" "), gr.target_groups.join(" "), gr.categories.join(" ")].join(" "),
  })));
  const queryText = [profile.projectSummary, profile.legalForm, profile.industries.join(" "), profile.targetGroups.join(" ")].join(" ");
  const rawSem = semanticIndex.search(queryText);
  const maxSim = rawSem.length > 0 ? rawSem[0].score : 0;

  const scored = catalogRes.items.map((gr) => {
    const sim = maxSim > 0 ? (rawSem.find((x) => x.id === gr.id)?.score ?? 0) / maxSim : 0;
    return scoreGrant(gr, profile, sim);
  });
  scored.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);

  // 4. Filter for co-financing + loan-combo programs (the core ask)
  const localMatches = scored
    .filter((r) => {
      const g = r.grant;
      const cofin = g.co_financing_required === true || /co-?finan|співфінансування|co-financ/i.test(g.summary);
      const combo = g.funding_format === "mixed" || /combined|blended|grant.*loan|loan.*grant|credit|кредит/i.test(g.summary);
      return cofin || combo;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  // 5. Additional live search: official sources
  const [euTopics, diiaGrants] = await Promise.all([fetchEuPortalTopics(), fetchDiiaGrants()]);

  const liveResults: LiveResult[] = [];

  for (const t of euTopics) {
    const { score, matchedKeywords } = scoreLiveResult(t.title, "", keywords);
    if (score >= 30) {
      liveResults.push({
        source: "eu-portal",
        title: t.title,
        url: t.url,
        summary: "Official EU Funding & Tenders Portal topic — apply via the portal.",
        fundingMin: null,
        fundingMax: null,
        currency: "EUR",
        coFinRequired: /co-?finan|co-?fund/i.test(t.title),
        loanCombo: isLoanCombo(t.title, ""),
        score,
        matchedKeywords,
      });
    }
  }

  for (const d of diiaGrants) {
    const { score, matchedKeywords } = scoreLiveResult(d.title, "Ukrainian state grant program via Diia.", keywords);
    if (score >= 12 || /grant|грант|підтрим|grant/i.test(d.title)) {
      liveResults.push({
        source: "diia",
        title: d.title,
        url: d.url,
        summary: "Ukrainian government grant program — apply via Diia portal.",
        fundingMin: null,
        fundingMax: null,
        currency: "UAH",
        coFinRequired: true,
        loanCombo: true,
        score,
        matchedKeywords,
      });
    }
  }

  // Sort live results by score
  liveResults.sort((a, b) => b.score - a.score);

  // 6. Merge local + live, dedupe by title similarity
  const seenTitles = new Set<string>();
  const merged: {
    source: string;
    grant?: GrantProgram;
    title: string;
    url: string;
    summary: string;
    fundingMin: number | null;
    fundingMax: number | null;
    currency: string | null;
    coFinRequired: boolean;
    loanCombo: boolean;
    score: number;
    matchedKeywords: string[];
  }[] = [];

  for (const r of localMatches) {
    const g = r.grant;
    const key = g.title.toLowerCase().slice(0, 50);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    merged.push({
      source: "local-catalog",
      grant: g,
      title: g.title,
      url: g.application_url || g.source_url,
      summary: g.summary,
      fundingMin: g.funding_min,
      fundingMax: g.funding_max,
      currency: g.currency,
      coFinRequired: g.co_financing_required === true,
      loanCombo: g.funding_format === "mixed" || /combined|blended|grant.*loan|loan.*grant/i.test(g.summary),
      score: r.score,
      matchedKeywords: [],
    });
  }

  for (const r of liveResults) {
    const key = r.title.toLowerCase().slice(0, 50);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    merged.push({
      source: r.source,
      title: r.title,
      url: r.url,
      summary: r.summary,
      fundingMin: r.fundingMin,
      fundingMax: r.fundingMax,
      currency: r.currency,
      coFinRequired: r.coFinRequired,
      loanCombo: r.loanCombo,
      score: r.score,
      matchedKeywords: r.matchedKeywords,
    });
  }

  // Final sort: score descending
  merged.sort((a, b) => b.score - a.score);

  return NextResponse.json({
    total: merged.length,
    parsedQuery: parsed,
    keywords,
    projectSummary: description,
    items: merged.slice(0, limit),
    sources: {
      localCatalog: localMatches.length,
      euPortal: euTopics.length,
      diia: diiaGrants.length,
    },
    notes: [
      "AI search combines the local grant catalog (hybrid rule + semantic matching) with live fetches from official sources (EU Funding & Tenders Portal, Diia).",
      "Results are filtered for co-financing and loan-combo eligibility — grant + loan blended finance.",
      "Local catalog results include full match criteria; live source results include portal links for direct application.",
    ],
  });
}

/** GET /api/v1/ai-cofund-search?q=...&industry=...&country=... — simple keyword variant */
export async function GET(req: NextRequest) {
  await dbReady;
  const p = req.nextUrl.searchParams;
  const description = p.get("q") || "";
  const industry = p.get("industry") || "manufacturing";
  const country = (p.get("country") || "UA").toUpperCase();

  const parsed = parseNaturalQuery(description || `${industry} ${country} grant loan co-financing`);
  const keywords = [...new Set([...parsed.keywords, ...tokenizeText(description || `${industry} ${country}`)])].slice(0, 12);

  // Direct catalog search with co-financing + loan-combo filters
  const res = searchGrants({
    q: keywords.join(" ") || description || undefined,
    country,
    coFinRequired: true,
    comboAllowed: true,
    limit: 20,
  });

  const items = res.items.map((g) => ({
    source: "local-catalog",
    title: g.title,
    url: g.application_url || g.source_url,
    summary: g.summary,
    fundingMin: g.funding_min,
    fundingMax: g.funding_max,
    currency: g.currency,
    coFinRequired: g.co_financing_required === true,
    loanCombo: g.funding_format === "mixed" || /combined|blended|grant.*loan|loan.*grant/i.test(g.summary),
    score: 0,
    matchedKeywords: keywords,
  }));

  return NextResponse.json({
    total: items.length,
    parsedQuery: parsed,
    keywords,
    items,
    notes: ["AI keyword search with co-financing + loan-combo filters over the local catalog."],
  });
}
