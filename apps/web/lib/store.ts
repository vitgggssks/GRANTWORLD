/* ============================================================
   GRANTWORLD — data store.

   DEMO MODE: an in-process store seeded with the demo dataset.
   It implements the exact same interface as the Postgres
   repository in apps/api (Prisma), so the product can be
   switched to the real database by setting DATABASE_URL and
   pointing the frontend to the NestJS API (see README).
   Serverless note: in-memory state is per-instance; on Vercel
   it resets on cold starts — use the NestJS API + Postgres for
   persistence (docker-compose.yml included at repo root).
   ============================================================ */
import {
  AgentConfig, ApiKey, Application, ApplicationEvent, ApplicationStatus, AuditEntry, ContactMessage,
  Country, GrantCategory, GrantProgram, GrantVersion, MatchResult, Organization, Payment, Plan,
  SavedGrant, SourceConfig, Subscription, Tenant, User
} from "./types";
import { readFileSync } from "fs";
import { join } from "path";
// Load the ingested baseline from a JSON file at runtime (not bundled inline),
// so large catalogs don't blow up the build/bundle.
let _ingestedBaseline: GrantProgram[] | null = null;
function ingestedBaseline(): GrantProgram[] {
  if (_ingestedBaseline) return _ingestedBaseline;
  _ingestedBaseline = JSON.parse(
    readFileSync(join(process.cwd(), "lib/seed/ingested.json"), "utf8")
  ) as GrantProgram[];
  return _ingestedBaseline;
}
import {
  agents, apiKeysSeed, categories, countries, orgsSeed, paymentsSeed, plans, sources,
  subscriptionsSeed, tenants, usersSeed
} from "./seed/base";
import { hashPassword, newId, nowIso, sha256, slugify, todayIso } from "./util";
import { hasPg, pgSave, pgDelete, pgLoadAll } from "./pg";
import {
  ProjectPassport, CapitalStack, FinancingScenario, LoanProgram, LoanProgramRule,
  BankProduct, ApplicationDocument, ApplicationVersion, ApplicationTrackerEntry,
  ExternalAIExport, ExternalAIImport, ExchangeRate,
} from "./blended";
import { loanProgramsSeed, loanRulesSeed, bankProductsSeed, exchangeRatesSeed } from "./seed/blended";
import { cofundGrantsSeed } from "./seed/cofundGrants";

export interface DB {
  grants: GrantProgram[];
  countries: Country[];
  categories: GrantCategory[];
  users: User[];
  orgs: Organization[];
  saved: SavedGrant[];
  applications: Application[];
  sources: SourceConfig[];
  plans: Plan[];
  subscriptions: Subscription[];
  payments: Payment[];
  apiKeys: ApiKey[];
  audit: AuditEntry[];
  tenants: Tenant[];
  agents: AgentConfig[];
  messages: ContactMessage[];
  views: Record<string, number>;
  clicks: Record<string, number>;
  versions: GrantVersion[];
  // BLENDED FINANCE ORCHESTRATION
  projects: ProjectPassport[];
  capitalStacks: CapitalStack[];
  scenarios: FinancingScenario[];
  loanPrograms: LoanProgram[];
  loanRules: LoanProgramRule[];
  bankProducts: BankProduct[];
  appDocuments: ApplicationDocument[];
  appVersions: ApplicationVersion[];
  trackerEntries: ApplicationTrackerEntry[];
  aiExports: ExternalAIExport[];
  aiImports: ExternalAIImport[];
  exchangeRates: ExchangeRate[];
}

function createDb(): DB {
  // Merge curated co-financed programs into the ingested baseline (dedupe by id).
  const baseline = ingestedBaseline();
  const cofundIds = new Set(cofundGrantsSeed.map((g) => g.id));
  const grants = [...baseline, ...cofundGrantsSeed.filter((g) => !cofundIds.has(g.id) || !baseline.some((b) => b.id === g.id))];
  return {
    grants,
    countries,
    categories,
    users: usersSeed.map((u) => ({
      id: u.id, email: u.email, name: u.name, role: u.role,
      passwordHash: hashPassword(u.password), createdAt: u.createdAt,
      emailVerified: true, mfaEnabled: false
    })),
    orgs: [...orgsSeed],
    saved: [],
    applications: [],
    sources: sources.map((s) => ({ ...s })),
    plans,
    subscriptions: subscriptionsSeed.map((s) => ({ ...s })),
    payments: paymentsSeed.map((p) => ({ ...p })),
    apiKeys: apiKeysSeed.map((k) => ({ ...k, keyHash: sha256(k.plain), secretOnce: k.plain })),
    audit: [],
    tenants: tenants.map((t) => ({ ...t })),
    agents: agents.map((a) => ({ ...a })),
    messages: [],
    views: {},
    clicks: {},
    versions: [],
    projects: [],
    capitalStacks: [],
    scenarios: [],
    loanPrograms: loanProgramsSeed.map((p) => ({ ...p })),
    loanRules: loanRulesSeed.map((r) => ({ ...r })),
    bankProducts: bankProductsSeed.map((b) => ({ ...b })),
    appDocuments: [],
    appVersions: [],
    trackerEntries: [],
    aiExports: [],
    aiImports: [],
    exchangeRates: exchangeRatesSeed.map((e) => ({ ...e })),
  };
}

