import { NextRequest, NextResponse } from "next/server";
import { searchGrants, SearchOpts } from "@/lib/store";
import { dbReady } from "@/lib/store";

/** GET /api/v1/grants — public catalog API (pagination + filters). */
export async function GET(req: NextRequest) {
  await dbReady;
  const p = req.nextUrl.searchParams;
  const num = (k: string) => (p.get(k) ? Number(p.get(k)) : undefined);
  const opts: SearchOpts = {
    q: p.get("q") || undefined,
    country: p.get("country") || undefined,
    type: (p.get("type") as SearchOpts["type"]) || undefined,
    category: p.get("category") || undefined,
    targetGroup: p.get("group") || undefined,
    minAmount: num("minAmount"),
    maxAmount: num("maxAmount"),
    openOnly: p.get("open") === "1",
    all: p.get("all") === "1", // bypass active-applyable filter (full published index)
    rolling: p.get("rolling") === "1",
    deadlineBefore: p.get("deadlineBefore") || undefined,
    sort: (p.get("sort") as SearchOpts["sort"]) || undefined,
    page: num("page") || 1,
    limit: num("limit") || 12,
    // Blended finance filters
    capexEligible: p.get("capex") === "1",
    opexEligible: p.get("opex") === "1",
    coFinRequired: p.get("cofund") === "1",
    comboAllowed: p.get("combo") === "1",
    ukraineEligible: p.get("ua") === "1",
    smeEligible: p.get("sme") === "1",
    veteranEligible: p.get("vet") === "1",
    womenEntrepreneur: p.get("women") === "1",
  };
  const res = searchGrants(opts);
  return NextResponse.json({
    total: res.total, page: res.page, pages: res.pages,
    items: res.items.map((g) => ({ ...g, views: undefined, clicks: undefined }))
  });
}
