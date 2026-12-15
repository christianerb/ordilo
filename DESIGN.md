---
name: Ordilo
description: AI-native family document organizer — warm, calm, loving.
colors:
  warm-white: "#FDFCFA"
  sand: "#F7F5F1"
  sand-light: "#F1EEE8"
  sand-warm: "#EFE8DC"
  graphite: "#262421"
  mist-light: "#D3CEC5"
  mist: "#9C978C"
  mist-dark: "#625D54"
  harbor-blue: "#305460"
  harbor-blue-dark: "#285064"
  harbor-blue-darker: "#193232"
  warm-apricot: "#E46018"
  warm-apricot-light: "#F0B4A0"
  blue-soft: "#E4F0FC"
  destructive: "#C0392B"
  destructive-foreground: "#FDFCFA"
typography:
  marketing-hero:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(3rem, 11vw, 5.25rem)"
    fontWeight: 600
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  display:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "normal"
  body:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "normal"
  timestamp:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  base: "10px"
  sm: "12px"
  md: "20px"
  lg: "24px"
  xl: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.harbor-blue}"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.harbor-blue-dark}"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "36px"
  button-lg:
    backgroundColor: "{colors.harbor-blue}"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.md}"
    padding: "16px 24px"
    height: "48px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.mist-dark}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
  button-outline:
    backgroundColor: "{colors.warm-white}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "36px"
  card:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.md}"
    padding: "16px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.graphite}"
    rounded: "{rounded.base}"
    padding: "4px 12px"
    height: "36px"
  badge:
    backgroundColor: "{colors.harbor-blue}"
    textColor: "{colors.warm-white}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  nav-tab:
    backgroundColor: "{colors.harbor-blue-darker}"
    textColor: "rgba(255,255,255,0.55)"
    rounded: "0"
    padding: "10px 0"
  nav-tab-active:
    backgroundColor: "{colors.harbor-blue-darker}"
    textColor: "{colors.warm-apricot}"
    rounded: "0"
    padding: "10px 0"
---

# Design System: Ordilo

## 1. Overview

**Creative North Star: "The Family Journal"**

Ordilo is a well-kept, warm, personal record — not a filing system. Every surface should feel like opening a family journal: quiet pages, gentle forms, calm confidence. The app does hard work (OCR, LLM extraction, semantic search) but never parades it. Users see the result, not the process. The interface is calm by default, warm in its details, and trustworthy in its structure.

The system rejects corporate document management aesthetics (SharePoint, SAP), cluttered scanner apps with aggressive upsells, cold clinical fintech dashboards, and generic AI tool UIs with dark-mode chat interfaces and novelty gradients. Ordilo is personal, not institutional. It does one thing beautifully, not fifteen things adequately. This does not preclude extremely subtle, single-hue ambient washes on large surfaces (e.g. a barely-visible Sand → Sand Light gradient, or a low-opacity Harbor Blue glow) — the rejection is of vibrant, multi-hue "novelty" gradients used as decoration, not of restrained ambient depth cues built from the brand's own palette.

The palette is anchored on a deep maritime teal for trust and authority, a baked apricot for warmth and attention, warm paper-toned surfaces for calm, and graphite text for clarity. The surfaces carry a genuinely warm undertone (never cool, never sterile), while a barely-visible Harbor Blue ambient glow — not a surface tint — is what ties the neutrals back to the brand color.

