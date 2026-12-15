"use client";
import { useState, useEffect } from "react";
import { Card, SectionTitle, EmptyState } from "@/components/ui";

export default function AiWriterPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [grants, setGrants] = useState<any[]>([]);
  const [selectedGrant, setSelectedGrant] = useState("");
  const [exports, setExports] = useState<any[]>([]);
  const [imports, setImports] = useState<any[]>([]);
  const [prompt, setPrompt] = useState("");
  const [importText, setImportText] = useState("");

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
  }, [selectedProject]);

  const project = projects.find((p) => p.id === selectedProject);
  const selectedGrantData = grants.find((g) => g.id === selectedGrant);

  function generatePrompt() {
    if (!project) return "";
    const grant = selectedGrantData;
    let p = `You are a professional grant-writing assistant. Help me prepare a grant application.\n\n`;
    p += `# Project Passport\n`;
    p += `Project Name: ${project.name}\n`;
    p += `Description: ${project.description}\n`;
    p += `Country: ${project.country}, Region: ${project.region}, Municipality: ${project.municipality}\n`;
    p += `Legal Entity: ${project.legalEntity}\n`;
    p += `Industry: ${project.industry}, NACE: ${project.naceCode}\n`;
    p += `KVED: ${project.kvedCodes?.join(", ") || "N/A"}\n`;
    p += `Total Investment: ${project.budget?.totalInvestment?.toLocaleString() || 0} UAH\n`;
    p += `CAPEX: ${project.budget?.capex?.toLocaleString() || 0} UAH\n`;
    p += `OPEX: ${project.budget?.opex?.toLocaleString() || 0} UAH\n`;
    p += `Own Contribution: ${project.budget?.ownContribution?.toLocaleString() || 0} UAH\n`;
    p += `External Funding Needed: ${project.budget?.requiredExternalFunding?.toLocaleString() || 0} UAH\n`;
    p += `Employment Creation: ${project.budget?.employmentCreation || 0}\n\n`;
    if (grant) {
      p += `# Grant Requirements\n`;
      p += `Grant: ${grant.title}\n`;
      p += `Summary: ${grant.summary}\n`;
      p += `Funding Range: ${grant.funding_min || 0} - ${grant.funding_max || 0} ${grant.currency || "UAH"}\n`;
      p += `Countries: ${grant.countries?.join(", ") || "N/A"}\n`;
      p += `Categories: ${grant.categories?.join(", ") || "N/A"}\n\n`;
    }
    p += `# Application Structure\nPlease prepare a complete application with the following sections:\n1. Executive Summary\n2. Project Description\n3. Market Analysis\n4. Equipment Justification\n5. Implementation Plan\n6. Jobs and Social Impact\n7. Financial Forecast\n8. Budget\n9. Sustainability\n10. Risk Assessment\n\nUse professional grant-writing language. Adapt the project details above to meet the grant's requirements.`;
    setPrompt(p);
  }

  async function saveExport() {
    const res = await fetch("/api/v1/ai-bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: selectedProject,
        grantId: selectedGrant,
        exportType: "full_prompt",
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
        fileName: `import_${Date.now()}.txt`,
        fileType: "text",
        content: importText,
        matchedSections: {},
      }),
    });
    const saved = await res.json();
    setImports([...imports, saved]);
    setImportText("");
  }

  if (!selectedProject) return <EmptyState title="No projects" sub="Create a project first." action={<a href="/dashboard/intake" className="btn btn-primary btn-sm">Go to Intake</a>} />;

  return (
    <div className="w-full mx-auto max-w-3xl space-y-4">
      <SectionTitle title="External AI Writer Bridge" sub="Export structured prompts, import AI-generated drafts — universal workflow" />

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

      {/* EXPORT */}
      <Card className="card-pad">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">📝 Export — Structured Prompt</h3>
          <button onClick={generatePrompt} className="btn btn-outline btn-sm">Generate Prompt</button>
        </div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full min-h-[200px] rounded-lg border border-line px-3 py-2 text-sm font-mono"
          placeholder="Click Generate Prompt to create a structured prompt for external AI writers..."
        />
        <div className="flex gap-2 mt-3">
          <button onClick={() => { navigator.clipboard?.writeText(prompt); }} className="btn btn-outline btn-sm">📋 Copy</button>
          <button onClick={saveExport} className="btn btn-primary btn-sm">Save Export</button>
        </div>
        <p className="text-xs text-muted mt-2">
          Works with Stefania, ChatGPT, Claude, or any external grant-writing AI tool.
        </p>
      </Card>

      {/* IMPORT */}
      <Card className="card-pad">
        <h3 className="text-sm font-semibold text-ink mb-3">📥 Import — AI-Generated Draft</h3>
        <p className="text-xs text-muted mb-2">Paste generated text from your AI writer, or upload a file. Content is stored for review — original project data is never overwritten.</p>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          className="w-full min-h-[150px] rounded-lg border border-line px-3 py-2 text-sm font-mono"
          placeholder="Paste the AI-generated application text here..."
        />
        <button onClick={saveImport} disabled={!importText.trim()} className="btn btn-primary btn-sm mt-3">Save Import</button>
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
                  <div className="text-muted truncate">{e.prompt.slice(0, 80)}...</div>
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
                  <div className="text-muted truncate">{i.content.slice(0, 80)}...</div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
