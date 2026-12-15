import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, save } from "@/lib/store";
import { newId, nowIso } from "@/lib/util";
import { requireUser } from "@/lib/auth";

/** GET /api/v1/ai-bridge — list AI exports/imports */
export async function GET(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");

  let exports = db.aiExports.filter((e) => db.projects.some((p) => p.id === e.projectId && p.userId === user.id));
  let imports = db.aiImports.filter((i) => db.projects.some((p) => p.id === i.projectId && p.userId === user.id));
  if (projectId) {
    exports = exports.filter((e) => e.projectId === projectId);
    imports = imports.filter((i) => i.projectId === projectId);
  }
  return NextResponse.json({ exports, imports });
}

/** POST /api/v1/ai-bridge — create export or import */
export async function POST(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const body = await req.json();

  // Verify project ownership
  const project = db.projects.find((p) => p.id === body.projectId && p.userId === user.id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  if (body.type === "export") {
    const exp = {
      id: newId("aex"),
      projectId: body.projectId,
      grantId: body.grantId || "",
      exportType: body.exportType || "full_prompt",
      content: body.content || "",
      prompt: body.prompt || "",
      createdAt: nowIso(),
    };
    db.aiExports.push(exp);
    save("aiExports", exp);
    return NextResponse.json(exp);
  }

  // Import
  const imp = {
    id: newId("aim"),
    projectId: body.projectId,
    grantId: body.grantId || "",
    fileName: body.fileName || "import.txt",
    fileType: body.fileType || "text",
    content: body.content || "",
    matchedSections: body.matchedSections || {},
    sourceService: body.sourceService || "",
    reviewed: false,
    approved: false,
    createdAt: nowIso(),
  };
  db.aiImports.push(imp);
  save("aiImports", imp);
  return NextResponse.json(imp);
}

/** DELETE /api/v1/ai-bridge?id=...&type=export|import */
export async function DELETE(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const type = searchParams.get("type");

  if (type === "import") {
    const idx = db.aiImports.findIndex((i) => i.id === id && db.projects.some((p) => p.id === i.projectId && p.userId === user.id));
    if (idx === -1) return NextResponse.json({ error: "Not found" }, { status: 404 });
    db.aiImports.splice(idx, 1);
  } else {
    const idx = db.aiExports.findIndex((e) => e.id === id && db.projects.some((p) => p.id === e.projectId && p.userId === user.id));
    if (idx === -1) return NextResponse.json({ error: "Not found" }, { status: 404 });
    db.aiExports.splice(idx, 1);
  }
  return NextResponse.json({ ok: true });
}