**Key Characteristics:**
- Warm paper-toned surfaces with graphite text — never sterile white, never yellow cream, never cold blue-gray
- Harbor Blue (#305460) as the single voice of authority — primary actions, links, focus rings
- Warm Apricot (#E46018) used sparingly for active state and high-priority emphasis
- Generous 20px radius on primary cards — gentle, not bubbly
- Subtle, warm-toned shadows that barely lift surfaces off the background
- Mobile-first, one-thumb, 30-second interaction windows
- Figtree throughout — one family, multiple weights, no pairing needed
- German-language UI copy, plain and accessible

## 2. Colors: The Family Journal Palette

A restrained palette where one teal carries authority and one apricot carries warmth. Everything else is warm paper tones, graphite, and mist.

### Primary

- **Harbor Blue** (#305460): The voice of authority. Used for primary buttons, links, focus rings, document-type badges, and the checkbox active state. A deep maritime teal that reads as trustworthy and grounded without being corporate navy.
- **Harbor Blue Dark** (#285064): Hover state for primary actions. A slightly deeper, cooler variant.
- **Harbor Blue Darker** (#193232): The bottom navigation surface. Nearly black-teal, providing strong contrast for the white/apricot tab labels while staying within the brand hue.

### Secondary

- **Warm Apricot** (#E46018): The emotional pulse. Used exclusively for the active nav tab, overdue task indicators, and sparingly as a warm highlight. Its rarity is the point — when apricot appears, it means "this is where you are" or "this needs attention."
- **Warm Apricot Light** (#F0B4A0): A soft, baked-clay tint for subtle apricot backgrounds or disabled apricot states.

### Neutral

- **Warm White** (#FDFCFA): The app background. Not pure white — a soft paper tone (R ≥ G > B) that separates it from sterile fintech aesthetics.
- **Sand** (#F7F5F1): The primary card surface. A warm, airy paper tone — every card rests on this tone.
- **Sand Light** (#F1EEE8): Secondary surfaces, muted backgrounds, and the empty-state illustration circle. A slightly deeper warm tone for subtle layering.
- **Sand Warm** (#EFE8DC): Accent backgrounds and hover states. The most visible warmth in the neutral ramp — a soft tan, used for interactive emphasis.
- **Graphite** (#262421): Body text, headings, and primary content. A warm near-black — never pure #000, which would feel clinical.
- **Mist Dark** (#625D54): Muted foreground — secondary text, timestamps, helper text. Meets WCAG AA contrast against warm-white and sand surfaces.
- **Mist** (#9C978C): Icon strokes in empty states and decorative contexts. Does not meet AA for body text — use only for non-text or large-text elements.
- **Mist Light** (#D3CEC5): Borders and input strokes. The thinnest visible layer of separation between surfaces.

### Semantic

- **Destructive** (#C0392B): Error states, failed-document indicators, delete confirmations. A warm, muted red — not alarm-red.
- **Destructive Background** (#F9E8E5): The quiet warm-red surface behind inline errors. It keeps destructive text readable without introducing an undocumented one-off tint.
- **Blue Soft** (#E4F0FC): Reserved for rare informational accents. Not part of the primary vocabulary.

### Named Rules

**The One Voice Rule.** Harbor Blue is the single color for primary actions, links, and focus. If two colors compete for "primary" on the same screen, one is wrong. Apricot never pairs with Harbor Blue on the same element.

**The Apricot Scarcity Rule.** Warm Apricot appears on ≤5% of any screen. It marks the active nav tab and high-priority items only. If apricot decorates more than one element per view, it has stopped being a signal and become noise.

**The Warm Neutral Rule.** Backgrounds are never pure white (#FFFFFF) and never sterile blue-gray. Warm White, Sand, Sand Light, and Sand Warm form a four-step warm paper ramp (R ≥ G > B throughout) — genuinely warm, not just warm-adjacent. Harbor Blue and Apricot still carry the brand's color identity; the neutrals carry its warmth.

## 3. Typography

**Display Font:** Figtree (with ui-sans-serif, system-ui, sans-serif fallback)
**Body Font:** Figtree (with ui-sans-serif, system-ui, sans-serif fallback)
**Label Font:** Figtree (same stack — one family, no pairing)

**Character:** Figtree is a warm, highly legible sans that keeps headings, body, labels, buttons, and data calm and approachable. No display pairing is needed — the family's weight range (400, 500, 600) provides sufficient hierarchy. It brings a little more human warmth than a neutral SaaS default while keeping document names, dates, and controls effortless to scan.

### Hierarchy

- **Marketing Hero** (Figtree 600, fluid 3rem–5.25rem, 0.95 line-height): The public landing page's single high-impact promise. Reserved for one H1 per marketing surface; never used inside the app.
- **Display** (Figtree 600, 1.125rem, 1.3 line-height): Section headings and card titles. Appears at the top of each tab and in card headers. Small for a "display" role — product UI density over brand spectacle.
- **Headline** (Figtree 600, 1rem, 1.3 line-height): Page-level headings within tabs. The same weight as Display but at body size, distinguishing through placement and spacing rather than size inflation.
- **Title** (Figtree 500, 1rem, 1.4 line-height): Card titles, document titles, task titles. Medium weight for content that users scan.
- **Body** (Figtree 400, 1rem, 1.5 line-height): Primary content text, descriptions, helper text. Max line length 65–75ch on wider surfaces (the max-w-md column naturally constrains this).
- **Label** (Figtree 500, 0.75rem, 1.2 line-height): Badges, status labels, nav tab labels, form labels. Uppercase is not used — Ordilo speaks plainly.
- **Timestamp** (Figtree 400, 0.875rem, 1.4 line-height): Relative timestamps ("vor 2 Stunden"), due dates, secondary metadata. Slightly smaller than body, in mist-dark color.

### Named Rules

**The No-Display-Font Rule.** Figtree is the only typeface. No serif display, no geometric pairing, no monospace accents. Hierarchy comes from weight (400 → 500 → 600), size (0.75rem → 1.125rem), and color (graphite → mist-dark), never from a different family.

**The No-UpperCase Rule.** Labels and badges use sentence case, never uppercase with letter-spacing. German nouns are already capitalized — adding all-caps reads as bureaucratic, which Ordilo is not.

## 4. Elevation

Shadows are ambient — barely-there warmth that suggests surfaces rest on the background rather than float above it. The graphite-tinted shadow color (`rgba(36, 36, 36, 0.06)`) carries the warm-neutral brand into elevation, avoiding the cold gray drop-shadows of generic UI kits.

The system is flat by default. Shadows appear on cards and interactive surfaces to separate them from the background, not to create a dramatic floating effect. On hover, the shadow deepens slightly — a 2px shift in offset and blur — to confirm interactivity without spectacle.

### Shadow Vocabulary

- **Card Rest** (`box-shadow: 0 2px 8px rgba(36, 36, 36, 0.06)`): Default elevation for all card surfaces. Barely visible — the border does most of the separation work.
- **Card Hover** (`box-shadow: 0 4px 16px rgba(36, 36, 36, 0.08)`): Hover state for interactive cards. A gentle deepening, not a lift.

### Named Rules

**The Ambient Shadow Rule.** Shadows never exceed 16px blur. If a shadow is visible enough to notice, it is too strong. The border (mist-light, 1px) is the primary separator; the shadow is ambient warmth.

**The No-Shadow-Stacking Rule.** Nested cards do not get nested shadows. If a card contains another card, the inner card loses its shadow and relies on background contrast (sand-light vs. sand) for separation.

## 5. Components

### Brand Character System

Ordilo has one elephant in two levels of expression:

- **Ordilo Mark:** A filled elephant profile inside a hexagon. The hexagon represents the family's safe home; the large ear, single profile eye, warm tusk, and hooked trunk must remain legible at 20–32px. Use it for wordmarks, navigation, favicon, app icons, and compact AI avatars.
- **Ordilo Character:** The same elephant outside the hexagon, with a filled body, oversized ear, visible feet, expressive eye, and moving trunk. Use it in onboarding, empty states, processing, help, and celebrations where emotional presence matters.
- **Recognition floor:** Never reduce the elephant to a symmetrical face or abstract line flourish. At every size, the ear, profile eye, and trunk must be identifiable without the word "Ordilo."
- **Personality:** Ordilo notices the family. The eyes may look around, blink, close happily, or follow the current task; the trunk may greet or point. Motion is brief and contextual, never constant attention-seeking.
- **Color:** Harbor Blue defines the silhouette, Sage softens the ear/body, Warm White keeps the face open, and Apricot is reserved for the tiny tusk or a brief happy accent.
- **Accessibility:** The mark stays static in persistent navigation and only animates when a contextual brand moment opts in. All autonomous character motion stops under `prefers-reduced-motion`. The mark is decorative when adjacent to the visible Ordilo name.

### Buttons

Tactile and confident. Harbor Blue primaries, ghost secondaries, outlined tertiaries — one shape, three weights.

- **Shape:** 12px radius (rounded-ordilo-sm) for default/sm sizes; 20px radius (rounded-ordilo-md) for large
- **Primary:** Harbor Blue background (#305460), warm-white text, 36px height, 16px horizontal padding. Hover darkens to Harbor Blue Dark (#285064).
- **Large:** Same as primary but 48px height, 24px horizontal padding, 20px radius. Used for empty-state CTAs and onboarding actions.
- **Ghost:** Transparent background, mist-dark text, 12px radius, 6px/10px padding. Hover gains sand-warm background and graphite text.
- **Outline:** Warm-white background, 1px mist-light border, graphite text. Hover gains sand-warm background.
- **Focus:** 3px ring at 50% opacity of Harbor Blue (the ring color). All variants share this focus treatment.
- **Disabled:** 50% opacity, pointer-events none.

### Cards

The primary surface of the app. Document cards, task cards, person cards — all share the same vocabulary.

- **Corner Style:** 12px radius (rounded-ordilo-sm) — crisp, not puffy
- **Background:** Sand (#F7F5F1)
- **Shadow Strategy:** Card Rest at default, Card Hover on interactive cards
- **Border:** 1px solid Mist Light (#D3CEC5)
- **Internal Padding:** 12px (space-sm) — compact for list-density
- **Layout:** Horizontal flex with gap-2.5 (10px) — icon/checkbox on the left, content in the center, status/badge on the right

### Inputs

- **Style:** 1px Mist Light border, transparent background, 10px radius (base), 36px height
- **Focus:** Border shifts to Harbor Blue, 3px ring at 50% opacity
- **Placeholder:** Muted foreground (mist-dark, #606060) — meets WCAG AA contrast
- **Error:** Border shifts to Destructive, ring at 20% opacity

### Drawers

Every overlay in the app is a drawer, and there is one component for them: `OrdiloDrawer`. It is built on shadcn's vaul-based Drawer, so dragging, scroll-locking and keyboard repositioning are the library's job rather than ours. A drawer is chosen by what it is for, never by assembling classes at the call site.

**Drawers are reading surfaces.** Text inside a drawer — a login, a note, a reference number — must stay selectable and copyable. On touch, the drag-from-anywhere gesture stays and vaul already declines to drag while text is highlighted. On fine-pointer devices (mouse, trackpad) the content-drag is retired (`handleOnly`, and the globals.css override lifts vaul's desktop `user-select: none`): a drag that might be a selection must stay a selection, and the X, the overlay, and Escape close the drawer.

- **Picker** — one decision, committed on tap ("Wer macht das?", "Wann ist das dran?"). Bottom-anchored, centred, max 28rem wide. **No close button:** choosing is the way out, and an X beside a list of answers suggests the choice needs confirming.
- **Form** — something to fill in and submit. Bottom-anchored and centred so it stays thumb-reachable on a phone and does not sprawl on a desktop. Max height 85dvh.
- **Detail** — a record to read and edit. The only variant that moves: bottom on a phone, right-hand panel from `lg` up. A full-height side panel on a phone is the worst of both, and a bottom sheet wastes a wide screen.

Creating something is a Form, not a Detail, however much of the record it collects: "Neue Aufgabe", "Dokument anlegen" and "Neuer Termin" are all fill-and-submit. Detail is for a record that already exists.

**The Fixed Anchor Rule.** A Detail drawer picks its anchor when it opens and keeps it until it closes. Switching sides mid-session means remounting, which would discard whatever the drawer is holding — a half-corrected document, a half-typed form. Resizing past `lg` while a drawer is open therefore leaves it where it is; the next open honours the new width.

Shared anatomy, in this order: a header that names the thing, a body that scrolls, an optional footer that does not. The footer is pinned so the primary action never scrolls out of reach.

- **Corner Style:** 28px on the top edge of bottom-anchored drawers (rounded-ordilo-xl — the DESIGN.md ceiling, and the one place it is used). Side panels have no radius; they meet the viewport edge.
- **Background:** `--surface-box` (Warm White), one step lighter than the sand cards inside it
- **Header:** 1px bottom border and a `--sand`/70 tint on Detail only, where it is a titlebar over scrolling content. Picker and Form headers sit flush.
- **Safe area:** bottom-anchored drawers pad by `env(safe-area-inset-bottom)` so the last row clears the home indicator
- **Alignment:** headers are left-aligned at every width — a centred header reads as a dialog, not as the top of a document

**The Navigation Exception.** The mobile menu is the one drawer that is not a card surface: it comes from the left, floats inset with its own radius and shadow, and exists only below `lg`. It uses the primitive directly rather than an `OrdiloDrawer` variant.

### Authentication

Login and email-code confirmation use a boxed, two-part welcome surface. On desktop, the product story and mascot illustration sit beside the form; on mobile, they stack into one continuous card. This makes the first contact feel friendly and substantial without turning authentication into a marketing page.

- **Outer background:** Warm White with large, low-contrast organic fields in diluted Harbor Blue, sage, and apricot. These shapes stay behind the auth card and never compete with the form.
- **Auth card:** Warm White, 20px radius, a subtle white border, and Card Rest shadow. The card uses a two-column layout on desktop and a single stacked layout on mobile.
- **Story panel:** Sand-toned surface with wordmark, security badge, short product promise, three feature labels, and the Ordilo mascot composition.
- **Form panel:** Quiet Warm White surface, max-width 384px, standard controls, and Harbor Blue as the only action color.
- **Email-code state:** Uses the same outer shell. On mobile, the story illustration collapses so the code inputs remain immediately accessible.
- **Supporting colors:** Sage and apricot are soft background tints only. They never replace Harbor Blue for buttons, links, focus, or status actions.

### Shared Canvas and Boxed App Layout

The friendly boxed composition from authentication and the public landing page is the shared visual language for the whole product. Authenticated screens should feel like pages placed inside the same calm family journal, not like a separate dashboard product.

- **Canvas:** Every major screen rests on Warm Canvas (`--canvas-warm`) with two or three large, low-contrast organic fields using Sage, Harbor Blue, and Apricot washes. These shapes are atmospheric and never carry information.
- **Page frame:** Authenticated content sits inside a responsive Warm White frame (`--surface-box`) with a 20px desktop radius, a subtle white border, and Card Rest shadow. On mobile the frame may meet the viewport edges, but internal sections retain 12px radii.
- **Story surfaces:** Page greetings, titles, summaries, empty states, and grouped information may use Sand Story (`--surface-story`) or Sage Wash (`--wash-sage`). One screen should not use more than two wash colors for content.
- **Section grouping:** Related content belongs in one boxed section with internal dividers. Avoid repeated floating cards when a single grouped surface communicates the relationship more clearly.
- **Page headers:** A page header combines title, count or short context, and the primary action in one calm surface. Harbor Blue remains the only primary action color.
- **Organic fields:** Large circles and softly rotated 28px rectangles are allowed behind page frames or inside illustrative regions. They remain low contrast, non-interactive, and hidden from assistive technology.
- **Mobile behavior:** Preserve one-thumb access and keep primary content above decorative areas. Organic fields may be cropped or hidden; forms, lists, and actions always take priority.
- **Metadata contrast:** Secondary text uses Mist Dark or `text-muted-foreground` at full opacity. Opacity below 70% is reserved for decorative icons, never instructional copy, dates, counts, or labels.

### Badges

- **Style:** Full pill radius (9999px), 2px/10px padding, 0.75rem font-size, medium weight
- **Status Badges:** Color-coded by document status — confirmed (harbor blue tint), failed (destructive), processing (mist), uploaded (mist-dark)
- **Priority Badges:** High (warm apricot), medium (harbor blue), low (muted)
- **Document Type Badges:** Harbor Blue at 10% opacity background, 20% opacity border, harbor blue text

### Navigation

Bottom tab bar, fixed, centered at max-w-md. Five tabs: Home, Scan, Suche, Familie, Aufgaben.

- **Background:** Harbor Blue Darker (#193232) — the darkest brand surface
- **Inactive Tab:** White at 55% opacity, 11px label, 20px icon
- **Active Tab:** Warm Apricot (#E46018), 11px label, 20px icon at 2.4 stroke-width
- **Border Top:** White at 10% opacity
- **Touch Target:** Full tab width, ~44px height minimum
- **Hidden on:** /onboarding (full-screen conversational flow)

### Native App (iOS)

The Expo app follows the same palette, type family and component
vocabulary, with three deliberate differences that come from the phone:

- **Large title, no header card.** Every screen opens with one large,
  quiet title (Figtree 600, 28/34) with an optional eyebrow (date, count)
  and subtitle. The card header with washes and the mark was retired: the
  mark lives in the dock, and brand presence comes from the elephant in
  the briefing, in processing and in celebrations.
- **The dock.** A floating wave dock with three places (Start, Dokumente,
  Plan) and two one-tap actions: the Ordilo mark opens the conversation,
  Scannen opens the intake sheet (scan as the big primary stage, photos and
  files beside it). Neither action ever reads as selected. Familie
  is a stack screen behind the family faces in the Start header.
- **People on rows.** Tasks, appointments and documents carry the faces
  of the family members they concern (PersonAvatar / AvatarStack, 26–34pt).
  An empty dashed seat marks unowned work. Names never become form fields
  the family has to maintain.
- **Corrections are choices.** Where a value has a known set — a person,
  a date — correcting it is a pick, not typing: the family from the
  picker sheet, the system calendar for dates. A date is shown back in
  German long form ("3. September 2026") while the stored value stays
  ISO. A person is one control in two states inside the same input frame
  (border, radius, 44pt target): linked to a family member it shows
  their avatar, their name and a chevron and reopens the picker on tap;
  anyone else stays a plain name field with the family one tap away
  behind a trailing icon. A name Ordilo read but could not link is
  therefore editable at once — no detour through a menu to fix a
  spelling — and picking a member stores the link, not a fourth spelling
  of the name.

### Signature: The Library (Dokumente)

The native Dokumente tab is one list of everything the family keeps, sorted by what a thing is, never by how it got in. A password is a Zugang whether it was typed or scanned.

- **One list, kind chips.** Alle, Dokumente, Notizen, Zugänge, Kontakte sit in one horizontal tab row under the search. A chip that was only half visible scrolls fully into view when chosen. Every row still says what it is (kind icon and word in the meta line), so the mixed "Alle" list reads clearly.
- **One search, one settings button.** The search field looks everywhere, including contacts in "Alle". It waits for a short pause before asking the server, and shows a small spinner in place of the magnifier while it does. Filter and sort share a single trailing button in the field. A Harbor Blue count badge shows how many settings differ from the defaults. Applied settings stay visible below the chips as removable Harbor-tinted chips with a trailing X, never as a second toolbar.
- **What needs a hand comes first.** Above the rows, one grouped card holds "N Dokumente warten auf dich" (counted on the server, so it is true for the whole library) and "N neue Kontakte gefunden". Neither is apricot. Each is a normal row that leads to its answer.
- **Long libraries keep their bearings.** Rows are grouped by "Diese Woche" and month, or by first letter for the name sort (umlauts join their vowel). The group label is a small floating pill that sticks to the top while its rows pass beneath it, with no opaque band across the ambient fields. Tapping the pill opens "Zu welchem Monat?" (or "Zu welchem Buchstaben?"). It lists every group in the whole library with its count, and a jump loads through the target before landing on it.
- **No page numbers.** The next page loads before the end is reached. The header counts the real total. A failed page stops the automatic loading and offers "Nochmal versuchen". A long list ends with a quiet "Das war alles."
- **Returning keeps your place.** Coming back from a document keeps the loaded pages and the scroll position. After a while away, the rows refresh quietly in place with no skeleton flash.

Implementation references: `apps/mobile/app/(tabs)/ablage.tsx` and `apps/mobile/src/lib/library.ts`.

### Signature: Document Conversation

“Ordilo fragen” keeps the family-journal warmth in a quiet reading column: Figtree on Warm White, a compact Harbor Blue user bubble, and an open assistant answer. The answer, its supporting passage, and the next question establish the hierarchy.

- **Premium Live conversation:** “Live mit Ordilo sprechen” is a separate,
  paid mode, never a replacement for the free dictation microphone. While
  active, one calm status surface replaces the composer and always shows
  whether Ordilo is listening, checking, or answering, plus a 44pt stop
  action. While checking, the upper line keeps the family's question and a
  Harbor Blue helper line names the current step ("Ich suche: …",
  "Gefunden in: …"). Out loud, Ordilo acknowledges a question the way a
  person would: one to three words ("Moment.", "Mal sehen …", "Mach ich."),
  varied from turn to turn. It never repeats the question back, because the
  family just said it and can see it on screen, and it never announces where
  it is looking. Then it waits quietly. Only a wait that is clearly longer
  than usual gets a spoken note, in first person and only when it says
  something new ("Ich habe „Handyvertrag“ gefunden und lese kurz nach."). A
  note never contains a result and is never said twice in one turn. The
  answer starts with the answer, with no "Ich habe nachgeschaut" preamble.
  Live audio plays through the loudspeaker unless
  headphones or Bluetooth are connected. Spoken turns still appear in the
  normal conversation with sources and confirmation cards. Live never
  performs a write without the visible confirmation path.

- **Answer first:** A cited source's factual highlight, when supplied, leads the native answer in Harbor Blue, Figtree 600 at 34/41pt. Supporting prose uses the regular body style with 25pt line height; headings, emphasis, lists, and horizontally scrollable tables retain Figtree. Do not invent a prominent fact when no cited highlight exists.
- **Evidence as paper:** Show the best source first and reveal additional sources on demand. A cited document quotation sits in a Sand panel with a 12px radius, document title, and page reference when available. Warm Apricot Light marks only the matching factual phrase within the quotation. This is a local evidence annotation, an exception to the general apricot scarcity guidance; it does not become another action color.
- **Reading surface:** Tapping the quotation opens “Die Fundstelle” in a native reading sheet, retaining the title, page reference, and highlighted original passage. “Original öffnen” is the Harbor Blue action; hide it for sources explicitly marked as having no original file, such as notes. “Zur Dokumentübersicht” remains secondary. Native image originals appear inside the sheet; other originals open through the system, with a page fragment when available. The web counterpart uses a scrollable dialog and exposes an original-file link after loading it. Loading and failure states use plain German copy.
- **Status and composer:** The native waiting state occupies the answer column it is about to fill: one Ordilo mark with one human-readable status, the steps already finished listed beneath it in Mist with a small Harbor Blue check (the running step stays in the status line and is never repeated below), and the standard pulsing Sand placeholder in the shape of the coming answer. The pulse is the only animation — never a second animated device such as bouncing dots. The composer has a Warm White surface, a fine Mist Light border, and a 20px radius. Send changes to stop while a response runs. The native keyboard frame measures the sheet's origin and adjusts the footer for keyboard visibility and safe-area space so the composer remains reachable.
- **The answer sounds like a person:** A correct fact delivered as a field read-out ("Der Vertrag endet am 30. September 2027. Quelle: Vertrag.") is not a finished answer. For a single fact, one complete sentence with a supporting citation is enough. For more context, Ordilo writes two to four connected sentences: the fact in the first one, the document named inside the sentence rather than as a "Quelle:" label, and one closing beat that follows from the evidence — reassurance when there is time, a gentle nudge when it is close. That beat never carries a new fact, a calculated number, or a guess; the warmth is in the wording only. The verified document sentences are carried into the answer word for word, and the prose is built around them. Enforced by the `chat-quality-v1` rubric (a complete sentence and a ban on the "Quelle:" tag), not by hope.
- **Empty state, one lead:** The first screen invites a question and then, quietly, offers the way back into an old one. The example prompts are Harbor Blue tinted pills with a leading spark and no chevron, in one horizontal row directly above the composer: in thumb reach, next to where a question is typed. They ask, they do not navigate, and they name the family's real document or task („Was ist wichtig an „Mietvertrag“?“), never a generic "das letzte Dokument". „Zuletzt gefragt“ is a normal list section: one row per question (repeats collapse into the newest), the first sentence of Ordilo's answer as a two-line preview, and the date as a small caption. The compact hero drops its sand sky so the elephant stands on the page instead of in a cropped box.
- **Large text:** Keep answer and quotation text responsive to the system text size. Above a font scale of 1.3, shorten the composer placeholder to “Frage …” and reduce the reading-sheet headings to an 18/24pt base that still scales. The compact navigation title has a maximum font-size multiplier of 1.4; this limit does not apply to the reading body.
- **Preserve the answer:** If saving the conversation fails, keep the answer and its copy action visible. Show a plain German warning that it is not yet saved and should be copied before closing.
- **Review scope (2026-09-05):** The independent final visual review cleared saved answers and source sheets on the iPhone SE simulator at standard and accessibility-large text sizes for this limited surface scope. The keyboard-open capture predates the final navigation-title and composer-placeholder refinements. Physical-device behavior, Android, and web visual rendering are not certified by that review.

Implementation references: `apps/mobile/src/components/chat.tsx`, `chat-evidence.tsx`, `chat-keyboard-frame.tsx`, `chat-markdown.tsx`, and `apps/mobile/app/suche.tsx`; web evidence lives in `src/components/ordilo/chat-evidence.tsx` and `src/app/(app)/suche/message-bubble.tsx`.

### Desktop Sidebar

Persistent left rail on lg+ viewports, replacing the bottom tab bar. Collapsible (76px icon rail ⇄ 256px full width), with a Sammlungen (collections) list and a profile footer.

- **Background:** A barely-perceptible ambient wash — Sand blending into Sand Light over the first ~260px, plus a soft Harbor Blue radial glow (≤7% opacity) behind the wordmark. This extends the Ambient Shadow Rule's philosophy to the surface itself: present enough to add depth, restrained enough to never read as a "gradient effect."
- **Active Indicator:** A small Warm Apricot dot (never the tab background or label color) marks the current nav item or collection, per the Apricot Scarcity Rule — only one dot is visible at a time, since exactly one route is ever active.
- **Sammlungen Rows:** Each collection row is tinted at low opacity in its own collection color (a diluted version of its icon-chip color), so the list reads like a row of colored folder tabs. The active row adds a 1px inset ring in the same color — a full border, never a stripe.
- **Scenery Illustration:** A small line-art landscape (hills, house, trees, sun) sits above the profile footer. Its sky and sun/moon colors shift gently with time of day (morning/day/evening/night) — a quiet, ambient personality touch, not a state-conveying animation. Hidden when collapsed and from assistive tech.
- **Greeting:** A time-appropriate German greeting ("Guten Morgen", "Guten Tag", "Guten Abend", "Gute Nacht") plus the signed-in family's display name, in place of a purely decorative header — personal, not corporate branding.
- **Collapsed state:** Hides all text labels, the scenery illustration, and the greeting, keeping only icons and dots.

### Empty States

Warm, inviting, educational. Not "nothing here."

- **Illustration:** 80px sand-light circle with a 36px mist-colored icon (1.5 stroke)
- **Heading:** Figtree 600, 1.125rem, graphite
- **Description:** Figtree 400, 0.875rem, mist-dark, max-w-xs, centered
- **CTA:** Large primary button, 48px height, 20px radius

### Signature: Document Card

The most-seen component in the app. Horizontal layout: file-type icon (40px sand-light square, 12px radius, mist-dark icon) → title + timestamp → status badge + retry. The card is interactive when onClick is provided (role="button", cursor-pointer, hover shadow). Failed documents show friendly German copy (not raw error messages) and a retry button in harbor blue.

### Signature: Task Card

Horizontal layout, left to right: circular checkbox (24px mark inside a 44px target, harbor blue when checked) → title + note + meta line → assignee face → row menu. Done tasks get strikethrough and muted foreground.

**A task carries four things, and all four are on the row:** what (title, up to two lines), the detail that makes it doable (note, one clamped line), who (the assignee face), and when (the due label). A field that is editable but invisible in the list may as well not exist — the only way to discover it is to open every task in turn. Finished tasks drop the note again: the Erledigt list is scanned, not read.

**Due labels** are short and human — "Heute", "Morgen", "Do", "10. Aug." — with the full German date (DD.MM.YYYY) in the `title` attribute. An overdue task shows *how late* it is instead ("seit gestern", "seit 3 Tagen") in apricot: lateness belongs on the row that is late, never in a section heading that grows into a wall of everything the family missed.

**The assignee face** is the answer to "wer macht was" and sits on every row. Where reassigning is allowed it is a 44px button opening the member sheet; a task nobody has taken on shows a dashed circle with a plus, because an unowned task is the one thing a family plan must not hide.

**Gestures — two, both reversible, both named.** Swipe right completes the task (harbor blue panel, "Erledigt"); swipe left opens the "Wann?" sheet (apricot panel, "Verschieben"). The panel labels appear well before the commit threshold, so the gesture teaches itself on the first hesitant swipe. Named rules:

- **The Reversible Gesture Rule.** A gesture may only do something the user can take back with one tap. Verwerfen — the one destructive action — has no gesture; it lives in the row menu behind a confirmation.
- **The Visible Counterpart Rule.** Every gesture also has a tappable path in the row menu. Gestures are an accelerator, never the only way.
- **The Honest Panel Rule.** A row only moves when the gesture can actually deliver. A panel sliding in under the finger is a promise: no "Erledigt" panel on an already-finished task, no left swipe where no sheet is wired up.
- **The Axis Lock Rule.** The first few pixels decide whether a gesture is a swipe or a page scroll, and that decision is never revisited. Lists are scrolled far more often than rows are swiped.
- **No drag-and-drop on touch.** Rows are not dragged between sections. On a phone the drop target is usually off-screen, so dragging demands aiming, scrolling and holding at once — and it hijacks the natural "hold your finger still" gesture. Rescheduling is explicit instead: presets that each say which day they mean.

## 6. Do's and Don'ts

### Do:
- **Do** use Harbor Blue (#305460) as the single primary action color across every screen.
- **Do** use Warm Apricot (#E46018) only for the active nav tab and high-priority indicators — never more than one apricot element per view.
- **Do** use Sand (#F7F5F1) as the card surface and Warm White (#FDFCFA) as the app background. The four-step warm paper ramp (warm-white, sand, sand-light, sand-warm) is the surface vocabulary.
- **Do** use 12px radius (rounded-ordilo-sm) on primary cards and list items. 20px (rounded-ordilo-md) is reserved for large feature cards and empty-state CTAs.
- **Do** keep shadows ambient: `0 2px 8px rgba(36, 36, 36, 0.06)` at rest, `0 4px 16px rgba(36, 36, 36, 0.08)` on hover. Never exceed 16px blur.
- **Do** use Figtree throughout, with hierarchy from weight (400/500/600) and size (0.75rem–1.125rem), never from a different typeface.
- **Do** write German UI copy at Hauptschul-niveau — plain, warm, non-bureaucratic.
- **Do** provide empty states that teach the interface (sand-light circle + icon + heading + description + CTA).
- **Do** respect `prefers-reduced-motion` — the page-fade-in and any animations need instant alternatives.
- **Do** explore sage greens and warm tans (from design references) as the system grows — they complement Harbor Blue and Apricot naturally.
- **Do** use extremely subtle, single-hue ambient gradients (within the Sand → Sand Light ramp, or a ≤10% Harbor Blue wash) for depth on large, mostly-empty surfaces — the sidebar and the app background both carry a barely-visible Harbor Blue corner glow for this reason. Never a vibrant, multi-hue, or novelty gradient.

### Don't:
- **Don't** use pure white (#FFFFFF) or a cool blue-gray for surfaces. Warm White and Sand are the backgrounds, and both lean genuinely warm; pure white feels clinical, cool-toned neutrals feel corporate.
- **Don't** use border-left or border-right greater than 1px as a colored accent stripe. Full borders or background tints only.
- **Don't** pair a 1px border with a wide drop shadow (blur ≥ 16px) on the same element. The border separates; the shadow warms. Pick the border as primary, keep the shadow ambient.
- **Don't** use gradient text (`background-clip: text` with a gradient). Single solid colors only — emphasis comes from weight or size.
- **Don't** use radii larger than 28px on cards, sections, or inputs. 12px is the primary card radius (crisp, list-density); 28px is the ceiling for large feature cards.
- **Don't** use uppercase letter-spacing on labels or badges. Sentence case, always — German nouns are already capitalized.
- **Don't** use Mist (#9C978C) for body text or any text that needs to meet WCAG AA contrast. Use Mist Dark (#625D54) for muted foreground.
- **Don't** use display fonts, serif pairings, or monospace accents in the UI. Figtree is the only typeface.
- **Don't** use decorative motion that doesn't convey state. The page-fade-in (0.25s ease-out) is the only page-level animation; everything else is state transitions (150–250ms).
- **Don't** use corporate/enterprise document management aesthetics — grid-heavy layouts, permission dialogues, cold blue-gray surfaces. Ordilo is personal and warm.
- **Don't** use cluttered scanner-app patterns — upsell banners, watermarked free tiers, feature-dense toolbars. Ordilo does one thing beautifully.
- **Don't** use dark-mode chat interfaces, terminal typography, or novelty gradient accents. Ordilo is a family app, not a developer tool.
