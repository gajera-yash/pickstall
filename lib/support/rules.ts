import { z } from "zod";

import { HELP_ARTICLES, type HelpArticle } from "@/lib/support/articles";

// Creator help chat rules (D-163). Pure and client-safe: the creator chat, the admin inbox and the
// server actions share these limits, labels and the article matching.

export const SUPPORT_BODY_MAX = 2000;
export const SUPPORT_SUBJECT_MAX = 120;
/** At most this many articles shown for one question. */
export const ARTICLE_MATCH_MAX = 3;

export const SUPPORT_STATUSES = ["open", "answered", "closed"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

/** What the creator sees. */
export const CREATOR_STATUS_LABELS: Record<SupportStatus, string> = { open: "Waiting for the team", answered: "Team replied", closed: "Closed" };
/** What the admin sees. */
export const TEAM_STATUS_LABELS: Record<SupportStatus, string> = { open: "Needs reply", answered: "Answered", closed: "Closed" };

export const INBOX_FILTERS = ["open", "answered", "closed", "all"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
export const INBOX_FILTER_LABELS: Record<InboxFilter, string> = { open: "Needs reply", answered: "Answered", closed: "Closed", all: "All" };

export function inboxFilterOf(value: unknown): InboxFilter {
  return typeof value === "string" && (INBOX_FILTERS as readonly string[]).includes(value) ? (value as InboxFilter) : "open";
}

/** Plain text a creator or admin typed: no control characters, tidy line ends, trimmed. */
export function cleanText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const body = z
  .string()
  .transform(cleanText)
  .pipe(z.string().min(2, "Write a little more.").max(SUPPORT_BODY_MAX, `Keep it under ${SUPPORT_BODY_MAX.toLocaleString("en")} characters.`));

/** A dashboard path the chat was opened from; anything else is dropped. */
const pagePath = z
  .string()
  .max(200)
  .optional()
  .transform((value) => (value && /^\/dashboard(\/[A-Za-z0-9/_-]*)?$/.test(value) ? value : null));

export const askInput = z.object({ question: body });
export const startThreadInput = z.object({ body, aiAnswer: z.string().max(SUPPORT_BODY_MAX).optional(), pagePath });
export const creatorMessageInput = z.object({ threadId: z.uuid(), body });
export const teamReplyInput = z.object({ threadId: z.uuid(), body, close: z.boolean().optional() });
export const threadStatusInput = z.object({ threadId: z.uuid(), status: z.enum(SUPPORT_STATUSES) });

/** A thread's subject: the first line of the first message, cut to fit. */
export function subjectFrom(text: string): string {
  const first = cleanText(text).split("\n")[0] ?? "";
  return first.length > SUPPORT_SUBJECT_MAX ? `${first.slice(0, SUPPORT_SUBJECT_MAX - 1).trimEnd()}…` : first || "Help request";
}

const STOP_WORDS = new Set(["the", "a", "an", "i", "my", "me", "is", "it", "to", "and", "or", "of", "in", "on", "for", "how", "do", "does", "can", "what", "why", "with", "not", "be", "are", "this", "that", "you", "your", "have", "has", "was", "when", "where", "get", "please", "hai", "che", "ke", "nathi", "nahi", "mane", "kem"]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%:.\s-]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[.:-]+|[.:-]+$/g, ""))
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

/** How well an article fits a question: keyword phrases count most, then single words in the title. */
export function articleScore(article: HelpArticle, question: string): number {
  const text = ` ${question.toLowerCase().replace(/\s+/g, " ")} `;
  const asked = new Set(words(question));
  let score = 0;
  for (const keyword of article.keywords) {
    if (keyword.includes(" ")) {
      if (text.includes(keyword)) score += 3;
    } else if (asked.has(keyword)) {
      score += 2;
    }
  }
  for (const word of words(article.title)) if (asked.has(word)) score += 1;
  return score;
}

/** The best-fitting articles for a question, best first (none when nothing fits). */
export function matchArticles(question: string, articles: readonly HelpArticle[] = HELP_ARTICLES, max = ARTICLE_MATCH_MAX): HelpArticle[] {
  return articles
    .map((article) => ({ article, score: articleScore(article, question) }))
    .filter((row) => row.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((row) => row.article);
}

/** Ready-made team replies for the admin (the admin edits before sending). */
export const SAVED_REPLIES: readonly { label: string; body: string }[] = [
  { label: "Looking into it", body: "Thanks for writing! We're looking into this now and will reply here soon." },
  { label: "Need more detail", body: "Thanks! Could you tell us a bit more: which page were you on, what did you click, and what did you see? A screenshot description helps too." },
  { label: "Fixed", body: "This is fixed now. Could you try again and let us know if it works?" },
  { label: "Payments open 28 Dec", body: "Connecting PayPal or Stripe opens on 28 December, and publishing on launch day (1 January 2027). Until then you can add products and design your store, and your free time only starts on launch day." },
  { label: "Closing", body: "Glad that's sorted! We'll close this chat now. Write again any time." },
];

/**
 * The live chat's "has anything changed?" stamp for one chat: its last message time and state.
 * The server sends it on each check and the page computes it from the chat it shows.
 */
export function threadStamp(thread: { lastMessageAt: Date | string; status: SupportStatus }): string {
  return `${new Date(thread.lastMessageAt).getTime()}:${thread.status}`;
}
