import { FOUNDING_MONTHS, LAUNCH_DATE, PAYMENTS_OPEN_LABEL, SUPPORT_EMAIL, TRIAL_DAYS } from "@/lib/config";

// Help articles for the creator help chat (D-163): short, plain answers to the questions creators ask
// most. They are matched by keywords as the creator types, and they are the only source the AI answer
// may use. Keep each answer true to the product; change it when the product changes. Client-safe.

export type HelpArticle = {
  id: string;
  title: string;
  /** Words and phrases a creator might type (lower case). */
  keywords: readonly string[];
  /** Plain text; blank lines split paragraphs. */
  body: string;
  /** A dashboard path that fixes it, if there is one. */
  href?: string;
  linkLabel?: string;
};

const LAUNCH = new Date(`${LAUNCH_DATE}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: "connect-paypal",
    title: "How do I connect PayPal?",
    keywords: ["paypal", "connect", "client id", "secret", "payments", "get paid", "payment method", "credentials", "developer.paypal"],
    body: `Go to Settings > Payments. You need a PayPal Business account.\n\n1. Sign in at developer.paypal.com and open Apps & Credentials.\n2. Click Create App, name it "Pickstall", choose Merchant and create it.\n3. Copy the Client ID and the Secret into Settings > Payments and save. We set up the payment notifications for you.\n\nBuyers then pay straight into your PayPal. Pickstall never holds your money. Connecting payments opens on ${PAYMENTS_OPEN_LABEL}.`,
    href: "/dashboard/settings/payments",
    linkLabel: "Open Settings > Payments",
  },
  {
    id: "payments-locked",
    title: "Why can't I connect payments or publish yet?",
    keywords: ["locked", "cannot connect", "can't connect", "not available", "opens", "28 december", "launch", "early", "publish button", "disabled", "wait"],
    body: `Pickstall launches on ${LAUNCH}. Until then you can add products and design your store.\n\nConnecting PayPal or Stripe opens on ${PAYMENTS_OPEN_LABEL}, and publishing opens on launch day. Your free time starts counting on launch day, not before, so you lose nothing by setting up early.`,
  },
  {
    id: "publish-store",
    title: "How do I publish my store?",
    keywords: ["publish", "go live", "live", "public", "share link", "store link", "store not showing", "draft store"],
    body: "Finish the setup steps on My Store, then use Go Live (or Settings > Store) and click Publish.\n\nOnly published products show on your store page. A product saved as a draft stays hidden: open it in Products and publish it. You can unpublish your store any time in Settings.",
    href: "/dashboard/setup",
    linkLabel: "Open the setup steps",
  },
  {
    id: "product-not-showing",
    title: "My product doesn't show on my store page",
    keywords: ["product", "not showing", "not visible", "hidden", "draft", "can't see product", "missing product", "product missing"],
    body: "A product shows on your store only when both your store and the product are published.\n\nOpen Products, check the product's status, and publish it. A product needs a title, a price (0 is fine for free) and a way to deliver it (a file or a link) before it can be published.",
    href: "/dashboard/products",
    linkLabel: "Open Products",
  },
  {
    id: "digital-delivery",
    title: "How do buyers get my digital product?",
    keywords: ["deliver", "delivery", "download", "file", "link", "google drive", "notion", "upload", "buyer get", "access"],
    body: "In the product's Details, under \"How buyers get it\", either upload a file or choose Redirect to URL and paste a link (Google Drive, Notion, Dropbox...).\n\nAfter paying, the buyer gets an email with an access link, and the product stays in their library. Files are delivered through short-lived private links, so the file itself is never public.",
  },
  {
    id: "buyer-no-email",
    title: "A buyer says they didn't get the email",
    keywords: ["no email", "didn't get", "did not receive", "email not received", "spam", "buyer email", "resend", "access link"],
    body: "Ask the buyer to check spam and promotions first, and to search for your store name.\n\nThe buyer can also sign in on Pickstall with the same email: everything they bought is in their library. You can see the order and the buyer's email in Orders. If the email address was typed wrong, write to us and we will help.",
    href: "/dashboard/orders",
    linkLabel: "Open Orders",
  },
  {
    id: "refund",
    title: "How do I refund a buyer?",
    keywords: ["refund", "money back", "return", "cancel order", "chargeback"],
    body: "Open Orders, click the order and choose Refund. The full amount goes back to the buyer through PayPal or Stripe, and the buyer loses access.\n\nYour payment provider decides whether its fee is returned. Pickstall takes no fee, so there is nothing to refund on our side.",
    href: "/dashboard/orders",
    linkLabel: "Open Orders",
  },
  {
    id: "plans-trial",
    title: "What do the plans cost, and what happens after the free trial?",
    keywords: ["plan", "price", "pricing", "trial", "free", "founding", "upgrade", "starter", "pro", "subscription", "pay pickstall", "paused"],
    body: `Every new store gets a ${TRIAL_DAYS}-day free trial (founding creators get ${FOUNDING_MONTHS} months free). Free time counts from launch day.\n\nAfter that pick Starter or Pro in Settings > Plan. Pickstall takes 0% of your sales either way. If you don't pick a plan, your store pauses: nothing is deleted, and buyers keep access to what they bought.`,
    href: "/dashboard/settings/plan",
    linkLabel: "Open Settings > Plan",
  },
  {
    id: "fees",
    title: "Does Pickstall take a fee from my sales?",
    keywords: ["fee", "fees", "commission", "percentage", "cut", "transaction fee", "0%"],
    body: "No. Pickstall takes 0% of your sales. Buyers pay into your own PayPal or Stripe account, and only their normal processing fee applies.",
  },
  {
    id: "store-design",
    title: "How do I change how my store looks?",
    keywords: ["design", "theme", "color", "colour", "font", "look", "layout", "customize", "customise", "logo", "photo", "bio", "sections"],
    body: "Open Store design. It has three steps:\n\n1. Pick a look: a ready-made look, or a theme and button color.\n2. Style (optional): page color, font, button shape and layout. More options are under \"More options\".\n3. Content: add or reorder sections like About, FAQ and testimonials.\n\nYour name, photo and bio are in your store details.",
    href: "/dashboard/design",
    linkLabel: "Open Store design",
  },
  {
    id: "username",
    title: "How do I change my store link (username)?",
    keywords: ["username", "store link", "url", "change link", "rename", "slug", "handle"],
    body: "Go to Settings > Store and use Change next to your username. Your old link stops working, so update it in your bio afterwards.",
    href: "/dashboard/settings",
    linkLabel: "Open Settings",
  },
  {
    id: "custom-domain",
    title: "Can I use my own domain?",
    keywords: ["domain", "custom domain", "own domain", "dns", "www"],
    body: "Custom domains are coming soon. For now your store lives at your Pickstall link, which you can put in your bio.",
  },
  {
    id: "dashboard-locked",
    title: "Why are parts of my dashboard locked?",
    keywords: ["locked", "lock", "can't open", "grey", "disabled menu", "finish setting up"],
    body: "Most of the dashboard opens after you finish the setup steps on My Store: your store details and a first product (and payments and publishing once they open). A store with a paid order also opens fully.",
    href: "/dashboard/setup",
    linkLabel: "Open the setup steps",
  },
  {
    id: "courses-coaching",
    title: "Can I sell courses and coaching calls?",
    keywords: ["course", "lesson", "video", "coaching", "call", "booking", "calendar", "1:1", "session"],
    body: "Yes. In Products, create a course (modules and lessons with video) or a coaching call (buyers pick a time after paying). Plans limit how many courses and how many hours of course video you can have.",
    href: "/dashboard/products",
    linkLabel: "Open Products",
  },
  {
    id: "account-email",
    title: "How do I sign in or change my email?",
    keywords: ["sign in", "login", "log in", "code", "6-digit", "password", "email change", "account", "can't login"],
    body: "Pickstall signs you in with a 6-digit code sent to your email: no password needed. If the code doesn't arrive, check spam and wait a minute before asking for a new one.\n\nYour account details are in Settings > Account.",
    href: "/dashboard/settings/account",
    linkLabel: "Open Settings > Account",
  },
];

export const SUPPORT_EMAIL_TEXT = `Or email us at ${SUPPORT_EMAIL}.`;
