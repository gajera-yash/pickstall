// Product-wide constants. Change the product name or domain here only.

export const APP_NAME = "Pickstall";

/** Where creators reach a person for help. */
export const SUPPORT_EMAIL = "pickstallstore@gmail.com";

/** Shown under the logo on auth pages. */
export const APP_TAGLINE = "Creator Store Platform";

/** The one domain the app runs on. Store links are path-based: `{ROOT_DOMAIN}/@username` (D-010). */
export const ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_ROOT_DOMAIN &&
  process.env.NEXT_PUBLIC_ROOT_DOMAIN !== "localhost:3000" &&
  !process.env.NEXT_PUBLIC_ROOT_DOMAIN.includes("localhost")
    ? process.env.NEXT_PUBLIC_ROOT_DOMAIN
    : process.env.NODE_ENV === "production"
      ? "pickstall.store"
      : (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000");

/** Public link of a store, for display (D-010). */
export function storeLink(username: string): string {
  return `${ROOT_DOMAIN}/@${username}`;
}

/** Email sign-in code: length, and how long the "Resend code" button waits (docs/DECISIONS.md D-002). */
export const OTP_LENGTH = 6;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
/** How long an emailed sign-in code stays valid. */
export const OTP_TTL_SECONDS = 600;

/**
 * How long Better Auth trusts the signed session cookie before checking the database again
 * (lib/auth/auth.ts). Shorter = a session ended elsewhere stops sooner; longer = fewer DB trips.
 */
export const SESSION_COOKIE_CACHE_SECONDS = 5 * 60;

/** Sign-in code emails per email address and per IP address, in a 15-minute window. */
export const SEND_CODE_RATE_LIMITS = {
  perEmail: { max: 5, windowMinutes: 15 },
  perIp: { max: 20, windowMinutes: 15 },
} as const;

/** Signup details wait server-side this long for the email code (docs/DECISIONS.md D-019). */
export const SIGNUP_INTENT_TTL_MINUTES = 30;

/** Live username checks while typing, per IP address. */
export const USERNAME_CHECK_RATE_LIMIT = { max: 120, windowMinutes: 5 } as const;

/** Signup rate limits (D-019): attempts per email, and new signups per IP address. */
/**
 * New stores per browser and per IP address within 30 days (D-071). A soft limit against free-trial
 * abuse: beyond it the creator is asked to contact support. The IP limit is higher because mobile
 * networks put many people behind one address.
 */
export const STORE_CREATION_LIMITS = { perDevice: 2, perIp: 5, windowDays: 30 } as const;

/** "Does this email already have an account?" checks on the signup form, per IP and per browser (D-071). */
export const SIGNUP_EMAIL_CHECK_RATE_LIMIT = { max: 15, windowMinutes: 60 } as const;

export const SIGNUP_RATE_LIMITS = {
  perEmail: { max: 5, windowMinutes: 15 },
  perIp: { max: 10, windowMinutes: 60 },
} as const;

/**
 * Store currencies (D-046): Stripe's presentment currencies for card payments, as listed on
 * docs.stripe.com/currencies for US, UK and Canadian accounts, checked 2026-11-03. Lowercase, as
 * stored in the database and sent to Stripe. Stripe decides at checkout whether a creator's own
 * account can take a currency; re-check this list before changing it.
 */
export const CURRENCIES = [
  "aed", "afn", "all", "amd", "ang", "aoa", "ars", "aud", "awg", "azn", "bam", "bbd",
  "bdt", "bif", "bmd", "bnd", "bob", "brl", "bsd", "bwp", "byn", "bzd", "cad", "cdf",
  "chf", "clp", "cny", "cop", "crc", "cve", "czk", "djf", "dkk", "dop", "dzd", "egp",
  "etb", "eur", "fjd", "fkp", "gbp", "gel", "gip", "gmd", "gnf", "gtq", "gyd", "hkd",
  "hnl", "htg", "huf", "idr", "ils", "inr", "isk", "jmd", "jpy", "kes", "kgs", "khr",
  "kmf", "krw", "kyd", "kzt", "lak", "lbp", "lkr", "lrd", "lsl", "mad", "mdl", "mga",
  "mkd", "mmk", "mnt", "mop", "mur", "mvr", "mwk", "mxn", "myr", "mzn", "nad", "ngn",
  "nio", "nok", "npr", "nzd", "pab", "pen", "pgk", "php", "pkr", "pln", "pyg", "qar",
  "ron", "rsd", "rub", "rwf", "sar", "sbd", "scr", "sek", "sgd", "shp", "sle", "sos",
  "srd", "std", "szl", "thb", "tjs", "top", "try", "ttd", "twd", "tzs", "uah", "ugx",
  "usd", "uyu", "uzs", "vnd", "vuv", "wst", "xaf", "xcd", "xcg", "xof", "xpf", "yer",
  "zar", "zmw",
] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Currencies a store can sell in with PayPal (D-118), from PayPal's REST "Currency codes" reference
 * (developer.paypal.com/api/rest/reference/currency-codes, checked 2026-11-21). Left out: BRL, CNY and
 * MYR (in-country PayPal accounts only), RUB, INR (not on the list), and HUF and TWD (PayPal takes no
 * decimals for them while our amounts keep two). JPY has no decimals on both sides.
 */
export const PAYPAL_CURRENCIES: readonly Currency[] = ["aud", "cad", "chf", "czk", "dkk", "eur", "gbp", "hkd", "ils", "jpy", "mxn", "nok", "nzd", "php", "pln", "sek", "sgd", "thb", "usd"];

/** Currency of a new draft store; the creator can change it in Store setup until the first product. */
export const DEFAULT_CURRENCY: Currency = "usd";

/**
 * Zero-decimal currencies (docs.stripe.com/currencies, "Zero-decimal currencies"): the amount sent to
 * Stripe is the whole amount (500 JPY is 500). UGX is on Stripe's list but is a special case (below).
 */
export const ZERO_DECIMAL_CURRENCIES: readonly Currency[] = ["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "vnd", "vuv", "xaf", "xof", "xpf"];

/**
 * Stripe's "special cases" that are charged in whole units but still sent as two-decimal amounts
 * ending in 00 (5 ISK is 500). Prices in these currencies have no fraction.
 */
export const WHOLE_UNIT_CURRENCIES: readonly Currency[] = ["isk", "ugx"];

/**
 * Stripe's minimum charge per currency (docs.stripe.com/currencies, "Minimum charge amount by
 * currency"), in the amount units Stripe expects. Currencies not listed use one whole unit; Stripe
 * still checks its own minimum when the checkout is created.
 */
export const STRIPE_MIN_CHARGE: Partial<Record<Currency, number>> = {
  usd: 50, aed: 200, ars: 50, aud: 50, brl: 50, cad: 50, chf: 50, cop: 50, czk: 1500, dkk: 250, eur: 50,
  gbp: 30, hkd: 400, huf: 17500, idr: 50, ils: 50, inr: 50, jpy: 50, krw: 50, mxn: 1000, myr: 200,
  nok: 300, nzd: 50, php: 50, pln: 200, ron: 200, rub: 50, sek: 300, sgd: 50, thb: 1000, zar: 50,
};

/** How long a server keeps an exchange rate for "Convert price" (D-146) before asking again. */
export const EXCHANGE_RATE_CACHE_MINUTES = 60;
/** The oldest rate we convert with. Weekends and holidays have no new rates. */
export const EXCHANGE_RATE_MAX_AGE_DAYS = 5;
/** "Convert price" requests per creator. */
export const EXCHANGE_RATE_LIMIT = { max: 30, windowMinutes: 10 } as const;

/**
 * The Website store layout (D-147 to D-150). While true, creators can pick it and its templates, and
 * new stores start with it. Opened on 2026-12-02. Saved designs that use it are read either way.
 */
export const WEBSITE_LAYOUT_OPEN: boolean = true;

/** Highest amount, in Stripe amount units: Stripe's 8-digit limit for most currencies and payment methods. */
export const PRICE_MAX_UNITS = 99_999_999;

/**
 * Slugs a creator may not claim, because they clash with app subdomains or routes.
 * Compared lowercase.
 */
export const RESERVED_SLUGS: readonly string[] = [
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "blog",
  "checkout",
  "dashboard",
  "help",
  "certificates",
  "library",
  "login",
  "mail",
  "onboarding",
  "pricing",
  "privacy",
  "s",
  "signup",
  "static",
  "status",
  "support",
  "terms",
  "www",
];

/** Username changes per owner (D-028). The old link stops working at once (Phase 1). */
export const USERNAME_CHANGE_RATE_LIMIT = { max: 3, windowMinutes: 24 * 60 } as const;

/**
 * Social links on the store page (D-028, D-046): one fixed row per platform, in this order, filled in
 * with a username (an email address for Email, an https link for Website), shown as logos.
 */
export const SOCIAL_LINK_KINDS = ["instagram", "tiktok", "facebook", "x", "linkedin", "youtube", "email", "website"] as const;
export type SocialLinkKind = (typeof SOCIAL_LINK_KINDS)[number];
export const SOCIAL_LINK_LABELS: Record<SocialLinkKind, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  x: "X (Twitter)",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  email: "Email",
  website: "Website",
};
/** One link per platform. */
export const SOCIAL_LINKS_MAX = SOCIAL_LINK_KINDS.length;

/** Product limits (D-030). */
export const PRODUCTS_MAX_PER_STORE = 100;
export const CHECKOUT_QUESTIONS_MAX = 5;
/** Checkout (D-033): attempts per IP address, and the longest answer a buyer may give. */
export const CHECKOUT_RATE_LIMIT = { max: 20, windowMinutes: 10 } as const;

/** Starting Stripe Connect OAuth, per creator (D-053). */
export const STRIPE_CONNECT_RATE_LIMIT = { max: 10, windowMinutes: 15 } as const;

/** Refund requests from the order drawer, per creator (D-053). */
export const REFUND_RATE_LIMIT = { max: 20, windowMinutes: 60 } as const;
/** "Send again" for a buyer's access email, per creator. */
export const ORDER_EMAIL_RATE_LIMIT = { max: 10, windowMinutes: 60 } as const;
export const ANSWER_MAX_CHARS = { text: 300, long_text: 2000 } as const;
export const BUYER_NAME_MAX = 80;

/** Order email link (D-037): how long the "create your password" link works, and how long we keep its record. */
export const ACCESS_LINK_DAYS = 30;
export const ACCESS_RECORD_DAYS = 90;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_RATE_LIMIT = { max: 10, windowMinutes: 15 } as const;

/** Image uploads per creator (D-032). */
export const UPLOAD_RATE_LIMIT = { max: 30, windowMinutes: 10 } as const;

/** Product files buyers download (D-050): largest size, and uploads per creator. */
export const PRODUCT_FILE_MAX_BYTES = 200 * 1024 * 1024;
export const PRODUCT_FILE_UPLOAD_RATE_LIMIT = { max: 20, windowMinutes: 10 } as const;
export const PRODUCT_RATE_LIMIT = { max: 60, windowMinutes: 10 } as const;
/** Curriculum edits (D-055): many small saves while building a course. */
export const COURSE_EDIT_RATE_LIMIT = { max: 300, windowMinutes: 10 } as const;
/** Starting a Bunny video upload creates a video in the creator's library. */
export const COURSE_VIDEO_UPLOAD_RATE_LIMIT = { max: 30, windowMinutes: 60 } as const;

/**
 * Store views and Buy clicks (D-144). The network limit holds back one sender, the store limit holds
 * back many. Above a limit, activity is simply not counted. Totals are kept for this many days.
 */
export const STORE_STATS_IP_LIMIT = { max: 120, windowMinutes: 10 } as const;
export const STORE_STATS_STORE_LIMIT = { max: 3_000, windowMinutes: 10 } as const;
export const STORE_STATS_KEEP_DAYS = 400;
/** The day counting went live (UTC), shown next to the totals. There are no numbers from before it. */
export const STORE_STATS_SINCE = "2026-11-30";

/** Free trial every new store gets (D-072). When it ends without a paid plan, the store pauses. */
export const TRIAL_DAYS = 30;
/**
 * Public launch day (D-159), an India date. Until then the site says "Launching 1 January 2027"
 * with a countdown; on the day it says "We're live"; from the next day the launch lines disappear.
 */
export const LAUNCH_DATE = "2027-01-01";

/** When live payments start (D-160), shown to early creators. Connections open when PAYPAL_MODE=live, not on this date. */
export const PAYMENTS_OPEN_LABEL = "28 December";

/** Founding creators (D-072): free for this many months, granted by the founder, at most this many stores. */
export const FOUNDING_MONTHS = 6;
export const FOUNDING_SPOTS = 10;
/** Plans a creator can pay for (D-073). Prices: PLANNED_PRICE_CENTS. */
export const PAID_PLANS = ["starter", "pro"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
/** Subscribe, switch and portal clicks, per creator. */
export const BILLING_RATE_LIMIT = { max: 20, windowMinutes: 10 } as const;

/** Trial banner turns from info to warning this many days before the end. */
export const TRIAL_WARNING_DAYS = 5;

export const PLANS = ["trial", "starter", "pro", "business"] as const;
export type Plan = (typeof PLANS)[number];

/** Features some plans do not include (PRD F9). Everything else is in every plan. */
export type PlanFeature = "coaching" | "automations" | "upsells";

type PlanLimits = {
  /** `null` means unlimited. */
  maxCourses: number | null;
  videoHours: number;
  emailSubscribers: number;
  features: readonly PlanFeature[];
};

/**
 * Plan limits from PRD F9, enforced since D-098 through lib/plans (never compare plan names
 * elsewhere). The free trial and founding creators get Pro (founder decision, D-098).
 * Video hours and subscriber counts must be checked against Bunny and Resend costs.
 */
export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  trial: { maxCourses: 3, videoHours: 15, emailSubscribers: 1_000, features: ["coaching", "automations", "upsells"] },
  starter: { maxCourses: 2, videoHours: 10, emailSubscribers: 1_000, features: [] },
  pro: { maxCourses: null, videoHours: 100, emailSubscribers: 10_000, features: ["coaching", "automations", "upsells"] },
  business: { maxCourses: null, videoHours: 300, emailSubscribers: 50_000, features: ["coaching", "automations", "upsells"] },
};

/**
 * Monthly plan prices from PRD F9, integer cents (final, confirmed by the founder 2026-11-20).
 * Founding creators pay nothing for 6 months. Change them here only.
 */
export const PLANNED_PRICE_CENTS: Record<Exclude<Plan, "trial">, number> = {
  starter: 1900,
  pro: 3900,
  business: 7900,
};

/**
 * The business partners in the admin money tracker (D-154): who paid an expense, who received
 * income, and each one's share of the business. Shares must add up to 100 (a unit test checks it).
 * Add a partner here only; never rename an `id` once entries use it.
 */
export const FINANCE_PARTNERS = [
  { id: "yash", name: "Yash", sharePercent: 50 },
  { id: "manish", name: "Manishfuva", sharePercent: 50 },
] as const;

/** The currency of the business books (D-154). Bills in other currencies keep their original amount too. */
export const FINANCE_BASE_CURRENCY = "inr";

/** Foreign currencies a bill may also be noted in (D-154), besides the INR amount actually paid. */
export const FINANCE_FOREIGN_CURRENCIES = ["usd", "eur", "gbp"] as const;

/** The largest single money entry: ₹10 crore, in paise (D-154). */
export const FINANCE_MAX_AMOUNT_CENTS = 1_000_000_000;

/** Saving finance entries: at most this many changes per admin per window (D-154). */
export const FINANCE_WRITE_RATE_LIMIT = { max: 120, windowMinutes: 10 } as const;
