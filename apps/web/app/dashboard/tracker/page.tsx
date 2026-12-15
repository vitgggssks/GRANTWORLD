"use client";
import { useState, useEffect } from "react";
import { Card, SectionTitle, EmptyState } from "@/components/ui";

const COLUMNS: { status: string; label: string; color: string }[] = [
  { status: "researching", label: "Researching", color: "bg-slate-500" },
  { status: "eligibility_check", label: "Eligibility Check", color: "bg-amber-500" },
  { status: "preparing_documents", label: "Preparing Documents", color: "bg-brand" },
  { status: "drafting", label: "Drafting", color: "bg-indigo-500" },
  { status: "ready_to_submit", label: "Ready to Submit", color: "bg-sky-500" },
  { status: "submitted", label: "Submitted", color: "bg-purple-500" },
  { status: "under_review", label: "Under Review", color: "bg-emerald-500" },
  { status: "approved", label: "Approved", color: "bg-emerald-600" },
  { status: "rejected", label: "Rejected", color: "bg-red-500" },
  { status: "on_hold", label: "On Hold", color: "bg-slate-400" },
];

export default function TrackerPage({ searchParams }: { searchParams?: { projectId?: string } }) {
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [entries, setEntries] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ grantTitle: "", status: "researching", officialUrl: "", deadline: "", notes: "" });

  useEffect(() => {
    fetch("/api/v1/projects").then((r) => r.json()).then((d) => {
      setProjects(d.projects || []);
      const pid = searchParams?.projectId || d.projects?.[0]?.id;
      if (pid) setSelectedProject(pid);
    });
  }, []);

  useEffect(() => {
    if (!selectedProject) return;
    fetch(`/api/v1/applications-v2?projectId=${selectedProject}`).then((r) => r.json()).then((d) => setEntries(d.tracker || []));
  }, [selectedProject]);

  async function createEntry() {
    const entry = {
      ...form,
      projectId: selectedProject,
      requiredDocuments: [],
      responsiblePerson: "",
      uploadedFiles: [],
      history: [{ at: new Date().toISOString(), status: form.status, note: "Created" }],
    };
    const res = await fetch("/api/v1/applications-v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    });
    const saved = await res.json();
    setEntries([...entries, saved]);
    setForm({ grantTitle: "", status: "researching", officialUrl: "", deadline: "", notes: "" });
    setShowForm(false);
  }

  async function moveEntry(id: string, status: string) {
    const entry = entries.find((e) => e.id === id);
    if (!entry) return;
    const updated = {
      ...entry,
      status,
      history: [...entry.history, { at: new Date().toISOString(), status, note: "Status changed" }],
    };
    await fetch("/api/v1/applications-v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    setEntries(entries.map((e) => e.id === id ? updated : e));
  }

  async function deleteEntry(id: string) {
    await fetch(`/api/v1/applications-v2?id=${id}`, { method: "DELETE" });
    setEntries(entries.filter((e) => e.id !== id));
  }

  if (!selectedProject) return <EmptyState title="No projects" sub="Create a project first." action={<a href="/dashboard/intake" className="btn btn-primary btn-sm">Go to Intake</a>} />;

  return (
    <div className="w-full mx-auto max-w-6xl space-y-4">
      <SectionTitle title="Application Tracker" sub="Kanban workspace for managing application submissions"
        action={<button onClick={() => setShowForm(!showForm)} className="btn btn-primary btn-sm">+ New Application</button>}
      />

      <Card className="card-pad">
        <label className="block text-sm font-medium text-ink mb-2">Project</label>
        <select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="w-full max-w-md rounded-lg border border-line px-3 py-2 text-sm">
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Card>

      {showForm && (
        <Card className="card-pad">
          <h3 className="text-sm font-semibold text-ink mb-3">New Application</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <input value={form.grantTitle} onChange={(e) => setForm({ ...form, grantTitle: e.target.value })} placeholder="Grant title" className="rounded-lg border border-line px-3 py-2 text-sm" />
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="rounded-lg border border-line px-3 py-2 text-sm">
              {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
            </select>
            <input value={form.officialUrl} onChange={(e) => setForm({ ...form, officialUrl: e.target.value })} placeholder="Official URL" className="rounded-lg border border-line px-3 py-2 text-sm" />
            <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="rounded-lg border border-line px-3 py-2 text-sm" />
          </div>
          <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes" className="w-full rounded-lg border border-line px-3 py-2 text-sm mb-3" rows={2} />
          <div className="flex gap-2">
            <button onClick={createEntry} className="btn btn-primary btn-sm">Create</button>
            <button onClick={() => setShowForm(false)} className="btn btn-outline btn-sm">Cancel</button>
          </div>
        </Card>
      )}

      {/* Kanban board */}
      <div className="flex gap-3 overflow-x-auto pb-4 min-h-[300px]">
        {COLUMNS.map((col) => {
          const colEntries = entries.filter((e) => e.status === col.status);
          return (
            <div key={col.status} className="w-64 sm:w-72 shrink-0">
              <div className="flex items-center gap-2 mb-2">
                <div className={`w-2 h-2 rounded-full ${col.color}`} />
                <span className="text-sm font-semibold text-ink">{col.label}</span>
                <span className="text-xs text-muted ml-auto">{colEntries.length}</span>
              </div>
              <div className="space-y-2">
                {colEntries.map((e) => (
                  <Card key={e.id} className="card-pad p-3">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h4 className="text-sm font-medium text-ink">{e.grantTitle}</h4>
                      <button onClick={() => deleteEntry(e.id)} className="text-muted hover:text-bad text-xs">✕</button>
                    </div>
                    {e.officialUrl && (
                      <a href={e.officialUrl} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">
                        ↗ External portal
                      </a>
                    )}
                    {e.deadline && (
                      <div className="text-xs text-amber-700 mt-1">⏰ Deadline: {e.deadline}</div>
                    )}
                    {e.confirmationNumber && (
                      <div className="text-xs text-emerald-700 mt-1">✓ Confirmed: {e.confirmationNumber}</div>
                    )}
                    <select
                      value={e.status}
                      onChange={(ev) => moveEntry(e.id, ev.target.value)}
                      className="w-full mt-2 rounded border border-line px-2 py-1 text-xs"
                    >
                      {COLUMNS.map((c) => <option key={c.status} value={c.status}>Move to: {c.label}</option>)}
                    </select>
                  </Card>
                ))}
                {colEntries.length === 0 && (
                  <div className="text-xs text-muted text-center py-4 border border-dashed border-line rounded-lg">No items</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Detail view for selected entry */}
      {entries.length > 0 && (
        <Card className="card-pad">
          <h3 className="text-sm font-semibold text-ink mb-3">Submission Details</h3>
          <div className="space-y-2 text-sm">
            {entries.map((e) => (
              <div key={e.id} className="flex items-center justify-between border-b border-line py-2">
                <div>
                  <span className="font-medium text-ink">{e.grantTitle}</span>
                  {e.officialUrl && <a href={e.officialUrl} target="_blank" rel="noreferrer" className="text-brand ml-2 text-xs">↗</a>}
                </div>
                <div className="text-muted text-xs">
                  {e.responsiblePerson || "—"} · {e.status.replace(/_/g, " ")}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
