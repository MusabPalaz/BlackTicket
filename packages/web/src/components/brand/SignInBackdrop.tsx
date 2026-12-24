import { useEffect, useRef, type RefObject } from 'react';
import { useReducedMotion } from '@/lib/use-media-query';
import {
  ASSEMBLED_AT,
  LEAVE_SECONDS,
  LINK_SECONDS,
  digitAt,
  digitLeaving,
  emblemAtRest,
  fitEmblem,
  layoutDigits,
  layoutIndicators,
  pickGroup,
  randomFrom,
  type Box,
  type Group,
  type Indicator,
} from './sign-in-scene';

/** Beyond this many pixels a large screen gets a softer canvas, not a slower one. */
const MAX_PIXELS = 7_000_000;
/** The indicators drift too slowly to be worth every frame. */
const SLOW_FRAME = 1 / 24;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function prepare(canvas: HTMLCanvasElement, width: number, height: number) {
  const scale = Math.min(
    window.devicePixelRatio || 1,
    2,
    Math.sqrt(MAX_PIXELS / Math.max(1, width * height)),
  );
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context?.setTransform(scale, 0, 0, scale, 0, 0);
  return { context, scale };
}

/** Both digits drawn once: stamping a picture is far cheaper than setting text. */
function stamps(width: number, height: number, scale: number, colour: string, family: string) {
  return ['0', '1'].map((digit) => {
    const stamp = document.createElement('canvas');
    stamp.width = Math.max(1, Math.ceil(width * scale));
    stamp.height = Math.max(1, Math.ceil(height * scale));
    const context = stamp.getContext('2d');
    if (context) {
      context.scale(scale, scale);
      context.font = `700 ${height * 0.98}px ${family}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = colour;
      context.fillText(digit, width / 2, height / 2, width);
    }
    return stamp;
  });
}

function drawIndicators(
  context: CanvasRenderingContext2D,
  indicators: Indicator[],
  group: Group | null,
  time: number,
  sinceLinked: number,
  strength: number,
  colours: { content: string; surface: string },
) {
  const place = (indicator: Indicator) => ({
    x: indicator.x + Math.sin(time * 0.25 + indicator.phase) * 6,
    y: indicator.y + Math.cos(time * 0.21 + indicator.phase) * 6,
  });
  const hold = clamp((LINK_SECONDS - 0.4 - sinceLinked) / 1) * strength;

  context.strokeStyle = colours.content;
  context.lineWidth = 1;
  const hub = group && place(group.hub);
  if (group && hub) {
    group.members.forEach((member, index) => {
      const drawn = 1 - (1 - clamp((sinceLinked - 0.25 * index) / 0.7)) ** 3;
      if (drawn <= 0) return;
      const from = place(member);
      context.globalAlpha = 0.26 * hold;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(from.x + (hub.x - from.x) * drawn, from.y + (hub.y - from.y) * drawn);
      context.stroke();
    });
  }

  context.fillStyle = colours.content;
  for (const indicator of indicators) {
    const index = group?.members.indexOf(indicator) ?? -1;
    const linked = index < 0 ? 0 : clamp((sinceLinked - 0.25 * index) / 0.4) * hold;
    if (group?.hub === indicator && sinceLinked > 1.6 && hold > 0) continue;
    const at = place(indicator);
    // The word sits on the side its line does not leave from.
    const before = index >= 0 && group !== null && group.hub.x > indicator.x;
    context.globalAlpha = (0.2 + 0.35 * linked) * strength;
    context.fillRect(at.x - 1.5, at.y - 1.5, 3, 3);
    context.globalAlpha = (0.14 + 0.3 * linked) * strength;
    context.textAlign = before && linked > 0 ? 'right' : 'left';
    context.fillText(indicator.label, at.x + (context.textAlign === 'right' ? -9 : 9), at.y);
  }

  const shown = clamp((sinceLinked - 1.6) / 0.4) * hold;
  if (hub && shown > 0) {
    context.beginPath();
    context.roundRect(hub.x - 42, hub.y - 14, 84, 28, 6);
    context.globalAlpha = shown;
    context.fillStyle = colours.surface;
    context.fill();
    context.globalAlpha = 0.32 * shown;
    context.stroke();
    context.globalAlpha = 0.5 * shown;
    context.fillStyle = colours.content;
    context.textAlign = 'center';
    context.fillText('one case', hub.x, hub.y);
  }
  context.globalAlpha = 1;
}

/**
 * The emblem behind the sign-in form, put together from the digits it is made of.
 *
 * Two canvases, because they move at different speeds. The indicators at the
 * back drift all the time but slowly; the emblem is the expensive one, and it
 * stands still except while it assembles, when light passes over it, and on the
 * way out. A sign-in screen left open on a wall costs next to nothing.
 *
 * `slot` is where the layout wants the emblem and `form` what must stay clear:
 * the page decides both in CSS, and this only measures them. With reduced motion
 * the finished picture is drawn once and no clock is started.
 */
export function SignInBackdrop({
  slot,
  form,
  settled = false,
  leaving = false,
}: {
  slot: RefObject<HTMLElement | null>;
  form: RefObject<HTMLElement | null>;
  /** Start from the finished emblem: this is not the first screen they see. */
  settled?: boolean;
  /** Signed in: the digits stream away. */
  leaving?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  /** Read by the running clock; a change must not rebuild the scene. */
  const leavingNow = useRef(leaving);

  useEffect(() => {
    leavingNow.current = leaving;
  }, [leaving]);

  useEffect(() => {
    const rootElement = root.current;
    const backCanvas = back.current;
    const frontCanvas = front.current;
    const slotElement = slot.current;
    const formElement = form.current;
    if (!rootElement || !backCanvas || !frontCanvas || !slotElement || !formElement) return;

    const seed = Math.floor(Math.random() * 1_000_000);
    const startedAt = performance.now() - (settled ? ASSEMBLED_AT * 1_000 : 0);

    function build() {
      const bounds = rootElement!.getBoundingClientRect();
      const { width, height } = bounds;
      const boxOf = (element: HTMLElement): Box => {
        const box = element.getBoundingClientRect();
        return {
          x: box.x - bounds.x,
          y: box.y - bounds.y,
          width: box.width,
          height: box.height,
        };
      };
      const style = getComputedStyle(rootElement!);
      const colours = {
        content: style.color,
        surface: style.backgroundColor,
      };
      const emblem = fitEmblem(boxOf(slotElement!));
      const clear = boxOf(formElement!);
      const random = randomFrom(seed);
      const digits = layoutDigits(emblem, width, height, random);
      const behind = prepare(backCanvas!, width, height);
      const ahead = prepare(frontCanvas!, width, height);
      if (behind.context) {
        behind.context.font = `12px ${style.fontFamily}`;
        behind.context.textBaseline = 'middle';
      }
      return {
        width,
        height,
        colours,
        emblem,
        clear,
        random,
        ...digits,
        behind: behind.context,
        ahead: ahead.context,
        stamps: stamps(
          digits.pitchX,
          digits.pitchY,
          ahead.scale,
          colours.content,
          style.fontFamily,
        ),
        indicators: layoutIndicators(width, height, emblem, clear, random),
      };
    }

    let scene = build();
    let group: Group | null = null;
    let linkedAt = 0;
    let leftAt: number | null = null;
    let emblemDrawn = false;
    let backDrawnAt = -1;
    let frame = 0;

    function drawEmblem(time: number, sinceLeft: number | null) {
      const { ahead, pitchX, pitchY, emblem, clear } = scene;
      if (!ahead) return;
      const target = { x: clear.x + clear.width / 2, y: clear.y + clear.height / 2 };
      ahead.clearRect(0, 0, scene.width, scene.height);
      for (const digit of scene.digits) {
        let now = digitAt(digit, time, emblem);
        if (sinceLeft !== null) now = digitLeaving(digit, now, sinceLeft, target);
        const stamp = scene.stamps[now.value];
        if (now.opacity <= 0.01 || !stamp) continue;
        ahead.globalAlpha = Math.min(1, now.opacity);
        ahead.drawImage(stamp, now.x, now.y, pitchX, pitchY);
      }
      ahead.globalAlpha = 1;
    }

    function drawBack(time: number, strength: number) {
      const { behind, indicators, colours } = scene;
      if (!behind) return;
      behind.clearRect(0, 0, scene.width, scene.height);
      drawIndicators(behind, indicators, group, time, time - linkedAt, strength, colours);
    }

    function still() {
      group = pickGroup(scene.indicators, scene.clear, scene.random);
      linkedAt = 0;
      drawEmblem(ASSEMBLED_AT, null);
      drawBack(3, 1);
    }

    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const time = (now - startedAt) / 1_000;

      if (leavingNow.current) {
        leftAt ??= time;
        const sinceLeft = time - leftAt;
        // Light and digits hold still underneath while they are carried off.
        drawEmblem(leftAt, sinceLeft);
        drawBack(time, 1 - clamp(sinceLeft / (LEAVE_SECONDS * 0.6)));
        return;
      }

      const atRest = emblemAtRest(time);
      if (!atRest || !emblemDrawn) {
        drawEmblem(time, null);
        // One more frame after the last movement, then it is left alone.
        emblemDrawn = atRest;
      }

      if (time - backDrawnAt < SLOW_FRAME) return;
      backDrawnAt = time;
      if (time > ASSEMBLED_AT && (!group || time - linkedAt > LINK_SECONDS)) {
        group = pickGroup(scene.indicators, scene.clear, scene.random);
        linkedAt = time;
      }
      drawBack(time, clamp(time / 1.5));
    }

    /* An error message or a second step changes the form's height, not only the
       window: both move what has to stay clear. */
    let measured = false;
    const observer = new ResizeObserver(() => {
      if (!measured) {
        measured = true;
        return;
      }
      if (leavingNow.current) return;
      scene = build();
      group = null;
      emblemDrawn = false;
      backDrawnAt = -1;
      if (reducedMotion) still();
    });
    observer.observe(rootElement);
    observer.observe(formElement);

    if (reducedMotion) still();
    else frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [slot, form, settled, reducedMotion]);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-[var(--color-surface)] font-mono text-[var(--color-content)] transition-colors duration-300"
    >
      <canvas ref={back} className="absolute inset-0 h-full w-full" />
      <canvas ref={front} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
