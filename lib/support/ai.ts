import "server-only";

import { groqSubjectBody } from "@/lib/ai/groq-text";
import { serverEnv } from "@/lib/env.server";
import { logger } from "@/lib/logger";
import { HELP_ARTICLES, type HelpArticle } from "@/lib/support/articles";
import { SUPPORT_BODY_MAX, cleanText } from "@/lib/support/rules";

// The AI answer in the creator help chat (D-163): Groq, the same key as the AI writer (D-131), told to
// answer only from our help articles and to say so when they don't cover the question. It never sees
// store data, only the question. Off without GROQ_API_KEY; a failure just means no AI answer.

const SYSTEM = [
  "You are the help assistant inside Pickstall, a platform where creators sell digital products, courses and coaching calls from a link-in-bio store.",
  "Answer the creator's question using ONLY the help articles given. Do not invent features, prices, dates, menus or steps that are not in them.",
  "If the articles do not answer the question, set body to exactly NO_ANSWER.",
  "Write in simple English, short (at most 6 sentences or a short numbered list), friendly and direct. Plain text only, no markdown, no links.",
  "If the creator wrote in Gujarati, Hindi or Hinglish, answer in simple Hinglish (Latin script).",
  'Return JSON: subject = the title of the article you used most, body = your answer.',
].join(" ");

function articlesText(articles: readonly HelpArticle[]): string {
  return articles.map((article) => `### ${article.title}\n${article.body}`).join("\n\n");
}

export async function aiHelpAnswer(question: string): Promise<string | null> {
  const apiKey = serverEnv.GROQ_API_KEY;
  if (!apiKey) return null;
  try {
    const answer = await groqSubjectBody({
      apiKey,
      model: serverEnv.GROQ_MODEL,
      system: SYSTEM,
      user: `Help articles:\n\n${articlesText(HELP_ARTICLES)}\n\nCreator's question:\n${question}`,
    });
    const body = typeof answer.body === "string" ? cleanText(answer.body).slice(0, SUPPORT_BODY_MAX) : "";
    if (!body || body.includes("NO_ANSWER")) return null;
    return body;
  } catch (error) {
    logger.warn("support.ai_answer_failed", { name: error instanceof Error ? error.name : undefined });
    return null;
  }
}
