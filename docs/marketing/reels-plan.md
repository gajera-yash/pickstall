# AI reels for Pickstall: plan and first 5 scripts

Made 2026-12-08. Reels are made end to end with Claude; the founder only approves and posts.

## 1. Tools

| Job | Tool | Status |
|---|---|---|
| Script, captions, hashtags | Claude (this file) | ready |
| Real app screenshots for scenes | Claude's built-in browser on `pickstall.store` | ready |
| Build the reel (9:16, scenes, motion text, captions, music, brand colors) | 21st.dev Video tools (Remotion based), already connected | ready |
| Export MP4 (1080p, 9:16) | 21st.dev `video_export` (uses the 21st plan quota) | ready |
| Schedule and post to Instagram, TikTok, YouTube Shorts, Facebook | Metricool connector | founder connects |
| Trend and hook research | vidIQ connector | optional |
| Cover images / thumbnails | Canva connector | optional |
| Voiceover (AI voice) | ElevenLabs text-to-speech API, called by Claude with a local script; `with-timestamps` endpoint also gives exact timing for captions | founder makes account + key |
| Voiceover (own voice, option B) | Founder records the section 5 script on the phone; Claude times the captions | optional |

**Update 2026-12-08: reels are now built in code with Remotion** (founder approved), because the 21st templates looked generic, showed other brands' demo data and had broken captions. Project: `D:\pickstall-reels` (its own folder, not part of this app). Creator style: word-by-word captions from the voiceover timings, real Pickstall screenshots in a phone frame, brand colors and fonts. Render a reel with `npx remotion render src/index.ts Reel1 out/reel-1.mp4`; preview with `npm run studio`. Remotion is free for companies of up to 3 people.

## 2. Workflow for every reel

1. Claude writes or updates the script here.
2. Claude takes the screenshots the script lists (demo store labelled "Example").
3. Claude makes the voiceover: sends the section 5 text to ElevenLabs (`POST /v1/text-to-speech/{voice_id}/with-timestamps`), saves the MP3 and the character timings. Same voice for every reel, so the brand sounds the same.
4. Claude builds the video with the 21st Video tools: uploads the MP3 as the `voice` track, sets each scene's length to its voice line, makes captions word by word from the timings, adds quiet music ducked under the voice, Pickstall colors and fonts from `DESIGN.md`.
5. Founder opens the editor link, asks for changes in chat.
6. Claude exports 1080p 9:16 and saves the MP4 outside git (videos are large; do not commit them).
7. Claude drafts the post in Metricool (caption, hashtags, time); the founder says "yes, post" for each one. Nothing is posted without that yes.

Cadence: 3 reels a week (Mon, Wed, Fri), times from Metricool's best-time data. After 2 weeks, check views, watch time and link clicks, then make more of what works.

## 3. Honesty rules (from PRD section 2.6, apply to every reel)

- No fake testimonials, fake sales numbers or fake creator logos. Demo stores say "Example".
- Every "0% fee" claim has "PayPal / Stripe processing fees still apply" on the same screen.
- Competitor prices only from their public pages, with "checked <month year>" on screen. Re-check before posting.
- No tax claims (creators are the seller of record). Features not live say "Coming soon".
- Founding spots: check how many of the 10 are left before saying "spots left".
- The voice says only what the screen can prove. Fee lines keep the small "processing fees still apply" text on screen while the voice says "zero percent".
- AI voice: if Instagram, TikTok or YouTube asks whether the post has AI-generated content, answer honestly. Use only voices the ElevenLabs plan lets us use commercially; never clone a real person's voice.

Facts used below (from `lib/config.ts`, `components/landing/content.ts`, `lib/seo/pages.ts`): Starter $19/mo, Pro $39/mo, Business $79/mo, 30-day free trial with Pro features and no card, 0% transaction fee, money goes to the creator's own PayPal (or Stripe) account, store link `pickstall.store/@username`. Stan Store Creator $29, Creator Pro $99 (checked Nov 1, 2026). Gumroad 10% + $0.50 per direct sale (checked Nov 26, 2026).

