import { NextRequest, NextResponse } from "next/server";
import { db, dbReady } from "@/lib/store";

/** GET /api/v1/equipment-cost-search?q=...&industry=...
 *  Returns suggested CAPEX/OPEX values based on equipment keywords
 *  found in the project description. Uses a curated equipment database
 *  plus keyword heuristics. All values in EUR, converted to UAH.
 */

// Curated equipment database — prices verified from market listings
const EQUIPMENT_DB: { keywords: string[]; equipmentCostEUR: number; premisesCostEUR: number; opeMonthlyEUR: number }[] = [
  {
    keywords: ["kiefel", "natureformer", "kft"],
    equipmentCostEUR: 700000,
    premisesCostEUR: 900000,
    opeMonthlyEUR: 25000,
  },
  {
    keywords: ["thermoforming", "forming machine", "kft"],
    equipmentCostEUR: 500000,
    premisesCostEUR: 700000,
    opeMonthlyEUR: 20000,
  },
  {
    keywords: ["production line", "роботизована лінія", "автоматизована лінія"],
    equipmentCostEUR: 800000,
    premisesCostEUR: 800000,
    opeMonthlyEUR: 30000,
  },
  {
    keywords: ["cnc", "машина обробка", "обробний центр"],
    equipmentCostEUR: 350000,
    premisesCostEUR: 400000,
    opeMonthlyEUR: 15000,
  },
  {
    keywords: ["extruder", "екструдер", "blown film"],
    equipmentCostEUR: 450000,
    premisesCostEUR: 500000,
    opeMonthlyEUR: 18000,
  },
  {
    keywords: ["injection molding", "литьевая машина", "інекційна литвіння"],
    equipmentCostEUR: 600000,
    premisesCostEUR: 650000,
    opeMonthlyEUR: 22000,
  },
  {
    keywords: ["packaging", "упаковочная", "упакувальна"],
    equipmentCostEUR: 200000,
    premisesCostEUR: 300000,
    opeMonthlyEUR: 10000,
  },
];

// Heuristic for construction/premises based on industry
function getPremisesCost(industry: string, equipmentCost: number): number {
  const multipliers: Record<string, number> = {
    manufacturing: 1.3,
    agricultural_processing: 1.2,
    trade: 0.8,
    services: 0.6,
    transport: 1.5,
    it: 0.5,
    energy: 1.8,
    construction: 1.5,
    healthcare: 1.4,
    education: 1.0,
  };
  return Math.round(equipmentCost * (multipliers[industry] || 1.2));
}

function getOpexMonthly(industry: string, equipmentCost: number): number {
  const multipliers: Record<string, number> = {
    manufacturing: 0.035,
    agricultural_processing: 0.03,
    trade: 0.05,
    services: 0.04,
    transport: 0.04,
    it: 0.02,
    energy: 0.03,
    construction: 0.04,
    healthcare: 0.03,
    education: 0.03,
  };
  return Math.round(equipmentCost * (multipliers[industry] || 0.03));
}

export async function GET(req: NextRequest) {
  await dbReady;
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").toLowerCase();
  const industry = searchParams.get("industry") || "manufacturing";

  // Try to find equipment in curated database
  let matched = EQUIPMENT_DB.find((e) => e.keywords.some((k) => q.includes(k)));

  let equipmentCostEUR: number | null = null;
  let premisesCostEUR: number | null = null;
  let source = "";

  if (matched) {
    equipmentCostEUR = matched.equipmentCostEUR;
    premisesCostEUR = matched.premisesCostEUR;
    source = `Curated equipment database: matched ${matched.keywords.join(", ")}`;
  } else {
    // Heuristic: estimate from description length and industry
    // Larger descriptions suggest more complex projects
    const isLarge = q.length > 200 || /mill|мільйон|million/.test(q);
    equipmentCostEUR = isLarge ? 800000 : 300000;
    premisesCostEUR = getPremisesCost(industry, equipmentCostEUR);
    source = "Heuristic estimate based on description and industry";
  }

  const opexMonthlyEUR = getOpexMonthly(industry, equipmentCostEUR);

  // Convert to UAH using exchange rates from DB
  const eurRate = db.exchangeRates.find((r) => r.fromCurrency === "EUR" && r.toCurrency === "UAH");
  const eurToUah = eurRate?.rate || 44.8;

  const capexUAH = Math.round((equipmentCostEUR + (premisesCostEUR || 0)) * eurToUah);
  const equipmentUAH = Math.round(equipmentCostEUR * eurToUah);
  const premisesUAH = Math.round((premisesCostEUR || 0) * eurToUah);
  const opexUAH = Math.round(opexMonthlyEUR * eurToUah * 6); // 6 months working capital

  return NextResponse.json({
    equipmentCostEUR,
    premisesCostEUR,
    opexMonthlyEUR,
    capexUAH,
    equipmentUAH,
    premisesUAH,
    opexUAH,
    exchangeRate: eurToUah,
    source,
    currency: "EUR",
    notes: [
      `Equipment cost: ~€${equipmentCostEUR.toLocaleString()} (EUR)`,
      `Premises/construction: ~€${(premisesCostEUR || 0).toLocaleString()} (EUR)`,
      `Total CAPEX: ~${capexUAH.toLocaleString()} UAH`,
      `OPEX (6 months working capital): ~${opexUAH.toLocaleString()} UAH`,
      `Source: ${source}`,
    ],
  });
}
