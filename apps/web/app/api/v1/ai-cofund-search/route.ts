import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, searchGrants } from "@/lib/store";
import { scoreGrant } from "@/lib/matching";
import { parseNaturalQuery } from "@/lib/nlSearch";
import { tokenizeText, TfidfIndex } from "@/lib/semantic";
import { OrgProfileInput, GrantProgram } from "@/lib/types";

/** POST /api/v1/ai-cofund-search
 *  AI-powered search for grant applications WITH loan co-financing.
 *  Input: project description + business-plan params.
 *  Output: ranked grant matches (local catalog + monitored platforms),
 *  each flagged for co-financing and loan-combo eligibility.
 *
 *  Layers:
 *   1. Parse the project description with the rule-based NL parser
 *      (countries, amounts, sectors, keywords).
 *   2. Build an org profile and run the hybrid AI matcher
 *      (rule engine 60% + semantic TF-IDF 40%), requesting co-financing.
 *   3. Filter for co-financing-required + loan-combo programs.
 *   4. Additional live search across monitored platforms:
 *      EU Funding & Tenders Portal, Diia, Grants.gov (US), GetGrant (UA),
 *      FundingHub (UA), eGrants (UA), GrantMarket (UA), Час змін (UA),
 *      CORDIS (EU). `platforms` param limits which platforms are queried.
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
  platforms?: string[];
}

interface LiveResult {
  platform: string;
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

interface PlatformItem {
  title: string;
  url: string;
  summary: string;
  fundingMin: number | null;
  fundingMax: number | null;
  currency: string | null;
  coFinRequired: boolean;
  loanCombo: boolean;
}

// --- Platform registry -------------------------------------------------

const PLATFORM_DEFS: { key: string; label: string; ua: boolean }[] = [
  { key: "eu-portal", label: "EU Funding & Tenders Portal", ua: false },
  { key: "diia", label: "Diia (Ukraine)", ua: true },
  { key: "grantsgov", label: "Grants.gov (US)", ua: false },
  { key: "getgrant", label: "GetGrant (Ukraine)", ua: true },
  { key: "fundinghub", label: "FundingHub (Ukraine)", ua: true },
  { key: "egrants", label: "eGrants (Ukraine)", ua: true },
  { key: "grantmarket", label: "GrantMarket (Ukraine)", ua: true },
  { key: "chaszmin", label: "Час змін (Ukraine)", ua: true },
  { key: "cordis", label: "CORDIS (EU)", ua: false },
];

// --- Live source fetching (server-side, official portals) ----------------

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

/** Grants.gov public Search2 API — no key required. */
async function fetchGrantsGov(keywords: string[]): Promise<PlatformItem[]> {
  try {
    const kw = keywords.slice(0, 3).join(" ") || "manufacturing";
    const res = await fetch("https://api.grants.gov/v1/api/search2", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      body: JSON.stringify({ keyword: kw, oppStatuses: "forecasted|posted", rows: 20 }),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const body = await res.json();
    const hits: any[] = body?.data?.oppHits || [];
    return hits.map((h) => ({
      title: (h.title || "").trim(),
      url: `https://www.grants.gov/search-results-detail/${h.id}`,
      summary: `${h.agency ? h.agency + " — " : ""}${(h.description || "US federal grant opportunity").slice(0, 200)}`,
      fundingMin: null,
      fundingMax: null,
      currency: "USD",
      coFinRequired: /co-?finan|cost.?share|match|matching/i.test(`${h.title} ${h.description || ""}`),
      loanCombo: /loan|credit|guarantee/i.test(`${h.title} ${h.description || ""}`),
    }));
  } catch {
    return [];
  }
}

/** GetGrant (Ukraine's largest grant aggregator) — public WP REST API. */
async function fetchGetGrant(keywords: string[]): Promise<PlatformItem[]> {
  try {
    const res = await fetch("https://getgrant.ua/wp-json/getgrant/v1/grants?page=1&per_page=50&fields=card", {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const body = await res.json();
    const items: any[] = body?.data || [];
    return items.map((g) => ({
      title: (g.title || "").trim(),
      url: `https://getgrant.ua${g.internalUrl || ""}`,
      summary: (g.excerpt || "").replace(/<[^>]+>/g, "").trim().slice(0, 300),
      fundingMin: null,
      fundingMax: null,
      currency: "UAH",
      coFinRequired: /співфінансування|co-?finan|co-?fund|спів-?фін/i.test(`${g.title} ${g.excerpt || ""}`),
      loanCombo: /кредит|loan|credit|5-7-9|банк|bank/i.test(`${g.title} ${g.excerpt || ""}`),
    }));
  } catch {
    return [];
  }
}

/** FundingHub (Ukraine) — grant data embedded in the site JS bundle. */
async function fetchFundingHub(): Promise<PlatformItem[]> {
  try {
    const htmlRes = await fetch("https://fundinghub.com.ua/", {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 86400 },
    });
    if (!htmlRes.ok) return [];
    const html = await htmlRes.text();
    const jsMatch = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
    if (!jsMatch) return [];
    const jsRes = await fetch(`https://fundinghub.com.ua${jsMatch[1]}`, {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 86400 },
    });
    if (!jsRes.ok) return [];
    const js = await jsRes.text();
    // Each grant is an object: {id:"...",title:"...",description:"...",...,amount,deadline,category,tags,applicationUrl}
    const re = /\{id:"([^"]+)",title:"([^"]+)",description:"((?:[^"\\]|\\.)*)",fullDescription:`(?:[^`]|`)*?`,[\s\S]*?amount:"?([^",}]*)"?[\s\S]*?deadline:"?([^",}]*)"?[\s\S]*?category:"?([^",}]*)"?[\s\S]*?applicationUrl:"([^"]*)"/g;
    const out: PlatformItem[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(js)) !== null) {
      const [, id, title, description, amount, deadline, category, appUrl] = m;
      const text = `${title} ${description} ${category}`;
      out.push({
        title: title.trim(),
        url: appUrl ? `https://fundinghub.com.ua/en/grant/${appUrl}` : `https://fundinghub.com.ua/grant/${id}`,
        summary: description.replace(/\\n/g, " ").trim().slice(0, 300),
        fundingMin: null,
        fundingMax: null,
        currency: "UAH",
        coFinRequired: /співфінансування|co-?finan|co-?fund|спів-?фін|match/i.test(text),
        loanCombo: /кредит|loan|credit|5-7-9|банк|bank|лізинг|leasing/i.test(text),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** eGrants (Ukraine) — public Directus-backed API. */
async function fetchEgrants(): Promise<PlatformItem[]> {
  try {
    const res = await fetch("https://egrants.com.ua/api/programs", {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const body = await res.json();
    const items: any[] = body?.programs || [];
    const out: PlatformItem[] = [];
    for (const g of items) {
      const tr = (g.translations || [])[0] || {};
      const title = (tr.title || g.organizer_name_uk || "").trim();
      if (!title) continue;
      const desc = (tr.description || "").replace(/<[^>]+>/g, " ").trim();
      out.push({
        title,
        url: g.application_url || `https://egrants.com.ua/en/programs/${tr.slug || g.id}`,
        summary: `${g.organizer_name_uk || g.organizer_name_en || ""} — ${desc}`.slice(0, 300),
        fundingMin: g.min_funding ? Number(g.min_funding) : null,
        fundingMax: g.max_funding ? Number(g.max_funding) : null,
        currency: g.currency || "UAH",
        coFinRequired: tr.co_financing === true || /співфінансування|co-?finan|co-?fund/i.test(`${title} ${desc}`),
        loanCombo: /кредит|loan|credit|5-7-9|банк|bank/i.test(`${title} ${desc}`),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** GrantMarket (Ukraine) — server-rendered cards with /opp/ links. */
async function fetchGrantMarket(): Promise<PlatformItem[]> {
  try {
    const res = await fetch("https://grant.market/", {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const out: PlatformItem[] = [];
    // Pair each <h2> title with the nearest following /opp/ link
    const re = /<h2[^>]*>([^<]{10,150})<\/h2>[\s\S]{0,800}?href="(\/opp\/[^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      out.push({
        title: m[1].trim(),
        url: `https://grant.market${m[2]}`,
        summary: "GrantMarket opportunity — apply via the platform.",
        fundingMin: null,
        fundingMax: null,
        currency: "UAH",
        coFinRequired: /співфінансування|co-?finan|co-?fund/i.test(m[1]),
        loanCombo: /кредит|loan|credit|5-7-9|банк|bank/i.test(m[1]),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Час змін (Centre of Development "Chas Zmin", Ukraine) — WordPress search. */
async function fetchChasZmin(keywords: string[]): Promise<PlatformItem[]> {
  try {
    const kw = keywords.slice(0, 2).join(" ") || "grant";
    const res = await fetch(`https://chaszmin.com.ua/?s=${encodeURIComponent(kw)}`, {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const out: PlatformItem[] = [];
    const re = /<h2 class="entry-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const title = m[2].replace(/<[^>]+>/g, "").trim();
      if (!title) continue;
      out.push({
        title,
        url: m[1],
        summary: "Час змін (Centre of Development) grant program — apply via the site.",
        fundingMin: null,
        fundingMax: null,
        currency: "UAH",
        coFinRequired: /співфінансування|co-?finan|co-?fund|кредитн|credit/i.test(title),
        loanCombo: /кредит|loan|credit|5-7-9|банк|bank/i.test(title),
      });
    }
    return out.slice(0, 20);
  } catch {
    return [];
  }
}

/** CORDIS (EU) — public JSON search API. */
async function fetchCordis(keywords: string[]): Promise<PlatformItem[]> {
  try {
    const kw = keywords.slice(0, 3).join(" %20 ") || "manufacturing";
    const res = await fetch(`https://cordis.europa.eu/search?q=${kw}&format=json&p=1`, {
      headers: { "User-Agent": "GRANTWORLD/1.0 (AI grant search)" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const body = await res.json();
    const hits: any[] = body?.content?.hits || [];
    return hits.map((h) => {
      const s = h.source || {};
      const rcn = s.rcn || "";
      return {
        title: (s.title || "").trim(),
        url: rcn ? `https://cordis.europa.eu/project/id/${rcn}` : `https://cordis.europa.eu/search?q=${kw}`,
        summary: (s.body || "").replace(/<[^>]+>/g, " ").trim().slice(0, 250),
        fundingMin: null,
        fundingMax: null,
        currency: "EUR",
        coFinRequired: /co-?finan|co-?fund/i.test(`${s.title || ""} ${s.body || ""}`),
        loanCombo: /loan|credit|guarantee/i.test(`${s.title || ""} ${s.body || ""}`),
      } as PlatformItem;
    });
  } catch {
    return [];
  }
}

// --- Scoring live results against project keywords ---------------------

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

// --- Loan co-financing heuristic for live results -----------------------

function isLoanCombo(title: string, summary: string): boolean {
  const text = `${title} ${summary}`.toLowerCase();
  return /credit|loan|кредит|кредитн|5-7-9|bank|банк|співфінансування|co-financ|blended|combined/i.test(text);
}

// --- Ukrainian keyword variants (UA platforms use UA titles) ------------

const UA_KEYWORD_VARIANTS: Record<string, string[]> = {
  packaging: ["упаковка", "пакування", "упакування", "тара"],
  manufacturing: ["виробництво", "промисловість", "виробнич"],
  production: ["виробництво", "випуск"],
  equipment: ["обладнання", "обладнан"],
  credit: ["кредит", "кредитн"],
  loan: ["кредит", "позика", "кредитн"],
  grant: ["грант", "грантов"],
  cofinancing: ["співфінансування", "спів-фінансування", "співфінансов"],
  cofinanced: ["співфінансован"],
  circular: ["циркулярн", "циклічн"],
  green: ["зелений", "зелених", "екологічн"],
  innovation: ["інноваційн", "інновація"],
  technology: ["технологічн", "технологія"],
  sustainability: ["стійкий", "стійких"],
  recycling: ["перероблення", "утилення"],
  sme: ["мсп", "малого", "середнього"],
  industry: ["промислов"],
  factory: ["завод", "фабрика", "цех"],
  building: ["будівництво", "приміщення"],
  robot: ["роботизація", "робот"],
  thermoforming: ["тэрмоформінг", "термоформиування"],
};

function withUaVariants(keywords: string[]): string[] {
  const out = [...keywords];
  for (const k of keywords) {
    const v = UA_KEYWORD_VARIANTS[k.toLowerCase()];
    if (v) out.push(...v);
  }
  return [...new Set(out)];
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

  // Platform filter — only query the requested platforms
  const platformFilter = Array.isArray(body.platforms) && body.platforms.length > 0
    ? new Set(body.platforms as string[])
    : null;

  // 1. Parse the project description with the rule-based NL parser
  const parsed = parseNaturalQuery(description || `${industry} ${country} grant loan co-financing`);
  const baseKeywords = [
    ...new Set([
      ...parsed.keywords,
      ...tokenizeText(description || `${industry} ${country}`),
      ...tokenizeText(industry),
    ]),
  ].slice(0, 12);
  // UA platforms use Ukrainian titles — expand with UA variants for matching
  const keywords = withUaVariants(baseKeywords);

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

  // 5. Additional live search across all monitored platforms
  const want = (key: string) => !platformFilter || platformFilter.has(key);

  const liveResults: LiveResult[] = [];

  // --- EU Funding & Tenders Portal ---
  if (want("eu-portal")) {
    for (const t of await fetchEuPortalTopics()) {
      const { score, matchedKeywords } = scoreLiveResult(t.title, "", keywords);
      if (score >= 30) {
        liveResults.push({
          platform: "eu-portal",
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
  }

  // --- Diia ---
  if (want("diia")) {
    for (const d of await fetchDiiaGrants()) {
      const { score, matchedKeywords } = scoreLiveResult(d.title, "Ukrainian state grant program via Diia.", keywords);
      if (score >= 12 || /grant|грант|підтрим|grant/i.test(d.title)) {
        liveResults.push({
          platform: "diia",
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
  }

  // --- Grants.gov ---
  if (want("grantsgov")) {
    for (const g of await fetchGrantsGov(keywords)) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "grantsgov",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- GetGrant ---
  if (want("getgrant")) {
    for (const g of await fetchGetGrant(keywords)) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "getgrant",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- FundingHub ---
  if (want("fundinghub")) {
    for (const g of await fetchFundingHub()) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "fundinghub",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- eGrants ---
  if (want("egrants")) {
    for (const g of await fetchEgrants()) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "egrants",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- GrantMarket ---
  if (want("grantmarket")) {
    for (const g of await fetchGrantMarket()) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "grantmarket",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- Час змін ---
  if (want("chaszmin")) {
    for (const g of await fetchChasZmin(keywords)) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "chaszmin",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
    }
  }

  // --- CORDIS ---
  if (want("cordis")) {
    for (const g of await fetchCordis(keywords)) {
      const { score, matchedKeywords } = scoreLiveResult(g.title, g.summary, keywords);
      if (score >= 25) {
        liveResults.push({
          platform: "cordis",
          title: g.title,
          url: g.url,
          summary: g.summary,
          fundingMin: g.fundingMin,
          fundingMax: g.fundingMax,
          currency: g.currency,
          coFinRequired: g.coFinRequired,
          loanCombo: g.loanCombo || isLoanCombo(g.title, g.summary),
          score,
          matchedKeywords,
        });
      }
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
      source: r.platform,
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

  // Per-platform counts for the UI filter
  const platformCounts: Record<string, number> = {};
  for (const p of PLATFORM_DEFS) platformCounts[p.key] = 0;
  for (const r of liveResults) platformCounts[r.platform] = (platformCounts[r.platform] || 0) + 1;

  return NextResponse.json({
    total: merged.length,
    parsedQuery: parsed,
    keywords,
    projectSummary: description,
    items: merged.slice(0, limit),
    platforms: PLATFORM_DEFS,
    platformCounts,
    sources: {
      localCatalog: localMatches.length,
      euPortal: platformCounts["eu-portal"],
      diia: platformCounts["diia"],
      grantsgov: platformCounts["grantsgov"],
      getgrant: platformCounts["getgrant"],
      fundinghub: platformCounts["fundinghub"],
      egrants: platformCounts["egrants"],
      grantmarket: platformCounts["grantmarket"],
      chaszmin: platformCounts["chaszmin"],
      cordis: platformCounts["cordis"],
    },
    notes: [
      "AI search combines the local grant catalog (hybrid rule + semantic matching) with live fetches from monitored platforms: EU Funding & Tenders Portal, Diia, Grants.gov, GetGrant, FundingHub, eGrants, GrantMarket, Час змін, CORDIS.",
      "Results are filtered for co-financing and loan-combo eligibility — grant + loan blended finance.",
      "Local catalog results include full match criteria; live platform results include direct links to each platform.",
    ],
  });
}

/** GET /api/v1/ai-cofund-search?q=...&industry=...&country=...&platforms=eu-portal,diia — simple keyword variant */
export async function GET(req: NextRequest) {
  await dbReady;
  const p = req.nextUrl.searchParams;
  const description = p.get("q") || "";
  const industry = p.get("industry") || "manufacturing";
  const country = (p.get("country") || "UA").toUpperCase();
  const platformsParam = p.get("platforms") || "";
  const platformFilter = platformsParam.trim()
    ? new Set(platformsParam.split(",").map((s) => s.trim()).filter(Boolean))
    : null;

  const parsed = parseNaturalQuery(description || `${industry} ${country} grant loan co-financing`);
  const keywords = [...new Set([...parsed.keywords, ...tokenizeText(description || `${industry} ${country}`)])].slice(0, 12);

  // Direct catalog search with co-financing filter
  const res = searchGrants({
    q: keywords.join(" ") || description || undefined,
    country,
    coFinRequired: true,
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
    platforms: PLATFORM_DEFS,
    notes: ["AI keyword search with co-financing filter over the local catalog. Pass ?platforms=eu-portal,diia to list platform keys for the POST variant."],
  });
}
