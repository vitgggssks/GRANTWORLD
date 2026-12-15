import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, save } from "@/lib/store";
import { newId, nowIso } from "@/lib/util";
import { requireUser } from "@/lib/auth";

/** GET /api/v1/applications-v2 — list tracker entries */
export async function GET(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");

  let entries = db.trackerEntries.filter((e) => e.userId === user.id);
  if (projectId) entries = entries.filter((e) => e.projectId === projectId);
  return NextResponse.json({ tracker: entries });
}

/** POST /api/v1/applications-v2 — create/update tracker entry */
export async function POST(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const body = await req.json();

  if (body.id) {
    const entry = db.trackerEntries.find((e) => e.id === body.id && e.userId === user.id);
    if (!entry) return NextResponse.json({ error: "Not found" }, { status: 404 });
    Object.assign(entry, body, { userId: user.id, updatedAt: nowIso() });
    save("trackerEntries", entry);
    return NextResponse.json(entry);
  }

  const entry = {
    id: newId("trk"),
    userId: user.id,
    projectId: body.projectId || "",
    grantId: body.grantId || "",
    grantTitle: body.grantTitle || "New Application",
    status: body.status || "researching",
    officialUrl: body.officialUrl || "",
    donorContact: body.donorContact || "",
    deadline: body.deadline || null,
    requiredDocuments: body.requiredDocuments || [],
    responsiblePerson: body.responsiblePerson || user.name,
    submissionDate: body.submissionDate || null,
    confirmationNumber: body.confirmationNumber || null,
    notes: body.notes || "",
    uploadedFiles: body.uploadedFiles || [],
    history: body.history || [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.trackerEntries.push(entry);
  save("trackerEntries", entry);
  return NextResponse.json(entry);
}

/** DELETE /api/v1/applications-v2?id=... */
export async function DELETE(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const idx = db.trackerEntries.findIndex((e) => e.id === id && e.userId === user.id);
  if (idx === -1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  db.trackerEntries.splice(idx, 1);
  return NextResponse.json({ ok: true });
}
