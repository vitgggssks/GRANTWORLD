"use client";
import { useState, useEffect } from "react";
import { Card, SectionTitle, Stat, EmptyState } from "@/components/ui";

export default function LoansPage() {
  const [programs, setPrograms] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [banks, setBanks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkResult, setCheckResult] = useState<any>(null);
  const [checkLoading, setCheckLoading] = useState(false);

  // Eligibility check form
  const [checkCountry, setCheckCountry] = useState("UA");
  const [checkIndustry, setCheckIndustry] = useState("manufacturing");
  const [checkAmount, setCheckAmount] = useState("");
  const [checkPurpose, setCheckPurpose] = useState("equipment_purchase");
  const [checkCollateral, setCheckCollateral] = useState(true);

  useEffect(() => {
    fetch("/api/v1/loans").then((r) => r.json()).then((d) => {
      setPrograms(d.programs || []);
      setRules(d.rules || []);
      setBanks(d.banks || []);
      setLoading(false);
    });
  }, []);

  async function runCheck() {
    setCheckLoading(true);
    setCheckResult(null);
    const res = await fetch("/api/v1/loans?check=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ruleId: rules[0]?.id,
        country: checkCountry,
        industry: checkIndustry,
        loanAmount: parseFloat(checkAmount) || 0,
        loanPurpose: checkPurpose,
        hasCollateral: checkCollateral,
      }),
    });
    setCheckResult(await res.json());
    setCheckLoading(false);
  }

  if (loading) return <div className="text-muted">Loading...</div>;

  const program = programs[0];
  const rule = rules[0];

  return (
    <div className="w-full mx-auto max-w-3xl space-y-6">
      <SectionTitle title="Affordable Loans 5-7-9%" sub="Ukrainian state-supported lending — program overview, bank comparison, and eligibility checker" />

      {/* Disclaimer */}
      <Card className="card-pad border-amber-200 bg-amber-50/50">
        <div className="flex items-start gap-2">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="text-sm font-semibold text-amber-800">DEMO DATA — Verify current conditions</p>
            <p className="text-xs text-amber-700 mt-1">
              Interest rates, lending limits, and bank conditions shown are demo data for illustration.
              Always verify current program rules with the National Bank of Ukraine and participating banks.
              Final eligibility and credit approval are determined solely by the participating bank.
            </p>
          </div>
        </div>
      </Card>

      {/* Program overview */}
      {program && (
        <Card className="card-pad">
          <h2 className="text-lg font-bold text-ink mb-2">{program.name}</h2>
          <p className="text-sm text-muted mb-4">{program.description}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <Stat value={rule ? `${rule.interestRateMin}-${rule.interestRateMax}%` : "—"} label="Interest Rate" />
            <Stat value={rule ? `${(rule.maxLoanAmount / 1000000).toFixed(0)}M UAH` : "—"} label="Max Loan" />
            <Stat value={rule ? `${rule.loanDurationMinMonths}-${rule.loanDurationMaxMonths} mo` : "—"} label="Duration" />
            <Stat value={rule?.collateralRequired ? "Required" : "Not required"} label="Collateral" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <div>
              <h3 className="text-sm font-semibold text-ink mb-2">Eligible Purposes</h3>
              <ul className="space-y-1">
                {rule?.eligiblePurposes.map((p: string) => (
                  <li key={p} className="text-sm text-muted">• {p.replace(/_/g, " ")}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink mb-2">Required Documents</h3>
              <ul className="space-y-1">
                {rule?.requiredDocuments.map((d: string) => (
                  <li key={d} className="text-sm text-muted">• {d}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* Bank comparison */}
      <Card className="card-pad">
        <h2 className="text-lg font-bold text-ink mb-4">Bank Comparison</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-2 pr-3">Bank</th>
                <th className="py-2 pr-3">Rate</th>
                <th className="py-2 pr-3">Max Loan</th>
                <th className="py-2 pr-3">Term</th>
                <th className="py-2 pr-3">Collateral</th>
              </tr>
            </thead>
            <tbody>
              {banks.map((b) => (
                <tr key={b.id} className="border-b border-line">
                  <td className="py-2 pr-3 font-medium text-ink">{b.bankName}</td>
                  <td className="py-2 pr-3 text-indigo-700">{b.interestRate}%</td>
                  <td className="py-2 pr-3">{(b.maxLoanAmount / 1000000).toFixed(0)}M UAH</td>
                  <td className="py-2 pr-3">{b.loanTermMonths} mo</td>
                  <td className="py-2 pr-3 text-muted text-xs">{b.collateralRequirements}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Eligibility Checker */}
      <Card className="card-pad">
        <h2 className="text-lg font-bold text-ink mb-4">Rule-Based Eligibility Checker</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div>
            <label className="block text-xs text-muted mb-1">Country</label>
            <select value={checkCountry} onChange={(e) => setCheckCountry(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
              <option value="UA">Ukraine</option>
              <option value="PL">Poland</option>
              <option value="DE">Germany</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Industry</label>
            <select value={checkIndustry} onChange={(e) => setCheckIndustry(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
              {rule?.eligibleSectors.map((s: string) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Loan amount (UAH)</label>
            <input type="number" value={checkAmount} onChange={(e) => setCheckAmount(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. 1000000" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Loan purpose</label>
            <select value={checkPurpose} onChange={(e) => setCheckPurpose(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
              {rule?.eligiblePurposes.map((p: string) => <option key={p} value={p}>{p.replace(/_/g, " ")}</option>)}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm mb-4">
          <input type="checkbox" checked={checkCollateral} onChange={(e) => setCheckCollateral(e.target.checked)} className="rounded" />
          <span>I have collateral to offer</span>
        </label>

        <button onClick={runCheck} disabled={checkLoading} className="btn btn-primary">
          {checkLoading ? "Checking..." : "Check Eligibility"}
        </button>

        {checkResult && (
          <div className="mt-4 space-y-2">
            <div className={`rounded-lg p-3 ${checkResult.eligible ? "bg-emerald-50 border border-emerald-200" : "bg-red-50 border border-red-200"}`}>
              <p className={`text-sm font-semibold ${checkResult.eligible ? "text-emerald-800" : "text-red-800"}`}>
                {checkResult.eligible ? "✓ Preliminary eligibility: YES" : "✗ Preliminary eligibility: NO"}
              </p>
              <p className="text-xs text-muted mt-1">
                This is an AI-generated preliminary assessment. Final eligibility and credit approval are determined by the participating bank.
              </p>
            </div>
            {checkResult.reasons?.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-ink mb-1">Check results</h4>
                <ul className="space-y-1">
                  {checkResult.reasons.map((r: string, i: number) => (
                    <li key={i} className="text-sm text-ink">✓ {r}</li>
                  ))}
                </ul>
              </div>
            )}
            {checkResult.warnings?.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-amber-700 mb-1">Warnings</h4>
                <ul className="space-y-1">
                  {checkResult.warnings.map((w: string, i: number) => (
                    <li key={i} className="text-sm text-amber-700">⚠ {w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
