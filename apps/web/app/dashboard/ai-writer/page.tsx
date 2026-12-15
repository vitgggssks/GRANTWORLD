"use client";
import { useState, useEffect, useRef } from "react";
import { Card, SectionTitle, EmptyState } from "@/components/ui";

/* ============================================================
   External AI Writer Bridge — with Specialized Service workflow
   (Stefania, ChatGPT, Claude, etc.)
   Steps: generate prompt → download file → upload result → integrate
   ============================================================ */

const SERVICES = [
  { id: "stefania", label: "Stefania (Український)", hint: "Ukrainian grant-writing service" },
  { id: "custom", label: "Custom / Other", hint: "Any external AI writer" },
];

export default function AiWriterPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [grants, setGrants] = useState<any[]>([]);
  const [selectedGrant, setSelectedGrant] = useState("");
  const [exports, setExports] = useState<any[]>([]);
  const [imports, setImports] = useState<any[]>([]);
  const [prompt, setPrompt] = useState("");
  const [importText, setImportText] = useState("");
  const [service, setService] = useState("stefania");
  const [downloading, setDownloading] = useState(false);
  const [capitalStack, setCapitalStack] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/v1/projects").then((r) => r.json()).then((d) => {
      setProjects(d.projects || []);
      const pid = searchParams?.projectId || d.projects?.[0]?.id;
      if (pid) setSelectedProject(pid);
    });
    fetch("/api/v1/grants?limit=50").then((r) => r.json()).then((d) => setGrants(d.items || []));
  }, []);

  useEffect(() => {
    if (!selectedProject) return;
    fetch(`/api/v1/ai-bridge?projectId=${selectedProject}`).then((r) => r.json()).then((d) => {
      setExports(d.exports || []);
      setImports(d.imports || []);
    });
    // Load capital stack for co-financing details
    fetch(`/api/v1/capital-stack?projectId=${selectedProject}`).then((r) => r.json()).then((d) => {
      const stack = d.capitalStacks?.[0];
      if (stack) setCapitalStack(stack);
      else setCapitalStack(null);
    });
  }, [selectedProject]);

  const project = projects.find((p) => p.id === selectedProject);
  const selectedGrantData = grants.find((g) => g.id === selectedGrant);

  function generatePrompt() {
    if (!project) return "";
    const grant = selectedGrantData;
    const svc = SERVICES.find((s) => s.id === service);
    const sources = capitalStack?.sources || [];
    const enabledSources = sources.filter((s: any) => s.enabled !== false);
    const loanSource = enabledSources.find((s: any) => s.type === "loan");
    const grantSource = enabledSources.find((s: any) => s.type === "grant");
    const equitySource = enabledSources.find((s: any) => s.type === "equity");

    let p = `# Заявка на грант з банківським співфінансуванням
# Для сервісу: ${svc?.label || "AI"}
# Дата: ${new Date().toISOString().split("T")[0]}

`;

    // ===== Project Passport =====
    p += `# 1. Дані проєкту (Project Passport)\n`;
    p += `Назва проєкту: ${project.name}\n`;
    p += `Опис проєкту: ${project.description}\n`;
    p += `Країна: ${project.country}, Регіон: ${project.region || "—"}, Місто: ${project.municipality || "—"}\n`;
    p += `Юридична особа: ${project.legalEntity || "—"}\n`;
    p += `Галузь: ${project.industry}, NACE: ${project.naceCode}\n`;
    p += `KVED: ${project.kvedCodes?.join(", ") || "—"}\n`;
    p += `Загальна інвестиція: ${project.budget?.totalInvestment?.toLocaleString() || 0} UAH\n`;
    p += `  - CAPEX (обладнання, будівництво): ${project.budget?.capex?.toLocaleString() || 0} UAH\n`;
    p += `  - OPEX (оборотні кошти): ${project.budget?.opex?.toLocaleString() || 0} UAH\n`;
    p += `Власний внесок: ${project.budget?.ownContribution?.toLocaleString() || 0} UAH\n`;
    p += `Потрібне зовнішнє фінансування: ${project.budget?.requiredExternalFunding?.toLocaleString() || 0} UAH\n`;
    p += `Нові робочі місця: ${project.budget?.employmentCreation || 0}\n`;
    p += `Термін реалізації: ${project.timeline || "—"}\n\n`;

    // ===== Grant requirements =====
    if (grant) {
      p += `# 2. Вимоги гранту\n`;
      p += `Grant: ${grant.title}\n`;
      p += `Опис: ${grant.summary}\n`;
      p += `Сума фінансування: ${grant.funding_min || 0} - ${grant.funding_max || 0} ${grant.currency || "UAH"}\n`;
      p += `Країни: ${grant.countries?.join(", ") || "—"}\n`;
      p += `Категорії: ${grant.categories?.join(", ") || "—"}\n`;
      if (grant.co_financing_required) p += `Співфінансування обов'язкове\n`;
      p += `\n`;
    }

    // ===== Bank co-financing (5-7-9% loan from Capital Stack) =====
    p += `# 3. Банківське співфінансування (5-7-9% кредит)\n`;
    if (loanSource) {
      p += `Проєкт має банківський кредит 5-7-9% від ${loanSource.name}:\n`;
      p += `  Сума кредиту: ${(loanSource.amount || 0).toLocaleString()} UAH\n`;
      if (loanSource.interestRate) p += `  Відсоткова ставка: ${loanSource.interestRate}%\n`;
      if (loanSource.loanTermMonths) p += `  Термін кредиту: ${loanSource.loanTermMonths} місяців\n`;
      if (loanSource.repaymentType) p += `  Тип повернення: ${loanSource.repaymentType}\n`;
    } else {
      p += `Проєкт має можливість отримати банківський кредит 5-7-9% (державно підтримуваний, для України).\n`;
      p += `Сума кредиту: до 15 000 000 UAH, ставка 5-9%, термін 12-60 місяців.\n`;
      p += `У заявці розрахуй можливий кредит як частина співфінансування.\n`;
    }
    p += `\n`;

    // ===== Grant co-financing =====
    if (grantSource) {
      p += `  Грантові кошти: ${(grantSource.amount || 0).toLocaleString()} UAH (джерло: ${grantSource.name})\n`;
    }
    if (equitySource) {
      p += `  Власний внесок (equity): ${(equitySource.amount || 0).toLocaleString()} UAH\n`;
    }
    p += `\n`;

    // ===== Structure =====
    p += `# 4. Структура заявки\n`;
    p += `Сформуй повну грантову заявку з такими розділами:\n`;
    p += `1. Опис проєкту (Executive Summary)\n`;
    p += `2. Опис проєкту (Project Description)\n`;
    p += `3. Маркетингове дослідження (Market Analysis)\n`;
    p += `4. Обґрунтування обладнання (Equipment Justification)\n`;
    p += `5. План реалізації (Implementation Plan)\n`;
    p += `6. Робоча місця та соціальний вплив (Jobs & Social Impact)\n`;
    p += `7. Фінансовий прогноз (Financial Forecast)\n`;
    p += `8. Бюджет (Budget)\n`;
    p += `9. Стійкість (Sustainability)\n`;
    p += `10. Оцінка ризиків (Risk Assessment)\n\n`;

    // ===== Co-financing instructions =====
    p += `# 5. Інструкція щодо співфінансування (обов'язково)\n`;
    p += `Заявка МАЄ включати співфінансування з грантових коштів ТА банківського кредиту 5-7-9%.\n\n`;
    p += `У розділі «Бюджет» (Budget) обов'язково відкресли таку структуру фінансування:\n\n`;
    p += `  Загальна сума інвестицій: X UAH\n`;
    p += `    - Власний внесок: X UAH (X%)\n`;
    p += `    - Грантові кошти: X UAH (X%)\n`;
    p += `    - Банківський кредит 5-7-9%: X UAH (X%)\n\n`;
    p += `У розділі «Фінансовий прогноз» (Financial Forecast) додай:\n`;
    p += `  - Прогноз виручки\n`;
    p += `  - Прогноз по виплаті кредиту (щомісячний платіж за аннуїтетною формулою)\n`;
    p += `  - Співфінансування забезпечує нижчий ризик для грантодавця, оскільки частина інвестиції покрита неповертабельним грантом\n\n`;
    p += `У розділі «Оцінка ризиків» (Risk Assessment) додай розділ про ризики кредитного навантаження:\n`;
    p += `  - Прогноз платоспроможності для щомісячного повернення кредиту\n`;
    p += `  - Грантові кошти знижують загальне кредитне навантаження\n\n`;
    p += `У розділі «Опис проєкту» згадай, що фінансування є блендед-фінансом (гранти + кредит 5-7-9%).\n\n`;

    // ===== Language =====
    p += `# 6. Вимоги до мови та стилю\n`;
    p += service === "stefania"
      ? `Напиши заявку українською мовою, відповідно до вимог українських грантових програм.\n`
      : `Write the application in the language appropriate for the grant program.\n`;

    setPrompt(p);
  }

  function downloadPromptFile() {
    if (!prompt) return;
    setDownloading(true);
    const blob = new Blob([prompt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const fname = service === "stefania"
      ? `${(project?.name || "project").replace(/\s+/g, "_").toLowerCase()}_stefania_prompt.txt`
      : `${(project?.name || "project").replace(/\s+/g, "_").toLowerCase()}_prompt.txt`;
    a.href = url;
    a.download = fname;
    a.click();
    URL.revokeObjectURL(url);
    setDownloading(false);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || "");
      setImportText(text);
    };
    reader.readAsText(file);
  }

  async function saveExport() {
    const res = await fetch("/api/v1/ai-bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: selectedProject,
        grantId: selectedGrant,
        exportType: `prompt_${service}`,
        content: prompt,
        prompt: prompt,
      }),
    });
    const saved = await res.json();
    setExports([...exports, saved]);
  }

  async function saveImport() {
    if (!importText.trim()) return;
    const res = await fetch("/api/v1/ai-bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: selectedProject,
        grantId: selectedGrant,
        fileName: `${service}_application_${Date.now()}.txt`,
        fileType: "text",
        content: importText,
        matchedSections: {},
        sourceService: service,
      }),
    });
    const saved = await res.json();
    setImports([...imports, saved]);
    setImportText("");
  }

  if (!selectedProject) return <EmptyState title="No projects" sub="Create a project first." action={<a href="/dashboard/intake" className="btn btn-primary btn-sm">Go to Intake</a>} />;

  return (
    <div className="w-full mx-auto max-w-3xl space-y-4">
      <SectionTitle title="External AI Writer Bridge" sub="Generate prompts for specialized services, import ready-made grant applications — with bank co-financing" />

      {/* Project & service selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card className="card-pad">
          <label className="block text-xs text-muted mb-1">Project</label>
          <select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Card>
        <Card className="card-pad">
          <label className="block text-xs text-muted mb-1">Target Grant</label>
          <select value={selectedGrant} onChange={(e) => setSelectedGrant(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
            <option value="">— Select grant —</option>
            {grants.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </Card>
      </div>

      <Card className="card-pad">
        <label className="block text-xs text-muted mb-1">Specialized Service</label>
        <select value={service} onChange={(e) => setService(e.target.value)} className="w-full rounded-lg border border-line px-3 py-2 text-sm">
          {SERVICES.map((s) => <option key={s.id} value={s.id}>{s.label} — {s.hint}</option>)}
        </select>
      </Card>

      {/* EXPORT — generate prompt & download */}
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">📝 Export — Structured Prompt for {SERVICES.find((s) => s.id === service)?.label}</h3>
          <button onClick={generatePrompt} className="btn btn-outline btn-sm">Generate Prompt</button>
        </div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full min-h-[200px] rounded-lg border border-line px-3 py-2 text-sm font-mono"
          placeholder="Click Generate Prompt to create a structured prompt for the specialized service..."
        />
        <div className="flex gap-2 mt-3 flex-wrap">
          <button onClick={() => { navigator.clipboard?.writeText(prompt); }} disabled={!prompt} className="btn btn-outline btn-sm">📋 Copy</button>
          <button onClick={downloadPromptFile} disabled={!prompt || downloading} className="btn btn-outline btn-sm">⬇ Download File</button>
          <button onClick={saveExport} disabled={!prompt} className="btn btn-primary btn-sm">Save Export</button>
        </div>
        <p className="text-xs text-muted mt-2">
          Send the downloaded prompt file to {SERVICES.find((s) => s.id === service)?.label}. The service generates a complete grant application.
        </p>
      </Card>

      {/* IMPORT — upload ready-made application */}
      <Card className="card-pad">
        <h3 className="text-sm font-semibold text-ink mb-3">📥 Import — Ready-Made Application from {SERVICES.find((s) => s.id === service)?.label}</h3>
        <p className="text-xs text-muted mb-3">Upload the generated application file back to the platform. It is stored for review and integrated with your Capital Stack for bank co-financing. Original project data is never overwritten.</p>

        {/* File upload */}
        <div
          className="border-2 border-dashed border-line rounded-lg p-6 text-center cursor-pointer hover:border-brand hover:bg-brand-soft/30 transition-colors mb-3"
          onClick={() => fileRef.current?.click()}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.doc,.docx,.pdf,.md"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div className="text-3xl mb-2">📁</div>
          <p className="text-sm text-muted">Click to upload a file (.txt, .doc, .docx, .pdf, .md)</p>
        </div>

        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          className="w-full min-h-[150px] rounded-lg border border-line px-3 py-2 text-sm font-mono"
          placeholder="...or paste the generated application text here"
        />
        <button onClick={saveImport} disabled={!importText.trim()} className="btn btn-primary btn-sm mt-3">Save Import & Integrate</button>

        {imports.length > 0 && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-emerald-800">
            ✓ Last import saved. Go to <a href={`/dashboard/capital-stack?projectId=${selectedProject}`} className="link font-medium">Capital Stack</a> to configure bank co-financing (5-7-9% loan) alongside your grant application.
          </div>
        )}
      </Card>

      {/* History */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {exports.length > 0 && (
          <Card className="card-pad">
            <h3 className="text-sm font-semibold text-ink mb-3">Export History</h3>
            <div className="space-y-2">
              {exports.map((e) => (
                <div key={e.id} className="text-xs border-b border-line py-2">
                  <div className="text-ink">{e.exportType} · {new Date(e.createdAt).toLocaleDateString()}</div>
                  <div className="text-muted truncate">{(e.prompt || e.content).slice(0, 80)}...</div>
                </div>
              ))}
            </div>
          </Card>
        )}
        {imports.length > 0 && (
          <Card className="card-pad">
            <h3 className="text-sm font-semibold text-ink mb-3">Import History</h3>
            <div className="space-y-2">
              {imports.map((i) => (
                <div key={i.id} className="text-xs border-b border-line py-2">
                  <div className="text-ink">{i.fileName} · {new Date(i.createdAt).toLocaleDateString()}</div>
                  <div className="text-muted truncate">{(i.content || "").slice(0, 80)}...</div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
