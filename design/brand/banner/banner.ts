/**
 * Draws the README banner: the sign-in screen's emblem, with the wordmark, as a GIF.
 *
 *   npx vite design/brand/banner --open
 *
 * The movement and the examples come from the sign-in screen's own code, so the two
 * cannot drift apart. Only what a GIF needs is decided here: a loop, and few colours.
 */
import {
  CASE_EXAMPLES,
  ENCODED_EXAMPLES,
  type AttackExample,
} from '../../../packages/web/src/components/brand/attack-examples';
import {
  ASSEMBLED_AT,
  LEAVE_SECONDS,
  decoding,
  digitAt,
  digitLeaving,
  indicatorBox,
  layoutDigits,
  layoutIndicators,
  overlaps,
  randomFrom,
  stageCase,
  stageEncoded,
  type Box,
  type Digit,
  type SceneLayout,
  type Stage,
} from '../../../packages/web/src/components/brand/sign-in-scene';
import { EMBLEM_ASPECT } from '../../../packages/web/src/components/brand/emblem-grid';
import { Gif } from './gif';

const WIDTH = 1000;
const HEIGHT = 490;
/** Image pixels to one of the above; the README shows it at about 830 wide. */
const SCALE = 1.25;
const FRAMES_PER_SECOND = 20;
const SHADES = 15;
const SEED = 42;

/** `--color-surface` and `--color-content` in packages/web/src/styles/index.css. */
const SURFACE = 'oklch(0.16 0.012 265)';
const CONTENT = 'oklch(0.94 0.008 265)';
const FONT = "ui-monospace, 'Cascadia Code', Consolas, Menlo, monospace";

/** On the sign-in screen the emblem is a backdrop; here it is what one looks at. */
const EMBLEM_STRENGTH = 2.4;
const TEXT_STRENGTH = 1.6;

/** Where the emblem and the wordmark sit in the master, in its pixels. */
const MASTER = {
  emblem: { x: 104, y: 640, width: 2300 },
  wordmark: { x: 368, y: 1876, width: 1812, height: 198 },
};

/* The loop starts on the finished emblem: that is what is seen where a GIF does not
 * play. The emblem is taken apart and put together again at the end. */
const CASE_FROM = 0.4;
const CASE_UNTIL = 7;
const DECODE_FROM = 7.6;
const DECODE_UNTIL = 13.8;
const LEAVE_AT = 13.9;
const LOOP = LEAVE_AT + LEAVE_SECONDS + ASSEMBLED_AT;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));

const emblem: Box = { x: 195, y: 16, width: 610, height: 610 / EMBLEM_ASPECT };
const toBanner = emblem.width / MASTER.emblem.width;
const wordmark: Box = {
  x: emblem.x + (MASTER.wordmark.x - MASTER.emblem.x) * toBanner,
  y: emblem.y + (MASTER.wordmark.y - MASTER.emblem.y) * toBanner,
  width: MASTER.wordmark.width * toBanner,
  height: MASTER.wordmark.height * toBanner,
};

const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
canvas.width = WIDTH * SCALE;
canvas.height = HEIGHT * SCALE;
const context = canvas.getContext('2d', { willReadFrequently: true })!;
context.scale(SCALE, SCALE);

/** The wordmark as digits like the emblem's, read from the master. */
async function wordmarkDigits(pitchX: number, pitchY: number, random: () => number) {
  const image = new Image();
  image.src = new URL('../logo-full.master.png', import.meta.url).href;
  await image.decode();
  const columns = Math.round(wordmark.width / pitchX);
  const rows = Math.round(wordmark.height / pitchY);
  const { x, y, width, height } = MASTER.wordmark;
  const master = new OffscreenCanvas(width, height).getContext('2d')!;
  master.drawImage(image, -x, -y);
  const { data } = master.getImageData(0, 0, width, height);

  const cells: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [x0, x1] = [column, column + 1].map((at) => Math.floor((at * width) / columns));
      const [y0, y1] = [row, row + 1].map((at) => Math.floor((at * height) / rows));
      let sum = 0;
      for (let v = y0!; v < y1!; v += 1) {
        for (let u = x0!; u < x1!; u += 1) sum += data[(v * width + u) * 4]!;
      }
      cells.push(sum / ((x1! - x0!) * (y1! - y0!)));
    }
  }
  const peak = [...cells].sort((a, b) => b - a)[Math.floor(cells.length * 0.05)]!;

  return cells.flatMap((value, index): Digit[] => {
    const strength = Math.min(1, value / peak);
    if (strength < 0.25) return [];
    const [column, row] = [index % columns, Math.floor(index / columns)];
    const angle = random() * Math.PI * 2;
    const distance = WIDTH * (0.2 + random() * 0.5);
    return [
      {
        x: wordmark.x + column * pitchX,
        y: wordmark.y + row * pitchY,
        fromX: WIDTH / 2 + Math.cos(angle) * distance,
        fromY: HEIGHT / 2 + Math.sin(angle) * distance,
        delay: 0.5 + 0.4 * random(),
        strength,
        seed: random(),
      },
    ];
  });
}

