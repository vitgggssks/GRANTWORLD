"use client";
import { useState, useEffect, useMemo } from "react";
import { Card, SectionTitle, Stat, EmptyState } from "@/components/ui";
import { calculateMonthlyPayment } from "@/lib/finance";

/* ============================================================
   Step definitions for the Blended Finance Wizard
   ============================================================ */

type Step = 1 | 2 | 3 | 4;

const STEP_LABELS: Record<Step, string> = {
  1: "Project Description",
  2: "Business Plan",
  3: "Find Programs",
  4: "Application",
};

/* ============================================================
   Step 1 — Brief project description → auto-build minimal plan
   ============================================================ */

function Step1({
  desc, setDesc, name, setName, industry, setIndustry, country, setCountry,
  searchingCosts, onNext,
}: {
  desc: string; setDesc: (v: string) => void;
  name: string; setName: (v: string) => void;
  industry: string; setIndustry: (v: string) => void;
  country: string; setCountry: (v: string) => void;
  searchingCosts: boolean;
  onNext: () => void;
}) {
  return (
    <Card className="card-pad space-y-4">
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Project name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. BioFood Production Line" />
      </div>
      <div>
        <label className="block text-sm font-medium text-ink mb-1">Describe your project in a few sentences</label>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className="w-full rounded-lg border border-line px-3 py-2 text-sm"
          placeholder="What do you want to build, produce, or scale? What is the core idea? Mention any equipment, construction, or working capital needs…"
          rows={5}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-ink mb-1">Industry</label>
          <select value={industry} onChange={(e) => setIndustry(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
            {["manufacturing", "agricultural_processing", "trade", "services", "transport", "it", "energy", "construction", "healthcare", "education"].map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-ink mb-1">Country</label>
          <select value={country} onChange={(e) => setCountry(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
            <option value="UA">Ukraine</option>
            <option value="PL">Poland</option>
            <option value="DE">Germany</option>
            <option value="EU">EU</option>
          </select>
        </div>
      </div>
      <button onClick={onNext} disabled={!desc.trim() || searchingCosts} className="btn btn-primary">
        {searchingCosts ? "🔍 Searching equipment costs..." : "Build Business Plan →"}
      </button>
    </Card>
  );
}

/* ============================================================
   Step 2 — Minimal business plan (editable, auto-suggested)
   ============================================================ */

function Step2({
  name, desc, industry, country,
  capex, setCapex, opex, setOpex, revenue, setRevenue,
  employment, setEmployment, ownContrib, setOwnContrib,
  timeline, setTimeline,
  hasOwnContrib, setHasOwnContrib,
  onNext, onBack,
}: {
  name: string; desc: string; industry: string; country: string;
  capex: string; setCapex: (v: string) => void;
  opex: string; setOpex: (v: string) => void;
  revenue: string; setRevenue: (v: string) => void;
  employment: string; setEmployment: (v: string) => void;
  ownContrib: string; setOwnContrib: (v: string) => void;
  timeline: string; setTimeline: (v: string) => void;
  hasOwnContrib: boolean; setHasOwnContrib: (v: boolean) => void;
  onNext: () => void; onBack: () => void;
}) {
  const capexNum = parseFloat(capex) || 0;
  const opexNum = parseFloat(opex) || 0;
  const totalInvest = capexNum + opexNum;
  const ownNum = hasOwnContrib ? (parseFloat(ownContrib) || 0) : 0;
  const externalNeed = Math.max(0, totalInvest - ownNum);

  return (
    <Card className="card-pad space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">{name || "Untitled project"}</h2>
        <p className="text-sm text-muted mt-1 line-clamp-3">{desc}</p>
        <div className="flex gap-2 mt-2 flex-wrap">
          <span className="badge badge-muted">{industry}</span>
          <span className="badge badge-muted">{country}</span>
        </div>
      </div>

      {/* Own contribution toggle */}
      <div className="border-t border-line pt-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Own contribution</h3>
            <p className="text-xs text-muted mt-0.5">Financing model: grant + loan. Own contribution is optional.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setHasOwnContrib(false); setOwnContrib(""); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${!hasOwnContrib ? "bg-brand text-white" : "bg-sidebar text-muted"}`}
            >
              Without own contribution
            </button>
            <button
              onClick={() => setHasOwnContrib(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${hasOwnContrib ? "bg-brand text-white" : "bg-sidebar text-muted"}`}
            >
              With own contribution
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink mb-3">Financial Overview (UAH)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-muted mb-1">CAPEX (equipment, construction)</label>
            <input type="number" value={capex} onChange={(e) => setCapex(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">OPEX (working capital)</label>
            <input type="number" value={opex} onChange={(e) => setOpex(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Own contribution</label>
            <input
              type="number"
              value={ownContrib}
              onChange={(e) => setOwnContrib(e.target.value)}
              disabled={!hasOwnContrib}
              className={`w-full rounded-lg px-3 py-2 text-sm ${hasOwnContrib ? "border-line" : "border-line bg-sidebar opacity-50"}`}
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Expected revenue</label>
            <input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Jobs created</label>
            <input type="number" value={employment} onChange={(e) => setEmployment(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Timeline</label>
            <input value={timeline} onChange={(e) => setTimeline(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. 12 months" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat value={`${totalInvest.toLocaleString()} UAH`} label="Total Investment" />
        <Stat value={hasOwnContrib ? `${ownNum.toLocaleString()} UAH` : "—"} label="Own Contribution" hint={hasOwnContrib ? undefined : "Grant + loan only"} />
        <Stat value={`${externalNeed.toLocaleString()} UAH`} label="External Funding Needed" hint="Grant + loan" />
        <Stat value={employment || "0"} label="Jobs" />
      </div>

      <div className="flex gap-2">
        <button onClick={onBack} className="btn btn-outline btn-sm">← Back</button>
        <button onClick={onNext} disabled={totalInvest === 0} className="btn btn-primary">Find Programs →</button>
      </div>
    </Card>
  );
}

/* ============================================================
   Step 3 — Search & select grant + loan programs
   ============================================================ */

const PLATFORM_CHIPS: { key: string; label: string }[] = [
  { key: "eu-portal", label: "EU Portal" },
  { key: "diia", label: "Diia" },
  { key: "grantsgov", label: "Grants.gov" },
  { key: "getgrant", label: "GetGrant" },
  { key: "fundinghub", label: "FundingHub" },
  { key: "egrants", label: "eGrants" },
  { key: "grantmarket", label: "GrantMarket" },
  { key: "chaszmin", label: "Час змін" },
  { key: "cordis", label: "CORDIS" },
];

function Step3({
  name, desc, industry, country, capex, opex, ownContrib, employment, timeline,
  selectedGrants, toggleGrant, selectedLoans, toggleLoan,
  grantsLoading, loansLoading,
  aiSearching, aiResults, runAiSearch,
  aiPlatforms, aiPlatformCounts, setAiPlatforms,
  onNext, onBack,
}: {
  name: string; desc: string; industry: string; country: string;
  capex: string; opex: string; ownContrib: string; employment: string; timeline: string;
  selectedGrants: any[]; toggleGrant: (g: any) => void;
  selectedLoans: any[]; toggleLoan: (l: any) => void;
  grantsLoading: boolean; loansLoading: boolean;
  aiSearching: boolean; aiResults: any[]; runAiSearch: () => void;
  aiPlatforms: string[]; aiPlatformCounts: Record<string, number>; setAiPlatforms: (p: string[]) => void;
  onNext: () => void; onBack: () => void;
}) {
  return (
    <div className="space-y-6">
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">Selected: {selectedGrants.length} grants · {selectedLoans.length} loans</h3>
          <div className="flex gap-2">
            <button onClick={onBack} className="btn btn-outline btn-sm">← Back</button>
            <button onClick={onNext} disabled={selectedGrants.length === 0 && selectedLoans.length === 0} className="btn btn-primary btn-sm">Generate Application →</button>
          </div>
        </div>
        {selectedGrants.length === 0 && selectedLoans.length === 0 && (
          <p className="text-xs text-muted">Select at least one program below to continue.</p>
        )}
      </Card>

      {/* Loan programs (5-7-9% + others available in Ukraine) */}
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">🏦 Loan Programs — available in Ukraine</h3>
          <span className="text-xs text-muted">{loansLoading ? "Loading…" : "5-7-9% as base + other UA programs"}</span>
        </div>
        {loansLoading ? (
          <div className="text-sm text-muted">Loading loan programs…</div>
        ) : (
          <div className="space-y-2">
            {(window as any).__loansList?.map((l: any) => (
              <div
                key={l.id}
                className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${selectedLoans.some((x) => x.id === l.id) ? "border-indigo-300 bg-indigo-50/50" : "border-line hover:bg-sidebar"}`}
                onClick={() => toggleLoan(l)}
              >
                <input type="checkbox" checked={selectedLoans.some((x) => x.id === l.id)} readOnly className="w-4 h-4 accent-indigo-600" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-ink">{l.name}</div>
                  <div className="text-xs text-muted truncate">{l.description?.slice(0, 120)}{l.description?.length > 120 ? "…" : ""}</div>
                  {l.banks && l.banks.length > 0 && (
                    <div className="flex gap-1.5 mt-1 flex-wrap">
                      {l.banks.slice(0, 4).map((b: any) => (
                        <span key={b.id} className="badge badge-muted text-[10px]">{b.bankName}: {b.interestRate}%</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )) || <EmptyState title="No loan programs" sub="Loan programs are seeded automatically." />}
          </div>
        )}
      </Card>

      {/* Grant programs — worldwide, available in Ukraine */}
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">🌐 Grant Programs with co-financing — worldwide, available in Ukraine</h3>
          <span className="text-xs text-muted">{grantsLoading ? "Loading…" : `${(window as any).__grantsCount || 0} matching`}</span>
        </div>
        {grantsLoading ? (
          <div className="text-sm text-muted">Loading grant programs…</div>
        ) : (
          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {(window as any).__grantsList?.map((g: any) => (
              <div
                key={g.id}
                className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${selectedGrants.some((x) => x.id === g.id) ? "border-emerald-300 bg-emerald-50/50" : "border-line hover:bg-sidebar"}`}
                onClick={() => toggleGrant(g)}
              >
                <input type="checkbox" checked={selectedGrants.some((x) => x.id === g.id)} readOnly className="w-4 h-4 mt-0.5 accent-emerald-600" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-ink flex items-center gap-2 flex-wrap">
                    {g.title}
                    <span className="badge badge-muted text-[10px]">{g.grant_type}</span>
                    {g.co_financing_required && (
                      <span className="badge badge-warn text-[10px]">co-financing</span>
                    )}
                  </div>
                  <div className="text-xs text-muted line-clamp-2 mt-0.5">{g.summary?.slice(0, 150)}{g.summary?.length > 150 ? "…" : ""}</div>
                  <div className="text-xs text-muted mt-1">💰 {g.funding_min || 0} – {g.funding_max || 0} {g.currency || "UAH"} · 🌍 {(g.countries || []).join(", ").slice(0, 60)}</div>
                  {g.co_financing_required && (
                    <div className="text-xs text-amber-600 mt-1">⚖️ Co-financing required — state/grant funds combine with own + loan funds</div>
                  )}
                </div>
              </div>
            )) || <EmptyState title="No grants found" sub="Try adjusting filters or check back later." />}
          </div>
        )}
      </Card>

      {/* AI additional search — grants with loan co-financing across the internet */}
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">🤖 AI Additional Search — grants with loan co-financing (internet-wide)</h3>
          <button
            onClick={() => runAiSearch()}
            disabled={aiSearching}
            className="btn btn-primary btn-sm"
          >
            {aiSearching ? "🔍 AI searching…" : "🔍 Run AI Search"}
          </button>
        </div>
        <p className="text-xs text-muted mb-3">
          AI searches the project description across the local grant catalog (hybrid rule + semantic matching) AND live monitored platforms — EU Funding & Tenders Portal, Diia, Grants.gov, GetGrant, FundingHub, eGrants, GrantMarket, Час змін, CORDIS — filtering for applications with credit/loan co-financing.
        </p>
        {/* Platform filter chips */}
        <div className="flex gap-1.5 flex-wrap mb-3">
          <button
            onClick={() => setAiPlatforms([])}
            className={`badge text-[11px] px-2.5 py-1 cursor-pointer border ${aiPlatforms.length === 0 ? "badge-brand border-indigo-300" : "badge-muted border-line"}`}
          >
            All platforms
          </button>
          {PLATFORM_CHIPS.map((p) => {
            const active = aiPlatforms.includes(p.key);
            const cnt = aiPlatformCounts?.[p.key] ?? 0;
            return (
              <button
                key={p.key}
                onClick={() => setAiPlatforms(active ? aiPlatforms.filter((x) => x !== p.key) : [...aiPlatforms, p.key])}
                className={`badge text-[11px] px-2.5 py-1 cursor-pointer border ${active ? "badge-brand border-indigo-300" : "badge-muted border-line"}`}
              >
                {p.label}{cnt > 0 ? ` · ${cnt}` : ""}
              </button>
            );
          })}
        </div>
        {aiSearching ? (
          <div className="text-sm text-muted">
            🔄 AI is searching the full internet for grant applications with loan co-financing…
          </div>
        ) : aiResults.length > 0 ? (
          <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
            <div className="text-xs text-muted mb-1">
              AI found {aiResults.length} application{aiResults.length !== 1 ? "s" : ""} with loan co-financing potential
            </div>
            {aiResults.map((r: any, idx: number) => (
              <div
                key={idx}
                className="flex items-start gap-3 rounded-lg border border-line p-3 hover:bg-sidebar transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-ink flex items-center gap-2 flex-wrap">
                    {r.title}
                    <span className="badge badge-brand text-[10px]">
                      {PLATFORM_CHIPS.find((p) => p.key === r.source)?.label || r.source}
                    </span>
                    {r.coFinRequired && <span className="badge badge-warn text-[10px]">co-financing</span>}
                    {r.loanCombo && <span className="badge badge-ok text-[10px]">credit combo</span>}
                  </div>
                  <div className="text-xs text-muted line-clamp-2 mt-0.5">{r.summary?.slice(0, 150)}{r.summary?.length > 150 ? "…" : ""}</div>
                  <div className="text-xs text-muted mt-1">
                    {r.fundingMin || r.fundingMax ? `💰 ${r.fundingMin || 0} – ${r.fundingMax || 0} ${r.currency || "?"}` : "💰 See source"}
                    {r.score ? ` · AI score ${r.score}` : ""}
                  </div>
                  {r.matchedKeywords?.length > 0 && (
                    <div className="text-xs text-muted mt-1">🔑 matched: {r.matchedKeywords.join(", ")}</div>
                  )}
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-brand hover:underline mt-1 inline-block"
                  >
                    ↗ Apply / View source
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-muted">
            Press <strong>Run AI Search</strong> to find additional grant applications with credit co-financing across the internet, based on your project description.
          </div>
        )}
      </Card>
    </div>
  );
}

/* ============================================================
   Step 4 — Generate application & download
   ============================================================ */

function Step4({
  name, desc, industry, country, capex, opex, ownContrib, revenue, employment, timeline,
  hasOwnContrib,
  selectedGrants, selectedLoans,
  applicationText, setApplicationText,
  generating, downloading,
  onBack,
}: {
  name: string; desc: string; industry: string; country: string;
  capex: string; opex: string; ownContrib: string; revenue: string; employment: string; timeline: string;
  hasOwnContrib: boolean;
  selectedGrants: any[]; selectedLoans: any[];
  applicationText: string; setApplicationText: (v: string) => void;
  generating: boolean; downloading: boolean;
  onBack: () => void;
}) {
  const capexNum = parseFloat(capex) || 0;
  const opexNum = parseFloat(opex) || 0;
  const totalInvest = capexNum + opexNum;
  const ownNum = hasOwnContrib ? (parseFloat(ownContrib) || 0) : 0;
  const externalNeed = Math.max(0, totalInvest - ownNum);

  // Determine financing structure based on selected programs
  const grantTotal = selectedGrants.reduce((s: number, g: any) => s + (g.funding_max || 0), 0);
  const loanTotal = selectedLoans.reduce((s: number, l: any) => s + (l.maxLoanAmount || 0), 0);
  const hasGrant = selectedGrants.length > 0;
  const hasLoan = selectedLoans.length > 0;

  function generateApp() {
    setApplicationText("");
    setTimeout(() => {
      const lines: string[] = [];
      lines.push(`GRANT APPLICATION — ${name || "Project"}`);
      lines.push(`========================================`);
      lines.push(`Generated: ${new Date().toISOString().split("T")[0]}`);
      lines.push(`Project: ${name || "Untitled"}`);
      lines.push(`Industry: ${industry}  |  Country: ${country}`);
      lines.push(`Timeline: ${timeline || "N/A"}`);
      lines.push("");
      lines.push("1. EXECUTIVE SUMMARY");
      lines.push(`${desc || ""}`);
      const ownText = hasOwnContrib ? `The own contribution is ${ownNum.toLocaleString()} UAH.` : `The project has no own contribution — fully funded by grant + loan.`;
      lines.push(`The project requires a total investment of ${totalInvest.toLocaleString()} UAH (CAPEX: ${capexNum.toLocaleString()} UAH, OPEX: ${opexNum.toLocaleString()} UAH). ${ownText} External funding needed: ${externalNeed.toLocaleString()} UAH.`);
      lines.push("");
      lines.push("2. PROJECT DESCRIPTION");
      lines.push(`${desc || "Project description not provided."}`);
      lines.push(`Legal entity: N/A. Industry: ${industry}. NACE: N/A.`);
      lines.push("");
      lines.push("3. FINANCING PLAN — BLENDED FINANCE STRUCTURE");
      lines.push(`This project uses a blended finance approach combining grant and loan funding:`);
      lines.push("");
      if (hasGrant) {
        lines.push(`  GRANTS (non-repayable):`);
        selectedGrants.forEach((g: any) => {
          lines.push(`  • ${g.title} — ${g.funding_min || 0} to ${g.funding_max || 0} ${g.currency || "UAH"} (source: ${g.source || "grant program"})`);
        });
        lines.push(`  Grant coverage: ${grantTotal.toLocaleString()} UAH`);
        lines.push("");
      }
      if (hasLoan) {
        lines.push(`  LOAN (5-7-9% state-supported):`);
        selectedLoans.forEach((l: any) => {
          lines.push(`  • ${l.name} — rate ${l.interestRateMin || "5"}-${l.interestRateMax || "9"}%, max ${(l.maxLoanAmount / 1000000).toFixed(0)}M UAH, term ${l.loanDurationMinMonths || 12}-${l.loanDurationMaxMonths || 60} months`);
          if (l.banks?.length) {
            l.banks.forEach((b: any) => lines.push(`    Bank: ${b.bankName} — ${b.interestRate}%`));
          }
        });
        lines.push(`  Loan coverage: ${loanTotal.toLocaleString()} UAH`);
        lines.push("");
      }
      if (hasOwnContrib) {
        lines.push(`  OWN CONTRIBUTION: ${ownNum.toLocaleString()} UAH`);
      } else {
        lines.push(`  OWN CONTRIBUTION: None — project fully funded by grant + loan`);
      }
      lines.push(`  TOTAL EXTERNAL FUNDING NEEDED: ${externalNeed.toLocaleString()} UAH`);
      lines.push("");
      if (hasGrant && hasLoan) {
        lines.push(`  CO-FINANCING MODEL: Grant funds cover CAPEX and eligible expenses. Loan funds cover the remaining gap and working capital. The combination ensures the project is fully financed without over-leveraging.`);
      } else if (hasGrant) {
        lines.push(`  CO-FINANCING MODEL: Grant funds${hasOwnContrib ? " plus own contribution" : ""} cover the total investment.`);
      } else if (hasLoan) {
        lines.push(`  CO-FINANCING MODEL: Loan funds${hasOwnContrib ? " plus own contribution" : ""} cover the total investment.`);
      }
      lines.push("");
      lines.push("4. MARKET ANALYSIS");
      lines.push(`The project operates in the ${industry} sector in ${country}. Target market and competition analysis should be detailed based on local market research.`);
      lines.push("");
      lines.push("5. EQUIPMENT JUSTIFICATION");
      lines.push(`Equipment costs (CAPEX): ${capexNum.toLocaleString()} UAH. Equipment is essential for project operations and capacity expansion.`);
      lines.push("");
      lines.push("6. IMPLEMENTATION PLAN");
      lines.push(`Timeline: ${timeline || "N/A"}. Milestones should be defined for equipment acquisition, construction, and operational launch.`);
      lines.push("");
      lines.push("7. JOBS & SOCIAL IMPACT");
      lines.push(`The project will create ${employment || "0"} new jobs. Social impact includes economic development and skill creation in ${country}.`);
      lines.push("");
      lines.push(`8. FINANCIAL FORECAST`);
      lines.push(`Expected revenue: ${(parseFloat(revenue) || 0).toLocaleString()} UAH.`);
      lines.push(`Total investment: ${totalInvest.toLocaleString()} UAH. ${hasOwnContrib ? `Own contribution: ${ownNum.toLocaleString()} UAH.` : `No own contribution.`}`);
      lines.push(`External funding: ${externalNeed.toLocaleString()} UAH (grant + loan).`);
      lines.push("");
      lines.push("9. BUDGET");
      lines.push(`CAPEX: ${capexNum.toLocaleString()} UAH — Equipment, construction, installation.`);
      lines.push(`OPEX: ${opexNum.toLocaleString()} UAH — Working capital, operations.`);
      if (hasOwnContrib) {
        lines.push(`Own contribution: ${ownNum.toLocaleString()} UAH`);
      }
      lines.push(`External funding needed: ${externalNeed.toLocaleString()} UAH`);
      lines.push("");
      lines.push("10. RISK ASSESSMENT");
      lines.push(`Market risk: competition and demand variability.`);
      lines.push(`Financial risk: loan repayment obligations — mitigated by grant co-financing reducing leverage.`);
      lines.push(`Operational risk: equipment delivery and construction timelines.`);
      lines.push("");
      lines.push("11. SUSTAINABILITY");
      lines.push(`The project aims for long-term economic sustainability through revenue generation, job creation, and sectoral development.`);
      lines.push("");
      lines.push("DISCLAIMER: This application was generated with AI assistance. Final eligibility is determined by each grant provider or participating bank. Loan approval is subject to bank underwriting decisions.");

      setApplicationText(lines.join("\n"));
    }, 300);
  }

  function downloadApp() {
    const blob = new Blob([applicationText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || "application").replace(/\s+/g, "_").toLowerCase()}_grant_application.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-ink">Application Preview</h3>
          <div className="flex gap-2">
            <button onClick={onBack} className="btn btn-outline btn-sm">← Back</button>
            <button onClick={generateApp} disabled={generating} className="btn btn-outline btn-sm">✨ Generate Application</button>
            <button onClick={downloadApp} disabled={!applicationText || downloading} className="btn btn-primary btn-sm">⬇ Download File</button>
          </div>
        </div>

        {/* Financing summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <Stat value={`${totalInvest.toLocaleString()} UAH`} label="Total Investment" />
          <Stat value={`${ownNum.toLocaleString()} UAH`} label="Own Contribution" />
          <Stat value={`${selectedGrants.length} ✓`} label="Grant Programs" />
          <Stat value={`${selectedLoans.length} ✓`} label="Loan Programs" />
        </div>

        {!applicationText ? (
          <div className="text-center py-12">
            <div className="text-4xl mb-3">📝</div>
            <p className="text-sm text-muted">Click «Generate Application» to create a complete grant application with your financing structure.</p>
          </div>
        ) : (
          <textarea
            value={applicationText}
            readOnly
            className="w-full h-[500px] rounded-lg border border-line px-3 py-2 text-xs font-mono resize-none"
          />
        )}
      </Card>
    </div>
  );
}

/* ============================================================
   Main Wizard
   ============================================================ */

export default function BlendedFinanceWizardPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [step, setStep] = useState<Step>(1);

  // Project data
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [industry, setIndustry] = useState("manufacturing");
  const [country, setCountry] = useState("UA");
  const [capex, setCapex] = useState("");
  const [opex, setOpex] = useState("");
  const [revenue, setRevenue] = useState("");
  const [employment, setEmployment] = useState("");
  const [ownContrib, setOwnContrib] = useState("");
  const [hasOwnContrib, setHasOwnContrib] = useState(false);
  const [timeline, setTimeline] = useState("");

  // Programs
  const [selectedGrants, setSelectedGrants] = useState<any[]>([]);
  const [selectedLoans, setSelectedLoans] = useState<any[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(false);
  const [loansLoading, setLoansLoading] = useState(false);
  // AI additional search — grants with loan co-financing
  const [aiSearching, setAiSearching] = useState(false);
  const [aiResults, setAiResults] = useState<any[]>([]);
  const [aiPlatforms, setAiPlatforms] = useState<string[]>([]);
  const [aiPlatformCounts, setAiPlatformCounts] = useState<Record<string, number>>({});

  // AI additional search handler
  async function runAiSearch() {
    setAiSearching(true);
    try {
      const res = await fetch("/api/v1/ai-cofund-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: desc,
          industry,
          country,
          capex,
          opex,
          ownContrib,
          coFinancingAvailable: hasOwnContrib,
          platforms: aiPlatforms,
        }),
      });
      const data = await res.json();
      setAiResults(data.items || []);
      setAiPlatformCounts(data.platformCounts || {});
    } catch {
      setAiResults([]);
    } finally {
      setAiSearching(false);
    }
  }

  // Application
  const [applicationText, setApplicationText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [searchingCosts, setSearchingCosts] = useState(false);

  // Load programs when entering step 3
  useEffect(() => {
    if (step !== 3) return;
    // Load loan programs
    setLoansLoading(true);
    fetch("/api/v1/loans").then((r) => r.json()).then((d) => {
      const programs = d.programs || [];
      // Enrich with banks
      const banks = d.banks || [];
      const enriched = programs.map((p: any) => ({
        ...p,
        banks: banks.filter((b: any) => b.programId === p.id),
        interestRateMin: d.rules?.[0]?.interestRateMin,
        interestRateMax: d.rules?.[0]?.interestRateMax,
        maxLoanAmount: d.rules?.[0]?.maxLoanAmount,
        loanDurationMinMonths: d.rules?.[0]?.loanDurationMinMonths,
        loanDurationMaxMonths: d.rules?.[0]?.loanDurationMaxMonths,
      }));
      (window as any).__loansList = enriched;
      setLoansLoading(false);
    });

    // Load grants — Ukraine-eligible, worldwide, with co-financing
    setGrantsLoading(true);
    fetch("/api/v1/grants?ua=1&open=1&cofund=1&limit=30").then((r) => r.json()).then((d) => {
      (window as any).__grantsList = d.items || [];
      (window as any).__grantsCount = d.total || 0;
      setGrantsLoading(false);
    });
  }, [step]);

  function toggleGrant(g: any) {
    setSelectedGrants((prev) => prev.some((x) => x.id === g.id) ? prev.filter((x) => x.id !== g.id) : [...prev, g]);
  }
  function toggleLoan(l: any) {
    setSelectedLoans((prev) => prev.some((x) => x.id === l.id) ? prev.filter((x) => x.id !== l.id) : [...prev, l]);
  }

  async function handleStep1Next() {
    // If no CAPEX/OPEX provided, search for equipment costs via API
    if (!capex && !opex) {
      setSearchingCosts(true);
      try {
        const res = await fetch(`/api/v1/equipment-cost-search?q=${encodeURIComponent(desc)}&industry=${industry}`);
        const data = await res.json();
        if (data.capexUAH && data.opexUAH) {
          setCapex(String(data.capexUAH));
          setOpex(String(data.opexUAH));
        } else {
          // Fallback heuristic
          const isLarge = desc.length > 300 || /mill|мільйон|million/i.test(desc);
          setCapex(String(isLarge ? 1500000 : 300000));
          setOpex(String(isLarge ? 500000 : 150000));
        }
      } catch (e) {
        // Fallback heuristic
        const isLarge = desc.length > 300 || /mill|мільйон|million/i.test(desc);
        setCapex(String(isLarge ? 1500000 : 300000));
        setOpex(String(isLarge ? 500000 : 150000));
      } finally {
        setSearchingCosts(false);
      }
    }
    if (!ownContrib && hasOwnContrib) {
      const total = (parseFloat(capex) || 0) + (parseFloat(opex) || 0);
      setOwnContrib(String(Math.round(total * 0.2) || 100000));
    }
    if (!employment) setEmployment("5");
    setStep(2);
  }

  return (
    <div className="w-full mx-auto max-w-4xl space-y-6">
      <SectionTitle title="Blended Finance Wizard" sub="From project description to a ready-to-download grant application — with grant + loan co-financing built in" />

      {/* Step indicator */}
      <div className="flex items-center gap-2 text-xs overflow-x-auto pb-1">
        {([1, 2, 3, 4] as Step[]).map((s, i) => (
          <div key={s} className="flex items-center gap-2 shrink-0">
            <div className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold ${step >= s ? "bg-brand text-white" : "bg-sidebar text-muted"}`}>
              {s}
            </div>
            <span className={`shrink-0 ${step >= s ? "text-ink font-medium" : "text-muted"}`}>{STEP_LABELS[s]}</span>
            {i < 3 && <span className="text-muted ml-2">→</span>}
          </div>
        ))}
      </div>

      {/* Step content */}
      {step === 1 && (
        <Step1 desc={desc} setDesc={setDesc} name={name} setName={setName} industry={industry} setIndustry={setIndustry} country={country} setCountry={setCountry} searchingCosts={searchingCosts} onNext={handleStep1Next} />
      )}
      {step === 2 && (
        <Step2
          name={name} desc={desc} industry={industry} country={country}
          capex={capex} setCapex={setCapex} opex={opex} setOpex={setOpex}
          revenue={revenue} setRevenue={setRevenue} employment={employment} setEmployment={setEmployment}
          ownContrib={ownContrib} setOwnContrib={setOwnContrib} timeline={timeline} setTimeline={setTimeline}
          hasOwnContrib={hasOwnContrib} setHasOwnContrib={setHasOwnContrib}
          onNext={() => setStep(3)} onBack={() => setStep(1)}
        />
      )}
      {step === 3 && (
        <Step3
          name={name} desc={desc} industry={industry} country={country}
          capex={capex} opex={opex} ownContrib={ownContrib} employment={employment} timeline={timeline}
          selectedGrants={selectedGrants} toggleGrant={toggleGrant}
          selectedLoans={selectedLoans} toggleLoan={toggleLoan}
          grantsLoading={grantsLoading} loansLoading={loansLoading}
          aiSearching={aiSearching} aiResults={aiResults} runAiSearch={runAiSearch}
          aiPlatforms={aiPlatforms} aiPlatformCounts={aiPlatformCounts} setAiPlatforms={setAiPlatforms}
          onNext={() => setStep(4)} onBack={() => setStep(2)}
        />
      )}
      {step === 4 && (
        <Step4
          name={name} desc={desc} industry={industry} country={country}
          capex={capex} opex={opex} ownContrib={ownContrib} revenue={revenue} employment={employment} timeline={timeline}
          hasOwnContrib={hasOwnContrib}
          selectedGrants={selectedGrants} selectedLoans={selectedLoans}
          applicationText={applicationText} setApplicationText={setApplicationText}
          generating={generating} downloading={false}
          onBack={() => setStep(3)}
        />
      )}

      {/* Restart */}
      {step === 4 && applicationText && (
        <button onClick={() => { setStep(1); setDesc(""); setName(""); setCapex(""); setOpex(""); setHasOwnContrib(false); setOwnContrib(""); setSelectedGrants([]); setSelectedLoans([]); setApplicationText(""); setAiResults([]); setAiPlatforms([]); setAiPlatformCounts({}); }} className="btn btn-outline btn-sm w-full">
          ↻ Start a new project
        </button>
      )}
    </div>
  );
}
