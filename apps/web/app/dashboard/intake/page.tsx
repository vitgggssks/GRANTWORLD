"use client";
import { useState, useEffect } from "react";
import { Card, SectionTitle, Stat, EmptyState } from "@/components/ui";

const DEMO_IDEAS = [
  { name: "Біопосуд", desc: "виробнича лінія €180,000", investment: 180000, currency: "EUR" },
  { name: "Реабілітаційно-оздоровчий центр", desc: "3.5 млн UAH", investment: 3500000, currency: "UAH" },
  { name: "Крафтова сироварня", desc: "€120,000", investment: 120000, currency: "EUR" },
];

const INDUSTRIES = ["manufacturing", "agricultural_processing", "trade", "services", "transport", "it", "energy", "construction", "healthcare", "education"];
const NACE_CODES = ["C", "C10-C12", "C13-C15", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];

export default function IntakePage() {
  const [desc, setDesc] = useState("");
  const [projectName, setProjectName] = useState("");
  const [country, setCountry] = useState("UA");
  const [region, setRegion] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [legalEntity, setLegalEntity] = useState("");
  const [industry, setIndustry] = useState("manufacturing");
  const [naceCode, setNaceCode] = useState("C");
  const [kved, setKved] = useState("");
  const [timeline, setTimeline] = useState("");

  // Budget fields
  const [capex, setCapex] = useState("");
  const [opex, setOpex] = useState("");
  const [revenue, setRevenue] = useState("");
  const [employment, setEmployment] = useState("");
  const [ownContribution, setOwnContribution] = useState("");

  const [passport, setPassport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function generatePassport() {
    setError("");
    setLoading(true);
    try {
      const totalInvestment = (parseFloat(capex) || 0) + (parseFloat(opex) || 0);
      const aiRecs = generateAIRecommendation(parseFloat(capex) || 0, parseFloat(opex) || 0, industry, parseFloat(employment) || 0);
      const passportData = {
        name: projectName || desc.slice(0, 40) || "New Project",
        description: desc,
        country, region, municipality, legalEntity, industry, naceCode,
        kvedCodes: kved ? kved.split(",").map((s) => s.trim()).filter(Boolean) : [],
        budget: {
          totalInvestment, currency: "UAH",
          capex: parseFloat(capex) || 0, opex: parseFloat(opex) || 0,
          expectedRevenue: parseFloat(revenue) || 0,
          operatingCosts: 0, employmentCreation: parseFloat(employment) || 0,
          ownContribution: parseFloat(ownContribution) || 0,
          requiredExternalFunding: Math.max(0, totalInvestment - (parseFloat(ownContribution) || 0)),
        },
        expenses: buildDefaultExpenses(parseFloat(capex) || 0, parseFloat(opex) || 0),
        timeline,
        aiRecommendations: aiRecs,
      };

      // Save to backend
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(passportData),
      });
      const saved = await res.json();
      setPassport(saved);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }

  async function loadProjects() {
    const res = await fetch("/api/v1/projects");
    const data = await res.json();
    const list = data.projects || [];
    if (list.length > 0 && !passport) setPassport(list[0]);
  }

  useEffect(() => { loadProjects(); }, []);

  function buildDefaultExpenses(capexAmt: number, opexAmt: number) {
    const expenses = [];
    if (capexAmt > 0) {
      expenses.push({
        id: "exp_capex_equip", description: "Equipment", category: "capex",
        amount: capexAmt * 0.6, currency: "UAH", eligibleSources: ["grant", "loan"],
        allocatedGrant: 0, allocatedLoan: 0, founderContribution: 0, remainingBalance: capexAmt * 0.6,
      });
      expenses.push({
        id: "exp_capex_constr", description: "Construction & Installation", category: "capex",
        amount: capexAmt * 0.4, currency: "UAH", eligibleSources: ["grant", "loan"],
        allocatedGrant: 0, allocatedLoan: 0, founderContribution: 0, remainingBalance: capexAmt * 0.4,
      });
    }
    if (opexAmt > 0) {
      expenses.push({
        id: "exp_opex_wc", description: "Working Capital", category: "opex",
        amount: opexAmt, currency: "UAH", eligibleSources: ["loan", "equity"],
        allocatedGrant: 0, allocatedLoan: 0, founderContribution: 0, remainingBalance: opexAmt,
      });
    }
    return expenses;
  }

  function generateAIRecommendation(capexAmt: number, opexAmt: number, ind: string, jobs: number) {
    const parts = [];
    if (capexAmt > 0) parts.push(`Your project has ${capexAmt.toLocaleString()} UAH in CAPEX. Equipment and construction expenses are typically eligible for both grant programs and the 5-7-9% state-supported loan.`);
    if (opexAmt > 0) parts.push(`Working capital of ${opexAmt.toLocaleString()} UAH may qualify for 5-7-9% working capital financing, depending on the bank's conditions.`);
    if (jobs > 0) parts.push(`Creating ${jobs} jobs increases eligibility for employment-focused grant programs.`);
    parts.push(`Industry "${ind}" may qualify for sector-specific grants. Check eligibility in the Global Grants catalog and the Capital Stack module.`);
    parts.push("DISCLAIMER: AI recommendations are preliminary. Final eligibility is determined by each grant provider or participating bank.");
    return parts.join(" ");
  }

  return (
    <div className="w-full mx-auto max-w-3xl space-y-6">
      <SectionTitle title="AI Project Intake" sub="Describe your business idea — get a structured Project Passport with AI recommendations" />

      {!passport ? (
        <Card className="card-pad space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Business idea description</label>
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Describe your business project: what you want to build, scale, or produce..."
              className="w-full rounded-lg border border-line px-3 py-2 text-sm bg-surface focus:ring-2 focus:ring-brand/30 focus:border-brand"
              rows={4}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Project name</label>
              <input value={projectName} onChange={(e) => setProjectName(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. BioFood Production Line" />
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
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Region</label>
              <input value={region} onChange={(e) => setRegion(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. Kyiv Oblast" />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Municipality</label>
              <input value={municipality} onChange={(e) => setMunicipality(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. Kyiv" />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Legal entity</label>
              <input value={legalEntity} onChange={(e) => setLegalEntity(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. LLC, PET" />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Industry</label>
              <select value={industry} onChange={(e) => setIndustry(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
                {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">NACE 2.1</label>
              <select value={naceCode} onChange={(e) => setNaceCode(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
                {NACE_CODES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">KVED codes (comma-separated)</label>
              <input value={kved} onChange={(e) => setKved(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. 10.20.1, 10.41.1" />
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <h3 className="text-sm font-semibold text-ink mb-3">Financial Overview (UAH)</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
                <input type="number" value={ownContribution} onChange={(e) => setOwnContribution(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Expected revenue</label>
                <input type="number" value={revenue} onChange={(e) => setRevenue(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Employment creation</label>
                <input type="number" value={employment} onChange={(e) => setEmployment(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
              </div>
              <div>
                <label className="block text-xs text-muted mb-1">Implementation timeline</label>
                <input value={timeline} onChange={(e) => setTimeline(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="e.g. 12 months" />
              </div>
            </div>
          </div>

          {error && <div className="text-sm text-bad bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>}

          <button onClick={generatePassport} disabled={loading || !desc} className="btn btn-primary">
            {loading ? "Generating..." : "Generate Project Passport"}
          </button>

          <div className="text-xs text-muted bg-sidebar rounded-lg p-3 mt-2">
            <strong>Demo ideas:</strong>
            <div className="flex flex-wrap gap-2 mt-2">
              {DEMO_IDEAS.map((d) => (
                <button
                  key={d.name}
                  onClick={() => { setProjectName(d.name); setDesc(d.desc); setCapex(String(Math.round(d.investment * 0.7))); setOpex(String(Math.round(d.investment * 0.3))); }}
                  className="btn btn-outline btn-sm"
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="card-pad space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="h-section">{passport.name}</h2>
              <p className="sub-section">{passport.description}</p>
            </div>
            <button onClick={() => { setPassport(null); setDesc(""); setProjectName(""); }} className="btn btn-outline btn-sm">← New intake</button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat value={passport.country} label="Country" />
            <Stat value={passport.region || "—"} label="Region" />
            <Stat value={passport.industry} label="Industry" />
            <Stat value={passport.naceCode} label="NACE" />
            <Stat value={`${(passport.budget.capex || 0).toLocaleString()} UAH`} label="CAPEX" />
            <Stat value={`${(passport.budget.opex || 0).toLocaleString()} UAH`} label="OPEX" />
            <Stat value={`${(passport.budget.totalInvestment || 0).toLocaleString()} UAH`} label="Total Investment" />
            <Stat value={`${(passport.budget.requiredExternalFunding || 0).toLocaleString()} UAH`} label="External Funding" />
          </div>

          {passport.aiRecommendations && (
            <Card className="card-pad bg-brand-soft border-brand/20">
              <h3 className="text-sm font-semibold text-brand mb-2">🤖 AI Recommendations</h3>
              <p className="text-sm text-ink">{passport.aiRecommendations}</p>
            </Card>
          )}

          <div className="flex gap-2 flex-wrap">
            <a href={`/dashboard/capital-stack?projectId=${passport.id}`} className="btn btn-primary btn-sm">Open Capital Stack →</a>
            <a href={`/dashboard/applications?projectId=${passport.id}`} className="btn btn-outline btn-sm">Application Studio</a>
            <a href={`/dashboard/tracker?projectId=${passport.id}`} className="btn btn-outline btn-sm">Application Tracker</a>
          </div>
        </Card>
      )}
    </div>
  );
}
