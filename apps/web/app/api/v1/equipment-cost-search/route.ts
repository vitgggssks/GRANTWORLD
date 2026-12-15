import { NextRequest, NextResponse } from "next/server";
import { db, dbReady } from "@/lib/store";

/** GET /api/v1/equipment-cost-search?q=...&industry=...
 *  Returns suggested CAPEX/OPEX values based on equipment keywords
 *  found in the project description. Uses a curated equipment database
 *  with price ranges (min/max) from verified market data and user-provided
 *  cost breakdowns. All values in EUR, converted to UAH.
 */

interface EquipmentEntry {
  keywords: string[];
  equipmentMinEUR: number;
  equipmentMaxEUR: number;
  premisesMinEUR: number;
  premisesMaxEUR: number;
  opeMonthlyEUR: number;
  description: string;
}

// Curated equipment database — verified from market listings + user-provided cost breakdowns
const EQUIPMENT_DB: EquipmentEntry[] = [
  {
    keywords: ["kiefel", "natureformer", "kft"],
    equipmentMinEUR: 1400000,
    equipmentMaxEUR: 1800000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 230000,
    opeMonthlyEUR: 45000,
    description: "Kiefel Natureformer KFT — fully automated fiber thermoforming line (press, tooling, automation, robot manipulator + peripherals: compressor, vacuum, chiller, waste granulator, mixers)",
  },
  {
    keywords: ["thermoforming", "forming machine", "kft"],
    equipmentMinEUR: 1200000,
    equipmentMaxEUR: 1600000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 230000,
    opeMonthlyEUR: 35000,
    description: "Thermoforming / fiber forming production line",
  },
  {
    keywords: ["production line", "роботизована лінія", "автоматизована лінія"],
    equipmentMinEUR: 1400000,
    equipmentMaxEUR: 1800000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 230000,
    opeMonthlyEUR: 40000,
    description: "Fully automated production line with robotics",
  },
  {
    keywords: ["cnc", "машина обробка", "обробний центр"],
    equipmentMinEUR: 350000,
    equipmentMaxEUR: 600000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 220000,
    opeMonthlyEUR: 15000,
    description: "CNC machine / machining center",
  },
  {
    keywords: ["extruder", "екструдер", "blown film"],
    equipmentMinEUR: 450000,
    equipmentMaxEUR: 800000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 220000,
    opeMonthlyEUR: 18000,
    description: "Extruder / blown film line",
  },
  {
    keywords: ["injection molding", "литьевая машина", "інекційна литвіння"],
    equipmentMinEUR: 600000,
    equipmentMaxEUR: 1200000,
    premisesMinEUR: 150000,
    premisesMaxEUR: 220000,
    opeMonthlyEUR: 25000,
    description: "Injection molding machine",
  },
  {
    keywords: ["packaging", "упаковочная", "упакувальна"],
    equipmentMinEUR: 200000,
    equipmentMaxEUR: 400000,
    premisesMinEUR: 100000,
    premisesMaxEUR: 180000,
    opeMonthlyEUR: 10000,
    description: "Packaging line / equipment",
  },
];

// Heuristic for construction/premises based on industry
function getPremisesCost(industry: string, equipmentCost: number): { min: number; max: number } {
  const multipliers: Record<string, number> = {
    manufacturing: 0.12,
    agricultural_processing: 0.12,
    trade: 0.08,
    services: 0.05,
    transport: 0.15,
    it: 0.04,
    energy: 0.2,
    construction: 0.15,
    healthcare: 0.14,
    education: 0.1,
  };
  const m = multipliers[industry] || 0.12;
  return {
    min: Math.round(equipmentCost * m),
    max: Math.round(equipmentCost * m * 1.6),
  };
}

function getOpexMonthly(industry: string, equipmentCost: number): number {
  const multipliers: Record<string, number> = {
    manufacturing: 0.028,
    agricultural_processing: 0.025,
    trade: 0.04,
    services: 0.03,
    transport: 0.035,
    it: 0.015,
    energy: 0.025,
    construction: 0.03,
    healthcare: 0.025,
    education: 0.025,
  };
  return Math.round(equipmentCost * (multipliers[industry] || 0.028));
}