## 4. Scripts

Format for all: 9:16, 1080x1920, 20 to 30 seconds, English on-screen text (audience: US, UK, Canada creators), big captions in the middle-safe area, hook in the first 1.5 seconds, CTA "Link in bio".

### Reel 1: "The 10% problem" (about 22 s)

Goal: make transaction fees feel real. Music: tense beat that drops at second 10.

| Time | On screen | Visual |
|---|---|---|
| 0-2 s | **You made $1,000 this month.** | Big number counting up from $0 |
| 2-5 s | **Some platforms take 10% + $0.50 a sale.** | Number drops, red "-$100+" flies out |
| 5-8 s | **That's $100+ gone. Every month.** | Money icon shrinking |
| 8-10 s | **What if the fee was 0%?** | Beat drop, flash cut |
| 10-15 s | **Pickstall: 0% transaction fee. Flat $19/mo.** small: *PayPal / Stripe processing fees still apply* | Screenshot: pricing section |
| 15-19 s | **The more you sell, the more you keep.** | Line chart: fee platform vs flat plan |
| 19-22 s | **Try it free for 30 days. No card.** · Link in bio | Logo + `pickstall.store` |

Caption: "A 10% fee sounds small until you do the math. Pickstall is a flat monthly plan with 0% transaction fees (payment processing fees still apply). 30-day free trial, no card. Link in bio."
Hashtags: #creatoreconomy #digitalproducts #onlinecourse #sidehustle #linkinbio
Screenshots: home page pricing section.

### Reel 2: "Your link in bio is just a list" (about 20 s)

Goal: show the store-in-bio idea. Music: upbeat, light.

| Time | On screen | Visual |
|---|---|---|
| 0-2 s | **Your link in bio is just... a list of links?** | Plain grey list of 5 link buttons |
| 2-5 s | **Every click = a fan leaving to another site.** | Arrows flying out of the phone |
| 5-9 s | **Turn it into a store.** | List morphs into a Pickstall store (Example) |
| 9-14 s | **Sell guides, courses and coaching calls. Right there.** | Scroll through product cards |
| 14-17 s | **They buy on their phone in a few taps.** | Product page, then checkout screen |
| 17-20 s | **pickstall.store/@you** · Free 30-day trial · Link in bio | Store link typed out |

Caption: "Stop sending fans away. Your bio link can be a full store: digital products, courses and coaching calls, paid straight into your own PayPal. Try it free for 30 days. Link in bio."
Hashtags: #linkinbio #creatortips #sellonline #digitalproducts #instagramtips
Screenshots: an Example store (top + product cards), one product page, the checkout page.

### Reel 3: "Store in 60 seconds" (about 28 s)

Goal: show how easy setup is. Style: fast screen walkthrough with a timer in the corner. Music: ticking clock beat.

| Time | On screen | Visual |
|---|---|---|
| 0-2 s | **Can you open a creator store in 60 seconds?** | Timer 00:00 starts |
| 2-6 s | **1. Sign up with your email** | Signup screen |
| 6-10 s | **2. Name your store, pick a theme** | Store setup + theme picker |
| 10-15 s | **3. Add your product, set a price** | Product editor |
| 15-19 s | **4. Connect your PayPal** | Settings > Payments |
| 19-23 s | **5. Publish. Done.** | Publish button, confetti, live store |
| 23-28 s | **Your store link is ready to share.** · Free 30 days, no card · Link in bio | Store link copy button |

Caption: "Sign up, name your store, add a product, connect PayPal, publish. That's it. Try Pickstall free for 30 days. Link in bio."
Hashtags: #nocode #creatorbusiness #digitalproducts #onlinebusiness #tutorial
Screenshots: signup, store setup, theme picker, product editor, Settings > Payments (no real keys visible), publish, live store. Timer is honest about speed: say "about 60 seconds" if the real run takes longer.

### Reel 4: "Same features, smaller bill" (about 24 s)

