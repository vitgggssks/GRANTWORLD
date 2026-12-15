/* ============================================================
   GRANTWORLD — Blended Finance Seed Data
   Loan programs (5-7-9%), bank products, exchange rates.
   ALL loan conditions are DEMO data, clearly marked.
   Real conditions must be configured by admins via the
   versioned rule system — never hardcode as current facts.
   ============================================================ */

import { LoanProgram, LoanProgramRule, BankProduct, ExchangeRate } from "../blended";

const now = () => new Date().toISOString();
const days30 = new Date(Date.now() + 30 * 86400000).toISOString();

export const loanProgramsSeed: LoanProgram[] = [
  {
    id: "lp-5-7-9",
    name: "Affordable Loans 5-7-9%",
    country: "UA",
    description:
      "Ukrainian state-supported lending program providing affordable loans to SMEs and entrepreneurs. Interest rate subsidized by the state, with differentiated rates depending on loan purpose and borrower category. DEMO DATA — verify current conditions with the National Bank of Ukraine and participating banks.",
    programType: "state_subsidized_loan",
    currentRates: "5-7-9% annual interest (DEMO — verify current NBU conditions)",
    participatingBanks: ["oschadbank", "privatbank", "ukrgasbank", "pumb"],
    isActive: true,
    createdAt: now(),
  },
];

export const loanRulesSeed: LoanProgramRule[] = [
  {
    id: "lr-5-7-9-v1",
    programId: "lp-5-7-9",
    effectiveDate: "2024-01-01",
    expirationDate: null,
    officialSource: "DEMO — National Bank of Ukraine program documentation (to be verified by admin)",
    verificationTimestamp: now(),
    dataSource: "admin-configured",
    interestRateMin: 5,
    interestRateMax: 9,
    maxLoanAmount: 15000000,   // UAH — DEMO
    minLoanAmount: 100000,     // UAH — DEMO
    loanDurationMinMonths: 12,
    loanDurationMaxMonths: 60,
    eligiblePurposes: [
      "equipment_purchase",
      "machinery",
      "construction",
      "working_capital",
      "energy_efficiency",
      "business_expansion",
    ],
    eligibleSectors: [
      "manufacturing",
      "agricultural_processing",
      "trade",
      "services",
      "transport",
      "it",
    ],
    collateralRequired: true,
    requiredDocuments: [
      "Business registration documents",
      "Financial statements (last 12 months)",
      "Business plan / project justification",
      "Collateral documents (if applicable)",
      "Tax identification",
      "Bank statement",
    ],
    eligibilityConditions: [
      "Registered as a legal entity or individual entrepreneur in Ukraine",
      "Active business operations for at least 6 months",
      "No overdue debts to state budget or banks",
      "Credit history check by the participating bank",
    ],
    compensationRules:
      "State compensates the difference between the commercial rate and the subsidized rate. DEMO — exact compensation mechanism to be verified.",
    rulesVersion: 1,
    isActive: true,
  },
];

export const bankProductsSeed: BankProduct[] = [
  {
    id: "bp-oschadbank",
    bankName: "Oschadbank",
    programId: "lp-5-7-9",
    interestRate: 7,
    maxLoanAmount: 15000000,
    loanTermMonths: 48,
    collateralRequirements: "Fixed or movable property; equipment; vehicles",
    requiredDocuments: ["Financial statements", "Business plan", "Collateral docs", "Registration"],
    eligibilityRules: ["Registered in Ukraine", "6+ months active", "Clean credit history"],
    contactUrl: "https://www.oschadbank.ua/",
    isActive: true,
  },
  {
    id: "bp-privatbank",
    bankName: "PrivatBank",
    programId: "lp-5-7-9",
    interestRate: 9,
    maxLoanAmount: 15000000,
    loanTermMonths: 36,
    collateralRequirements: "Collateral per bank requirements",
    requiredDocuments: ["Financial statements", "Business plan", "Collateral docs", "Registration"],
    eligibilityRules: ["Registered in Ukraine", "6+ months active", "Clean credit history"],
    contactUrl: "https://www.privatbank.ua/",
    isActive: true,
  },
  {
    id: "bp-ukrgasbank",
    bankName: "Ukrgasbank",
    programId: "lp-5-7-9",
    interestRate: 6,
    maxLoanAmount: 12000000,
    loanTermMonths: 60,
    collateralRequirements: "Real estate or equipment",
    requiredDocuments: ["Financial statements", "Business plan", "Collateral docs", "Registration"],
    eligibilityRules: ["Registered in Ukraine", "6+ months active", "Clean credit history"],
    contactUrl: "https://ukrgasbank.ua/",
    isActive: true,
  },
  {
    id: "bp-pumb",
    bankName: "PUMB",
    programId: "lp-5-7-9",
    interestRate: 7,
    maxLoanAmount: 10000000,
    loanTermMonths: 48,
    collateralRequirements: "Collateral per bank requirements",
    requiredDocuments: ["Financial statements", "Business plan", "Collateral docs", "Registration"],
    eligibilityRules: ["Registered in Ukraine", "6+ months active", "Clean credit history"],
    contactUrl: "https://www.pumb.ua/",
    isActive: true,
  },
];

export const exchangeRatesSeed: ExchangeRate[] = [
  {
    fromCurrency: "USD",
    toCurrency: "UAH",
    rate: 41.5,
    timestamp: now(),
    source: "DEMO — static rate (configure real-time rates via admin)",
  },
  {
    fromCurrency: "EUR",
    toCurrency: "UAH",
    rate: 44.8,
    timestamp: now(),
    source: "DEMO — static rate (configure real-time rates via admin)",
  },
  {
    fromCurrency: "USD",
    toCurrency: "EUR",
    rate: 0.92,
    timestamp: now(),
    source: "DEMO — static rate (configure real-time rates via admin)",
  },
];