const g = globalThis as unknown as { __GW_DB?: DB };
export const db: DB = g.__GW_DB ?? (g.__GW_DB = createDb());

/* ============================================================
   Postgres write-through persistence (active when DATABASE_URL
   is set). Mutations below call save()/del(); on cold start
   dbReady() hydrates all collections from Postgres. Reference
   dictionaries (countries, categories, plans) stay code-seeded.
   ============================================================ */

export function save(col: string, obj: { id?: string } | null | undefined): void {
  if (obj && obj.id) void pgSave(col, obj.id, obj).catch((e) => console.error("[gw:pg] save", col, e));
}
function del(col: string, id: string): void {
  void pgDelete(col, id).catch((e) => console.error("[gw:pg] delete", col, e));
}
let kvTimer: ReturnType<typeof setTimeout> | null = null;
function saveCounters(): void {
  if (!hasPg() || kvTimer) return;
  kvTimer = setTimeout(() => {
    kvTimer = null;
    void pgSave("kv", "counters", { id: "counters", views: db.views, clicks: db.clicks }).catch(() => {});
  }, 500);
}

const PERSISTED_COLS = ["grants", "users", "orgs", "saved", "applications", "subscriptions", "payments", "apiKeys", "audit", "tenants", "messages", "versions", "sources", "projects", "capitalStacks", "scenarios", "loanPrograms", "loanRules", "bankProducts", "appDocuments", "appVersions", "trackerEntries", "aiExports", "aiImports", "exchangeRates"] as const;

export const dbReady: Promise<void> = (async () => {
  if (!hasPg()) return;
  try {
    const rows = await pgLoadAll();
    const byCol = new Map<string, unknown[]>();
    for (const r of rows) {
      const arr = byCol.get(r.col) || [];
      arr.push(r.data);
      byCol.set(r.col, arr);
    }
    for (const col of PERSISTED_COLS) {
      const incoming = byCol.get(col) as Array<{ id: string }> | undefined;
      const target = db[col as keyof DB] as unknown as Array<{ id: string }>;
      if (incoming && incoming.length > 0) {
        target.length = 0;
        for (const item of incoming) target.push(item);
      } else {
        // Fresh (empty) database — seed the in-memory baseline into PG so
        // data persists across cold starts. Skipping this left a brand-new
        // Neon project with an empty gw_docs.
        for (const item of target) await pgSave(col, item.id, item);
      }
    }
    // Merge curated co-financed grant programs into the hydrated grant list
    // (they are seeded in code, not in the ingested baseline). Persist any
    // that are missing so they survive cold starts.
    {
      const grants = db.grants as Array<{ id: string }>;
      const existing = new Set(grants.map((g) => g.id));
      const merged: GrantProgram[] = [];
      for (const g of cofundGrantsSeed) {
        if (!existing.has(g.id)) {
          grants.push(g);
          merged.push(g);
        }
      }
      for (const g of merged) await pgSave("grants", g.id, g);
      if (merged.length > 0) console.log(`[gw:pg] merged ${merged.length} co-financed grant programs`);
    }
    // Data-integrity guard: coerce legacy/edge-case rows (e.g. string
    // list fields from early crawls) into the documented shapes.
    const ARRAY_FIELDS: Array<keyof GrantProgram> = ["countries", "industries", "legal_entities", "target_groups", "categories", "nace_codes", "kved_codes", "regions_states", "municipalities", "eligible_applicant_locations"];
    for (const gr of db.grants) {
      for (const f of ARRAY_FIELDS) {
        const v = gr[f] as unknown;
        if (!Array.isArray(v)) {
          (gr as unknown as Record<string, unknown>)[f as string] = v ? String(v).split(/[,;]\s*/) : [];
        }
      }
    }
    const counters = byCol.get("kv")?.find((x) => (x as { id: string }).id === "counters") as { views?: Record<string, number>; clicks?: Record<string, number> } | undefined;
    if (counters?.views) Object.assign(db.views, counters.views);
    if (counters?.clicks) Object.assign(db.clicks, counters.clicks);

    /* Idempotent admin provisioning: every database ends up with exactly
       one bootstrap admin (password from ADMIN_PASSWORD), regardless of
       whether users existed before this code shipped. */
    if (!db.users.some((u) => u.email === "admin@grantworld.io" && u.role === "admin")) {
      const adminPw = process.env.ADMIN_PASSWORD || "admin123";
      const admin = createUser("admin@grantworld.io", "Platform Admin", adminPw, "admin");
      admin.emailVerified = true;
      save("users", admin);
      console.log("[gw:pg] ensured bootstrap admin@grantworld.io (ADMIN_PASSWORD)");
    }
    const isLocalDev = (process.env.DATABASE_URL || "").startsWith("pglite:");
    if (isLocalDev && !db.users.some((u) => u.email === "demo@grantworld.io")) {
      for (const u of usersSeed.filter((x) => x.email !== "admin@grantworld.io")) {
        const du = createUser(u.email, u.name, u.password, u.role);
        du.emailVerified = true;
        save("users", du);
      }
      console.log("[gw:pg] seeded local dev demo accounts");
    }
    console.log(`[gw:pg] hydrated: ${rows.length} rows`);
  } catch (e) {
    console.error("[gw:pg] hydration failed — continuing in-memory:", e instanceof Error ? e.message : e);
  }
})();