Goal: comparison with Stan Store, honest and sourced. Music: confident, modern.

| Time | On screen | Visual |
|---|---|---|
| 0-2 s | **Paying $99/mo for your creator store?** | Big "$99" price tag |
| 2-6 s | **Stan Store: $29 and $99 a month.** small: *stan.store help center, checked Nov 2026* | Two price cards |
| 6-10 s | **Pickstall: $19 and $39 a month.** | Two price cards slide over them |
| 10-16 s | **Coupons, order bumps, cart recovery: on the $19 plan.** | Checklist ticks |
| 16-20 s | **0% transaction fee on every plan.** small: *processing fees still apply* | "0%" badge |
| 20-24 s | **Start free for 30 days.** · Link in bio | Logo |

Caption: "Same kind of link-in-bio store, lower price. Prices checked on Stan Store's public help center, Nov 2026. Memberships are coming soon on Pickstall. 30-day free trial. Link in bio."
Hashtags: #stanstore #creatortools #digitalproducts #coursecreator #savemoney
Screenshots: home page pricing, the `/compare/stan-store` page. Re-check Stan prices the day it posts.

### Reel 5: "Who holds your money?" (about 22 s)

Goal: trust. Money goes straight to the creator. Music: calm, then warm.

| Time | On screen | Visual |
|---|---|---|
| 0-3 s | **When a fan buys from you... where does the money go?** | Coin dropping from a phone |
| 3-7 s | **On Pickstall: straight to YOUR PayPal.** | Coin lands in a wallet labelled "You" |
| 7-11 s | **We don't hold it. We don't take a cut.** | Pickstall logo stepping aside |
| 11-15 s | **You pay a flat plan. That's how we earn.** | "$19/mo" card |
| 15-19 s | **Your buyers get their file by email, instantly.** | Buyer email + library screen |
| 19-22 s | **Try it free for 30 days.** · Link in bio | Logo + link |

Caption: "Your sales go straight into your own PayPal account. Pickstall never holds your money and takes 0% of each sale (PayPal's own fees still apply). We earn from a flat monthly plan. Link in bio."
Hashtags: #creatoreconomy #paypal #digitalproducts #passiveincome #onlinecourse
Screenshots: Income dashboard (Example data), buyer library, receipt email.

## 5. Voiceover scripts

Voice: one warm, confident, friendly English voice (American accent), the same in every reel. Speed about 2.6 words a second, so each reel lands at 22 to 27 seconds; scene times in section 4 stretch to fit the voice. Numbers are written as words so the AI voice reads them right. A blank line = a scene change (a short pause).

### Reel 1: "The 10% problem" (about 65 words, ~25 s)

> You made a thousand dollars this month. Nice.
>
> But some platforms take ten percent, plus fifty cents, on every sale.
>
> That's over a hundred dollars. Gone. Every single month.
>
> Now imagine a zero percent transaction fee.
>
> On Pickstall, you pay one flat plan, from nineteen dollars a month.
>
> The more you sell, the more you keep.
>
> Try it free for thirty days. No card. Link in bio.

### Reel 2: "Your link in bio is just a list" (about 60 words, ~23 s)

> Is your link in bio just... a list of links?
>
> Every click sends your fans off to some other website.
>
> So turn it into a store.
>
> Sell your guides, your courses, even coaching calls, right from your bio.
>
> Fans buy on their phone in a few taps, and the money goes straight to your PayPal.
>
> Get your store at pickstall dot store. Free for thirty days.

### Reel 3: "Store in 60 seconds" (about 62 words, ~25 s)

> Can you open a creator store in about a minute? Let's find out.
>
> Step one: sign up with your email.
>
> Step two: name your store and pick a theme.
>
> Step three: add your product and set a price.
>
> Step four: connect your PayPal.
>
> Step five: hit publish. Done.
>
> Your store link is ready to share. Try Pickstall free for thirty days, no card needed.

### Reel 4: "Same features, smaller bill" (about 57 words, ~23 s)

