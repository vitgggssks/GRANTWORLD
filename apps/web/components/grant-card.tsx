import Link from "next/link";
import { GrantProgram, GrantCategory } from "@/lib/types";
import { fmtMoney, deadlineLabel, countryName } from "@/lib/format";
import { convertCurrency } from "@/lib/store";
import { DemoBadge, TypeBadge } from "./ui";

/** Client-side "Add to Capital Stack" button — links to the dashboard capital stack
 *  with the grant pre-selected for financing attachment. */
function AddToStackButton({ grant }: { grant: GrantProgram }) {
  return (
    <Link
      href={`/dashboard/capital-stack?grant=${encodeURIComponent(grant.id)}`}
      className="btn btn-outline btn-sm w-full mt-3"
    >
      📊 + Add to Capital Stack
    </Link>
  );
}

/** Quick-fit footer shown on every card so a visitor can instantly judge:
 *  award size per application, sum limits, co-financing, who may apply. */
function FitStrip({ grant, displayCur }: { grant: GrantProgram; displayCur: string }) {
  const isAward = grant.funding_format === "award_record";
  const hasAmount = (v: number | null): v is number => v !== null && v > 0;
  const min = hasAmount(grant.funding_min) ? grant.funding_min : null;
  const max = hasAmount(grant.funding_max) ? grant.funding_max : null;

  // Convert amounts to the display currency
  const minConv = min !== null ? convertCurrency(min, grant.currency, displayCur) : null;
  const maxConv = max !== null ? convertCurrency(max, grant.currency, displayCur) : null;

  const amountLabel = isAward ? "Awarded (record)" : "Grant award";
  let amountValue: string;
  if (minConv !== null && maxConv !== null && minConv !== maxConv) {
    amountValue = `${fmtMoney(minConv, displayCur)} – ${fmtMoney(maxConv, displayCur)}`;
  } else if (maxConv !== null) {
    amountValue = isAward ? fmtMoney(maxConv, displayCur) : `Up to ${fmtMoney(maxConv, displayCur)}`;
  } else if (minConv !== null) {
    amountValue = `From ${fmtMoney(minConv, displayCur)}`;
  } else {
    amountValue = "See official source";
  }
  if (minConv !== null || maxConv !== null) {
    amountValue += isAward ? " / project" : " / application";
  }

  const cofin =
    grant.co_financing_required === true ? { text: "Required ⚠", cls: "text-amber-600 font-medium" } :
    grant.co_financing_required === false ? { text: "Not required ✓", cls: "text-ok font-medium" } :
    { text: "—", cls: "text-muted" };

  const who = (grant.legal_entities.length ? grant.legal_entities : grant.target_groups).slice(0, 3).join(", ") || "Any applicant";

  return (
    <div className="mt-3 pt-3 border-t border-line/80 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs items-baseline">
      <span className="text-muted shrink-0">💰 {amountLabel}</span>
      <span className="font-semibold text-ink text-right">{amountValue}</span>

      <span className="text-muted shrink-0">🤝 Co-financing</span>
      <span className={`text-right ${cofin.cls}`}>{cofin.text}</span>

      <span className="text-muted shrink-0">👥 Can apply</span>
      <span className="text-ink text-right truncate" title={who}>{who}</span>

      <span className="text-muted shrink-0">🌍 Where</span>
      <span className="text-muted text-right truncate" title={grant.countries.map(countryName).join(", ")}>
        {grant.countries.map(countryName).join(", ") || "—"}
      </span>
    </div>
  );
}

export function GrantCard({ grant, categories, displayCur = "USD" }: { grant: GrantProgram; categories: GrantCategory[]; displayCur?: string }) {
  const isAward = grant.funding_format === "award_record";
  const dl = isAward ? { text: "📄 Award record", cls: "badge-muted" } : deadlineLabel(grant.deadline_at, grant.is_rolling);
  const catNames = grant.categories.map((c) => categories.find((x) => x.slug === c)?.name).filter(Boolean) as string[];
  return (
    <Link href={`/grants/${grant.slug}`} className="card card-pad block hover:border-brand transition-colors">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <TypeBadge type={grant.grant_type} />
        {grant.is_demo && <DemoBadge />}
        <span className={`badge ${dl.cls}`}>{dl.text}</span>
      </div>
      <h3 className="font-semibold text-ink leading-snug mb-1.5">{grant.title}</h3>
      <p className="text-sm text-muted line-clamp-2 mb-1">{grant.summary}</p>
      <FitStrip grant={grant} displayCur={displayCur} />
      {catNames.length > 0 && (
        <div className="flex gap-1.5 flex-wrap mt-3">
          {catNames.slice(0, 2).map((c) => <span key={c} className="badge badge-muted">{c}</span>)}
        </div>
      )}
      <AddToStackButton grant={grant} />
    </Link>
  );
}
