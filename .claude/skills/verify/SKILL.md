---
name: verify
description: Check a web change end to end before calling it done. Use after changing anything under src/, e2e/ or supabase/.
---

# Verify a web change

Report what you ran, what you saw and what is still unchecked. Unit tests alone are not proof.

## 1. Static checks and tests

```bash
npm ci   # only if node_modules is missing
npm run lint && npm run typecheck && npm run test
```

## 2. Build and smoke test (no real backend needed)

```bash
export NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=placeholder \
  SUPABASE_SERVICE_ROLE_KEY=placeholder \
  OPENAI_API_KEY=placeholder DATALAB_API_KEY=placeholder
npm run build
PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off
```

`PW_CHROMIUM_PATH` is for Claude cloud sessions. Leave it out elsewhere.

## 3. Click through the changed flow

Public pages: open them on `http://localhost:3100` with Playwright, at phone
width (390px) and desktop width, and look at the screenshots.

Pages behind login: `npm run dev -- -p 3100`, then `/api/dev-auth` signs in a
test user (`?fixture=empty` for the empty state).

**Stop first:** dev-auth uses the service role key and writes users and data into
whatever Supabase project is configured. Run it only if the user has confirmed
that this project is not production. Otherwise say the signed-in flow is
unchecked.

## 4. Database changes

CI runs `supabase/tests/*.sql`. For a new migration, say whether it was applied
to a real database. If it was not, say so.