> Still paying ninety-nine dollars a month for your creator store?
>
> Stan Store's plans are twenty-nine and ninety-nine dollars a month.
>
> Pickstall's are nineteen and thirty-nine.
>
> And coupons, order bumps and cart recovery? Already on the nineteen dollar plan.
>
> With zero percent transaction fees on every plan.
>
> Start free for thirty days. Link in bio.

### Reel 5: "Who holds your money?" (about 60 words, ~23 s)

> When a fan buys from you... where does the money actually go?
>
> On Pickstall, it goes straight into your own PayPal.
>
> We don't hold it. And we don't take a cut.
>
> You pay one flat monthly plan. That's how we earn.
>
> Your buyers get their file by email, with a link to their library.
>
> Try it free for thirty days. Link in bio.

## 6. Voiceover setup (founder, one time)

1. Make an ElevenLabs account. Their pricing page (checked 2026-12-08) lists "Commercial License" on Starter ($6/month, $1 for the first month until December 15) and not on Free, so use Starter for posted reels. Starter has 30,000 credits a month, about 1 credit per character on the best models: one reel is about 350 characters, so the plan covers many reels and retakes.
2. Make an API key in ElevenLabs settings.
3. Put it in a new file `D:\pickstall\.env.reels` as one line: `ELEVENLABS_API_KEY=...` (`.env*` files are already git-ignored). Never paste the key in chat.
4. Tell Claude "key ready". Claude makes 3 short samples of Reel 1 in 3 voices; the founder picks one, and that voice is used for every reel.

**Option C (chosen 2026-12-08): founder makes the MP3s on the ElevenLabs website.** Paste each section 5 script into Text to Speech, same voice and model for all 5, download MP3, save as `reels-media/audio/reel-1.mp3` to `reel-5.mp3` (`/reels-media/` is git-ignored). Claude finds the pauses with ffmpeg (`silencedetect`) to time scenes and captions, since the website gives no timestamps. Before posting, re-check the ElevenLabs terms: the pricing page lists "Commercial License" only from Starter up.

## 7. Reel themes (final, 2026-12-08)

The founder approved six looks so the feed stays varied, all locked to the logo so viewers can tell it is the real Pickstall account. Previews: `D:\pickstall-reels\src\themes\Previews.tsx` (render with `npx remotion still src/index.ts ThemePaper out/x.png`).

Brand rules for every theme:
- Only logo blue `#0056ff`, logo yellow `#ffc400`, white and the site navy `#0b0d2a`.
- The awning (blue and white stripes) and the two yellow spark lines from the logo as decoration.
- The logo chip and `pickstall.store` on every frame (top bar); captions in Bricolage Grotesque.
- Every reel ends on the same blue sign-off: logo, "30-day free trial", "pickstall.store · Link in bio".
- Never a "verified" tick or anything that claims a verification we do not have.

| # | Theme | Look | Best for |
|---|---|---|---|
| 1 | Night Stall | Navy, awning on top, yellow sparks, glowing numbers | Hooks, money and fee stories |
| 2 | Stall Notes | Lined white paper, blue cut-outs, yellow tape and marker, blue handwriting | Tips and lists |
| 3 | Chat POV | White chat thread, blue and yellow bubbles, navy caption box | Relatable stories, DMs |
| 4 | Bold Poster | Yellow field, heavy type with navy outline and blue shadow, boxed captions | Single bold ideas, features |
| 5 | Receipt | Navy desk, white receipt printed with the logo | Money flows, timelines |
| 6 | Soft Glass | Light blue-to-yellow gradient, frosted card | Calm, trust, customization |

Post order: rotate themes so two posts in a row never share a look. Reels 1 to 5 above use Night Stall.

## 8. Scripts for Reels 6 to 11 (one per theme)

