// Dates of the admin money tracker (D-154). Entries carry a calendar day ("2026-12-07") as the
// founder wrote it, in India's time zone; periods are inclusive day ranges. India's financial year
// runs from 1 April to 31 March ("FY 2026-27" starts on 2026-04-01).

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^(\d{4})-(\d{2})$/;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today's date in India, as YYYY-MM-DD. */
export function indiaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** True for a real calendar day written as YYYY-MM-DD. */
export function isRealDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The last day of a month (month 1-12). */
function lastDay(year: number, month: number): string {
  return `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;
}

/** "2026-12" moved by `delta` months. */
export function addMonths(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (mon - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** "Dec 2026" */
export function monthLabel(month: string): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[mon - 1]} ${year}`;
}

/** The year a financial year starts in, for a day: 2027-02-10 is in FY 2026-27, so 2026. */
export function fyStartYear(day: string): number {
  const year = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 4 ? year : year - 1;
}

/** "FY 2026-27" */
export function fyLabel(startYear: number): string {
  return `FY ${startYear}-${pad((startYear + 1) % 100)}`;
}

export type FinancePeriod = {
  /** The value in the URL (`?period=`). */
  key: string;
  label: string;
  /** First and last day, inclusive; null for "all time". */
  from: string | null;
  to: string | null;
};

/** Reads `?period=`: month, last-month, fy, last-fy, all, a month ("2026-11") or a financial year ("fy-2025"). */
export function resolvePeriod(raw: string | undefined, today: string): FinancePeriod {
  const thisMonth = today.slice(0, 7);
  const monthPeriod = (month: string, key: string, label?: string): FinancePeriod => {
    const [year, mon] = month.split("-").map(Number) as [number, number];
    return { key, label: label ?? monthLabel(month), from: `${month}-01`, to: lastDay(year, mon) };
  };
  const fyPeriod = (startYear: number, key: string): FinancePeriod => ({ key, label: fyLabel(startYear), from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` });

  if (raw === "all") return { key: "all", label: "All time", from: null, to: null };
  if (raw === "last-month") return monthPeriod(addMonths(thisMonth, -1), "last-month");
  if (raw === "fy") return fyPeriod(fyStartYear(today), "fy");
  if (raw === "last-fy") return fyPeriod(fyStartYear(today) - 1, "last-fy");
  const fy = raw ? /^fy-(\d{4})$/.exec(raw) : null;
  if (fy && Number(fy[1]) >= 2020 && Number(fy[1]) <= 2100) return fyPeriod(Number(fy[1]), raw as string);
  const month = raw ? MONTH.exec(raw) : null;
  if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12 && Number(month[1]) >= 2020 && Number(month[1]) <= 2100) return monthPeriod(raw as string, raw as string);
  return monthPeriod(thisMonth, "month");
}

/** True when `day` falls inside the period. */
export function inPeriod(day: string, period: Pick<FinancePeriod, "from" | "to">): boolean {
  return (period.from === null || day >= period.from) && (period.to === null || day <= period.to);
}

/**
 * The months to chart for a period: a financial year's own 12 months (April to March); otherwise
 * the 12 months ending with the period's last month (or this month, when the period runs past
 * today or has no end).
 */
export function chartMonths(period: Pick<FinancePeriod, "from" | "to">, today: string): string[] {
  if (period.from?.endsWith("-04-01") && period.to === `${Number(period.from.slice(0, 4)) + 1}-03-31`) {
    const start = period.from.slice(0, 7);
    return Array.from({ length: 12 }, (_, index) => addMonths(start, index));
  }
  const thisMonth = today.slice(0, 7);
  const end = period.to && period.to.slice(0, 7) < thisMonth ? period.to.slice(0, 7) : thisMonth;
  return Array.from({ length: 12 }, (_, index) => addMonths(end, index - 11));
}
