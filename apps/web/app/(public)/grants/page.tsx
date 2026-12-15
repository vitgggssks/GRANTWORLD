import Link from "next/link";
import { db, searchGrants, SearchOpts } from "@/lib/store";
import { GrantCard } from "@/components/grant-card";
import { CatalogFilters } from "@/components/catalog-filters";
import { EmptyState, Pagination } from "@/components/ui";
import { dbReady } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Global Grants Catalog" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function CatalogPage({ searchParams }: { searchParams: SP }) {
  await dbReady;
  const opts: SearchOpts = {
    q: one(searchParams.q),
    country: one(searchParams.country),
    type: one(searchParams.type) as SearchOpts["type"],
    category: one(searchParams.category),
    targetGroup: one(searchParams.group),
    minAmount: one(searchParams.min) ? Number(one(searchParams.min)) : undefined,
    maxAmount: one(searchParams.max) ? Number(one(searchParams.max)) : undefined,
    openOnly: one(searchParams.open) === "1",
    sort: one(searchParams.sort) as SearchOpts["sort"],
    page: Number(one(searchParams.page) || 1),
    limit: 12,
    // Blended finance filters
    capexEligible: one(searchParams.capex) === "1",
    opexEligible: one(searchParams.opex) === "1",
    coFinRequired: one(searchParams.cofund) === "1",
    comboAllowed: one(searchParams.combo) === "1",
    ukraineEligible: one(searchParams.ua) === "1",
    smeEligible: one(searchParams.sme) === "1",
    veteranEligible: one(searchParams.vet) === "1",
    womenEntrepreneur: one(searchParams.women) === "1",
  };
  const res = searchGrants(opts);
  const displayCur = (one(searchParams.cur) || "USD").toUpperCase();

  function makeHref(page: number): string {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(searchParams)) {
      const val = one(v);
      if (val && k !== "page") p.set(k, val);
    }
    if (page > 1) p.set("page", String(page));
    return `/grants?${p.toString()}`;
  }

  return (
    <div className="shell py-10">
      <h1 className="h-section">Global Grants Catalog</h1>
      <p className="sub-section mb-6">
        {res.total} programs found{opts.country ? ` in ${opts.country}` : ""}{opts.category ? ` · category “${opts.category}”` : ""}.
        All amounts shown in <strong>{displayCur}</strong>.
        Records marked <span className="badge badge-demo">Demo</span> are sample data — real records enter via the ingestion pipeline or verified partner submissions.
      </p>
      <div className="grid lg:grid-cols-[280px_1fr] gap-6 items-start">
        <CatalogFilters countries={db.countries} categories={db.categories} />
        <div>
          {res.items.length === 0 ? (
            <EmptyState title="No grants match your filters" sub="Try widening the country, removing the amount limits, or clearing the keyword." action={<Link className="btn btn-primary btn-sm" href="/grants">Reset filters</Link>} />
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {res.items.map((gr) => <GrantCard key={gr.id} grant={gr} categories={db.categories} displayCur={displayCur} />)}
              </div>
              <Pagination page={res.page} pages={res.pages} makeHref={makeHref} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
