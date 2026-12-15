"use client";
import { useState, useEffect } from "react";
import { Card, SectionTitle, EmptyState } from "@/components/ui";

const SECTIONS = [
  { key: "executive_summary", label: "Executive Summary", requirements: "Brief project overview, key achievements, funding request" },
  { key: "project_description", label: "Project Description", requirements: "Detailed project description, objectives, methodology" },
  { key: "market_analysis", label: "Market Analysis", requirements: "Target market, competition, demand assessment" },
  { key: "equipment_justification", label: "Equipment Justification", requirements: "List of equipment, cost justification, technical specifications" },
  { key: "implementation_plan", label: "Implementation Plan", requirements: "Timeline, milestones, work breakdown, team" },
  { key: "jobs_social_impact", label: "Jobs & Social Impact", requirements: "Jobs created, social benefits, community impact" },
  { key: "financial_forecast", label: "Financial Forecast", requirements: "Revenue projections, cost analysis, profitability" },
  { key: "budget", label: "Budget", requirements: "Detailed budget table, CAPEX/OPEX breakdown" },
  { key: "sustainability", label: "Sustainability", requirements: "Environmental, economic, social sustainability" },
  { key: "risk_assessment", label: "Risk Assessment", requirements: "Identified risks, mitigation strategies" },
];

export default function ApplicationStudioPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [grants, setGrants] = useState<any[]>([]);
  const [selectedGrant, setSelectedGrant] = useState("");
  const [docs, setDocs] = useState<any[]>([]);
  const [activeSection, setActiveSection] = useState("executive_summary");
  const [editingContent, setEditingContent] = useState("");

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
    fetch(`/api/v1/app-docs?projectId=${selectedProject}`).then((r) => r.json()).then((d) => {
      setDocs(d.documents || []);
      const first = d.documents?.[0];
      if (first) { setActiveSection(first.section); setEditingContent(first.content); }
    });
  }, [selectedProject]);

  const project = projects.find((p) => p.id === selectedProject);
  const activeDoc = docs.find((d) => d.section === activeSection);

  async function saveDoc() {
    const section = SECTIONS.find((s) => s.key === activeSection);
    let doc = docs.find((d) => d.section === activeSection);
    const payload: any = {
      projectId: selectedProject,
      grantId: selectedGrant,
      section: activeSection,
      title: section?.label || "",
      content: editingContent,
      requirements: section?.requirements || "",
    };
    if (doc) {
      payload.id = doc.id;
    }
    const res = await fetch("/api/v1/app-docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const saved = await res.json();
    const idx = docs.findIndex((d) => d.section === activeSection);
    if (idx >= 0) docs[idx] = saved; else docs.push(saved);
    setDocs([...docs]);
  }

  function generateDraft() {
    const section = SECTIONS.find((s) => s.key === activeSection);
    if (!project || !section) return "";
    let draft = "";
    switch (activeSection) {
      case "executive_summary":
        draft = `${project.name} is a ${project.industry?.replace(/_/g, " ")} project located in ${project.region || project.country}. The project requires a total investment of ${project.budget?.totalInvestment?.toLocaleString() || 0} UAH and aims to ${project.description?.slice(0, 100) || "create sustainable business impact"}. We are requesting ${project.budget?.requiredExternalFunding?.toLocaleString() || 0} UAH in external funding.`;
        break;
      case "project_description":
        draft = `${project.name}: ${project.description}. The project encompasses ${project.budget?.capex?.toLocaleString() || 0} UAH in CAPEX and ${project.budget?.opex?.toLocaleString() || 0} UAH in OPEX. Legal entity: ${project.legalEntity || "N/A"}. Industry: ${project.industry?.replace(/_/g, " ") || "N/A"}.`;
        break;
      case "budget":
        draft = `Budget Summary:\nTotal Investment: ${project.budget?.totalInvestment?.toLocaleString() || 0} UAH\nCAPEX: ${project.budget?.capex?.toLocaleString() || 0} UAH\nOPEX: ${project.budget?.opex?.toLocaleString() || 0} UAH\nOwn Contribution: ${project.budget?.ownContribution?.toLocaleString() || 0} UAH\nExternal Funding: ${project.budget?.requiredExternalFunding?.toLocaleString() || 0} UAH`;
        break;
      case "jobs_social_impact":
        draft = `The project will create ${project.budget?.employmentCreation || 0} new jobs. Social impact includes economic development in ${project.region || project.country}, skill development, and community benefits.`;
        break;
      case "equipment_justification":
        draft = `Equipment costs are estimated at ${(project.budget?.capex * 0.6 || 0).toLocaleString()} UAH. Equipment is essential for ${project.name.toLowerCase()} operations and will enable production capacity expansion.`;
        break;
      default:
        draft = `${section.label} for ${project.name}. ${project.description || ""} This section should detail the ${section.label.toLowerCase()} for the project.`;
    }
    setEditingContent(draft);
  }

  if (!selectedProject) return <EmptyState title="No projects" sub="Create a project first." action={<a href="/dashboard/intake" className="btn btn-primary btn-sm">Go to Intake</a>} />;

  return (
    <div className="w-full mx-auto max-w-5xl space-y-4">
      <SectionTitle title="Application Studio" sub="Professional split-screen application editor" />

      {/* Project & grant selectors */}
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* LEFT PANEL: Sections */}
        <Card className="card-pad h-fit">
          <h3 className="text-sm font-semibold text-ink mb-3">Sections</h3>
          <div className="space-y-1">
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                onClick={() => { setActiveSection(s.key); setEditingContent(docs.find((d) => d.section === s.key)?.content || ""); }}
                className={`w-full text-left rounded-lg px-3 py-2 text-sm transition-colors ${activeSection === s.key ? "bg-brand-soft border border-brand text-brand" : "hover:bg-sidebar border border-transparent"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Card>

        {/* CENTER: Editor */}
        <Card className="card-pad lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-ink">{SECTIONS.find((s) => s.key === activeSection)?.label}</h3>
            <button onClick={generateDraft} className="btn btn-outline btn-sm">✨ Generate Draft</button>
          </div>
          <div className="text-xs text-muted bg-sidebar rounded-lg p-2 mb-3">
            <strong>Requirements:</strong> {SECTIONS.find((s) => s.key === activeSection)?.requirements}
          </div>
          <textarea
            value={editingContent}
            onChange={(e) => setEditingContent(e.target.value)}
            className="w-full min-h-[300px] rounded-lg border border-line px-3 py-2 text-sm font-mono"
            placeholder="Write or paste your application content here..."
          />
          <div className="flex justify-end gap-2 mt-3">
            <button onClick={saveDoc} className="btn btn-primary btn-sm">Save Section</button>
          </div>
        </Card>
      </div>
    </div>
  );
}
