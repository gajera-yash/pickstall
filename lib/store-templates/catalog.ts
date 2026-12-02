import type { PageBlock } from "@/lib/page-blocks/rules";
import { EMPTY_DESIGN, type StoreDesign } from "@/lib/store-design/rules";
import type { ThemePresetId } from "@/lib/themes";

// Store templates (D-130): ready-made looks a creator can start from in one click. A template is
// only a theme, an accent, a custom design (D-123) and optional sample sections (D-101), so it is
// saved through the same checked paths as a design made by hand; tests run every template through
// those rules (valid options, readable contrast, valid sections). Sample text is a starting point
// the creator edits; products always come from the store itself.

export type StoreTemplate = {
  id: string;
  name: string;
  description: string;
  /** Who it suits, shown as a small label. */
  bestFor: string;
  preset: ThemePresetId;
  accent: string;
  design: StoreDesign;
  /** Sample sections around the products; always contains the one products marker. */
  blocks: PageBlock[];
};

const design = (change: Partial<StoreDesign>): StoreDesign => ({ ...EMPTY_DESIGN, ...change, button: { ...EMPTY_DESIGN.button, ...change.button }, header: { ...EMPTY_DESIGN.header, ...change.header } });
const products = (id: string): PageBlock => ({ id: `${id}-products`, type: "products" });

