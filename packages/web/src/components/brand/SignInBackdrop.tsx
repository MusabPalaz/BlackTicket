import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from '@/lib/use-media-query';
import { IndicatorField } from './IndicatorField';
import {
  ASSEMBLED_AT,
  digitAt,
  digitLeaving,
  fitEmblem,
  layoutDigits,
  layoutIndicators,
  randomFrom,
  restsFor,
  type Box,
  type SceneLayout,
} from './sign-in-scene';

/** Beyond this many pixels a large screen gets a softer canvas, not a slower one. */
const MAX_PIXELS = 7_000_000;

/** Sizes the canvas to `area` of the page; drawing stays in page coordinates. */
function cover(canvas: HTMLCanvasElement, area: Box) {
  const scale = Math.min(
    window.devicePixelRatio || 1,
    2,
    Math.sqrt(MAX_PIXELS / Math.max(1, area.width * area.height)),
  );
  canvas.width = Math.ceil(area.width * scale);
  canvas.height = Math.ceil(area.height * scale);
  Object.assign(canvas.style, {
    left: `${area.x}px`,
    top: `${area.y}px`,
    width: `${canvas.width / scale}px`,
    height: `${canvas.height / scale}px`,
  });
  canvas.getContext('2d')?.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
}

/** Both digits drawn once: stamping a picture is far cheaper than setting text. */
function stamps(width: number, height: number, colour: string, family: string) {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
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

/** Measures where the page put the emblem and the form, and lays the scene out around them. */
function useSceneLayout(
  root: RefObject<HTMLElement | null>,
  slot: RefObject<HTMLElement | null>,
  form: RefObject<HTMLElement | null>,
): SceneLayout | null {
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [layout, setLayout] = useState<SceneLayout | null>(null);

  useEffect(() => {
    const [rootElement, slotElement, formElement] = [root.current, slot.current, form.current];
    if (!rootElement || !slotElement || !formElement) return;

    // An error message or a second step makes the form taller, so it is watched as
    // well as the window. The same seed puts everything back where it was.
    const observer = new ResizeObserver(() => {
      const page = rootElement.getBoundingClientRect();
      const within = (element: HTMLElement): Box => {
        const box = element.getBoundingClientRect();
        return {
          x: box.x - page.x,
          y: box.y - page.y,
          width: box.width,
          height: box.height,
        };
      };
      const { width, height } = page;
      const emblem = fitEmblem(within(slotElement));
      const clear = within(formElement);
      setLayout({
        width,
        height,
        emblem,
        form: clear,
        seed,
        indicators: layoutIndicators(width, height, emblem, clear, randomFrom(seed)),
      });
    });
    observer.observe(rootElement);
    observer.observe(formElement);
    return () => observer.disconnect();
  }, [root, slot, form, seed]);

  return layout;
}

/**
 * The emblem behind the sign-in form, put together from the digits it is made of,
 * with indicators drifting behind it.
 *
 * The indicators are ordinary elements moved by CSS (`IndicatorField`), so nothing
 * is redrawn for them. The emblem is a canvas, and the expensive part: it covers
 * the page only while digits are crossing it, then shrinks to the emblem, and is
 * redrawn only while light passes over. In between, no clock runs at all.
 *
 * `slot` is where the layout wants the emblem and `form` what must stay clear:
 * the page decides both in CSS, and this only measures them. With reduced motion
 * the finished picture is drawn once.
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
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useSceneLayout(root, slot, form);
  /** When the emblem began to assemble. It outlives a change of layout. */
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context || !layout) return;

    const { width, height, emblem, form: clear, seed } = layout;
    const style = getComputedStyle(element);
    const { digits, pitchX, pitchY } = layoutDigits(emblem, width, height, randomFrom(seed));
    const [zero, one] = stamps(pitchX, pitchY, style.color, style.fontFamily);
    const target = { x: clear.x + clear.width / 2, y: clear.y + clear.height / 2 };

    const page: Box = { x: 0, y: 0, width, height };
    const left = Math.max(0, Math.floor(emblem.x) - 4);
    const top = Math.max(0, Math.floor(emblem.y) - 4);
    const mark: Box = {
      x: left,
      y: top,
      width: Math.min(width, emblem.x + emblem.width + 4) - left,
      height: Math.min(height, emblem.y + emblem.height + 4) - top,
    };
    let covered: Box | null = null;

    startedAt.current ??= performance.now() - (settled ? ASSEMBLED_AT * 1_000 : 0);
    const started = startedAt.current;
    const leftAt = leaving ? (performance.now() - started) / 1_000 : null;

    function draw(time: number, sinceLeft: number | null) {
      const area = time < ASSEMBLED_AT || sinceLeft !== null ? page : mark;
      // Resizing empties it, but it is filled again before anything is shown.
      if (covered !== area) cover(element!, area);
      covered = area;
      context!.clearRect(area.x, area.y, area.width, area.height);
      for (const digit of digits) {
        let now = digitAt(digit, time, emblem);
        if (sinceLeft !== null) now = digitLeaving(digit, now, sinceLeft, target);
        const stamp = now.value === 0 ? zero : one;
        if (now.opacity <= 0.01 || !stamp) continue;
        context!.globalAlpha = Math.min(1, now.opacity);
        context!.drawImage(stamp, now.x, now.y, pitchX, pitchY);
      }
      context!.globalAlpha = 1;
    }

    if (reducedMotion) {
      draw(ASSEMBLED_AT, null);
      return;
    }

    let frame = 0;
    let timer = 0;
    function tick() {
      const time = (performance.now() - started) / 1_000;
      // The light stands still underneath while the digits are carried off.
      if (leftAt !== null) draw(leftAt, time - leftAt);
      else draw(time, null);

      const rest = leftAt === null ? restsFor(time) : 0;
      if (rest > 0) timer = window.setTimeout(tick, rest * 1_000);
      else frame = requestAnimationFrame(tick);
    }
    tick();

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [layout, settled, leaving, reducedMotion]);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[var(--color-surface)] font-mono text-[var(--color-content)] transition-colors duration-300"
    >
      {layout && <IndicatorField layout={layout} still={reducedMotion} leaving={leaving} />}
      <canvas ref={canvas} className="absolute" />
    </div>
  );
}
