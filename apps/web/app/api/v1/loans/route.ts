import { NextRequest, NextResponse } from "next/server";
import { db, dbReady } from "@/lib/store";
import { checkLoanEligibility } from "@/lib/finance";

/** GET /api/v1/loans — list loan programs, rules, bank products */
export async function GET(req: NextRequest) {
  await dbReady;
  const { searchParams } = new URL(req.url);
  const check = searchParams.get("check");

  if (check) {
    // Eligibility check endpoint
    const body = await req.json().catch(() => ({}));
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
