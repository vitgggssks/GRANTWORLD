import { NextRequest, NextResponse } from "next/server";
import { db, dbReady } from "@/lib/store";
import { checkLoanEligibility } from "@/lib/finance";

/** POST /api/v1/loans?check=1 — eligibility check (also supported via GET for convenience) */
export async function POST(req: NextRequest) {
  await dbReady;
  const { searchParams } = new URL(req.url);
  const check = searchParams.get("check");

  if (check) {
    const body = await req.json().catch(() => ({}));
    const rule = db.loanRules.find((r) => r.id === body.ruleId) || db.loanRules[0];
    if (!rule) return NextResponse.json({ error: "No loan rules configured" }, { status: 404 });
    const result = checkLoanEligibility(rule, body);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Use ?check=1 for eligibility check" }, { status: 400 });
}

/** GET /api/v1/loans — list loan programs, rules, bank products */
export async function GET(req: NextRequest) {
  await dbReady;
  const { searchParams } = new URL(req.url);
  const check = searchParams.get("check");

  if (check) {
    // Eligibility check endpoint (GET with query params)
    const sp = searchParams;
    const body = {
      ruleId: sp.get("ruleId") || "",
      country: sp.get("country") || "",
      industry: sp.get("industry") || "",
      loanAmount: sp.get("loanAmount") ? Number(sp.get("loanAmount")) : 0,
      loanPurpose: sp.get("loanPurpose") || "",
      hasCollateral: sp.get("hasCollateral") === "true",
    };
    const rule = db.loanRules.find((r) => r.id === body.ruleId) || db.loanRules[0];
    if (!rule) return NextResponse.json({ error: "No loan rules configured" }, { status: 404 });
    const result = checkLoanEligibility(rule, body);
    return NextResponse.json(result);
  }

  return NextResponse.json({
    programs: db.loanPrograms,
    rules: db.loanRules,
    banks: db.bankProducts,
  });
}