export const STORE_TEMPLATES: StoreTemplate[] = [
  {
    id: "coach",
    name: "Coach",
    description: "Calm and trustworthy, with a short intro, your offer and a client quote.",
    bestFor: "Coaches and consultants",
    preset: "clean",
    accent: "#1D4ED8",
    design: design({ font: "serif", headingWeight: 600, button: { shape: "pill", style: "filled" }, radius: 16, header: { align: "center", cover: null, showSocial: true } }),
    blocks: [
      { id: "coach-intro", type: "text", heading: "Hi, I'm here to help you grow", body: "I help people like you get unstuck and move forward with a clear plan. Pick a session or a guide below to get started." },
      products("coach"),
      { id: "coach-quote", type: "testimonial", quote: "After three sessions I finally had a plan I could stick to.", name: "A happy client" },
    ],
  },
  {
    id: "fitness",
    name: "Fitness",
    description: "Bold and energetic, made to stop the scroll.",
    bestFor: "Trainers and athletes",
    preset: "bold",
    accent: "#0B0D2A",
    design: design({ font: "grotesk", headingWeight: 800, button: { shape: "square", style: "filled" }, radius: 4, border: "thick", shadow: "hard" }),
    blocks: [
      { id: "fit-intro", type: "text", heading: "Train smarter. Get stronger.", body: "Programs, meal plans and coaching to help you hit your goals, at home or in the gym.", style: { box: "none", align: "center", spacing: "normal" } },
      products("fit"),
      { id: "fit-quote", type: "testimonial", quote: "Down 8 kg in 12 weeks and stronger than ever.", name: "Program member" },
    ],
  },
  {
    id: "course-creator",
    name: "Course creator",
    description: "A clean catalog that puts your courses first.",
    bestFor: "Teachers and course creators",
    preset: "academy",
    accent: "#4F46E5",
    design: design({ button: { shape: "rounded", style: "filled" }, header: { align: "left", cover: null, showSocial: true } }),
    blocks: [
      { id: "course-intro", type: "text", heading: "Learn at your own pace", body: "Clear, practical courses with lifetime access. Start with the one that fits where you are today." },
      products("course"),
      { id: "course-quote", type: "testimonial", quote: "The clearest course I've taken. I used it at work the next day.", name: "Student" },
    ],
  },
  {
    id: "artist",
    name: "Artist",
    description: "Warm and editorial, like a gallery page.",
    bestFor: "Artists, designers and photographers",
    preset: "editorial",
    accent: "#7A4E24",
    design: design({ font: "playfair", headingWeight: 600, button: { shape: "square", style: "filled" }, radius: 0, border: "thin" }),
    blocks: [
      { id: "art-intro", type: "text", heading: "Prints, presets and resources", body: "Everything I make, in one place. Thank you for supporting independent work.", style: { box: "none", align: "center", spacing: "roomy" } },
      products("art"),
    ],
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "White, quiet and simple. Your products do the talking.",
    bestFor: "Anyone who likes it simple",
    preset: "clean",
    accent: "#111827",
    design: design({ colors: { background: "#FFFFFF", text: "#111827", muted: "#4B5563", card: "#FFFFFF" }, border: "thin", shadow: "none", radius: 8, button: { shape: "rounded", style: "filled" }, productView: "list" }),
    blocks: [products("min")],
  },
  {
    id: "creator",
    name: "Creator",
    description: "Dark and neon for a bold personal brand.",
    bestFor: "Influencers and content creators",
    preset: "neon",
    accent: "#22D3EE",
    design: design({ font: "poppins", headingWeight: 800, button: { shape: "pill", style: "filled" } }),
    blocks: [
      { id: "creator-links", type: "links", links: [{ label: "Watch my latest video", url: "https://www.youtube.com/" }] },
      products("creator"),
    ],
  },
  {
    id: "wellness",
    name: "Wellness",
    description: "Soft, warm and friendly, with round corners.",
    bestFor: "Yoga, wellness and lifestyle",
    preset: "soft",
    accent: "#C2410C",
    design: design({ font: "serif", headingWeight: 600, button: { shape: "pill", style: "filled" }, radius: 24, header: { align: "center", cover: null, showSocial: true } }),
    blocks: [
      { id: "well-intro", type: "text", heading: "Feel better, one day at a time", body: "Gentle guides and programs to help you slow down, breathe and build habits that last.", style: { box: "none", align: "center", spacing: "normal" } },
      products("well"),
      { id: "well-quote", type: "testimonial", quote: "My mornings feel completely different now.", name: "Community member" },
    ],
  },
  {
    id: "writer",
    name: "Writer",
    description: "Classic and readable, with a serif headline.",
    bestFor: "Writers, newsletters and ebooks",
    preset: "studio",
    accent: "#2F5D50",
    design: design({ font: "serif", headingWeight: 600, button: { shape: "rounded", style: "filled" }, layout: "stack", productView: "list" }),
    blocks: [
      { id: "writer-intro", type: "text", heading: "Stories and guides worth reading", body: "Ebooks, templates and the newsletter I've been writing for years. Start with a free sample." },
      products("writer"),
    ],
  },
  // Website templates (D-149): the store as a landing page. Sample text only, which the creator
  // edits: no made-up reviews, numbers or quotes. A Reviews section shows only real reviews.
  {
    id: "coach-website",
    name: "Coach website",
    description: "A full website: your promise, how you help, your offers and a final call to book.",
    bestFor: "Coaches and consultants",
    preset: "clean",
    accent: "#1D4ED8",
    design: design({ layout: "website", font: "serif", headingWeight: 600, button: { shape: "pill", style: "filled" }, radius: 16 }),
    blocks: [
      { id: "cw-benefits", type: "features", title: "How I can help", items: [{ title: "Clarity", text: "Know exactly what to do next." }, { title: "A plan that fits", text: "Steps made for your life, not someone else's." }, { title: "Support", text: "Someone in your corner while you do the work." }] },
      products("cw"),
      { id: "cw-steps", type: "steps", title: "How it works", items: [{ title: "Pick a session or guide", text: null }, { title: "We make your plan", text: null }, { title: "You take the first step", text: null }] },
      { id: "cw-about", type: "about", heading: "About me", body: "Write a few lines about who you are, who you help and why. Keep it warm and simple.", image: null, style: { box: "none", align: "left", spacing: "normal", band: "soft" } },
      { id: "cw-reviews", type: "reviews", title: "What clients say" },
      { id: "cw-faq", type: "faq", title: "Questions", items: [{ question: "Who is this for?", answer: "Write who you help best." }, { question: "How do sessions work?", answer: "Explain how and where you meet." }] },
      { id: "cw-cta", type: "cta", heading: "Ready when you are", text: "Pick the offer that fits you and get started today.", button: { label: "See my offers", target: { kind: "products" } }, style: { box: "none", align: "center", spacing: "normal", band: "accent" } },
    ],
  },
  {
    id: "course-website",
    name: "Course website",
    description: "A landing page for your courses, with what students learn and common questions.",
    bestFor: "Teachers and course creators",
    preset: "academy",
    accent: "#4F46E5",
    design: design({ layout: "website", button: { shape: "rounded", style: "filled" }, site: { ...EMPTY_DESIGN.site, hero: { ...EMPTY_DESIGN.site.hero, look: "center" } } }),
    blocks: [
      { id: "crw-benefits", type: "features", title: "What you will learn", items: [{ title: "The basics, clearly", text: "Start from zero without feeling lost." }, { title: "Practice", text: "Exercises after every lesson." }, { title: "Lifetime access", text: "Learn at your own pace." }] },
      products("crw"),
      { id: "crw-reviews", type: "reviews", title: "What students say" },
      { id: "crw-faq", type: "faq", title: "Questions", items: [{ question: "Do I need experience?", answer: "Say who the course is for." }, { question: "How long do I have access?", answer: "Say how long students keep access." }] },
      { id: "crw-cta", type: "cta", heading: "Start learning today", text: null, button: { label: "See the courses", target: { kind: "products" } }, style: { box: "none", align: "center", spacing: "normal", band: "inverted" } },
    ],
  },
  {
    id: "shop-website",
    name: "Digital shop",
    description: "Your products first, then why they help and a short note about you.",
    bestFor: "Templates, presets and ebooks",
    preset: "studio",
    accent: "#2F5D50",
    design: design({ layout: "website", font: "grotesk", headingWeight: 800, button: { shape: "rounded", style: "filled" } }),
    blocks: [
      products("sw"),
      { id: "sw-benefits", type: "features", title: "Why people buy", items: [{ title: "Ready to use", text: "Download and use it the same day." }, { title: "Made with care", text: "Tested before it goes on sale." }, { title: "Instant delivery", text: "Sent to your inbox right away." }] },
      { id: "sw-reviews", type: "reviews", title: "Reviews" },
      { id: "sw-about", type: "about", heading: "Hi, I make these", body: "Write a few lines about you and what you make.", image: null },
      { id: "sw-cta", type: "cta", heading: "Find your next favorite", text: null, button: { label: "Shop now", target: { kind: "products" } }, style: { box: "none", align: "center", spacing: "normal", band: "accent" } },
    ],
  },
  {
    id: "brand-website",
    name: "Personal brand",
    description: "Dark and bold, with your story, your offers and links to your channels.",
    bestFor: "Influencers and content creators",
    preset: "neon",
    accent: "#22D3EE",
    design: design({ layout: "website", font: "poppins", headingWeight: 800, button: { shape: "pill", style: "filled" } }),
    blocks: [
      { id: "bw-about", type: "about", heading: "This is me", body: "Write who you are, what you share and who it is for.", image: null },
      products("bw"),
      { id: "bw-reviews", type: "reviews", title: "From my community" },
      { id: "bw-cta", type: "cta", heading: "Join in", text: "Grab something that helps you today.", button: { label: "See everything", target: { kind: "products" } }, style: { box: "none", align: "center", spacing: "normal", band: "accent" } },
    ],
  },
];

export function findTemplate(id: string): StoreTemplate | null {
  return STORE_TEMPLATES.find((template) => template.id === id) ?? null;
}