function write(text: string, x: number, y: number, opacity: number) {
  if (opacity <= 0) return;
  context.globalAlpha = Math.min(1, opacity * TEXT_STRENGTH);
  context.fillText(text, x, y);
}

function title({ name, technique }: AttackExample, x: number, y: number, opacity: number) {
  write(name, x, y, 0.6 * opacity);
  write(technique, x + context.measureText(`${name}  `).width, y, 0.35 * opacity);
}

/** The case and its evidence, `time` seconds after the first line is drawn. */
function drawCase(example: AttackExample, { centre, evidence }: Stage, time: number, fade: number) {
  evidence.forEach(({ text, from, box }, index) => {
    const since = time - index * 0.3;
    const drawn = ease(since / 1.1);
    context.globalAlpha = 0.35 * fade;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(from.x + (centre.x - from.x) * drawn, from.y + (centre.y - from.y) * drawn);
    context.stroke();
    // Held by the end facing the case, whatever the font's exact width.
    const x = from.x < centre.x ? from.x - 8 - context.measureText(text).width : box.x;
    write(text, x, from.y, 0.45 * ease(since / 0.9) * fade);
  });

  const shown = ease((time - 1.7) / 0.9) * fade;
  if (shown <= 0) return;
  const width = context.measureText(`${example.name}  ${example.technique}`).width;
  context.globalAlpha = shown;
  context.fillStyle = SURFACE;
  context.beginPath();
  context.roundRect(centre.x - width / 2 - 14, centre.y - 14, width + 28, 28, 6);
  context.fill();
  context.globalAlpha = 0.45 * shown;
  context.stroke();
  context.fillStyle = CONTENT;
  title(example, centre.x - width / 2, centre.y, shown);
}

/** Moved under the wordmark, whatever free place was found for it. */
function centred(stage: Stage, y: number): Stage {
  const by = { x: WIDTH / 2 - stage.centre.x, y: y - stage.centre.y };
  const move = <T extends { x: number; y: number }>(at: T): T => ({
    ...at,
    x: at.x + by.x,
    y: at.y + by.y,
  });
  return {
    centre: move(stage.centre),
    bounds: move(stage.bounds),
    evidence: stage.evidence.map(({ text, box, from }) => ({
      text,
      box: move(box),
      from: move(from),
    })),
  };
}

