import type { NudgeBrief, NudgeEmail } from "@/lib/marketing/activation/rules";

// The free nudge writer (D-157): one short, friendly email per step and nudge number. Used when no
// AI is set up, and whenever an AI draft fails or breaks a rule. No links: the email's button adds one.

export function templateNudge(brief: NudgeBrief): NudgeEmail {
  const hi = `Hi ${brief.firstName ?? "there"},`;
  const sign = "Yash\nFounder, Pickstall";
  const call = "If you'd like, reply to this email and I'll set it up with you on a quick 15-minute call.";

  if (brief.number === 2) {
    return {
      subject: `Still want help with ${brief.storeName}?`,
      body: `${hi}\n\nJust checking in on ${brief.storeName}. Setting up a store can feel like a lot, so I'm happy to do the fiddly parts with you.\n\n${call}\n\nNo pressure at all, and if now isn't the right time, that's fine too.\n\n${sign}`,
    };
  }
  switch (brief.step) {
    case "no_product":
      return {
        subject: `Your first product on ${brief.storeName}`,
        body: `${hi}\n\nThanks for signing up for Pickstall! The next step is adding your first product: a guide, a template, a course or a coaching call. It takes a few minutes, and you can change everything later.\n\n${call}\n\n${sign}`,
      };
    case "no_payments":
      return {
        subject: `One step left before ${brief.storeName} can take payments`,
        body: `${hi}\n\nYour product is in, nice work! To take payments, connect your PayPal account in Settings. Buyers then pay straight into your own PayPal.\n\nThe PayPal keys step is the one most people get stuck on. ${call}\n\n${sign}`,
      };
    case "not_published":
      return {
        subject: `${brief.storeName} is almost live`,
        body: `${hi}\n\nYour product is in and payments are connected, so ${brief.storeName} is ready. Publish it and put the link in your bio to start selling.\n\nWant a second pair of eyes before it goes live? ${call}\n\n${sign}`,
      };
  }
}
