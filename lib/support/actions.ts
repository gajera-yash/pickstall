"use server";

import { requireCreatorForAction } from "@/lib/auth/guards";
import { logger } from "@/lib/logger";
import { rateLimitKey, takeRateLimit } from "@/lib/rate-limit";
import { err, fieldErrors, firstIssuePerField, ok, type Result } from "@/lib/result";
import { aiHelpAnswer } from "@/lib/support/ai";
import type { HelpArticle } from "@/lib/support/articles";
import { emailTeamNewThread, storeNameOf } from "@/lib/support/notify";
import { askInput, creatorMessageInput, matchArticles, startThreadInput, subjectFrom } from "@/lib/support/rules";
import { addCreatorMessage, createThread, creatorThread, creatorThreadStamp, creatorUnreadTotal, listCreatorThreads, markCreatorRead, type CreatorThread, type ThreadSummary } from "@/lib/support/store";

// The creator help chat (D-163). Every action: requireCreatorForAction (the store comes from the
// session, never from the client), Zod-checked input, a rate limit per store, then the change.

const RETURN_TO = "/dashboard";
const SLOW = "You're sending a lot right now. Wait a few minutes and try again.";
const FAILED = "That didn't work. Try again, or email us.";

function failed(where: string, error: unknown): Result<never> {
  logger.error(`support.${where}_failed`, { name: error instanceof Error ? error.name : undefined });
  return err(FAILED);
}

export type HelpAnswer = { articles: HelpArticle[]; aiAnswer: string | null };

/** Matching help articles and, when the AI is on, a short answer from them. */
export async function askHelpAction(raw: unknown): Promise<Result<HelpAnswer>> {
  const { store } = await requireCreatorForAction(RETURN_TO);
  const parsed = askInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  const articles = matchArticles(parsed.data.question);
  // The AI costs money and time: at most 30 questions an hour per store; articles always work.
  const aiAllowed = await takeRateLimit(rateLimitKey("support-ask", store.id), 30, 60).catch(() => false);
  const aiAnswer = aiAllowed ? await aiHelpAnswer(parsed.data.question) : null;
  return ok({ articles, aiAnswer });
}

export type SupportHome = { threads: ThreadSummary[]; unread: number };

export async function supportHomeAction(): Promise<Result<SupportHome>> {
  const { store } = await requireCreatorForAction(RETURN_TO);
  try {
    const [threads, unread] = await Promise.all([listCreatorThreads(store.id), creatorUnreadTotal(store.id)]);
    return ok({ threads, unread });
  } catch (error) {
    return failed("home", error);
  }
}

/** One of the creator's chats; opening it marks the team's replies read. */
export async function openThreadAction(raw: unknown): Promise<Result<CreatorThread>> {
  const { store } = await requireCreatorForAction(RETURN_TO);
  const parsed = creatorMessageInput.pick({ threadId: true }).safeParse(raw);
  if (!parsed.success) return err("That chat was not found.");
  try {
    const thread = await creatorThread(store.id, parsed.data.threadId);
    if (!thread) return err("That chat was not found.");
    if (thread.creatorUnread > 0) await markCreatorRead(store.id, thread.id);
    return ok({ ...thread, creatorUnread: 0 });
  } catch (error) {
    return failed("open", error);
  }
}

/** Sends the question to the Pickstall team as a new chat. */
export async function startThreadAction(raw: unknown): Promise<Result<{ id: string }>> {
  const { user, store } = await requireCreatorForAction(RETURN_TO);
  const parsed = startThreadInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await takeRateLimit(rateLimitKey("support-thread", store.id), 10, 24 * 60))) return err(SLOW);
  try {
    const { body, aiAnswer, pagePath } = parsed.data;
    const id = await createThread({ storeId: store.id, ownerId: user.id, body, aiAnswer: aiAnswer?.trim() || null, pagePath });
    await emailTeamNewThread(id, await storeNameOf(store.id), subjectFrom(body), body);
    return ok({ id });
  } catch (error) {
    return failed("start", error);
  }
}

/** A new message in one of the creator's own chats. */
export async function sendCreatorMessageAction(raw: unknown): Promise<Result<CreatorThread>> {
  const { store } = await requireCreatorForAction(RETURN_TO);
  const parsed = creatorMessageInput.safeParse(raw);
  if (!parsed.success) return fieldErrors(firstIssuePerField(parsed.error.issues));
  if (!(await takeRateLimit(rateLimitKey("support-message", store.id), 30, 60))) return err(SLOW);
  try {
    if (!(await addCreatorMessage(store.id, parsed.data.threadId, parsed.data.body))) return err("That chat was not found.");
    const thread = await creatorThread(store.id, parsed.data.threadId);
    return thread ? ok(thread) : err("That chat was not found.");
  } catch (error) {
    return failed("message", error);
  }
}

/** "Anything new?" for an open chat and the Help button: a cheap read the chat calls every few seconds. */
export async function supportPulseAction(raw: unknown): Promise<Result<{ stamp: string | null; unread: number }>> {
  const { store } = await requireCreatorForAction(RETURN_TO);
  const parsed = creatorMessageInput.pick({ threadId: true }).partial().safeParse(raw);
  if (!parsed.success) return err("That chat was not found.");
  try {
    const [stamp, unread] = await Promise.all([parsed.data.threadId ? creatorThreadStamp(store.id, parsed.data.threadId) : null, creatorUnreadTotal(store.id)]);
    return ok({ stamp, unread });
  } catch (error) {
    return failed("pulse", error);
  }
}
