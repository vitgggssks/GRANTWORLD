"use client";
import { useState, useEffect, useMemo } from "react";
import { Card, SectionTitle, Stat, EmptyState } from "@/components/ui";
import { computeCapitalStack, validateAllExpenses, runSimulation, calculateMonthlyPayment } from "@/lib/finance";

const COLORS: Record<string, string> = {
  grant: "bg-emerald-500",
  loan: "bg-indigo-500",
  equity: "bg-brand",
  other: "bg-amber-500",
};
const LABELS: Record<string, string> = {
  grant: "Grant",
  loan: "Loan 5-7-9%",
  equity: "Founder Equity",
  other: "Other",
};

/** Route-based guidance for the selected financing combination */
function RouteDisplay({ types }: { types: { grant: boolean; loan: boolean; equity: boolean } }) {
  const combos = Number(types.grant) + Number(types.loan) + Number(types.equity);
  if (combos === 0) {
    return (
      <div className="mt-4 rounded-lg border border-line bg-sidebar p-3 text-xs text-muted">
        ⚠ Select at least one financing source to see application routes.
      </div>
    );
  }
  const isMain = types.grant && types.loan;

  // Build route list based on selected combination
  const routes: { title: string; desc: string; badge: string; badgeCls: string }[] = [];

  if (types.grant && types.loan) {
    routes.push({
      title: "Grant + Loan (Primary Route)",
      desc: "Combine a non-repayable grant with a 5-7-9% state-supported loan. Apply for grants first or in parallel, then secure a bank loan for the remaining gap. This is the most common blended finance structure.",
      badge: "MAIN",
      badgeCls: "bg-emerald-100 text-emerald-800",
    });
  }
  if (types.grant && !types.loan) {
    routes.push({
      title: "Grant Only",
      desc: "Pursue non-repayable grant funding. Prepare a strong grant application in the Application Studio and submit through the tracker.",
      badge: "STANDARD",
      badgeCls: "bg-emerald-100 text-emerald-800",
    });
  }
  if (types.loan && !types.grant) {
    routes.push({
      title: "Loan Only",
      desc: "Secure a 5-7-9% state-supported bank loan. Run the eligibility checker on the Loans page and prepare your documentation.",
      badge: "STANDARD",
      badgeCls: "bg-indigo-100 text-indigo-800",
    });
  }
  if (types.grant && types.loan && types.equity) {
    routes.push({
      title: "Full Stack: Grant + Loan + Equity",
      desc: "Maximise funding by combining grant, affordable loan, and founder equity. Allocate expenses across all three sources in the expense table below — each expense must not exceed its total amount.",
      badge: "FULL STACK",
      badgeCls: "bg-brand-soft text-brand",
    });
  }
  if (types.equity && !types.grant && !types.loan) {
    routes.push({
      title: "Equity Only",
      desc: "Self-fund through founder or investor equity. No external application needed — record your contribution in the Capital Stack below.",
      badge: "SELF-FUND",
      badgeCls: "bg-brand-soft text-brand",
    });
  }
  if (types.grant && types.equity && !types.loan) {
    routes.push({
      title: "Grant + Equity",
      desc: "Combine non-repayable grant funding with your own equity. Apply for grants and cover the remainder with equity contribution.",
      badge: "HYBRID",
      badgeCls: "bg-emerald-100 text-emerald-800",
    });
  }
  if (types.loan && types.equity && !types.grant) {
    routes.push({
      title: "Loan + Equity",
      desc: "Combine a 5-7-9% loan with equity contribution. No grant application needed — focus on bank eligibility and your equity share.",
      badge: "HYBRID",
      badgeCls: "bg-indigo-100 text-indigo-800",
    });
  }

  return (
    <div className="mt-4 space-y-2">
      {routes.map((r) => (
        <div
          key={r.title}
          className={`rounded-lg border p-3 ${isMain && r.badge === "MAIN" ? "border-emerald-200 bg-emerald-50/50" : "border-line bg-sidebar"}`}
        >
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${r.badgeCls}`}>{r.badge}</span>
            <span className="text-sm font-semibold text-ink">{r.title}</span>
          </div>
          <p className="text-xs text-muted">{r.desc}</p>
        </div>
      ))}
    </div>
  );
}

export default function CapitalStackPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [stacks, setStacks] = useState<any[]>([]);
  const [activeStack, setActiveStack] = useState<any>(null);
  const [strategy, setStrategy] = useState<string>("parallel");
  const [types, setTypes] = useState<{ grant: boolean; loan: boolean; equity: boolean }>({ grant: true, loan: true, equity: false });
  const [newSource, setNewSource] = useState({ name: "", type: "grant", amount: "", interestRate: "", loanTermMonths: "" });
  const [simParams, setSimParams] = useState({ grantAmount: "", loanAmount: "", loanRate: "7", loanTerm: "36", equity: "", ownContrib: "", total: "" });

  useEffect(() => {
    fetch("/api/v1/projects").then((r) => r.json()).then((d) => {
      setProjects(d.projects || []);
      const pid = searchParams?.projectId || d.projects?.[0]?.id;
      if (pid) setSelectedProject(pid);
    });
  }, []);

  useEffect(() => {
    if (!selectedProject) return;
    fetch(`/api/v1/capital-stack?projectId=${selectedProject}`).then((r) => r.json()).then((d) => {
      setStacks(d.capitalStacks || []);
      const s = d.capitalStacks?.[0];
      if (s) { setActiveStack(s); setStrategy(s.strategy); }
    });
  }, [selectedProject]);

  const project = projects.find((p) => p.id === selectedProject);

  const stackData = useMemo(() => {
    if (!activeStack || !project) return null;
    return computeCapitalStack(activeStack, project.budget?.totalInvestment || 0);
  }, [activeStack, project]);

  const expenseValidation = useMemo(() => {
    if (!project) return { valid: true, errors: [] };
    return validateAllExpenses(project.expenses || []);
  }, [project]);

  const simResult = useMemo(() => {
    const total = parseFloat(simParams.total) || (project?.budget?.totalInvestment || 0);
    const grant = parseFloat(simParams.grantAmount) || 0;
    const loan = parseFloat(simParams.loanAmount) || 0;
    const equity = parseFloat(simParams.equity) || 0;
    const own = parseFloat(simParams.ownContrib) || 0;
    if (total === 0) return null;
    return runSimulation(total, grant, loan, parseFloat(simParams.loanRate) || 0, parseInt(simParams.loanTerm) || 36, equity, own, project?.budget?.employmentCreation || 0);
  }, [simParams, project]);

  async function addSource() {
    if (!activeStack || !newSource.name || !newSource.amount) return;
    const sources = [...activeStack.sources, {
      id: `src_${Date.now()}`,
      name: newSource.name,
      type: newSource.type,
      amount: parseFloat(newSource.amount),
      currency: "UAH",
      interestRate: newSource.type === "loan" ? parseFloat(newSource.interestRate) : null,
      loanTermMonths: newSource.type === "loan" ? parseInt(newSource.loanTermMonths) : null,
      repaymentType: newSource.type === "grant" ? "non_repayable" : newSource.type === "loan" ? "repayable" : "equity",
      notes: "",
      enabled: true,
    }];
    const updated = { ...activeStack, sources };
    await fetch("/api/v1/capital-stack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    setActiveStack(updated);
    setNewSource({ name: "", type: "grant", amount: "", interestRate: "", loanTermMonths: "" });
  }

  async function removeSource(id: string) {
    if (!activeStack) return;
    const sources = activeStack.sources.filter((s: any) => s.id !== id);
    const updated = { ...activeStack, sources };
    await fetch("/api/v1/capital-stack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    setActiveStack(updated);
  }

  async function saveStack() {
    if (!activeStack) return;
    const payload = { ...activeStack, strategy };
    await fetch("/api/v1/capital-stack", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  if (!selectedProject) return <EmptyState title="No projects yet" sub="Create a project in AI Project Intake first." action={<a href="/dashboard/intake" className="btn btn-primary btn-sm">Go to Intake</a>} />;

  return (
    <div className="w-full mx-auto max-w-4xl space-y-6">
      <SectionTitle title="Capital Stack" sub="Blended finance orchestration — Grant + Loan as the primary route, with Equity as an option" />

      {/* Project selector */}
      <Card className="card-pad">
        <label className="block text-sm font-medium text-ink mb-2">Active project</label>
        <select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="w-full max-w-md rounded-lg border border-line px-3 py-2 text-sm">
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Card>

      {/* Strategy selector */}
      <Card className="card-pad">
        <h3 className="text-sm font-semibold text-ink mb-3">Financing Strategy</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            { id: "grant_first", label: "Grant First", desc: "Apply for grants, then loan" },
            { id: "loan_first", label: "Loan First", desc: "Secure bank loan, then grants" },
            { id: "parallel", label: "Parallel", desc: "Divide expenses between sources" },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => setStrategy(s.id)}
              className={`text-left rounded-lg border p-3 transition-colors ${strategy === s.id ? "border-brand bg-brand-soft" : "border-line hover:bg-sidebar"}`}
            >
              <div className="text-sm font-semibold text-ink">{s.label}</div>
              <div className="text-xs text-muted mt-1">{s.desc}</div>
            </button>
          ))}
        </div>
        <button onClick={saveStack} className="btn btn-primary btn-sm mt-3">Save Strategy</button>
      </Card>

      {/* Financing Type selector — Grant / Loan / Equity */}
      <Card className="card-pad">
        <h3 className="text-sm font-semibold text-ink mb-2">Financing Sources — Select What to Apply For</h3>
        <p className="text-xs text-muted mb-4">Pick the financing instruments you want to pursue. Different combinations unlock different application routes.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className={`flex flex-col items-start gap-2 rounded-lg border p-3 cursor-pointer transition-colors ${types.grant ? "border-emerald-300 bg-emerald-50/60" : "border-line hover:bg-sidebar"}`}>
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={types.grant} onChange={(e) => setTypes({ ...types, grant: e.target.checked })} className="w-4 h-4 accent-emerald-600" />
              <span className="text-sm font-semibold text-ink">🎯 Grant</span>
            </div>
            <span className="text-xs text-muted">Non-repayable funding from grant programs</span>
          </label>
          <label className={`flex flex-col items-start gap-2 rounded-lg border p-3 cursor-pointer transition-colors ${types.loan ? "border-indigo-300 bg-indigo-50/60" : "border-line hover:bg-sidebar"}`}>
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={types.loan} onChange={(e) => setTypes({ ...types, loan: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
              <span className="text-sm font-semibold text-ink">🏦 Loan 5-7-9%</span>
            </div>
            <span className="text-xs text-muted">State-supported affordable bank lending</span>
          </label>
          <label className={`flex flex-col items-start gap-2 rounded-lg border p-3 cursor-pointer transition-colors ${types.equity ? "border-brand-300 bg-brand-soft" : "border-line hover:bg-sidebar"}`}>
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={types.equity} onChange={(e) => setTypes({ ...types, equity: e.target.checked })} className="w-4 h-4 accent-brand" />
              <span className="text-sm font-semibold text-ink">💼 Equity</span>
            </div>
            <span className="text-xs text-muted">Founder / investor equity contribution</span>
          </label>
        </div>

        {/* Application route display */}
        <RouteDisplay types={types} />
      </Card>

      {/* Capital Stack Visualization */}
      {stackData && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat value={`${stackData.totalGrant.toLocaleString()} UAH`} label="Grant Financing" hint={`${stackData.grantShare}%`} />
            <Stat value={`${stackData.totalLoan.toLocaleString()} UAH`} label="Loan Financing" hint="5-7-9%" />
            <Stat value={`${stackData.totalEquity.toLocaleString()} UAH`} label="Founder Equity" />
            <Stat value={`${stackData.financingGap.toLocaleString()} UAH`} label="Funding Gap" hint={stackData.financingGap > 0 ? "Needs more" : "Fully funded"} />
          </div>

          <Card className="card-pad">
            <h3 className="text-sm font-semibold text-ink mb-4">Capital Stack Visualization</h3>
            <div className="space-y-3">
              {activeStack?.sources?.filter((s: any) => s.enabled).map((s: any) => {
                const total = activeStack.sources.filter((x: any) => x.enabled).reduce((sum: number, x: any) => sum + x.amount, 0);
                const pct = total > 0 ? (s.amount / total) * 100 : 0;
                return (
                  <div key={s.id} className="flex items-center gap-2 sm:gap-3">
                    <div className="text-xs sm:text-sm text-ink shrink-0 w-16 sm:w-28">{LABELS[s.type] || s.type}</div>
                    <div className="flex-1 min-w-0 h-7 sm:h-8 rounded-lg overflow-hidden flex">
                      <div className={`${COLORS[s.type]} flex items-center justify-center text-white text-[10px] sm:text-xs font-medium`} style={{ width: `${pct}%` }}>
                        {pct > 10 ? `${pct.toFixed(1)}%` : ""}
                      </div>
                    </div>
                    <div className="text-xs text-right text-ink shrink-0 w-20 sm:w-24">{s.amount.toLocaleString()} UAH</div>
                    <button onClick={() => removeSource(s.id)} className="text-muted hover:text-bad shrink-0 text-sm">✕</button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Financial Summary */}
          <Card className="card-pad">
            <h3 className="text-sm font-semibold text-ink mb-4">Financial Summary</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Stat value={`${stackData.monthlyLoanPayment.toLocaleString()} UAH`} label="Monthly Loan Payment" />
              <Stat value={`${stackData.totalRepayment.toLocaleString()} UAH`} label="Total Repayment" />
              <Stat value={`${stackData.estimatedInterestCost.toLocaleString()} UAH`} label="Estimated Interest" />
              <Stat value={`${stackData.repayableCapital.toLocaleString()} UAH`} label="Repayable Capital" />
              <Stat value={`${stackData.nonRepayableCapital.toLocaleString()} UAH`} label="Non-Repayable Capital" />
              <Stat value={stackData.debtToEquityRatio} label="Debt-to-Equity Ratio" />
            </div>
          </Card>

          {/* Add source */}
          <Card className="card-pad">
            <h3 className="text-sm font-semibold text-ink mb-3">Add Financing Source</h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input value={newSource.name} onChange={(e) => setNewSource({ ...newSource, name: e.target.value })} placeholder="Name" className="rounded-lg border border-line px-3 py-2 text-sm" />
              <select value={newSource.type} onChange={(e) => setNewSource({ ...newSource, type: e.target.value })} className="rounded-lg border border-line px-3 py-2 text-sm">
                <option value="grant">Grant</option>
                <option value="loan">Loan</option>
                <option value="equity">Equity</option>
                <option value="other">Other</option>
              </select>
              <input type="number" value={newSource.amount} onChange={(e) => setNewSource({ ...newSource, amount: e.target.value })} placeholder="Amount UAH" className="rounded-lg border border-line px-3 py-2 text-sm" />
              {newSource.type === "loan" && <input type="number" value={newSource.interestRate} onChange={(e) => setNewSource({ ...newSource, interestRate: e.target.value })} placeholder="Rate %" className="rounded-lg border border-line px-3 py-2 text-sm" />}
              {newSource.type === "loan" && <input type="number" value={newSource.loanTermMonths} onChange={(e) => setNewSource({ ...newSource, loanTermMonths: e.target.value })} placeholder="Term mo" className="rounded-lg border border-line px-3 py-2 text-sm" />}
            </div>
            <button onClick={addSource} className="btn btn-primary btn-sm mt-3">+ Add Source</button>
          </Card>
        </>
      )}

      {/* Expense allocation */}
      {project && (
        <Card className="card-pad">
          <h3 className="text-sm font-semibold text-ink mb-3">Expense Allocation</h3>
          {!expenseValidation.valid && (
            <div className="text-sm text-bad bg-red-50 border border-red-200 rounded-lg p-2 mb-3">
              ⚠ Validation errors: {expenseValidation.errors.length} found
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-2 pr-3">Expense</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Grant</th>
                  <th className="py-2 pr-3">Loan</th>
                  <th className="py-2 pr-3">Founder</th>
                  <th className="py-2 pr-3">Balance</th>
                </tr>
              </thead>
              <tbody>
                {(project.expenses || []).map((e: any) => (
                  <tr key={e.id} className="border-b border-line">
                    <td className="py-2 pr-3 text-ink">{e.description}</td>
                    <td className="py-2 pr-3 text-muted text-xs">{e.category}</td>
                    <td className="py-2 pr-3">{e.amount.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-emerald-700">{e.allocatedGrant}</td>
                    <td className="py-2 pr-3 text-indigo-700">{e.allocatedLoan}</td>
                    <td className="py-2 pr-3 text-brand">{e.founderContribution}</td>
                    <td className="py-2 pr-3 text-amber-700">{e.remainingBalance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Financial Simulator */}
      <Card className="card-pad">
        <h3 className="text-sm font-semibold text-ink mb-4">Financial Simulator</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          <div>
            <label className="block text-xs text-muted mb-1">Total Investment (UAH)</label>
            <input type="number" value={simParams.total} onChange={(e) => setSimParams({ ...simParams, total: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder={project?.budget?.totalInvestment?.toString() || "0"} />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Grant Amount</label>
            <input type="number" value={simParams.grantAmount} onChange={(e) => setSimParams({ ...simParams, grantAmount: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Loan Amount</label>
            <input type="number" value={simParams.loanAmount} onChange={(e) => setSimParams({ ...simParams, loanAmount: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Loan Rate (%)</label>
            <input type="number" value={simParams.loanRate} onChange={(e) => setSimParams({ ...simParams, loanRate: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="7" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Loan Term (months)</label>
            <input type="number" value={simParams.loanTerm} onChange={(e) => setSimParams({ ...simParams, loanTerm: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="36" />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">Own Contribution</label>
            <input type="number" value={simParams.ownContrib} onChange={(e) => setSimParams({ ...simParams, ownContrib: e.target.value })} className="w-full rounded-lg border border-line px-3 py-2 text-sm" placeholder="0" />
          </div>
        </div>
        {simResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat value={`${simResult.monthlyPayment.toLocaleString()} UAH`} label="Monthly Payment" />
            <Stat value={`${simResult.totalInterest.toLocaleString()} UAH`} label="Total Interest" />
            <Stat value={`${simResult.financingGap.toLocaleString()} UAH`} label="Financing Gap" />
            <Stat value={`${simResult.grantShare}%`} label="Grant Share" />
          </div>
        )}
      </Card>
    </div>
  );
}
