# Interface design structure

This document explains how the interface is built: which decision is made where,
and what to touch — and what not to — when adding a new screen.

The goal in one sentence: **if there is a saturated colour on screen, it means
something.** An analyst looks at this screen for a whole shift; apart from
severity, TLP and "you can click here", nothing tries to draw attention.

---

## 1. Layers

Decisions live in four layers. Moving one layer's job up into the next means
repeating the same decision in dozens of files.

| Layer | Where | Provides |
|---|---|---|
| Design tokens | `src/styles/index.css` → `@theme` | Colour, shadow, radius, duration. No raw `#hex` or `px` shadows. |
| Primitive components | `src/components/ui.tsx` | `Button`, `Input`, `Field`, `Card`, `Alert`, `Badge`, `EmptyState`, `Skeleton`… |
| Brand | `src/components/brand/` | `BrandMark` (lock-up), `SignInBackdrop` (the emblem before sign-in), `assets.ts` (file paths). |
| Layout | `src/app/layout/` | `AppShell` (the signed-in application), `AuthLayout` (screens before sign-in). |

Screens live under `src/features/<area>/` and only combine these four.

## 2. Tokens

All of them live in `@theme` and are used from Tailwind classes through `var(--…)`:

```tsx
className="border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)]"
```

**Surfaces**, back to front: `--color-surface` → `-raised` → `-overlay` → `-hover`.
The page background is `surface`, a panel is `surface-raised`, a panel inside a
panel is `surface-overlay`. If a fourth level seems necessary, the layout is wrong.

**Content**: `--color-content` → `-muted` → `-faint`. Respectively: text to be
read, labels and descriptions, secondary hints.

**Borders**: `--color-border-subtle` by default, `-strong` only for hover and focus
transitions.

**Accent**: `--color-accent` is the one saturated colour, and it means "this is
clickable / this is the primary action". It is never used for decoration.

**Colours that carry meaning** — `--color-severity-*` and `--color-tlp-*`. They
follow the published conventions. If something is red here, it is because it is
critical, not because red looks good. These variables are used for nothing else.

**Elevation**: three steps — `--shadow-card`, `--shadow-raised`, `--shadow-overlay`.
More would mean nothing looks raised.

**Radius**: two steps — `--radius-control` (buttons, fields), `--radius-panel`
(cards, dialogs).

**Duration**: `--duration-hover` (150ms) and `--duration-enter` (180ms). One easing:
`--ease-out-soft`.

## 3. Accessibility and motion

- The focus ring is defined globally through `:focus-visible`; where a component
  writes `outline-none`, a visible focus state goes in its place.
- The whole product can be used from the keyboard. Shortcuts are gathered in one
  place in `AppShell` and do not fire while a field has focus.
- `prefers-reduced-motion` is honoured in two places: the stylesheet neutralises
  CSS animations, and `useReducedMotion` has the sign-in backdrop draw its
  finished picture once and start no clock — a canvas is not a CSS animation.

## 4. Screens before sign-in

`AuthLayout` carries sign-in (`LoginPage`), the landing after single sign-on
(`SsoCallbackPage`) and the mandatory password change (`ChangePasswordPage`):

```
┌──────────────────────────────────────────┐
│  · run.ps1       · j.doe        · FS-02  │
│  Black Ticket   ╲╲___                 ___│
│  Sign In          ╲╲╲___     ★     ___╱╱╱│
│  [form]              ╲╲___╱─────╲___╱╱   │
│  Authorised…             ╱  ╱ ╲  ╲       │
│   evil[.]com ─── Phishing ─── 203.0.113.24│
└──────────────────────────────────────────┘
```

There is no panel: the form stands directly on the surface, and the emblem is large
enough to run off the right edge. Below `lg` it moves above the form, whole.

`AuthLayout` decides in CSS where both go. `SignInBackdrop` measures them and draws
around them — nothing that moves is ever behind a field.

- **The emblem is put together from its own digits.** They drift in from all over the
  screen in 2.4 seconds and settle at about a third of full strength. Every ten
  seconds light passes over it, and the digits it passes flip.
- **Behind it, attacks an analyst knows take turns** (`attack-examples.ts`): evidence
  is linked into one named case, which is what the product does, and every third time
  something encoded is read out instead. The order and the evidence are shuffled on every
  visit, and nothing repeats until all of its kind were shown. They are drawn in the text colour: the accent
  means "clickable" and is not used here.
- **The examples are only text.** Addresses are written `hxxps://evil[.]com`, the IP
  addresses are from the ranges reserved for documentation, and there is no real
  payload: the page has to get past mail gateways, proxies and endpoint protection.
- **They go where there is room.** `findRoom` keeps them off the form and the emblem;
  on a phone, where there is none, only the faint words remain.
- **It ignores the pointer.** Nothing on this screen reacts to anything but the form.
- **On signing in** the digits stream towards the form and the form fades, for
  `LEAVE_SECONDS` (0.55). That is the only time anyone waits for it: the fields can be
  used from the first frame.
- **`settled`** starts from the finished emblem. The password change and the single
  sign-on landing use it, so the introduction is seen once and not on every step.

The two move in different ways because they cost different amounts. The indicators
(`IndicatorField`) are elements that only ever slide and fade, so the browser moves
finished layers and paints nothing. The emblem, some 2,700 digits, is a canvas that is
redrawn only while it changes, and only over its own area once it stands. Positions are functions of the clock (`sign-in-scene.ts`), so a slow remote
desktop drops frames but shows the same picture at the same time.

Regenerating the digits: [`design/brand/README.md`](../../design/brand/README.md).

## 5. The background after sign-in

The content column of the signed-in application is not flat black: the
`.app-backdrop` class draws the full lock-up (mark + wordmark) into `AppShell`'s
content column as a watermark.

- The watermark belongs to the column, not the whole shell — so it is centred in
  the area the reader looks at, and the sidebar does not push it off axis.
- The image has a black background and no alpha. It is drawn with `background-blend-mode: screen`: black corresponds to
  "nothing", and the mark sits directly on the surface.
- Everything above it is opaque — the top bar, every card. The watermark only
  shows in the gaps.

How far it recedes is a single variable: `--watermark-veil`. It is the share of the
veil made of the surface colour; a higher value means a fainter logo. The default
is `82%`, so the mark is at about 18% strength — on a screen where tables are read
for a whole shift, it should be felt, not read.

## 6. Adding a new screen

1. Put it under `src/features/<area>/`, and add the route to the table in
   `src/app/App.tsx` and, if needed, to `NAV_ITEMS` in `AppShell`. Every route that
   needs a permission uses the `permission` field of `RequireAuth`.
2. `PageHeader` for the heading, `Card` for the body. Do not build your own
   heading layout.
3. Field groups are wrapped in `Field` — label, hint and error text in one place.
4. Loading state `Skeleton` / `TableSkeleton`, empty state `EmptyState`. Neither is
   skipped: a layout that jumps until the data arrives and an empty table with no
   explanation are two forms of the same bug.
5. Errors `Alert`, transient notifications `Toast`.
6. The product name is never written out; it comes from `BRANDING`. The logo is
   never drawn; use `BrandMark`.

## 7. Checks

```bash
npm run typecheck -w @black-ticket/web
npx eslint packages/web/src
npx prettier --check "packages/web/src/**/*.{ts,tsx,css}"
```
