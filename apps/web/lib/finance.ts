/* ============================================================
   GRANTWORLD — Financial Calculation Engine
   Transparent formulas for capital stack, loan payments,
   eligibility checks, and simulation.
   All functions are pure and testable.
   ============================================================ */

import {
  ProjectPassport, ProjectExpense, FinancingSource, CapitalStack,
  FinancingScenario, SimulationResult, ExchangeRate, LoanProgramRule,
} from "./blended";

/* ---------- Currency conversion ---------- */

export function convertCurrency(amount: number, from: string, to: string, rates: ExchangeRate[]): number {
  if (from === to) return amount;
  // Direct rate
  const direct = rates.find((r) => r.fromCurrency === from && r.toCurrency === to);
  if (direct) return amount * direct.rate;
  // Reverse rate
  const reverse = rates.find((r) => r.fromCurrency === to && r.toCurrency === from);
  if (reverse && reverse.rate > 0) return amount / reverse.rate;
  // USD bridge
  const toUsd = rates.find((r) => r.fromCurrency === from && r.toCurrency === "USD");
  const fromUsd = rates.find((r) => r.fromCurrency === "USD" && r.toCurrency === to);
  if (toUsd && fromUsd) return amount * toUsd.rate * fromUsd.rate;
  return amount; // fallback: no conversion
}

/* ---------- Loan payment (annuity formula) ---------- */

export function calculateMonthlyPayment(
  principal: number,
  annualRate: number,
  termMonths: number
): number {
  if (principal <= 0 || termMonths <= 0) return 0;
  const monthlyRate = annualRate / 100 / 12;
  if (monthlyRate === 0) return principal / termMonths;
  return (principal * monthlyRate * Math.pow(1 + monthlyRate, termMonths)) /
    (Math.pow(1 + monthlyRate, termMonths) - 1);
}

export function calculateTotalRepayment(
  principal: number,
  annualRate: number,
  termMonths: number
): number {
  return calculateMonthlyPayment(principal, annualRate, termMonths) * termMonths;
}

export function calculateTotalInterest(
  principal: number,
  annualRate: number,
  termMonths: number
): number {
  return calculateTotalRepayment(principal, annualRate, termMonths) - principal;
}

/* ---------- Capital stack computation ---------- */

export function computeCapitalStack(
  stack: CapitalStack,
  totalInvestment: number
): {
  totalGrant: number;
  totalLoan: number;
  totalEquity: number;
  totalOther: number;
  financingGap: number;
  grantShare: number;
  debtToEquityRatio: number;
  repayableCapital: number;
  nonRepayableCapital: number;
  monthlyLoanPayment: number;
  totalRepayment: number;
  estimatedInterestCost: number;
} {
  const grants = stack.sources.filter((s) => s.enabled && s.type === "grant");
  const loans = stack.sources.filter((s) => s.enabled && s.type === "loan");
  const equity = stack.sources.filter((s) => s.enabled && s.type === "equity");
  const others = stack.sources.filter((s) => s.enabled && s.type === "other");

  const totalGrant = grants.reduce((sum, s) => sum + s.amount, 0);
  const totalLoan = loans.reduce((sum, s) => sum + s.amount, 0);
  const totalEquity = equity.reduce((sum, s) => sum + s.amount, 0);
  const totalOther = others.reduce((sum, s) => sum + s.amount, 0);

  const totalFunded = totalGrant + totalLoan + totalEquity + totalOther;
  const financingGap = Math.max(0, totalInvestment - totalFunded);

  const grantShare = totalInvestment > 0 ? (totalGrant / totalInvestment) * 100 : 0;
  const debtToEquityRatio = totalEquity > 0 ? totalLoan / totalEquity : 0;

  const repayableCapital = totalLoan + totalOther;
  const nonRepayableCapital = totalGrant + totalEquity;

  // Aggregate loan payment (weighted average)
  let monthlyLoanPayment = 0;
  let totalRepayment = 0;
  let estimatedInterestCost = 0;
  for (const loan of loans) {
    if (loan.interestRate && loan.loanTermMonths) {
      const mp = calculateMonthlyPayment(loan.amount, loan.interestRate, loan.loanTermMonths);
      monthlyLoanPayment += mp;
      totalRepayment += mp * loan.loanTermMonths;
      estimatedInterestCost += mp * loan.loanTermMonths - loan.amount;
    }
  }

  return {
    totalGrant,
    totalLoan,
    totalEquity,
    totalOther,
    financingGap,
    grantShare: Math.round(grantShare * 10) / 10,
    debtToEquityRatio: Math.round(debtToEquityRatio * 100) / 100,
    repayableCapital,
    nonRepayableCapital,
    monthlyLoanPayment: Math.round(monthlyLoanPayment * 100) / 100,
    totalRepayment: Math.round(totalRepayment * 100) / 100,
    estimatedInterestCost: Math.round(estimatedInterestCost * 100) / 100,
  };
}

/* ---------- Expense allocation validation ---------- */

