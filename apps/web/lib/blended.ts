/* ============================================================
   GRANTWORLD — Blended Finance Orchestration
   Data model extensions for Projects, Capital Stack, Loans,
   Applications, AI Intake, and Financing.
   All types are versioned-rule-capable where required.
   ============================================================ */

/* ---------- PHASE: Project Passport ---------- */

export interface ProjectExpense {
  id: string;
  description: string;
  category: "capex" | "opex";
  amount: number;
  currency: string;
  eligibleSources: string[];        // source IDs that can fund this
  allocatedGrant: number;
  allocatedLoan: number;
  founderContribution: number;
  remainingBalance: number;
}

export interface ProjectBudget {
  totalInvestment: number;
  currency: string;
  capex: number;                    // equipment + installation + construction
  opex: number;                     // working capital + operating costs
  expectedRevenue: number;
  operatingCosts: number;
  employmentCreation: number;
  ownContribution: number;
  requiredExternalFunding: number;
}

export interface ProjectPassport {
  id: string;
  userId: string;
  name: string;
  description: string;
  country: string;
  region: string;
  municipality: string;
  legalEntity: string;
  industry: string;
  naceCode: string;
  kvedCodes: string[];
  budget: ProjectBudget;
  expenses: ProjectExpense[];
  timeline: string;
  aiRecommendations: string;        // AI explanation of suitable programs
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

/* ---------- PHASE: Blended Finance / Capital Stack ---------- */

export type FinancingSourceType = "grant" | "loan" | "equity" | "other";
export type FinancingStrategy = "grant_first" | "loan_first" | "parallel";

export interface FinancingSource {
  id: string;
  projectId: string;
  name: string;
  type: FinancingSourceType;
  amount: number;
  currency: string;
  interestRate: number | null;     // for loans
  loanTermMonths: number | null;   // for loans
  repaymentType: "non_repayable" | "repayable" | "equity";
  notes: string;
  enabled: boolean;
}

export interface CapitalAllocation {
  expenseId: string;
  sourceId: string;
  amount: number;
}

export interface CapitalStack {
  id: string;
  projectId: string;
  strategy: FinancingStrategy;
  sources: FinancingSource[];
  allocations: CapitalAllocation[];
  createdAt: string;
  updatedAt: string;
}

export interface FinancingScenario {
  id: string;
  projectId: string;
  name: string;
  totalInvestment: number;
  grantAmount: number;
  loanAmount: number;
  loanRate: number;
  loanTermMonths: number;
  equityAmount: number;
  ownContribution: number;
  jobsCreated: number;
  createdAt: string;
}

/* ---------- PHASE: Loan Programs 5-7-9% ---------- */

export interface LoanProgramRule {
  id: string;
  programId: string;
  effectiveDate: string;
  expirationDate: string | null;
  officialSource: string;
  verificationTimestamp: string;
  dataSource: string;
  interestRateMin: number;
  interestRateMax: number;
  maxLoanAmount: number;
  minLoanAmount: number;
  loanDurationMinMonths: number;
  loanDurationMaxMonths: number;
  eligiblePurposes: string[];
  eligibleSectors: string[];
  collateralRequired: boolean;
  requiredDocuments: string[];
  eligibilityConditions: string[];
  compensationRules: string;
  rulesVersion: number;
  isActive: boolean;
}

export interface LoanProgram {
  id: string;
  name: string;
  country: string;
  description: string;
  programType: string;
  currentRates: string;             // human-readable summary
  participatingBanks: string[];
  isActive: boolean;
  createdAt: string;
}

export interface BankProduct {
  id: string;
  bankName: string;
  programId: string;
  interestRate: number;
  maxLoanAmount: number;
  loanTermMonths: number;
  collateralRequirements: string;
  requiredDocuments: string[];
  eligibilityRules: string[];
  contactUrl: string;
  isActive: boolean;
}

/* ---------- PHASE: Application Studio & Tracker ---------- */

export type ApplicationDocSection =
  | "executive_summary"
  | "project_description"
  | "market_analysis"
  | "equipment_justification"
  | "implementation_plan"
  | "jobs_social_impact"
  | "financial_forecast"
  | "budget"
  | "sustainability"
  | "risk_assessment";

export interface ApplicationDocument {
  id: string;
  projectId: string;
  grantId: string;
  section: ApplicationDocSection;
  title: string;
  content: string;
  requirements: string;
  completenessScore: number;        // 0-100
  missingItems: string[];
  financialValidated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationVersion {
  id: string;
  docId: string;
  content: string;
  version: number;
  createdAt: string;
  note: string;
}

export interface SubmissionEvent {
  id: string;
  applicationId: string;
  at: string;
  status: string;
  note: string;
  confirmationNumber: string | null;
}

export interface ApplicationTrackerEntry {
  id: string;
  userId: string;
  projectId: string;
  grantId: string;
  grantTitle: string;
  status: TrackedStatus;
  officialUrl: string;
  donorContact: string;
  deadline: string | null;
  requiredDocuments: string[];
  responsiblePerson: string;
  submissionDate: string | null;
  confirmationNumber: string | null;
  notes: string;
  uploadedFiles: string[];
  history: SubmissionEvent[];
  createdAt: string;
  updatedAt: string;
}

export type TrackedStatus =
  | "researching"
  | "eligibility_check"
  | "preparing_documents"
  | "drafting"
  | "ready_to_submit"
  | "submitted"
  | "under_review"
  | "approved"
  | "rejected"
  | "on_hold";

/* ---------- PHASE: External AI Writer Bridge ---------- */

export interface ExternalAIExport {
  id: string;
  projectId: string;
  grantId: string;
  exportType: "passport" | "requirements" | "structure" | "financial" | "budget" | "criteria" | "full_prompt";
  content: string;
  prompt: string;
  createdAt: string;
}

export interface ExternalAIImport {
  id: string;
  projectId: string;
  grantId: string;
  fileName: string;
  fileType: "docx" | "pdf" | "text";
  content: string;
  matchedSections: Record<string, string>;
  sourceService: string;
  reviewed: boolean;
  approved: boolean;
  createdAt: string;
}

/* ---------- PHASE: Exchange Rates ---------- */

export interface ExchangeRate {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  timestamp: string;
  source: string;
}

/* ---------- PHASE: Financial Simulator ---------- */

export interface SimulationResult {
  monthlyPayment: number;
  totalInterest: number;
  totalRepayment: number;
  financingGap: number;
  grantShare: number;
  debtToEquityRatio: number;
  founderContribution: number;
  repayableCapital: number;
  nonRepayableCapital: number;
}
