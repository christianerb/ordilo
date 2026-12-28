# Ordilo

Ordilo is an AI-native web app that helps families organize their important
documents. It has a German UI and turns scans and uploads into a structured,
searchable knowledge base. Capture a document, let Ordilo run OCR and LLM-based
extraction, review the result, and confirm it to build a family knowledge graph
that powers semantic search and conversational Q&A.

## Key features

- Magic-link authentication (passwordless email sign-in with PKCE).
- Conversational onboarding that creates a family and its members.
- App shell with five bottom-navigation tabs: Home, Scan, Suche (Search),
  Familie (Family), and Aufgaben (Tasks).
- Document capture and upload with OCR via the Datalab API.
- LLM extraction of structured fields, dates, and entities.
- Review card to verify and correct extracted data before confirming.
- On confirm, Ordilo builds knowledge-graph nodes and edges and generates
  vector embeddings.
- Semantic and graph-aware search plus a chat assistant grounded in the
  family's documents.

## Tech stack

- Next.js 15 (App Router) with TypeScript
- Tailwind CSS v4 and shadcn/ui (Radix UI primitives)
- Supabase: Postgres, Auth (magic link / PKCE), Storage, and pgvector
- OpenAI: GPT-4.1 Mini for extraction and chat, text-embedding-3-small for
  embeddings
- Datalab API for OCR
- Vitest for tests

## Prerequisites

- Node.js 20 or newer
- A Supabase project (Postgres with the pgvector extension enabled)
- API keys for OpenAI and Datalab

## Environment variables

Create a `.env.local` file (see `.env.example`) and set the following names.
Do not commit real secret values.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `OPENAI_API_KEY`
- `DATALAB_API_KEY`
- `PIPELINE_MODE` (optional; the background job pipeline is ON by default,
  set `sync` to opt out and let the client drive OCR/analysis)
- `JOBS_RUNNER_SECRET` (optional; Bearer secret for `POST /api/jobs/run`)
- `ADMIN_EMAILS` (comma-separated allowlist for the internal `/admin` area)
- `ADMIN_ACCESS_CODE` (long, random second-factor code for allowed admins)
- `ADMIN_SESSION_SECRET` (at least 32 random characters; rotating it closes
  all active admin sessions)

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and fill in your own values:

   ```bash
   cp .env.example .env.local
   ```

