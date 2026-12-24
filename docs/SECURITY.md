# Security principles and threat model

> Draft. Written from the code in December 2026, not yet reviewed by the owner.
> "Rules" says how Ordilo should work. It is not an audit result.

## What we protect

1. Family documents: scans, OCR text, extracted fields, hidden values such as passwords.
2. Data about family members, including children: names, photos, dates, tasks, events.
3. Conversations: chat, voice, WhatsApp, inbound e-mail.
4. Server keys: Supabase service role, OpenAI, Datalab, Resend, RevenueCat,
   `SECRETS_ENCRYPTION_KEY`.

## Who we defend against

- Another signed-in family reading or changing data.
- Anyone on the internet calling an API route, webhook or cron endpoint.
- A leaked invite link, inbound e-mail address or MCP token.
- Content inside a document, e-mail or message that tries to instruct the model.
- Personal data ending up in logs, error reports or analytics.

Out of scope for now: an attacker with full access to the hosting or database
provider, or to an unlocked, signed-in phone.

## Rules

- **Family isolation.** Data is scoped by family and protected by row level
  security. The service role client bypasses it: use it only on the server, and
  check the family yourself in every query.
- **API routes authenticate themselves.** The middleware does not cover `/api`.
  Use `requireUser()`, a verified webhook signature or the scheduler auth.
- **Missing configuration means off**, never open.
- **Files stay private.** Buckets are not public; access goes through signed URLs.
- **Hidden values** are stored only as AES-256-GCM ciphertext and decrypted only
  on explicit request. Their plaintext must not reach logs or model prompts.
- **AI providers** get family data only with the user's consent (`ai_data_sharing`).
- **Model output is untrusted.** Text from documents and messages is data, not
  instructions. Actions that change data need the user's confirmation or an
  explicit, recorded permission.
- **No document content** in logs, error reports or analytics events.
- **`/api/dev-auth`** must stay disabled outside development and test.

## How serious is a finding

- **P1:** one family can reach another's data; a key or hidden value is exposed;
  an endpoint that should be protected is open; data goes to a third party
  without consent.
- **P2:** hardening with no realistic path to the above.

## Open questions

- How long do we keep documents, conversations and error reports after deletion?
- Do Sentry server events and session replays ever contain personal data?
- Who has production access, and how is it removed?
- Should development use a separate Supabase project with no real family data?
