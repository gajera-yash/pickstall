import { FINANCE_BASE_CURRENCY, FINANCE_FOREIGN_CURRENCIES, FINANCE_PARTNERS } from "@/lib/config";

// The fixed lists of the admin money tracker (D-154): entry kinds, categories, payment methods and
// the parties money moves between. Safe to import from client components (no server code here).

/** Expense: money the business spent. Income: money it earned. Transfer: money moved between parties. */
export const FINANCE_KINDS = ["expense", "income", "transfer"] as const;
export type FinanceKind = (typeof FINANCE_KINDS)[number];

export const FINANCE_KIND_LABELS: Record<FinanceKind, string> = {
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
};

export const EXPENSE_CATEGORIES = [
  "hosting",
  "domains",
  "software",
  "ai",
  "marketing",
  "design",
  "freelancers",
  "legal",
  "fees",
  "taxes",
  "hardware",
  "internet",
  "travel",
  "other_expense",
] as const;

export const INCOME_CATEGORIES = ["plans", "services", "refunds", "interest", "other_income"] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type FinanceCategory = ExpenseCategory | IncomeCategory;

export const FINANCE_CATEGORY_LABELS: Record<FinanceCategory, string> = {
  hosting: "Hosting & servers",
  domains: "Domains & email",
  software: "Software & tools",
  ai: "AI & APIs",
  marketing: "Marketing & ads",
  design: "Design & content",
  freelancers: "Freelancers & contractors",
  legal: "Legal, company & compliance",
  fees: "Bank & payment fees",
  taxes: "Taxes (GST, TDS)",
  hardware: "Hardware & equipment",
  internet: "Office, phone & internet",
  travel: "Travel & meetings",
  other_expense: "Other expense",
  plans: "Pickstall plans",
  services: "Services & consulting",
  refunds: "Refunds & cashback",
  interest: "Interest",
  other_income: "Other income",
};

export function categoriesFor(kind: FinanceKind): readonly FinanceCategory[] {
  if (kind === "expense") return EXPENSE_CATEGORIES;
  if (kind === "income") return INCOME_CATEGORIES;
  return [];
}

export const PAYMENT_METHODS = ["upi", "card", "bank", "cash", "paypal", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Card",
  bank: "Bank transfer",
  cash: "Cash",
  paypal: "PayPal",
  other: "Other",
};

export type PartnerId = (typeof FINANCE_PARTNERS)[number]["id"];

/** The business's own account (once it has one): its money is neither partner's. */
export const COMPANY_PARTY = "company";

/** Who money comes from or goes to: a partner or the company account. */
export type FinanceParty = PartnerId | typeof COMPANY_PARTY;

export const PARTNER_IDS: readonly PartnerId[] = FINANCE_PARTNERS.map((partner) => partner.id);
export const FINANCE_PARTIES: readonly FinanceParty[] = [...PARTNER_IDS, COMPANY_PARTY];

export function partyLabel(party: FinanceParty): string {
  if (party === COMPANY_PARTY) return "Company account";
  return FINANCE_PARTNERS.find((partner) => partner.id === party)?.name ?? party;
}

export function isFinanceParty(value: string): value is FinanceParty {
  return (FINANCE_PARTIES as readonly string[]).includes(value);
}

export function isFinanceCategory(value: string): value is FinanceCategory {
  return Object.hasOwn(FINANCE_CATEGORY_LABELS, value);
}

export type FinanceForeignCurrency = (typeof FINANCE_FOREIGN_CURRENCIES)[number];

/**
 * An amount in the books' currency, with Indian digit grouping: "₹1,23,456" for whole rupees,
 * "₹99.50" otherwise, "-₹500" when negative.
 */
export function formatInr(cents: number): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: FINANCE_BASE_CURRENCY.toUpperCase(),
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}