/* ================= grants: search & access ================= */

export interface SearchOpts {
  q?: string;
  country?: string;          // ISO code, "*" or "EU"
  type?: GrantProgram["grant_type"];
  category?: string;
  targetGroup?: string;
  minAmount?: number;
  maxAmount?: number;
  rolling?: boolean;
  openOnly?: boolean;        // deadline in future or rolling
  all?: boolean;             // bypass active-applyable filter: show full published index
  deadlineBefore?: string;
  sort?: "relevance" | "deadline" | "newest" | "amount_desc";
  page?: number;
  limit?: number;
  // BLENDED FINANCE FILTERS
  capexEligible?: boolean;
  opexEligible?: boolean;
  coFinRequired?: boolean;
  comboAllowed?: boolean;
  ukraineEligible?: boolean;
  smeEligible?: boolean;
  veteranEligible?: boolean;
  womenEntrepreneur?: boolean;
}

function tokens(s: string): string[] {
  return s.toLowerCase().split(/[^a-zа-яіїєґ0-9]+/i).filter((t) => t.length > 2);
}

function textScore(gr: GrantProgram, kw: string[]): number {
  if (kw.length === 0) return 0;
  const hay = tokens([gr.title, gr.summary, gr.industries.join(" "), gr.target_groups.join(" "), gr.categories.join(" ")].join(" "));
  let score = 0;
  for (const k of kw) {
    if (tokens(gr.title).some((t) => t.includes(k))) score += 4;
    else if (hay.some((t) => t.includes(k))) score += 2;
  }
  return score;
}

function isPublished(gr: GrantProgram): boolean {
  return gr.status === "published";
}

/** A grant is "active-applyable" when a user can submit an application for it right now:
 *  - it is a real open call (NOT an awarded project record / award_record), and
 *  - it is rolling OR its deadline has not passed (deadline >= today).
 *  Expired calls and awarded-project records are excluded from the public catalog. */
export function isActiveApplyable(gr: GrantProgram): boolean {
  if (!isPublished(gr)) return false;
  if (gr.funding_format === "award_record") return false; // already awarded — cannot apply
  const today = todayIso();
  if (gr.is_rolling) return true;
  return gr.deadline_at !== null && gr.deadline_at >= today;
}

