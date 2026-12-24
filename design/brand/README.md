# Brand assets

This folder is the **source**; `packages/web/public/brand/` is the **output**. None
of the files sent to the browser is edited by hand; all of them are produced from
the master renders here.

| File | What |
|---|---|
| `logo-animation.master.mp4` | The animated render the mark and the tab icon are cut from — 2496×2496, 60 fps, 20 MB. Never shipped. |
| `logo-full.master.png` | The full lock-up (mark + wordmark) — 2508×2508, 1.3 MB. Never shipped. |
| `build-assets.sh` | The ffmpeg script that produces the images from the masters. |
| `build-emblem.mjs` | Reads the emblem out of the lock-up as a grid of digits for the sign-in screen. |
| `banner/` | The page that draws the animated README banner from the sign-in screen's own code. |

## Rebuilding

```bash
bash design/brand/build-assets.sh   # the images; needs ffmpeg
node design/brand/build-emblem.mjs  # the sign-in emblem; needs only Node
```

The first script writes to `packages/web/public/brand/`:

| Output | For | Size |
|---|---|---|
| `logo-mark.png` | The bare mark with its background turned into alpha — sidebar and narrow-screen lock-up | ~190 KB |
| `favicon.png` | Tab icon | ~55 KB |
| `logo-watermark.webp` | The watermark behind the signed-in application | ~84 KB |

The second writes `packages/web/src/components/brand/emblem-grid.ts`, about 12 KB
and mostly dots. The lock-up is itself made of zeros and ones, so the emblem is
shipped as the strength of each digit instead of as a picture: it is sharp at any
size, takes the colour of the theme, and every digit can move on its own.

## Repository images

`.github/assets/banner.gif` (1250×612, about 3 MB) is the README header: the sign-in
screen's animation with the wordmark, as a loop of 17 seconds. After a change to the
sign-in animation or its examples, draw it again:

```bash
npx vite design/brand/banner --open   # then save the file it offers
```

It starts on the finished emblem, which is what shows where a GIF does not play. The
picture is drawn by the browser with its own fonts; the current one is from Safari on a Mac.

`.github/assets/banner.png` (1280×520, shown instead of the animation to readers who
asked their system for less motion) and
`.github/assets/social-preview.png` (1280×640, for GitHub's *Settings → Social
preview*) are cut from `logo-full.master.png`. The artwork is a dotted texture, so
shrinking it averages the dots with the black between them and it turns grey;
the brightness is lifted **after** downscaling, against the small image's own
95th percentile, with a slight midtone lift. Black stays black, so the images
read as a dark tile on both light and dark GitHub themes.

## If you change a master

`build-assets.sh` depends on two constants tied to the composition, which a new
render can shift (`build-emblem.mjs` has its own `CROP` for the same reason):

- `crop` — the box inside the square master where the mark sits.
- `still_at` — the second at which the still crops are taken. The first frame is
  mid-transition, so a moment from the middle is chosen.

## Brightness and transparency

The watermark is produced at its own brightness; how far it recedes is a CSS
decision (`--watermark-veil`), not something baked into the file. The setting is
described in [`packages/web/DESIGN.md`](../../packages/web/DESIGN.md).

No render has an alpha channel: the background is black, so brightness is used as
alpha (the `alpha` filter in `build-assets.sh`). For the same reason the
watermark is blended with `screen`, where black corresponds to "nothing".

## A note on repository size

The masters are ~21.6 MB of binary in total and take up permanent space in the git
history. If you want to keep the repository small, move them to Git LFS or to
shared storage and leave only a link here — but do not delete them, as they are
the only copy.