export function validateExpenseAllocation(expense: ProjectExpense): {
  valid: boolean;
  overallocated: boolean;
  message: string;
} {
  const totalAllocated = expense.allocatedGrant + expense.allocatedLoan + expense.founderContribution;
  if (totalAllocated > expense.amount) {
    return {
      valid: false,
      overallocated: true,
      message: `Allocation exceeds expense: ${totalAllocated} > ${expense.amount} (${expense.description})`,
    };
  }
  if (expense.remainingBalance !== expense.amount - totalAllocated) {
    return {
      valid: false,
      overallocated: false,
      message: `Remaining balance mismatch: ${expense.remainingBalance} ≠ ${expense.amount - totalAllocated}`,
    };
  }
  return { valid: true, overallocated: false, message: "" };
}

export function validateAllExpenses(expenses: ProjectExpense[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  for (const exp of expenses) {
    const v = validateExpenseAllocation(exp);
    if (!v.valid) errors.push(v.message);
  }
  return { valid: errors.length === 0, errors };
}

/* ---------- Simulation ---------- */

export function runSimulation(
  totalInvestment: number,
  grantAmount: number,
  loanAmount: number,
  loanRate: number,
  loanTermMonths: number,
  equityAmount: number,
  ownContribution: number,
  jobsCreated: number
): SimulationResult {
  const monthlyPayment = calculateMonthlyPayment(loanAmount, loanRate, loanTermMonths);
  const totalRepayment = calculateTotalRepayment(loanAmount, loanRate, loanTermMonths);
  const totalInterest = calculateTotalInterest(loanAmount, loanRate, loanTermMonths);

  const totalFunded = grantAmount + loanAmount + equityAmount + ownContribution;
  const financingGap = Math.max(0, totalInvestment - totalFunded);

  const grantShare = totalInvestment > 0 ? (grantAmount / totalInvestment) * 100 : 0;
  const debtToEquityRatio = equityAmount > 0 ? loanAmount / equityAmount : 0;

  return {
    monthlyPayment: Math.round(monthlyPayment * 100) / 100,
    totalInterest: Math.round(totalInterest * 100) / 100,
    totalRepayment: Math.round(totalRepayment * 100) / 100,
    financingGap: Math.round(financingGap * 100) / 100,
    grantShare: Math.round(grantShare * 10) / 10,
    debtToEquityRatio: Math.round(debtToEquityRatio * 100) / 100,
    founderContribution: ownContribution,
    repayableCapital: loanAmount,
    nonRepayableCapital: grantAmount + equityAmount,
  };
}

/* ---------- Loan eligibility (rule-based) ---------- */

export function checkLoanEligibility(
  rule: LoanProgramRule,
  applicantData: {
    country: string;
    industry: string;
    loanAmount: number;
    loanPurpose: string;
    hasCollateral: boolean;
  }
): {
  eligible: boolean;
  reasons: string[];
  warnings: string[];
} {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let eligible = true;

  // Country check
  if (rule.eligibilityConditions.some((c) => c.includes("Ukraine")) && applicantData.country !== "UA") {
    eligible = false;
    reasons.push("Applicant country is not Ukraine");
  } else {
    reasons.push("Country eligibility satisfied");
  }

  // Loan amount check
  if (applicantData.loanAmount < rule.minLoanAmount) {
    eligible = false;
    reasons.push(`Loan amount below minimum: ${applicantData.loanAmount} < ${rule.minLoanAmount}`);
  } else if (applicantData.loanAmount > rule.maxLoanAmount) {
    eligible = false;
    reasons.push(`Loan amount exceeds maximum: ${applicantData.loanAmount} > ${rule.maxLoanAmount}`);
  } else {
    reasons.push("Loan amount within limits");
  }

  // Industry check
  if (rule.eligibleSectors.length > 0 && !rule.eligibleSectors.includes(applicantData.industry)) {
    warnings.push(`Industry "${applicantData.industry}" may not be in eligible sectors: ${rule.eligibleSectors.join(", ")}`);
  } else {
    reasons.push("Industry eligible");
  }

  // Purpose check
  if (rule.eligiblePurposes.length > 0 && !rule.eligiblePurposes.includes(applicantData.loanPurpose)) {
    warnings.push(`Loan purpose "${applicantData.loanPurpose}" not in eligible purposes: ${rule.eligiblePurposes.join(", ")}`);
  } else {
    reasons.push("Loan purpose eligible");
  }

  // Collateral check
  if (rule.collateralRequired && !applicantData.hasCollateral) {
    eligible = false;
    reasons.push("Collateral required but not provided");
  } else if (rule.collateralRequired) {
    reasons.push("Collateral requirement satisfied");
  }

  return { eligible, reasons, warnings };
}

/* ---------- Project budget recalculation ---------- */

export function recalculateBudget(
  expenses: ProjectExpense[]
): { total: number; capex: number; opex: number } {
  const capex = expenses
    .filter((e) => e.category === "capex")
    .reduce((sum, e) => sum + e.amount, 0);
  const opex = expenses
    .filter((e) => e.category === "opex")
    .reduce((sum, e) => sum + e.amount, 0);
  return { total: capex + opex, capex, opex };
}