export function searchGrants(opts: SearchOpts): { items: GrantProgram[]; total: number; page: number; pages: number } {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.min(200, Math.max(1, opts.limit || 12));
  const kw = tokens(opts.q || "");
  const today = todayIso();

  let list = db.grants.filter(isActiveApplyable); // default: only active, applyable grants (excludes expired + award_record)
  if (opts.all) list = db.grants.filter(isPublished); // explicit bypass: full published index

  if (opts.country) list = list.filter((gr) => gr.countries.includes(opts.country!) || gr.countries.includes("*"));
  if (opts.type) list = list.filter((gr) => gr.grant_type === opts.type);
  if (opts.category) list = list.filter((gr) => gr.categories.includes(opts.category!));
  if (opts.targetGroup) list = list.filter((gr) => gr.target_groups.some((t) => t.toLowerCase().includes(opts.targetGroup!.toLowerCase())));
  if (opts.rolling) list = list.filter((gr) => gr.is_rolling);
  if (opts.openOnly) list = list.filter((gr) => gr.is_rolling || (gr.deadline_at ? gr.deadline_at >= today : true));
  if (opts.deadlineBefore) list = list.filter((gr) => gr.deadline_at && gr.deadline_at <= opts.deadlineBefore!);
  if (opts.minAmount !== undefined && opts.minAmount !== null && !isNaN(opts.minAmount)) {
    list = list.filter((gr) => gr.funding_max === null || gr.funding_max >= opts.minAmount!);
  }
  if (opts.maxAmount !== undefined && opts.maxAmount !== null && !isNaN(opts.maxAmount)) {
    list = list.filter((gr) => gr.funding_min === null || gr.funding_min <= opts.maxAmount!);
  }
  // BLENDED FINANCE FILTERS
  if (opts.capexEligible) list = list.filter((gr) => gr.industries.some((i) => /manufactur|machinery|construction|equipment|energy|renewable/i.test(i)) || /capex|equipment|equipment|machinery|construction/i.test(gr.summary));
  if (opts.opexEligible) list = list.filter((gr) => /working capital|opex|operational/i.test(gr.summary) || gr.categories.some((c) => /trade|services|business/i.test(c)));
  if (opts.coFinRequired) list = list.filter((gr) => gr.co_financing_required === true);
  if (opts.comboAllowed) list = list.filter((gr) => gr.funding_format === "mixed" || /combined|blended|grant.*loan|loan.*grant/i.test(gr.summary));
  if (opts.ukraineEligible) list = list.filter((gr) => gr.countries.includes("UA") || gr.countries.includes("*"));
  if (opts.smeEligible) list = list.filter((gr) => /sme|small|medium|enterprise/i.test(gr.summary) || gr.target_groups.some((t) => /sme|small|medium/i.test(t)));
  if (opts.veteranEligible) list = list.filter((gr) => /veteran|ветеран/i.test(gr.summary) || gr.target_groups.some((t) => /veteran/i.test(t)));
  if (opts.womenEntrepreneur) list = list.filter((gr) => /women|женщин|female/i.test(gr.summary) || gr.target_groups.some((t) => /women|female/i.test(t)));

  const scored = list.map((gr) => ({ gr, score: textScore(gr, kw) }));
  if (kw.length > 0) {
    const filtered = scored.filter((x) => x.score > 0);
    if (filtered.length > 0) scored.length = 0, scored.push(...filtered);
  }

  switch (opts.sort || (kw.length > 0 ? "relevance" : "newest")) {
    case "deadline":
      scored.sort((a, b) => (a.gr.deadline_at || "9999-12-31").localeCompare(b.gr.deadline_at || "9999-12-31"));
      break;
    case "amount_desc":
      scored.sort((a, b) => (b.gr.funding_max || 0) - (a.gr.funding_max || 0));
      break;
    case "relevance":
      scored.sort((a, b) => b.score - a.score || (a.gr.deadline_at || "9999").localeCompare(b.gr.deadline_at || "9999"));
      break;
    default:
      scored.sort((a, b) => (b.gr.published_at || "").localeCompare(a.gr.published_at || ""));
  }

  const total = scored.length;
  const items = scored.slice((page - 1) * limit, page * limit).map((x) => x.gr);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function getGrant(slug: string): GrantProgram | undefined {
  return db.grants.find((gr) => gr.slug === slug || gr.id === slug);
}

export function incrementView(slug: string): void {
  const gr = getGrant(slug);
  if (gr) { db.views[gr.id] = (db.views[gr.id] || 0) + 1; saveCounters(); }
}

export function incrementClick(slug: string): void {
  const gr = getGrant(slug);
  if (gr) { db.clicks[gr.id] = (db.clicks[gr.id] || 0) + 1; saveCounters(); }
}

export function popularGrants(n = 6): GrantProgram[] {
  return [...db.grants].filter(isActiveApplyable).sort((a, b) => (db.views[b.id] || 0) - (db.views[a.id] || 0)).slice(0, n);
}

export function recentGrants(n = 6): GrantProgram[] {
  return searchGrants({ sort: "newest", limit: n }).items; // default → active-applyable only
}

export function closingSoon(n = 6): GrantProgram[] {
  return searchGrants({ sort: "deadline", openOnly: true, limit: n }).items; // active-applyable only
}

export interface PlatformStats {
  programs: number;
  countries: number;
  categories: number;
  sources: number;
  sourcesActive: number;
  realRecords: number;
  demoRecords: number;
  byType: Record<string, number>;
  fundingKnown: number;   // count of records with at least one known funding bound
  fundingTotalUsd: number; // aggregate funding volume across the whole index (USD-approx, FX below)
  fundingAttractableUsd: number; // SINGLE headline sum: total that can be attracted by applying to every active, applyable grant (USD-approx)
  fundingOpenUsd: number;  // aggregate ceiling of open calls (USD-approx) — same set as attractable
  openCalls: number;       // count of open-for-application calls with a published amount
  activeApplyable: number; // count of active grants a user can apply to right now
  deadlines30: number;
}

/** Approximate FX to USD for aggregate display only (single rates, not live market). */
export const FX_TO_USD: Record<string, number> = {
  USD: 1, EUR: 1.09, GBP: 1.27, AUD: 0.66, CAD: 0.73, UAH: 0.027, CHF: 1.13, CZK: 0.047,
};

function bestAmountUsd(gr: GrantProgram): number {
  const amt = (gr.funding_max && gr.funding_max > 0 ? gr.funding_max : gr.funding_min && gr.funding_min > 0 ? gr.funding_min : 0);
  return amt > 0 ? amt * (FX_TO_USD[(gr.currency || "USD").toUpperCase()] ?? 1) : 0;
}

/** Convert an amount from one currency to another via USD. */
export function convertCurrency(amount: number, fromCur: string | null, toCur: string | null): number {
  if (!amount) return 0;
  const from = (fromCur || "USD").toUpperCase();
  const to = (toCur || "USD").toUpperCase();
  if (from === to) return amount;
  const fromRate = FX_TO_USD[from] ?? 1;
  const toRate = FX_TO_USD[to] ?? 1;
  return (amount * fromRate) / toRate;
}

/** Get the display currency symbol for a currency code. */
export function currencySymbol(cur: string | null | undefined): string {
  const c = (cur || "USD").toUpperCase();
  return c === "USD" ? "$" : c === "EUR" ? "€" : c === "GBP" ? "£" : c === "UAH" ? "₴" : c === "AUD" ? "A$" : c === "CAD" ? "C$" : c === "CHF" ? "CHF" : c === "CZK" ? "Kč" : `${c} `;
}

export function platformStats(): PlatformStats {
  const today = todayIso();
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const published = db.grants.filter(isPublished);
  // Whole-index funding volume (includes awarded project records) — internal/analytics only.
  const fundingTotalUsd = published.reduce((sum, gr) => sum + bestAmountUsd(gr), 0);
  // Active, applyable grants: real open calls whose deadline has not passed (excludes award_record + expired).
  const active = published.filter(isActiveApplyable);
  // SINGLE headline sum: total attractable by applying to every active grant.
  const fundingAttractableUsd = active.reduce((sum, gr) => sum + bestAmountUsd(gr), 0);
  const openFunded = active.filter((gr) => bestAmountUsd(gr) > 0);
  const fundingOpenUsd = openFunded.reduce((sum, gr) => sum + bestAmountUsd(gr), 0);
  return {
    programs: published.length,
    countries: new Set(published.flatMap((gr) => gr.countries)).size,
    categories: db.categories.length,
    sources: db.sources.length,
    sourcesActive: db.sources.filter((s) => s.enabled).length,
    realRecords: published.filter((gr) => !gr.is_demo).length,
    demoRecords: published.filter((gr) => gr.is_demo).length,
    byType: ["state", "international", "municipal", "communal", "private"].reduce((acc, t) => {
      acc[t] = published.filter((gr) => gr.grant_type === t).length;
      return acc;
    }, {} as Record<string, number>),
    fundingKnown: published.filter((gr) => gr.funding_min !== null || gr.funding_max !== null).length,
    fundingTotalUsd: Math.round(fundingTotalUsd),
    fundingAttractableUsd: Math.round(fundingAttractableUsd),
    fundingOpenUsd: Math.round(fundingOpenUsd),
    openCalls: openFunded.length,
    activeApplyable: active.length,
    deadlines30: active.filter((gr) => gr.deadline_at && gr.deadline_at >= today && gr.deadline_at <= in30).length
  };
}

/* ================= users, orgs, auth ================= */

export function findUserByEmail(email: string): User | undefined {
  return db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function findUserById(id: string): User | undefined {
  return db.users.find((u) => u.id === id);
}

export function createUser(email: string, name: string, password: string, role: User["role"] = "user"): User {
  const user: User = {
    id: newId("usr"), email: email.toLowerCase(), name, role, passwordHash: hashPassword(password),
    createdAt: nowIso(), emailVerified: false, mfaEnabled: false
  };
  db.users.push(user);
  save("users", user);
  audit("system", "user.register", user.id, `role=${role}`);
  return user;
}

/** Free anonymous demo session — no registration form, no email.
 *  The guest gets the full basic toolkit instantly; a real account
 *  can be created later to keep data across devices. */
export function createGuestUser(): User {
  const id = newId("gst");
  const user: User = {
    id,
    email: `guest_${id.slice(4)}@demo.local`,
    name: "Guest",
    role: "user",
    passwordHash: hashPassword(cryptoRand(24)), // unusable random password
    createdAt: nowIso(),
    emailVerified: false,
    mfaEnabled: false,
    isGuest: true
  };
  db.users.push(user);
  save("users", user);
  audit("guest-session", "guest.start", user.id, "anonymous demo session");
  return user;
}

/** Serverless in-memory mode: a valid signed session may arrive at an
 *  instance that has never seen this guest (cold start / different lambda).
 *  Guest identity is deterministic (id + @demo.local email from the signed
 *  token), so the user record is recreated on demand — no redirect loops,
 *  no privilege escalation (token is HMAC-signed; email is part of it).
 *  With DATABASE_URL set, users persist in Postgres and this never fires. */
export function ensureGuestById(id: string, email: string): User {
  const existing = db.users.find((u) => u.id === id);
  if (existing) return existing;
  const user: User = {
    id, email, name: "Guest", role: "user",
    passwordHash: hashPassword(cryptoRand(24)),
    createdAt: nowIso(), emailVerified: false, mfaEnabled: false, isGuest: true
  };
  db.users.push(user);
  save("users", user);
  return user;
}

export function getOrgByUser(userId: string): Organization | undefined {
  return db.orgs.find((o) => o.ownerUserId === userId);
}

export function upsertOrg(userId: string, patch: Partial<Organization>): Organization {
  let org = getOrgByUser(userId);
  if (!org) {
    org = {
      id: newId("org"), ownerUserId: userId, name: patch.name || "My organization", legalForm: patch.legalForm || "SME",
      countryCode: patch.countryCode || "*", regionCode: patch.regionCode || "", industries: patch.industries || [],
      naceCodes: patch.naceCodes || [], kvedCodes: patch.kvedCodes || [], employees: patch.employees ?? null,
      ageMonths: patch.ageMonths ?? null, annualTurnover: patch.annualTurnover ?? null,
      targetGroups: patch.targetGroups || [], description: patch.description || "", createdAt: nowIso()
    };
    db.orgs.push(org);
  } else {
    Object.assign(org, patch);
  }
  save("orgs", org);
  return org;
}

/* ================= saved & applications ================= */

export function listSaved(userId: string): SavedGrant[] {
  return db.saved.filter((s) => s.userId === userId);
}

export function toggleSaved(userId: string, grantId: string): boolean {
  const idx = db.saved.findIndex((s) => s.userId === userId && s.grantId === grantId);
  if (idx >= 0) { db.saved.splice(idx, 1); del("saved", `${userId}:${grantId}`); return false; }
  const row = { id: `${userId}:${grantId}`, userId, grantId, createdAt: nowIso() };
  db.saved.push(row);
  save("saved", row);
  return true;
}

export function isSaved(userId: string, grantId: string): boolean {
  return db.saved.some((s) => s.userId === userId && s.grantId === grantId);
}

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "saved", "interested", "preparing", "documents_required", "ready_to_submit",
  "submitted", "under_review", "approved", "rejected", "withdrawn"
];

export function listApplications(userId: string): Application[] {
  return db.applications.filter((a) => a.userId === userId);
}

export function createApplication(userId: string, grantId: string, status: ApplicationStatus = "interested", notes = ""): Application {
  let app = db.applications.find((a) => a.userId === userId && a.grantId === grantId);
  if (app) return app;
  const ev: ApplicationEvent = { at: nowIso(), status, note: "Created" };
  app = { id: newId("app"), userId, grantId, status, notes, history: [ev], createdAt: nowIso(), updatedAt: nowIso() };
  db.applications.push(app);
  save("applications", app);
  return app;
}

export function moveApplication(userId: string, appId: string, status: ApplicationStatus, note?: string): Application | undefined {
  const app = db.applications.find((a) => a.id === appId && a.userId === userId);
  if (!app) return undefined;
  app.status = status;
  app.history.push({ at: nowIso(), status, note: note || "Status updated" });
  app.updatedAt = nowIso();
  save("applications", app);
  return app;
}

export function deleteApplication(userId: string, appId: string): boolean {
  const idx = db.applications.findIndex((a) => a.id === appId && a.userId === userId);
  if (idx < 0) return false;
  db.applications.splice(idx, 1);
  del("applications", appId);
  return true;
}

/* ================= notifications (derived — real data only) ================= */

export interface Notification { id: string; title: string; body: string; at: string; kind: "deadline" | "application" | "system"; href: string; }

export function notificationsForUser(userId: string): Notification[] {
  const today = todayIso();
  const out: Notification[] = [];
  const in14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  for (const s of listSaved(userId)) {
    const gr = db.grants.find((x) => x.id === s.grantId);
    if (gr && !gr.is_rolling && gr.deadline_at && gr.deadline_at >= today && gr.deadline_at <= in14) {
      out.push({ id: `n_dl_${gr.id}`, title: "Deadline approaching", body: `“${gr.title}” closes on ${gr.deadline_at}.`, at: gr.deadline_at, kind: "deadline", href: `/grants/${gr.slug}` });
    }
  }
  for (const a of listApplications(userId)) {
    const last = a.history[a.history.length - 1];
    const gr = db.grants.find((x) => x.id === a.grantId);
    if (last && gr) {
      out.push({ id: `n_ap_${a.id}_${a.history.length}`, title: "Application update", body: `“${gr.title}” → ${last.status.replace(/_/g, " ")}.`, at: a.updatedAt, kind: "application", href: "/dashboard/applications" });
    }
  }
  out.sort((a, b) => b.at.localeCompare(a.at));
  return out.slice(0, 20);
}

/* ================= partner (B2B) ================= */

export function createPartnerGrant(user: User, patch: Partial<GrantProgram>): GrantProgram {
  const today = todayIso();
  const base: GrantProgram = {
    id: newId("gp"),
    title: patch.title || "Untitled program",
    slug: slugify(patch.title || "program") + "-" + Date.now().toString(36),
    summary: patch.summary || "",
    full_description: patch.full_description || patch.summary || "",
    grant_type: (patch.grant_type as GrantProgram["grant_type"]) || "private",
    source_url: patch.source_url || "",
    application_url: patch.application_url || "",
    source_id: "partner-submitted",
    countries: patch.countries || [],
    regions_states: [], municipalities: [], eligible_applicant_locations: patch.countries || [],
    funding_min: patch.funding_min ?? null, funding_max: patch.funding_max ?? null,
    currency: patch.currency || "EUR", funding_format: patch.funding_format || "grant",
    co_financing_required: patch.co_financing_required ?? null,
    legal_entities: patch.legal_entities || [], industries: patch.industries || [],
    nace_codes: [], kved_codes: [], company_age_months: patch.company_age_months ?? null,
    team_size: null, target_groups: patch.target_groups || [], de_minimis: null,
    published_at: null, opens_at: patch.opens_at || null, deadline_at: patch.deadline_at || null,
    timezone: "UTC", is_rolling: patch.is_rolling || false,
    status: "draft",
    verification_status: "pending",
    verified_at: null, extraction_confidence: null,
    categories: patch.categories || [], created_at: nowIso(), updated_at: nowIso(),
    is_demo: false, created_by: user.id
  };
  db.grants.push(base);
  save("grants", base);
  audit(user.email, "partner.grant.create", base.id, base.title);
  return base;
}

export function partnerGrants(user: User): GrantProgram[] {
  return db.grants.filter((gr) => gr.created_by === user.id);
}

/* ================= ingestion ingestion API (real endpoint) ================= */

export interface IngestInput {
  title: string; summary?: string; full_description?: string; source_url: string; application_url?: string;
  source_id: string; grant_type?: GrantProgram["grant_type"]; countries?: string[]; categories?: string[];
  funding_min?: number | null; funding_max?: number | null; currency?: string | null;
  published_at?: string | null; deadline_at?: string | null; is_rolling?: boolean;
  legal_entities?: string[]; industries?: string[]; target_groups?: string[];
  funding_format?: string | null;
  extraction_confidence?: number | null;
}

export function ingestGrants(items: IngestInput[], sourceId: string): { created: number; updated: number } {
  let created = 0, updated = 0;
  for (const it of items) {
    if (!it.title || !it.source_url || !it.source_id) continue;
    const existing = db.grants.find((gr) => gr.source_url === it.source_url && gr.source_id === it.source_id);
    if (existing) {
      Object.assign(existing, {
        title: it.title, summary: it.summary ?? existing.summary,
        funding_min: it.funding_min ?? null, funding_max: it.funding_max ?? null,
        deadline_at: it.deadline_at ?? null, is_rolling: it.is_rolling ?? existing.is_rolling,
        industries: it.industries ?? existing.industries,
        target_groups: it.target_groups ?? existing.target_groups,
        legal_entities: it.legal_entities ?? existing.legal_entities,
        countries: it.countries?.length ? it.countries : existing.countries,
        funding_format: it.funding_format ?? existing.funding_format,
        extraction_confidence: it.extraction_confidence ?? existing.extraction_confidence,
        updated_at: nowIso()
      });
      const ver = { id: newId("gv"), grant_id: existing.id, at: nowIso(), actor: `crawler:${sourceId}`, change: "Field update from source re-crawl" };
      db.versions.push(ver);
      save("versions", ver);
      save("grants", existing);
      updated++;
    } else {
      const today = todayIso();
      const grant: GrantProgram = {
        id: newId("gp"), title: it.title, slug: slugify(it.title) + "-" + sha256(it.source_url).slice(0, 8),
        summary: it.summary || "", full_description: it.full_description || it.summary || "",
        grant_type: it.grant_type || "state", source_url: it.source_url,
        application_url: it.application_url || it.source_url, source_id: it.source_id,
        countries: it.countries || [], regions_states: [], municipalities: [], eligible_applicant_locations: it.countries || [],
        funding_min: it.funding_min ?? null, funding_max: it.funding_max ?? null, currency: it.currency || null,
        funding_format: it.funding_format || "grant", co_financing_required: null,
        legal_entities: it.legal_entities || [], industries: it.industries || [], nace_codes: [], kved_codes: [],
        company_age_months: null, team_size: null, target_groups: it.target_groups || [], de_minimis: null,
        published_at: it.published_at || today, opens_at: null, deadline_at: it.deadline_at || null,
        timezone: null, is_rolling: it.is_rolling || (it.deadline_at ? false : true),
        status: "draft", verification_status: "pending", verified_at: null,
        extraction_confidence: it.extraction_confidence ?? null,
        categories: it.categories || [], created_at: nowIso(), updated_at: nowIso(), is_demo: false
      };
      db.grants.push(grant);
      save("grants", grant);
      created++;
    }
  }
  const src = db.sources.find((s) => s.id === sourceId);
  if (src) {
    src.lastRunAt = nowIso();
    src.lastStatus = "ok";
    src.lastFound = items.length;
    src.lastError = null;
    save("sources", src);
  }
  audit("crawler:" + sourceId, "ingest.batch", sourceId, `created=${created} updated=${updated}`);
  return { created, updated };
}

/* ================= admin ================= */

export function audit(actor: string, action: string, target: string, details: string): void {
  const entry: AuditEntry = { id: newId("aud"), at: nowIso(), actor, action, target, details };
  db.audit.unshift(entry);
  if (db.audit.length > 500) db.audit.length = 500;
  save("audit", entry);
}

export function setGrantStatus(grantId: string, status: GrantProgram["status"], verification: GrantProgram["verification_status"] | null, actor: string): GrantProgram | undefined {
  const gr = db.grants.find((x) => x.id === grantId);
  if (!gr) return undefined;
  gr.status = status;
  if (verification) gr.verification_status = verification;
  if (status === "published" && verification === "verified") gr.verified_at = nowIso();
  gr.updated_at = nowIso();
  const ver = { id: newId("gv"), grant_id: gr.id, at: nowIso(), actor, change: `status → ${status}${verification ? `, verification → ${verification}` : ""}` };
  db.versions.push(ver);
  save("versions", ver);
  save("grants", gr);
  audit(actor, "admin.grant.status", gr.id, `${status}${verification ? "/" + verification : ""}`);
  return gr;
}

/** Fields an admin may edit on a grant. Arrays are replaced wholesale. */
export function updateGrant(grantId: string, patch: Partial<Omit<GrantProgram, "id" | "created_at" | "slug" | "source_id">>, actor: string): GrantProgram | undefined {
  const gr = db.grants.find((x) => x.id === grantId);
  if (!gr) return undefined;
  const changed: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (k === "id" || k === "created_at" || k === "slug" || k === "source_id") continue;
    const rec = gr as unknown as Record<string, unknown>;
    if (rec[k] === v) continue;
    rec[k] = v;
    changed.push(k);
  }
  gr.updated_at = nowIso();
  if (changed.length > 0) {
    const ver = { id: newId("gv"), grant_id: gr.id, at: nowIso(), actor, change: `edited: ${changed.join(", ")}` };
    db.versions.push(ver);
    save("versions", ver);
    save("grants", gr);
    audit(actor, "admin.grant.update", gr.id, changed.join(", "));
  }
  return gr;
}