export async function GET(req: NextRequest) {
  await dbReady;
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").toLowerCase();
  const industry = searchParams.get("industry") || "manufacturing";

  // Try to find equipment in curated database
  let matched = EQUIPMENT_DB.find((e) => e.keywords.some((k) => q.includes(k)));

  let equipmentMinEUR: number;
  let equipmentMaxEUR: number;
  let premisesMinEUR: number;
  let premisesMaxEUR: number;
  let source = "";
  let equipmentDesc = "";

  if (matched) {
    equipmentMinEUR = matched.equipmentMinEUR;
    equipmentMaxEUR = matched.equipmentMaxEUR;
    premisesMinEUR = matched.premisesMinEUR;
    premisesMaxEUR = matched.premisesMaxEUR;
    source = `Curated equipment database: matched ${matched.keywords.join(", ")}`;
    equipmentDesc = matched.description;
  } else {
    // Heuristic: estimate from description length and industry
    const isLarge = q.length > 200 || /mill|мільйон|million/.test(q);
    const eqMin = isLarge ? 800000 : 300000;
    equipmentMinEUR = eqMin;
    equipmentMaxEUR = Math.round(eqMin * 1.5);
    const premises = getPremisesCost(industry, eqMin);
    premisesMinEUR = premises.min;
    premisesMaxEUR = premises.max;
    source = "Heuristic estimate based on description and industry";
    equipmentDesc = "Estimated equipment (not found in database)";
  }

  const opexMonthlyEUR = getOpexMonthly(industry, equipmentMinEUR);

  // Convert to UAH using exchange rates from DB
  const eurRate = db.exchangeRates.find((r) => r.fromCurrency === "EUR" && r.toCurrency === "UAH");
  const eurToUah = eurRate?.rate || 44.8;

  // Use midpoint for the suggested CAPEX value
  const equipmentMidEUR = (equipmentMinEUR + equipmentMaxEUR) / 2;
  const premisesMidEUR = (premisesMinEUR + premisesMaxEUR) / 2;
  const capexMidEUR = equipmentMidEUR + premisesMidEUR;

  const capexUAH = Math.round(capexMidEUR * eurToUah);
  const capexMinUAH = Math.round((equipmentMinEUR + premisesMinEUR) * eurToUah);
  const capexMaxUAH = Math.round((equipmentMaxEUR + premisesMaxEUR) * eurToUah);
  const equipmentUAH = Math.round(equipmentMidEUR * eurToUah);
  const premisesUAH = Math.round(premisesMidEUR * eurToUah);
  const opexUAH = Math.round(opexMonthlyEUR * eurToUah * 6); // 6 months working capital

  return NextResponse.json({
    equipmentCostEUR: equipmentMidEUR,
    equipmentMinEUR,
    equipmentMaxEUR,
    premisesCostEUR: premisesMidEUR,
    premisesMinEUR,
    premisesMaxEUR,
    opexMonthlyEUR,
    capexUAH,
    capexMinUAH,
    capexMaxUAH,
    equipmentUAH,
    premisesUAH,
    opexUAH,
    exchangeRate: eurToUah,
    source,
    equipmentDesc,
    currency: "EUR",
    notes: [
      `Equipment: €${equipmentMinEUR.toLocaleString()} – €${equipmentMaxEUR.toLocaleString()} (EUR)`,
      `Premises/construction: €${premisesMinEUR.toLocaleString()} – €${premisesMaxEUR.toLocaleString()} (EUR)`,
      `Total CAPEX: ${capexMinUAH.toLocaleString()} – ${capexMaxUAH.toLocaleString()} UAH (mid: ${capexUAH.toLocaleString()} UAH)`,
      `OPEX (6 months working capital): ~${opexUAH.toLocaleString()} UAH`,
      `Source: ${source}`,
    ],
  });
}
