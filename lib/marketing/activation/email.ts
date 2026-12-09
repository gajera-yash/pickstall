import { CARD_EMAIL_COLORS as C, escapeHtml, type RenderedEmail } from "@/lib/email/templates";
import { APP_NAME } from "@/lib/config";

// The nudge email as sent (D-157): the founder-approved text, one button to the step, and a footer
// that says why it arrived and how to stop setup tips. Plain text plus simple inline-styled HTML;
// every value is escaped.

export type NudgeRenderInput = { subject: string; body: string; buttonLabel: string; buttonUrl: string; stopUrl: string };

export function renderNudgeEmail(input: NudgeRenderInput): RenderedEmail {
  const footer = `You're getting this because you signed up for ${APP_NAME}. No more setup tips: ${input.stopUrl}`;
  const text = `${input.body}\n\n${input.buttonLabel}: ${input.buttonUrl}\n\n--\n${footer}`;
  const paragraphs = input.body
    .split(/\n{2,}/)
    .map((block) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55">${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:${C.page};font-family:Arial,Helvetica,sans-serif;color:${C.text}"><div style="max-width:560px;margin:0 auto;background:${C.card};border-radius:12px;padding:28px">${paragraphs}<p style="margin:20px 0 0"><a href="${escapeHtml(input.buttonUrl)}" style="display:inline-block;background:${C.button};color:${C.onButton};text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:700">${escapeHtml(input.buttonLabel)}</a></p><p style="margin:26px 0 0;padding-top:14px;border-top:1px solid ${C.border};color:${C.muted};font-size:12px;line-height:1.5">You're getting this because you signed up for ${escapeHtml(APP_NAME)}. <a href="${escapeHtml(input.stopUrl)}" style="color:${C.muted}">No more setup tips</a></p></div></body></html>`;
  return { subject: input.subject.replace(/[\r\n]+/g, " ").slice(0, 150), text, html };
}