export function duplicatePairs(): Array<{ a: GrantProgram; b: GrantProgram; similarity: number }> {
  const out: Array<{ a: GrantProgram; b: GrantProgram; similarity: number }> = [];
  const list = db.grants;
  const sets = list.map((gr) => new Set(tokens(gr.title)));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = sets[i], B = sets[j];
      const inter = Array.from(A).filter((t) => B.has(t)).length;
      const union = new Set(Array.from(A).concat(Array.from(B))).size;
      const sim = union === 0 ? 0 : inter / union;
      if (sim >= 0.8 && list[i].id !== list[j].id) out.push({ a: list[i], b: list[j], similarity: Math.round(sim * 100) / 100 });
    }
  }
  return out.sort((x, y) => y.similarity - x.similarity).slice(0, 25);
}

/* ================= billing ================= */

export function subscribe(userId: string, planCode: string, billing: "monthly" | "yearly", promoCode?: string): Subscription {
  const plan = db.plans.find((p) => p.code === planCode);
  if (!plan) throw new Error("Unknown plan");
  const prev = db.subscriptions.find((s) => s.userId === userId && s.status === "active");
  if (prev) prev.status = "canceled";
  const renews = new Date(Date.now() + (billing === "monthly" ? 30 : 365) * 86400000).toISOString().slice(0, 10);
  const sub: Subscription = { id: newId("sub"), userId, planCode, billing, status: plan.priceMonthly === 0 ? "active" : "trialing", startedAt: todayIso(), renewsAt: renews, promoCode: promoCode || null };
  db.subscriptions.push(sub);
  save("subscriptions", sub);
  if (plan.priceMonthly > 0) {
    const amount = billing === "monthly" ? plan.priceMonthly : plan.priceYearly;
    const pay: Payment = { id: newId("pay"), userId, amount, currency: "USD", status: "pending", method: "checkout (payment provider not configured)", description: `${plan.name} plan — ${billing} (demo checkout)`, createdAt: nowIso() };
    db.payments.push(pay);
    save("payments", pay);
  }
  audit(`user:${userId}`, "billing.subscribe", planCode, `${billing}${promoCode ? " promo=" + promoCode : ""}`);
  return sub;
}

