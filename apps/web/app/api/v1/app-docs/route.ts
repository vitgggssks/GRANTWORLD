import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, save } from "@/lib/store";
import { newId, nowIso } from "@/lib/util";
import { requireUser } from "@/lib/auth";

/** GET /api/v1/app-docs — list application documents */
export async function GET(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");
  const grantId = searchParams.get("grantId");

  let docs = db.appDocuments.filter((d) => db.projects.some((p) => p.id === d.projectId && p.userId === user.id));
  if (projectId) docs = docs.filter((d) => d.projectId === projectId);
  if (grantId) docs = docs.filter((d) => d.grantId === grantId);
  return NextResponse.json({ documents: docs });
}

/** POST /api/v1/app-docs — create/update document */
export async function POST(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const body = await req.json();

  // Verify project ownership
  const project = db.projects.find((p) => p.id === body.projectId && p.userId === user.id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  if (body.id) {
    const doc = db.appDocuments.find((d) => d.id === body.id && d.projectId === body.projectId);
    if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    Object.assign(doc, body, { updatedAt: nowIso() });
    save("appDocuments", doc);
    return NextResponse.json(doc);
  }

  const doc = {
    id: newId("doc"),
    projectId: body.projectId,
    grantId: body.grantId || "",
    section: body.section || "executive_summary",
    title: body.title || "",
    content: body.content || "",
    requirements: body.requirements || "",
    completenessScore: body.completenessScore ?? 0,
    missingItems: body.missingItems || [],
    financialValidated: body.financialValidated ?? false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.appDocuments.push(doc);
  save("appDocuments", doc);
  return NextResponse.json(doc);
}

/** DELETE /api/v1/app-docs?id=... */
export async function DELETE(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const idx = db.appDocuments.findIndex((d) => d.id === id && db.projects.some((p) => p.id === d.projectId && p.userId === user.id));
  if (idx === -1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  db.appDocuments.splice(idx, 1);
  return NextResponse.json({ ok: true });
}
