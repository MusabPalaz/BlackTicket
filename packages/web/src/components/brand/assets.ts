/**
 * Brand asset paths.
 *
 * Everything here is served from `public/brand/` rather than imported, so the
 * files are cached on their own instead of being inlined into the JS bundle.
 *
 * These files are generated: edit `design/brand/build-assets.sh`, not the
 * output. The masters live in `design/brand/` and never ship.
 * The emblem on the sign-in screen is not a file at all: see `emblem-grid.ts`.
 */
export const BRAND_ASSETS = {
  /** The mark on its own, background keyed out. */
  mark: '/brand/logo-mark.png',
} as const;
