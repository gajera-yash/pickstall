import "server-only";

import { ownerEmails } from "@/lib/admin/queries";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";
import { collections } from "@/lib/db/collections";
import { sendEmail } from "@/lib/email/send";
import { DEFAULT_EMAIL_ACCENT, renderLook } from "@/lib/email/looks";
import { escapeHtml } from "@/lib/email/templates";
import { publicEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { notify } from "@/lib/notifications/queries";

// Who hears about a support message (D-163): a new chat emails the team at SUPPORT_EMAIL; a team
// reply puts a notification in the creator's bell (and their browsers) and emails them. A failed
// email is only logged: the message is already saved and shows in the chat.

const appUrl = () => publicEnv.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

function emailHtml(paragraphs: string[], button: { label: string; href: string }): string {
  return renderLook({
    look: "card",
    accent: DEFAULT_EMAIL_ACCENT,
    storeName: APP_NAME,
    contentHtml: paragraphs.map((text) => `<p style="margin:0 0 14px;white-space:pre-wrap">${escapeHtml(text)}</p>`).join(""),
    button: { label: button.label, url: button.href },
    footerHtml: `${escapeHtml(APP_NAME)} support · ${escapeHtml(SUPPORT_EMAIL)}`,
  });
}

/** Emails the team that a creator opened a new chat. */
export async function emailTeamNewThread(threadId: string, storeName: string, subject: string, body: string): Promise<void> {
  const link = `${appUrl()}/admin/support/${threadId}`;
  try {
    await sendEmail({
      to: SUPPORT_EMAIL,
      subject: `New help chat from ${storeName}: ${subject}`.slice(0, 150),
      text: `${storeName} wrote:\n\n${body}\n\nReply in the admin: ${link}`,
      html: emailHtml([`${storeName} wrote:`, body], { label: "Reply in the admin", href: link }),
    });
  } catch (error) {
    logger.warn("support.team_email_failed", { name: error instanceof Error ? error.name : undefined });
  }
}

/** Tells the creator the team replied: bell + browsers, and an email with the reply. */
export async function notifyCreatorReply(thread: { id: string; storeId: string; ownerId: string; subject: string }, messageId: string, body: string): Promise<void> {
  const href = `/dashboard?help=${thread.id}`;
  await notify({ storeId: thread.storeId, kind: "support", dedupeKey: `support:${messageId}`, title: "The Pickstall team replied", body: thread.subject, href });
  try {
    const email = (await ownerEmails([thread.ownerId])).get(thread.ownerId);
    if (!email) return;
    const link = `${appUrl()}${href}`;
    await sendEmail({
      to: email,
      subject: `Re: ${thread.subject}`.slice(0, 150),
      text: `The ${APP_NAME} team replied to your help chat:\n\n${body}\n\nOpen the chat: ${link}`,
      html: emailHtml([`The ${APP_NAME} team replied to your help chat:`, body], { label: "Open the chat", href: link }),
    });
  } catch (error) {
    logger.warn("support.creator_email_failed", { name: error instanceof Error ? error.name : undefined });
  }
}

/** The store's name for the team email. */
export async function storeNameOf(storeId: string): Promise<string> {
  const { stores } = await collections();
  return (await stores.findOne({ _id: storeId }, { projection: { name: 1 } }))?.name ?? "A creator";
}
