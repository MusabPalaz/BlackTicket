#!/usr/bin/env bash
#
# Regenerates the brand images from the master render. The emblem on the sign-in
# screen is drawn from digits and has its own script, build-emblem.mjs.
#
# The masters are a 2496x2496 / 60 fps / 20 MB video export and a 2508x2508
# still lockup — fine as sources of truth, impossible to put on a page as they
# are. Everything the browser actually downloads is derived here so the
# transforms stay reproducible instead of living in someone's video editor.
#
# Requires ffmpeg. Run from anywhere:  bash design/brand/build-assets.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
master="$here/logo-animation.master.mp4"
full="$here/logo-full.master.png"
out="$root/packages/web/public/brand"

# Bounding box of the painted mark inside the square master, with a little
# breathing room.
crop="crop=2236:1140:130:600"

# A frame where the glitch pass has settled; the very first frame is mid-fade.
still_at="4.2"

# Black is the animation's background, not part of the mark, so luminance
# doubles as the alpha channel. The gain and lift clip the vignette away
# without eating the dimmer particles at the wing tips.
alpha="format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='clip(1.35*max(max(r(X,Y),g(X,Y)),b(X,Y))-14,0,255)'"

mkdir -p "$out"

echo "→ logo-mark.png"
ffmpeg -v error -y -ss "$still_at" -i "$master" -frames:v 1 \
  -vf "$crop,scale=512:-1:flags=lanczos,$alpha" \
  "$out/logo-mark.png"

echo "→ favicon.png"
ffmpeg -v error -y -ss "$still_at" -i "$master" -frames:v 1 \
  -vf "$crop,scale=256:-1:flags=lanczos,$alpha,pad=256:256:0:(oh-ih)/2:color=#00000000" \
  "$out/favicon.png"

echo "→ logo-watermark.webp"
# The full lockup — mark plus wordmark — used as the watermark behind the
# signed-in app. Kept at its own brightness: how far it recedes is a CSS
# decision ("--watermark-veil"), not something baked into the file.
ffmpeg -v error -y -i "$full"   -vf "scale=1280:1280:flags=lanczos" -quality 78   "$out/logo-watermark.webp"

echo
ls -l "$out"