async function build() {
  const random = randomFrom(SEED);
  const { digits, pitchX, pitchY } = layoutDigits(emblem, WIDTH, HEIGHT, random);
  digits.push(...(await wordmarkDigits(pitchX, pitchY, random)));

  const shown = [0, 3, 2, 6].map((index) => CASE_EXAMPLES[0]!.evidence[index]!);
  const layout: SceneLayout = {
    width: WIDTH,
    height: HEIGHT,
    emblem,
    form: wordmark,
    seed: SEED,
    indicators: layoutIndicators(WIDTH, HEIGHT, emblem, wordmark, random).filter(
      ({ label }) => !shown.includes(label),
    ),
  };
  const phishing = CASE_EXAMPLES[0]!;
  const caseStage = stageCase(layout, `${phishing.name}  ${phishing.technique}`, shown, random);
  const command = ENCODED_EXAMPLES[1]!;
  const encodedStage = stageEncoded(layout, command.encoded, random);
  if (!caseStage || !encodedStage) {
    throw new Error('No room for the examples; change SEED or the size.');
  }
  const linked = centred(caseStage, HEIGHT - 44);
  const encoded = centred(encodedStage, HEIGHT - 44);

  const digit = (value: number, x: number, y: number, opacity: number) => {
    if (opacity <= 0.01) return;
    context.globalAlpha = Math.min(1, opacity);
    context.fillText(String(value), x + pitchX / 2, y + pitchY / 2, pitchX);
  };

  function draw(time: number) {
    context.globalAlpha = 1;
    context.fillStyle = SURFACE;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = CONTENT;
    context.strokeStyle = CONTENT;
    context.lineWidth = 1;
    context.textBaseline = 'middle';

    context.font = `12px ${FONT}`;
    context.textAlign = 'left';
    const between = (from: number, until: number) =>
      ease((time - from) / 0.6) * (1 - ease((time - until + 0.8) / 0.8));
    const [caseShown, decodeShown] = [
      between(CASE_FROM, CASE_UNTIL),
      between(DECODE_FROM, DECODE_UNTIL),
    ];
    for (const indicator of layout.indicators) {
      const box = indicatorBox(indicator);
      const hidden = Math.max(
        overlaps(box, linked.bounds) ? caseShown : 0,
        overlaps(box, encoded.bounds) ? decodeShown : 0,
      );
      write(`· ${indicator.label}`, indicator.x, indicator.y, 0.15 * (1 - hidden));
    }

    if (caseShown > 0) drawCase(phishing, linked, time - CASE_FROM, caseShown);
    if (decodeShown > 0) {
      // What it says stands in the middle; the longer encoded text runs on to the right.
      const x = WIDTH / 2 - context.measureText(command.plain).width / 2;
      const { y } = encoded.bounds;
      const since = time - DECODE_FROM;
      const progress = (since - 1.6) / 1.8;
      const noise = randomFrom(Math.round(time * 1_000));
      write(
        decoding(command.encoded, command.plain, progress, noise),
        x,
        y + 33,
        0.5 * decodeShown,
      );
      title(command, x, y + 9, ease((since - 3.4) / 0.9) * decodeShown);
    }

    context.font = `700 ${pitchY * 0.98}px ${FONT}`;
    context.textAlign = 'center';
    const leaving = time >= LEAVE_AT && time < LEAVE_AT + LEAVE_SECONDS ? time - LEAVE_AT : null;
    const clock =
      time < LEAVE_AT + LEAVE_SECONDS
        ? ASSEMBLED_AT + Math.min(time, LEAVE_AT)
        : time - LEAVE_AT - LEAVE_SECONDS;
    const star = { x: emblem.x + emblem.width / 2, y: emblem.y + emblem.height / 2 };
    for (const each of digits) {
      let now = digitAt(each, clock, emblem);
      if (leaving !== null) now = digitLeaving(each, now, leaving, star);
      digit(now.value, now.x, now.y, now.opacity * EMBLEM_STRENGTH);
    }
    context.globalAlpha = 1;
  }

  const colourOf = (colour: string) => {
    context.globalAlpha = 1;
    context.fillStyle = colour;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const [dark, light] = [colourOf(SURFACE), colourOf(CONTENT)];
  const palette = Array.from({ length: SHADES }, (_, shade) =>
    dark.map((from, channel) =>
      Math.round(from + ((light[channel]! - from) * shade) / (SHADES - 1)),
    ),
  ) as [number, number, number][];

  const gif = new Gif(canvas.width, canvas.height, palette);
  const frames = Math.round(LOOP * FRAMES_PER_SECOND);
  for (let frame = 0; frame < frames; frame += 1) {
    draw(frame / FRAMES_PER_SECOND);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = new Uint8Array(data.length / 4);
    for (let at = 0; at < pixels.length; at += 1) {
      const share = (data[at * 4]! - dark[0]!) / (light[0]! - dark[0]!);
      pixels[at] = Math.round(clamp(share) * (SHADES - 1));
    }
    gif.add(pixels, 100 / FRAMES_PER_SECOND);
  }
  return gif.finish();
}

const status = document.querySelector('#status')!;
build().then(
  (gif) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(gif);
    link.download = 'banner.gif';
    link.textContent = `Save banner.gif (${(gif.size / 1e6).toFixed(1)} MB)`;
    status.replaceChildren(link);
    const image = new Image();
    image.src = link.href;
    canvas.replaceWith(image);
  },
  (error: unknown) => {
    status.textContent = String(error);
  },
);
