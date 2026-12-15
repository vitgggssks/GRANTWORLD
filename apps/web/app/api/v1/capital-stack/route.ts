import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, save } from "@/lib/store";
import { newId, nowIso } from "@/lib/util";
import { requireUser } from "@/lib/auth";

/** GET /api/v1/capital-stack — list user's capital stacks */
export async function GET(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");

  let stacks = db.capitalStacks.filter((s) => db.projects.some((p) => p.id === s.projectId && p.userId === user.id));
  if (projectId) stacks = stacks.filter((s) => s.projectId === projectId);
  return NextResponse.json({ capitalStacks: stacks });
}

/** POST /api/v1/capital-stack — create/update capital stack */
export async function POST(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const body = await req.json();

  // Verify project ownership
  const project = db.projects.find((p) => p.id === body.projectId && p.userId === user.id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  if (body.id) {
    const stack = db.capitalStacks.find((s) => s.id === body.id && s.projectId === body.projectId);
    if (!stack) return NextResponse.json({ error: "Capital stack not found" }, { status: 404 });
    Object.assign(stack, body, { updatedAt: nowIso() });
    save("capitalStacks", stack);
    return NextResponse.json(stack);
  }

  const stack = {
    id: newId("cs"),
    projectId: body.projectId,
    strategy: body.strategy || "parallel",
    sources: body.sources || [],
    allocations: body.allocations || [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.capitalStacks.push(stack);
  save("capitalStacks", stack);
  return NextResponse.json(stack);
}

/** DELETE /api/v1/capital-stack?id=... */
export async function DELETE(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const idx = db.capitalStacks.findIndex((s) => s.id === id && db.projects.some((p) => p.id === s.projectId && p.userId === user.id));
  if (idx === -1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  db.capitalStacks.splice(idx, 1);
  return NextResponse.json({ ok: true });
}