export function cancelSubscription(userId: string): void {
  const sub = db.subscriptions.find((s) => s.userId === userId && s.status === "active");
  if (sub) { sub.status = "canceled"; save("subscriptions", sub); audit(`user:${userId}`, "billing.cancel", sub.planCode, sub.id); }
}

export function activeSubscription(userId: string): Subscription | undefined {
  return db.subscriptions.find((s) => s.userId === userId && s.status !== "canceled");
}

/* ================= api keys ================= */

export function createApiKey(userId: string, name: string): ApiKey {
  const raw = `gw_live_${cryptoRand(16)}`;
  const key: ApiKey = {
    id: newId("key"), userId, name: name || "API key", prefix: raw.slice(0, 13), keyHash: sha256(raw),
    secretOnce: raw, createdAt: nowIso(), revoked: false, rateLimitPerMin: 60, calls: 0
  };
  db.apiKeys.push(key);
  save("apiKeys", key);
  audit(`user:${userId}`, "apikey.create", key.id, key.prefix);
  return key;
}

function cryptoRand(len: number): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function verifyApiKey(header: string | null): ApiKey | undefined {
  if (!header) return undefined;
  const raw = header.replace(/^Bearer\s+/i, "").trim();
  const key = db.apiKeys.find((k) => !k.revoked && k.keyHash === sha256(raw));
  if (key) key.calls++;
  return key;
}

/* ================= contact & white label ================= */

export function addMessage(m: Omit<ContactMessage, "id" | "createdAt">): ContactMessage {
  const msg: ContactMessage = { ...m, id: newId("msg"), createdAt: nowIso() };
  db.messages.unshift(msg);
  save("messages", msg);
  return msg;
}

export function createTenant(t: Omit<Tenant, "id" | "createdAt" | "status">): Tenant {
  const tenant: Tenant = { ...t, id: newId("tnt"), status: "pending", createdAt: nowIso() };
  db.tenants.push(tenant);
  save("tenants", tenant);
  audit(t.ownerEmail, "whitelabel.create", tenant.domain, tenant.name);
  return tenant;
}
