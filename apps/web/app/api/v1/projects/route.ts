import { NextRequest, NextResponse } from "next/server";
import { db, dbReady, save } from "@/lib/store";
import { newId, nowIso } from "@/lib/util";
import { requireUser } from "@/lib/auth";

/** GET /api/v1/projects — list user's projects */
export async function GET(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("id");

  if (projectId) {
    const proj = db.projects.find((p) => p.id === projectId && p.userId === user.id);
    if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    return NextResponse.json(proj);
  }

  const projects = db.projects.filter((p) => p.userId === user.id);
  return NextResponse.json({ projects });
}

/** POST /api/v1/projects — create or update a project passport */
export async function POST(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const body = await req.json();

  if (body.id) {
    // Update
    const proj = db.projects.find((p) => p.id === body.id && p.userId === user.id);
    if (!proj) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    Object.assign(proj, body, { userId: user.id, updatedAt: nowIso() });
    save("projects", proj);
    return NextResponse.json(proj);
  }

  // Create
  const proj = {
    id: newId("prj"),
    userId: user.id,
    name: body.name || "Untitled Project",
    description: body.description || "",
    country: body.country || "UA",
    region: body.region || "",
    municipality: body.municipality || "",
    legalEntity: body.legalEntity || "",
    industry: body.industry || "",
    naceCode: body.naceCode || "",
    kvedCodes: body.kvedCodes || [],
    budget: body.budget || { totalInvestment: 0, currency: "UAH", capex: 0, opex: 0, expectedRevenue: 0, operatingCosts: 0, employmentCreation: 0, ownContribution: 0, requiredExternalFunding: 0 },
    expenses: body.expenses || [],
    timeline: body.timeline || "",
    aiRecommendations: body.aiRecommendations || "",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    isDemo: false,
  };
  db.projects.push(proj);
  save("projects", proj);
  return NextResponse.json(proj);
}

/** DELETE /api/v1/projects?id=... */
export async function DELETE(req: NextRequest) {
  await dbReady;
  const user = requireUser();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const idx = db.projects.findIndex((p) => p.id === id && p.userId === user.id);
  if (idx === -1) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  db.projects.splice(idx, 1);
  return NextResponse.json({ ok: true });
}