Same rules as sections 3 to 5. Voiceover: same ElevenLabs voice as Reels 1 to 5, numbers written as words. Save as `reels-media/audio/reel-6.mp3` to `reel-11.mp3`. Facts checked in code on 2026-12-08: lead magnets are free products that add consenting fans to the email list (D-094); Starter includes lead magnets, email list and broadcasts (1,000 subscribers), coupons, order bumps and abandoned cart recovery; the cart reminder is one email sent two hours after an unfinished paid checkout, in the creator's own words (D-096); coaching calls with booking are on Pro ($39).

### Reel 6: "Free guide, real list" (Theme 1, Night Stall)

> Giving away a free guide? Make it work for you.
>
> On Pickstall, a free product can be a lead magnet. Fans type their email to get it, and say yes to your list.
>
> Later, when your paid guide drops, send them one email.
>
> Lead magnets and email broadcasts come with the nineteen dollar Starter plan. Link in bio.

On screen: free guide card with "Free" tag, email field typing, subscriber counter labelled "Example", broadcast email card, plan pill. Caption: "Your free guide can build your email list. Lead magnets and broadcasts come with Pickstall Starter ($19/mo). 30-day free trial. Link in bio."

### Reel 7: "3 things you can sell this weekend" (Theme 2, Stall Notes)

> Three things you can sell this weekend.
>
> One: a PDF guide of what you already teach for free.
>
> Two: a template pack, the files you use every day.
>
> Three: a one-on-one call, booked straight from your store.
>
> Put all three behind one link. Try Pickstall free for thirty days. Link in bio.

On screen: handwritten list with ticks, each item as a cut-out product card (Example), fine print "Coaching calls with booking: Pro plan ($39)". Caption: "Three easy first products: a guide, a template pack and a 1:1 call. Sell all three from one link. Link in bio."

### Reel 8: "When a fan DMs you" (Theme 3, Chat POV)

> POV: a fan messages you, "where can I buy your presets?"
>
> You don't send a payment request and wait.
>
> You send one link.
>
> They tap, pay in a few taps, and the file lands in their inbox. The sale shows up in your dashboard.
>
> Get your store link free for thirty days. Link in bio.

On screen: chat thread (fan and creator, generic names), the link bubble opens the Example store, checkout, receipt email, Income dashboard (Example). Caption: "One link answers every 'where can I buy this?'. Try Pickstall free for 30 days. Link in bio."

### Reel 9: "The nine-dollar checkbox" (Theme 4, Bold Poster)

> This little checkbox can make each sale bigger.
>
> It's called an order bump.
>
> Your buyer gets your nineteen dollar guide, and right before paying, they see a nine dollar checklist. One tap, added.
>
> Set it up once, and it shows on every checkout.
>
> Order bumps come with the nineteen dollar Starter plan. Link in bio.

On screen: giant checkbox ticking, checkout total going from $19 to $28 (Example), "Starter $19/mo" poster. No promised conversion numbers. Caption: "Order bumps add a small extra right at checkout. Included in Pickstall Starter. Link in bio."

### Reel 10: "The sale you almost lost" (Theme 5, Receipt)

> Someone starts checking out... then their phone rings.
>
> Sale lost? Not yet.
>
> Two hours later, Pickstall sends them one friendly reminder, in your own words.
>
> They come back, and pay.
>
> Just one email, never a spam chain. Cart recovery comes with the Starter plan. Link in bio.

On screen: receipt printing a timeline (Example times): "Checkout started", "+2h reminder sent", "PAID $19.00". Caption: "One reminder, two hours later, in your own words. Abandoned cart recovery is included in Pickstall Starter. Link in bio."

### Reel 11: "Make it look like you" (Theme 6, Soft Glass)

> Your store should look like you, not like everyone else's.
>
> Pick a theme. Choose your accent color. Add your photo and your bio.
>
> You see every change live, before you publish.
>
> No code, no designer. Start free for thirty days. Link in bio.

On screen: theme picker and accent colors (real screenshot), the Example store re-skinning, frosted cards. Caption: "Themes, colors, your photo and bio, previewed live. No code. Try Pickstall free for 30 days. Link in bio."
