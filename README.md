# VigyanVerse AI

**A multilingual AI learning platform for Class 10 Science, in English and Telugu.**

**Live:** [vigyanverseai.live](https://vigyanverseai.live) (fallback: [vigyanverseai.vercel.app](https://vigyanverseai.vercel.app); frontend on Vercel, backend on Supabase (moved from InsForge, November 2026); real (live) Razorpay payments since 2026-11-23)

VigyanVerse AI helps Class 10 students understand Physics, Chemistry and Biology, not just memorise
answers. It combines a textbook-grounded AI tutor, Socratic questioning, quizzes with verified
answer keys, mistake classification, per-chapter mastery tracking, document reading and voice, an
**Online Class** where three AI teachers teach every chapter section by section, and a **Knowledge
Library** that answers science curiosity questions as an open book (NCERT page on the left, a simple
explanation on the right). It is built for CBSE and Andhra Pradesh SSC students.

> **Core philosophy:** Teach concepts. Identify gaps. Adapt learning. Measure improvement.

---

## Status

**In production.** The backend runs on Supabase (`supabase-backend/`, with the agent code in `backend/`) and the
frontend (Next.js, in `frontend/`) on Vercel at [https://vigyanverseai.live](https://vigyanverseai.live).

> **Backend move (November 2026):** InsForge is closing, so the backend moved to Supabase (Free plan first).
> The schema (30 migrations ported 1:1 plus Supabase-specific ones), Auth (email codes, Google, GitHub), Storage,
> all Edge Functions and the Razorpay flow were rebuilt and checked on Supabase; student data, wallets (to the
> paisa) and files were copied with their original ids. The live site switched over on 2026-11-29, and the
> InsForge leftovers (SDK, CLI scripts, config) were removed on 2026-12-01. Students pay per AI task from a rupee
credits wallet topped up through Razorpay, with real (live) payments since 2026-11-23. The owner tested every
logged-in flow on the live site on 2026-11-17 (top-up, tutor, quiz, photo questions, voice). The student-facing app is English only
for now; Telugu support stays in the backend and returns later.

| Area | State |
|---|---|
| Supabase backend project (Free plan, region ap-southeast-1) | ✅ Deployed: 50 migrations, 14 Edge Functions, security advisor clean |
| Knowledge base (13 NCERT chapters, 360 chunks, keyword search) | ✅ Recall@5 100%, Recall@1 87%, MRR 0.93 |
| Tutor, Socratic mode, maths reasoning (LangGraph.js) | ✅ Live-evaluated |
| Quizzes: generate → validate → grade → mistake feedback | ✅ Live-evaluated |
| Learning intelligence: mastery, spaced revision, next activity, advice | ✅ Live-evaluated |
| Document reading (Gemma 4) and questions about an upload | ✅ Live-evaluated |
| Voice: Telugu / English speech in (Saaras v4) and out (Bulbul v4 Flash) | ✅ Round trip checked |
| Identity, roles, RLS; parent linking and consent tables | ✅ Applied and security-checked. Students now use their own account: `has_consent()` is true for a student's own account (migration 20) |
| Frontend: 3D open-textbook site (Home, Physics, Chemistry, Biology, AI Tutor, My Learning, Wallet, sign-in, bookplate) | ✅ Deployed on Vercel: [vigyanverseai.live](https://vigyanverseai.live) |
| Credits wallet + Razorpay top-ups (₹1 = 1 credit, pay per AI task, refunds on failure) | ✅ Built and security-checked; live since 2026-11-23 |
| Logged-in end-to-end tests on the live site (top-up, tutor, quiz, photo upload, voice) | ✅ Passed, owner tested from a fresh account 2026-11-17 |
| Credit checks before every paid action (locks, low-credit notes, top-up prompt) | ✅ Tested live 2026-11-17 |
| Policy pages (About, Contact, Pricing, Terms, Privacy, Refunds) | ✅ Live on vigyanverseai.live (2026-11-21) |
| Razorpay live mode | ✅ Live since 2026-11-23 (new Razorpay account for vigyanverseai.live, live keys + live webhook, a real ₹10 top-up credited once). The DPDP review is still advised before a public launch |
| Videos: home intro (2:10), Physics / Chemistry / Biology / sign-in explainers, LinkedIn demo (2:11) | ✅ Made with Remotion in `remotionvideos/`; site videos in the public Supabase Storage bucket `explainers`, the demo kept local |
| Partnership form (`/partner`) for schools, founders and educators, emailed through Resend | ✅ Live since 2026-12-01 |
| **Online Class** (`/class`): three AI teachers teach all 13 chapters (139 sections) by voice, with doubts, questions, re-teaching, quick recall and an exam corner | ✅ Live since 2026-12-02 (owner tested all three subjects) |
| **Knowledge Library** (`/library`): science curiosity questions answered as an open book, saved as pages, PDF export | ✅ Built, tested and committed 2026-12-06; opened with the `NEXT_PUBLIC_LIBRARY_OPEN=1` flag |
| AP SSC curriculum, Telugu chapter titles | ⏳ Waiting for official sources |
| NCERT usage permission | ⏳ Launch blocker |

Full details are in `backenddescription.txt` (agents, workflows, database, security), kept on the
owner's machine and not in this repository.

## Key ideas

- **LLMs write, code decides.** Models explain, reword and read images. Deterministic code owns
  scoring, marks, mastery, revision dates, calculations, equation balancing, citations, consent and
  limits. A model can never change a grade, a mastery state or a citation.
- **Grounded, not guessed.** Answers come from retrieved NCERT passages. Citations come from stored
  chunk metadata, never from model text. A question outside the textbook gets a short 1–2 sentence answer
  with no textbook citation.
- **Simple and short.** Every agent answers in plain Class 10 language; detail only on request.
- **No web search.** Answers come from the textbook and the student's own uploads. The Knowledge Library
  also explains beyond the book from the model's own science knowledge, but its textbook part and page
  numbers still come only from retrieved NCERT passages, checked by code.
- **Private by design.** Every table has row-level security, so a student only sees their own chats,
  notes and progress. Uploaded photos are visible only to the student. Answer keys are unreadable to
  clients. Audio is never stored. (Parent linking and consent records still exist in the database but
  are not required: owner decision 2026-11-15, one account per student.)
- **Cost-aware.** Each task uses the cheapest model that does it well, with a fallback. Cost and
  latency are logged per call in ₹, and each student has a daily cap (₹10) plus per-minute limits.
- **Pay per task, never for a failure.** Each AI task takes a small price from the student's credits
  *before* the model runs and gives it back if the AI fails. Credits are added only when Razorpay's
  verified webhook confirms the exact pack price; the browser can never add money.
- **Small and fast.** Runs on the Supabase Free plan; every AI request is built to finish within 30 s, and
  Edge Functions verify the caller themselves (Supabase Auth) before any work.

## The agents

| Agent | Model | What it does |
|---|---|---|
| Router | Sarvam Prism (decision model, ~0.15 s), DeepSeek V4.1 Flash as backup | Decides the intent (concept, numerical, quiz, follow-up, greeting, off-topic, unsafe), subject and language |
| Curriculum Retrieval | none (code) | Keyword + IDF search (stop words and plain numbers skipped; a spoken percentage such as "ten percent" becomes "10", as the book prints it); rates the result grounded / weak / none; builds citations |
| AI Tutor | Sarvam 105B | Short answers from the retrieved passages, English or Telugu |
| Socratic Tutor | Sarvam 105B | Hints instead of answers; code owns the turn plan and leak guards |
| Maths & Science Reasoning | DeepSeek V4.1 Flash + code | Model writes givens and an expression, code calculates and checks |
| Quiz Generation | DeepSeek V4.1 Flash | Writes MCQ and numeric questions; code gates every question |
| Assessment Validation | Sarvam 105B | Solves each question blind and quotes evidence; wrong keys are rejected |
| Mistake Classification | GLM 5.3 Flash | Names the mistake type and explains a wrong answer (code already graded it) |
| Learning Advice | GLM 5.3 Flash | Words the next-step advice that SQL chose; fixed-text fallback |
| Document Intelligence | Gemma 4 (vision) | Reads a photo of notes, a page or a diagram; code decides "needs review" |
| Document Q&A | Sarvam 105B | Answers only from the uploaded text; code writes the "not found" reply |
| Voice | Saaras v4, Bulbul v4 Flash | Speech to text and text to speech (female voices, configurable) |
| **Online Class** | | |
| Lesson Writer + Reviewer (offline) | GLM 5.3 Flash + GLM 5.3, then code checks and the owner's reading | Wrote and reviewed the lessons for all 139 sections, once, on the dev machine |
| Doubt Solver, Understanding Checker, Question Coach, exam marking | Sarvam 105B (GLM 5.3 Flash retry) | Answer doubts from the section's NCERT text, check what the student understood, ask and judge questions; code counts the points |
| Teachers' voices | Bulbul v4 (three edtech voices) | Bindu Ma'am (Chemistry), Arjun Sir (Physics), Tulsi Ma'am (Biology); lessons pre-recorded, replies spoken live |
| Class leader | none (code) | The lesson plan: teach → doubts → "what did you understand?" → 2 questions → re-teach if needed |
| **Knowledge Library** | | |
| Gatekeeper | Sarvam Prism (Amazon Nova Micro when unsure) | Lane: science / other subject / unsafe / upset; non-science questions get a free, kind note |
| Book search | none (code) | The same NCERT keyword search decides whether the textbook covers the question |
| Library Writer | Claude Haiku 5.5 (Anthropic), Sarvam 105B as backup | Writes both pages for ages 12–20: textbook part, simple explanation with one everyday example, real-life use, "Did you know?", a self-check question |
| Library Checker | none (code) | Textbook part only from the given NCERT passages, citations from passage data, never a "not in your textbook" line |

## Edge Functions (the API)

| Function | Purpose |
|---|---|
| `tutor-chat` | One tutor or Socratic turn (LangGraph: router → retrieval → tutor / socratic / math) |
| `quiz-generate` | Generate and validate a practice quiz for a chapter |
| `answer-evaluate` | Grade a quiz, explain mistakes, update mastery and the revision schedule |
| `learning-advice` | What to practise next, in a sentence or two |
| `document-process` | Read an uploaded image with the vision model |
| `document-ask` | Ask a question about an uploaded document |
| `voice-transcribe` | Speech to text (Telugu / English) |
| `voice-speak` | Text to speech |
| `verify-science` | Deterministic unit conversion, calculation and equation-balance checks |
| `topup-create-order` | Make the Razorpay order for the student's own pending top-up (amount from the database) |
| `razorpay-webhook` | Razorpay's signed webhook (`/test`, `/live`): verifies the signature, then credits once |
| `class-check` | Online Class: lesson payment, doubts, "what I understood" checks, questions, step-by-step clues, exam marking |
| `library-ask` | Knowledge Library: one question → lane → NCERT search → the two book pages (saved for the student) |
| `partner-enquiry` | Public partnership form → email to the team (spam-limited, no sign-in) |

Paid functions (`tutor-chat`, `quiz-generate`, `document-process`, `document-ask`, `voice-transcribe`,
`voice-speak`, `class-check`, `library-ask`) charge the student's credits first and return the new balance.

## Credits and payments

1 credit = ₹1, stored in paise. No free credits. Prices and packs live in database tables
(`task_prices`, `topup_packs`), so they change without a deploy.

| Task | Price |
|---|---|
| Tutor, Socratic or maths question | ₹0.50 |
| Question about a photo | ₹0.50 |
| Read a photo of notes | ₹1.50 |
| Speak a question | ₹0.50 |
| Hear an answer read aloud | ₹1 |
| "Bindu explains": an answer as a voiced whiteboard lesson (watch again free) | ₹3 |
| Quiz (per 5 questions, checking included) | ₹2 |
| Online Class: a section's lesson (once per section; replays free) | ₹2 |
| Online Class: a doubt / an answer to the teacher's question | ₹1.50 typed, ₹2 spoken (₹1 with the teacher muted) |
| Online Class: "what I understood" check | ₹2.50 typed, ₹3 spoken (₹2 with the teacher muted) |
| Online Class: a 3- or 5-mark exam answer marked point by point | ₹4 (₹3 muted; speaking ₹1 per 30 s) |
| Knowledge Library: a science question answered on two book pages | ₹5 (+₹0.50 if spoken); non-science questions free |
| Answer checking, progress, revision, learning advice, turning Library pages, PDFs | free |

Top-up packs: ₹10, ₹50, ₹100 (you get ₹110), ₹200 (you get ₹230).

Flow: `start_topup` (amount from the pack table) → the `topup-create-order` Edge Function creates the
Razorpay order → Razorpay Checkout in the app → Razorpay's signed webhook to `razorpay-webhook` → the
signature is checked, then `credit_topup()` credits the wallet once per payment, only if the paid amount
equals the pack price and the payment environment is the current one (`wallet_settings`). Students can
read but never write their wallet, history or top-ups.

Sign-in is required to pay (email + password, Google or GitHub, then the bookplate): credits belong
to one student account. Razorpay keys and webhook secrets stay in Supabase Edge Function secrets only.
Payments are live since 2026-11-23: a real ₹10 UPI top-up was credited once by the live webhook.
`wallet_settings.payment_environment` = 'live' (set it to 'test' to go back to test money). The top-up
window and the Pricing page explain safe payments: Razorpay's secure window (UPI, cards, net banking),
the app never sees card numbers, bank details or UPI PINs, and credits are added only after Razorpay confirms.

The header shows the balance as a pill (green from ₹50, amber ₹10–₹49, red "Low" under ₹10, red at
₹0); clicking it opens the top-up window, and a hand-written note on hover says roughly how many
questions it pays for.

Every paid action checks the balance **before** any AI call. When the balance is known to be short, the
control shows a lock (photo upload, question box, send, mic, Listen, Practise, quiz sizes) and a friendly
"Top up now? Yes / Not now" note appears instead of an error. The quiz setup shows the price of each size
(5 / 10 / 15 questions) and says how far the balance goes; the photo upload warns when the balance would
read the photo but leave nothing to ask about it. The server still checks and charges every call.

## Tech stack

| Layer | Technology |
|---|---|
| Backend platform | [Supabase](https://supabase.com): Postgres 17, Auth, Storage, Edge Functions (Deno); moved from InsForge in November 2026 |
| Plan | Supabase Free (a GitHub Actions keep-alive pings it every 2 days); Pro before traffic grows |
| Database | PostgreSQL with row-level security; full-text search with IDF weighting |
| AI | [Sarvam](https://docs.sarvam.ai): Token Factory chat models, Prism (decisions), Saaras (speech-to-text), Bulbul (text-to-speech). Knowledge Library writer: Claude Haiku 5.5 (Anthropic) and Amazon Nova, reached through an AI service partner in India, with Sarvam 105B as backup |
| Agents | LangGraph.js StateGraph, TypeScript |
| Validation & verification | zod, mathjs, custom chemical equation balancer |
| Testing | vitest (458 unit tests), live per-agent evals with pass bars set before the run, auth + RLS isolation test (local Supabase), cloud smoke tests |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, React Three Fiber, GSAP, Motion, `@supabase/ssr` |
| Hosting | Vercel (frontend), Supabase (backend) |
| Payments | Razorpay (Orders API + Checkout.js) through our own Edge Functions and a signed webhook |
| Videos | Remotion 4 (three.js style kits and flat SVG scenes), Edge TTS narration, synthesized music |

## Repository structure

```
vigyanverseai/
├── README.md
├── backenddescription.txt     detailed backend description (kept locally, not in git)
├── projectOverview.txt        product vision (kept locally; some parts outdated)
├── frontend/                  Next.js web app (see below)
├── remotionvideos/            explainer, intro and LinkedIn demo videos (Remotion; see "Videos")
├── supabase-backend/          the Supabase project
│   ├── supabase/
│   │   ├── config.jsonc       auth (email codes, Google, GitHub), functions (verify_jwt off), local stack
│   │   ├── migrations/        SQL migrations: schema, RLS, grants, storage buckets, seed data
│   │   ├── templates/         6-digit code emails (sign-up, password reset)
│   │   └── functions/         generated Edge Function bundles (gitignored; built from backend/src)
│   └── scripts/               auth/RLS test, function + payment smoke tests, InsForge import, video upload
└── backend/
    ├── migrations-insforge/   the original InsForge migrations (history only; live ones are in supabase-backend)
    ├── src/
    │   ├── agents/            the agents, the LangGraph turn, the agent kit
    │   ├── functions/         Edge Functions, one folder per endpoint
    │   ├── shared/            env, HTTP/auth, Supabase clients, model registry, LLM + speech clients, retrieval, Razorpay
    │   └── verify/            deterministic numeric + chemistry verification
    ├── scripts/               function bundler, ingestion, live evals
    ├── data/eval/             eval datasets, fixtures and saved results
    └── tests/                 unit tests
```

## Getting started (backend)

Prerequisites: Node.js 22+, a Supabase account, Docker Desktop (for the local stack) and a Sarvam API key.

```bash
# Agent code, tests and the function bundler
cd backend && npm install

# The Supabase project
cd ../supabase-backend && npm install
cp .env.example .env              # then fill in the project URL, keys and DB password (never commit .env)
npx supabase login                # once, opens the browser
npx supabase link --project-ref <project-ref>

# Database schema (hosted project; this machine has no IPv6, so use the Session pooler URL)
npx supabase db push --remote="$SUPABASE_POOLER_URL"

# Edge Functions: bundle from backend/src, then deploy all
(cd ../backend && npm run fn:build:sb)
npx supabase functions deploy --yes

# Function secrets (from a file, never typed into a terminal)
npx supabase secrets set --env-file <file> --yes   # SARVAM_API_KEY, ALLOWED_ORIGIN, RAZORPAY_LIVE_KEY_ID/SECRET, RAZORPAY_*_WEBHOOK_SECRET
```

Optional secrets `TTS_SPEAKER_EN` and `TTS_SPEAKER_TE` change the spoken voice without a code change.
The hosted project does not auto-grant API roles on new objects: every new table or function needs its own GRANT
(the local stack is set the same way, `auto_expose_new_tables: false`).

### Common commands

| Command | Where | Purpose |
|---|---|---|
| `npm run typecheck` / `npm test` | `backend/` | TypeScript check / unit tests (no AI tokens) |
| `npm run eval:agent -- <agent>` | `backend/` | Small live check of one agent (router, retrieval, tutor, socratic, math, turn, quiz, validator, quizflow, mistake, advice, document, docqa) |
| `npm run fn:build:sb [-- <slug>]` | `backend/` | Bundle Edge Functions for Supabase |
| `npx supabase functions deploy [<slug>] --yes` | `supabase-backend/` | Deploy Edge Functions |
| `npx supabase migration new <name>` | `supabase-backend/` | Create a new migration |
| `npm run local:start` / `npm run test:auth:local` | `supabase-backend/` | Local stack (Docker) / auth + RLS isolation test |
| `npx tsx scripts/smoke-functions-local.ts --cloud [--paid]` | `supabase-backend/` | Cloud smoke test of the functions (`--paid`: one tutor question) |
| `npx tsx scripts/smoke-payments-cloud.ts <webhook secret file> live` | `supabase-backend/` | Payment checks without moving money |
| `npx supabase db advisors --remote="$SUPABASE_POOLER_URL"` | `supabase-backend/` | Security / performance advisor |

## Running the frontend

A step-by-step guide is in [`frontend/README.md`](frontend/README.md) (kept local). In short:

```bash
cd frontend
npm install
# create .env.local: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_VIDEO_BASE_URL, NEXT_PUBLIC_APP_URL
npm run dev          # http://localhost:3000
```

The site is one illustrated textbook: each section is a two-page spread and moving between sections
turns the page. AI Tutor, My Learning and Online Class appear in the navbar only after sign-in. The
Knowledge Library opens from a red index tab on the book's edge (and "VII Knowledge Library" on the
Home contents); it shows "Coming soon" unless `NEXT_PUBLIC_LIBRARY_OPEN=1` is set.

**Knowledge Library in short:** a 5-second painted walk-in video, then the student types or speaks a
science question. While the librarian works, a small book turns its pages. The answer writes itself:
**From your textbook** (NCERT text with a red chapter / page ribbon, when the book covers it), **Let's
understand it** (simple words, one everyday example), **From the Library** (a real-life use), **Did you
know?**, Explore next and a free **Check yourself** question. Each question is a page (Page 1, 2, 3 …);
arrows turn both pages back and forward, the last 10 saved questions load on the next visit, and pages
can be saved as a PDF (this page, all pages or chosen pages).

## Deployment

| Part | Where | Notes |
|---|---|---|
| Frontend | Vercel: [vigyanverseai.live](https://vigyanverseai.live) (custom domain from Hostinger; www and vigyanverseai.vercel.app redirect / still work) | Root directory `frontend`, framework Next.js, deployed manually |
| Backend | Supabase (`https://puuihdpavxjrbenjwnnb.supabase.co`, ap-southeast-1) | Migrations with `npx supabase db push`, functions with `npm run fn:build:sb` + `npx supabase functions deploy` |
| Payments | Razorpay LIVE (since 2026-11-23) | Live webhook: `https://puuihdpavxjrbenjwnnb.supabase.co/functions/v1/razorpay-webhook/live` (events `payment.captured`, `payment.failed`, `order.paid`); `/test` for test mode |
| Keep-alive | GitHub Actions `.github/workflows/supabase-keepalive.yml` | Every 2 days (Free projects pause after a week idle); needs the repo secret `SUPABASE_PUBLISHABLE_KEY` |

**Vercel environment variables:**

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | the Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key (`sb_publishable_…`, safe in the browser) |
| `NEXT_PUBLIC_VIDEO_BASE_URL` | `<project URL>/storage/v1/object/public/explainers` |
| `NEXT_PUBLIC_APP_URL` | `https://vigyanverseai.live` (used for sign-up, reset and OAuth redirects) |
| `NEXT_PUBLIC_LIBRARY_OPEN` | `1` opens the Knowledge Library (set 2026-12-06); leave it out to show "Coming soon" |

The secret key, database password, Razorpay keys and the Sarvam key live only in Supabase, never in Vercel.
`NEXT_PUBLIC_` values are fixed at build time: redeploy after changing them.

**Settings that name the site:** the function secret `ALLOWED_ORIGIN` is a comma-separated list
(`http://localhost:3000,https://vigyanverseai.live,https://www.vigyanverseai.live,https://vigyanverseai.vercel.app`),
and Supabase → Authentication → URL Configuration lists the site URL and redirect URLs (`https://vigyanverseai.live/**`
and the others). A new domain needs both updated. Email sign-up codes need a custom SMTP sender (Resend) on Supabase.

## Videos

All videos are made in `remotionvideos/` with Remotion (Studio: `npm run dev`; renders run on the dev machine).
Narration is Edge TTS (Indian English voices, no API key); music and sound effects are synthesized by scripts
(no samples, no licences).

| Video | Where it plays | Notes |
|---|---|---|
| Home intro "Welcome to VigyanVerse AI" (2:10, Paper Pop-Up style) | Home page, once per device, muted autoplay with "Tap for sound" | Fills the window edge to edge in landscape; upright phones letterbox |
| Ohm's law, The Hidden Chemistry Around Us, The Science of Life | Physics, Chemistry and Biology pages (Watch tab) | Facts checked against the NCERT chapters |
| Welcome to VigyanVerse (15 s) | Sign-in page | Two students, Google / GitHub sign-in |
| LinkedIn demo (2:11, mid-century cartoon + the real site) | LinkedIn post (not on the site) | Two mothers talk while the owner's screen recording shows the tutor, photo questions, quizzes, Bindu, credits and safe payments; ends with "Work with us" and vigyanverseai.live. The recording and the rendered file stay local |

Site videos live in the public Supabase Storage bucket `explainers` (uploaded with `supabase-backend/scripts/upload-explainers.ts`);
they load only when played. Every play counts toward the plan's monthly egress.

## Curriculum scope

**CBSE Class 10 Science, 2026-27:** 13 assessed chapters across Chemistry (1–4), Biology (5–8, 13)
and Physics (9–12). Periodic Classification of Elements, Evolution, and electric motors /
electromagnetic induction / generators are formative-only (no year-end-style quizzes on them).

**Andhra Pradesh SSC:** chapter mapping will be added from the official SCERT / BSE AP syllabus,
never from machine translation or unofficial lists.

Learning material is only ingested once its usage rights are confirmed (tracked per source in the
database). Mastery is tracked per chapter for now; topic-level tracking needs an official topic list.

## Roadmap

1. ✅ **Foundation:** auth, schema, RLS, curriculum
2. ✅ **Knowledge base:** NCERT ingestion and keyword retrieval with evaluation
3. ✅ **AI tutor:** grounded English and Telugu answers, Socratic mode, maths, citations
4. ✅ **Assessment:** quiz generation → independent validation → code grading → mistake feedback
5. ✅ **Learning intelligence:** per-chapter mastery, spaced repetition, next activity, advice
6. ✅ **Documents & voice:** reading uploaded images, Telugu / English speech in and out
7. ✅ **Frontend:** full-screen 3D open-textbook site with page-turn navigation, landing page, sign-up and
   sign-in (email + password with a 6-digit email check at sign-up, Google, GitHub), student bookplate, tutor chat (explain and hint modes), quiz,
   progress page, photo upload, voice; deployed on Vercel
8. ✅ **Credits & payments:** rupee wallet, Razorpay top-ups (test mode), pay per AI task with refunds
9. ✅ **Real-user testing:** logged-in end-to-end tests on the live site (top-up, tutor, quiz, photo, voice),
   credit checks and low-credit messages (2026-11-17)
10. ✅ **Production:** frontend on Vercel, backend on InsForge (until November 2026), payments wired end to end
11. ✅ **Live payments:** Razorpay live mode on vigyanverseai.live (2026-11-23)
12. ✅ **Videos:** home intro, subject and sign-in explainers, LinkedIn demo video (2026-11-24)
13. ✅ **Backend move to Supabase:** schema, auth, storage, functions, payments and data rebuilt and checked
    (November 2026); live on Supabase since 2026-11-29, InsForge leftovers removed 2026-12-01
14. ✅ **Partnership form:** `/partner` for schools, founders and educators (2026-12-01)
15. ✅ **Online Class:** three AI teachers, all 13 chapters / 139 sections voiced, doubts, checks, re-teaching,
    quick recall, daily goal, exam corner, printable notebook (live 2026-12-02; teaching price 2026-12-04)
16. ✅ **Knowledge Library:** curiosity questions as an open book with NCERT citations, pages, PDF export
    (built and committed 2026-12-06)
17. ⏳ **Public launch:** NCERT usage permission, legal review of student consent and payments by minors
    (see Privacy), native Telugu review, AP SSC chapters, pilot study

Learning-outcome claims will come only from a consented pre-test / post-test pilot, never from
assumptions.

## Privacy

Users are minors. The platform collects minimal personal data (first name, board, class and birth
year only) and isolates every student's data at the database level. Uploaded documents are visible
only to the student, and voice recordings are never stored. Payments go through Razorpay: the app never
sees card numbers or UPI PINs, and stores only the order / payment ids and the credit history.
Knowledge Library questions are answered by AI models run in the United States: only the words of the
question and the matching NCERT passages are sent, never the student's name, email or account. Each
student's Library questions are saved privately (row-level security) and deleted with the account.

**Open item:** since 2026-11-15 a student does not need a parent's permission to use the AI features
(owner decision). India's DPDP Act requires verifiable parental consent for under-18s, so a legal
review is required before public launch. The parent tables and the old rule can be restored with one
migration. Students now also pay for AI tasks, so the same review should cover payments by minors.
Razorpay live mode was switched on before that review (owner decision 2026-11-21, live since 2026-11-23);
the review is still advised before a public launch.