3. Apply the database migrations to your Supabase project (see
   [Database migrations](#database-migrations)).

## Running the app

The app expects to run on port 3100 (auth redirects and callbacks are wired to
`http://localhost:3100`). Start the dev server with:

```bash
npm run dev -- -p 3100
```

Then open http://localhost:3100.

## Scripts

- `npm run dev` - start the Next.js dev server
- `npm run build` - create a production build
- `npm run start` - run the production build
- `npm run lint` - run ESLint
- `npm run typecheck` - run the TypeScript compiler with no emit
- `npm run test` - run the Vitest suite once
- `npm run qa:whatsapp:quick` - run local WhatsApp checks without Docker
- `npm run qa:whatsapp` - [test synthetic family chats via CLI or MCP](docs/quality/whatsapp-qa.md)
- `npm run test:watch` - run Vitest in watch mode
- `npm run dev:mobile` - start the Expo dev server for the native app
- `npm run lint:mobile` / `typecheck:mobile` / `test:mobile` - mobile checks

## Mobile app (Expo)

The native iOS/Android app lives in `apps/mobile` (npm workspace
`@ordilo/mobile`). It talks to the same Supabase project and the same Next.js
API routes as the web app — only the publishable Supabase key is used there.

Setup:

1. Create `apps/mobile/.env` from `apps/mobile/.env.example` with the same
   Supabase URL and publishable key as the web app.
2. Start the dev server: `npm run dev:mobile`.
3. Open in the iOS simulator (`i`) or scan the QR code with a development
   build on a real device. Native features (camera, secure storage) require
   a development build via `eas build --profile development`, not Expo Go.

Login is the same passwordless email code as on the web; the session persists
in the iOS Keychain / Android Keystore.

Navigation on the phone: a floating dock with three places (Start,
Dokumente, Plan) and two one-tap actions (the Ordilo mark opens the
conversation, Scannen opens the intake sheet: scan, photos or a file).
Familie and Einstellungen are
reached from the family faces in the Start header. See
`docs/brainstorms/2026-09-02-ios-polish-arbeitsdokument.md` for the
reasoning behind the mobile information architecture.

## Architecture overview

- `src/app` uses the Next.js App Router. Route groups separate concerns:
  `(auth)` for login and the auth callback, `(app)` for the authenticated shell
  and its tabs (home, scan, suche, familie, aufgaben, onboarding), and `api`
  for route handlers (chat, documents, search, me, and dev-auth).
- `src/lib/ai` holds the AI pipeline: `ocr.ts`, `extraction.ts`,
  `embeddings.ts`, `search.ts`, and `chat.ts`.
- `src/lib/supabase` contains the browser, server, and middleware Supabase
  clients; `src/middleware.ts` refreshes sessions and guards protected routes.
- `src/lib/schemas` holds the Zod schemas used for validation across the app.
- `src/components` contains shared UI components built on shadcn/ui and Radix.
- Document processing flow: upload to Supabase Storage, run Datalab OCR, extract
  structured data with GPT-4.1 Mini, review and confirm, then persist
  knowledge-graph nodes and edges with text-embedding-3-small embeddings for
  semantic and graph search.

## Database migrations

SQL migrations live in `supabase/migrations` and are applied to your Supabase
project in order (for example via the Supabase SQL editor or the Supabase CLI).
They define the schema, semantic-search RPCs, the confirm RPC and atomicity
constraints, and onboarding-related tables and markers. Ensure the pgvector
extension is enabled so embedding columns and similarity search work.

## Mobile & PWA

Ordilo is installable as a PWA (web app manifest + icons, generated by
`scripts/generate-icons.mjs`). On the phone, "Add to Home Screen" gives a
standalone app experience starting on /home. The search bar supports voice
input through the Web Speech API where the browser provides it. Installed
PWAs and unsupported browsers automatically use a secure Realtime
transcription session instead. Speak the question, the final transcript
submits automatically.

## Family memberships

Access to family data is membership-based (`family_memberships`, migration
0024): every RLS policy resolves through `user_belongs_to_family()`, which
checks memberships. Creating a family automatically creates an `owner`
membership for the creator (trigger); additional users can be added as
`adult` or `viewer` members by inserting membership rows (an invite UI is a
follow-up). Mutations on the family itself (rename, delete, manage members)
remain owner-only.

Inviting: the owner creates a share link on the Familie page (valid 14
days, multi-use). Signed-out invitees land on `/invite/[token]`, enter
their email, and the magic-link callback joins them to the family
automatically (`accept_family_invite` RPC, migration 0029) — no
onboarding. One family per account: users who already belong to another
family are rejected with a friendly message.

## Search

Content search is hybrid (`src/lib/ai/search.ts`): the query runs through
three parallel retrieval paths — pgvector semantic search, German full-text
search (`lexical_search` RPC, migration 0027), and typed fact lookup
(`document_facts`) — fused with reciprocal rank fusion. Facts are exact
identifiers (serial numbers, contract/policy/customer/invoice numbers,
IBANs, license plates) extracted by the LLM and matched via normalized
values, so "Wie ist die Seriennummer der Waschmaschine?" is a precise
lookup rather than an embedding gamble. Graph search (persons, tasks,
knowledge-graph traversal) is unchanged and merged at the chat/tool layer.

## Background jobs & re-indexing

The pipeline can run server-side via a durable job queue
(`processing_jobs`, migration 0025):

- On by default: every upload enqueues an `ocr` job and drains the queue
  in-band right after the response (`next/server` `after()`), so OCR and
  analysis run server-side without any scheduler; the OCR job chains an
  `analyze` job. Confirmation stays a user action. Set `PIPELINE_MODE=sync`
  to opt out.
- The worker is `POST /api/jobs/run` (Bearer-authenticated via
  `JOBS_RUNNER_SECRET` or `CRON_SECRET`). Schedule it with Vercel Cron,
  pg_cron + pg_net, or any scheduler; concurrent invocations are safe
  (jobs are claimed with `FOR UPDATE SKIP LOCKED`). Failed jobs retry with
  exponential backoff up to `max_attempts`, then go `dead` and the document
  is marked `failed` for manual retry.
- Embeddings and extractions are stamped with a pipeline version
  (`PIPELINE_VERSION` in `src/lib/ai/models.ts`, migration 0026). After a
  pipeline upgrade, `POST /api/documents/reindex` enqueues `reindex` jobs
  that re-embed the family's confirmed documents transactionally
  (`replace_document_embeddings` RPC). Pass `{ "force": true }` to reindex
  regardless of version.
