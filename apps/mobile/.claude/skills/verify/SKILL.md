---
name: verify
description: Check a mobile app change end to end before calling it done. Use after changing anything under apps/mobile/ or packages/.
---

# Verify a mobile change

Report what you ran, what you saw and what still needs an iPhone.

## 1. Static checks and tests (from the repository root)

```bash
npm run lint:mobile && npm run typecheck:mobile && npm run test:mobile
```

## 2. Look at it (web preview with fixture data, no backend)

```bash
OUT=$(mktemp -d)
(cd apps/mobile && ORDILO_PREVIEW=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=http://localhost:9999 \
  EXPO_PUBLIC_SUPABASE_URL=http://preview.invalid \
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=preview \
  npx expo export --platform web --output-dir "$OUT/web")
PW_CHROMIUM_PATH=/opt/pw-browsers/chromium \
  node apps/mobile/.claude/skills/verify/preview-shot.cjs "$OUT/web" "$OUT/start.png"
```

`PW_CHROMIUM_PATH` is for Claude cloud sessions. Leave it out elsewhere.

The script shows the start screen only. To check another screen, extend it to
tap there (deep links do not work in the export), then look at the screenshot.
The preview may show an "Eingang nicht lesbar" banner; compare with `main`
before blaming your change.

## 3. What the preview cannot show

Scanner, camera, microphone, Keychain, push, biometrics, share extension,
native date picker and native modals are stubbed or behave differently. If the
change touches any of these, list the steps to try on a development build
(`apps/mobile/TESTING.md`, Maestro flows in `apps/mobile/maestro/`) and say that
they are untested.
