import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { programme, type AttackExample, type EncodedExample } from './attack-examples';
import {
  DECODE_AFTER,
  DECODE_SECONDS,
  ENCODED_COLUMNS,
  LAYERS,
  ROUND_SECONDS,
  decoding,
  indicatorBox,
  overlaps,
  randomFrom,
  stageCase,
  stageEncoded,
  type SceneLayout,
  type Stage,
} from './sign-in-scene';

/** Seconds between one piece of evidence being linked and the next. */
const STAGGER = 0.3;

const titleOf = ({ name, technique }: AttackExample) => `${name}  ${technique}`;

function Title({ example }: { example: AttackExample }) {
  return (
    <>
      <span className="opacity-70">{example.name}</span>
      <span className="ml-2 opacity-40">{example.technique}</span>
    </>
  );
}

/** Evidence with lines drawn from it to the one case it belongs to. */
function LinkedCase({
  example,
  stage,
  still,
}: {
  example: AttackExample;
  stage: Stage;
  still: boolean;
}) {
  const { centre, evidence } = stage;
  const after = (seconds: number) => (still ? undefined : { animationDelay: `${seconds}s` });

  return (
    <>
      {evidence.map(({ text, box, from }, index) => {
        const [dx, dy] = [centre.x - from.x, centre.y - from.y];
        return (
          <div key={text}>
            <span
              className="absolute h-px origin-left"
              style={{
                left: from.x,
                top: from.y,
                width: Math.hypot(dx, dy),
                transform: `rotate(${Math.atan2(dy, dx)}rad)`,
              }}
            >
              <span
                className={cx(
                  'block h-full origin-left bg-current opacity-25',
                  !still && 'link-line',
                )}
                style={after(index * STAGGER)}
              />
            </span>
            <span
              className={cx('absolute whitespace-nowrap', !still && 'scene-in')}
              // Held by the end facing the case, whatever the font's exact width.
              style={{
                top: box.y,
                ...(from.x < centre.x
                  ? { right: `calc(100% - ${from.x - 8}px)` }
                  : { left: box.x }),
                ...after(index * STAGGER),
              }}
            >
              <span className="opacity-45">{text}</span>
            </span>
          </div>
        );
      })}

      <span
        className="absolute flex -translate-x-1/2 -translate-y-1/2"
        style={{ left: centre.x, top: centre.y }}
      >
        <span
          className={cx(
            'relative rounded-[var(--radius-control)] bg-[var(--color-surface)] px-3.5 py-[5px] whitespace-nowrap',
            !still && 'scene-in',
          )}
          style={after(1.7)}
        >
          <span className="absolute inset-0 rounded-[inherit] border border-current opacity-30" />
          <Title example={example} />
        </span>
      </span>
    </>
  );
}

/** Encoded text that turns into what it says, and is then given its name. */
function Decoded({
  example,
  stage,
  still,
}: {
  example: EncodedExample;
  stage: Stage;
  still: boolean;
}) {
  const text = useRef<HTMLSpanElement>(null);
  const { encoded, plain } = example;

  // Written straight to the element: twenty small changes a second to one line of
  // text are not worth a render each.
  useEffect(() => {
    if (still) return;
    const startedAt = performance.now() + DECODE_AFTER * 1_000;
    const timer = window.setInterval(() => {
      const progress = (performance.now() - startedAt) / (DECODE_SECONDS * 1_000);
      if (progress < 0 || !text.current) return;
      text.current.textContent = decoding(encoded, plain, progress, Math.random);
      if (progress >= 1) window.clearInterval(timer);
    }, 50);
    return () => window.clearInterval(timer);
  }, [encoded, plain, still]);

  return (
    <div className="absolute" style={{ left: stage.bounds.x, top: stage.bounds.y }}>
      <p
        className={cx('mb-1.5 whitespace-nowrap', !still && 'scene-in')}
        style={still ? undefined : { animationDelay: `${DECODE_AFTER + DECODE_SECONDS}s` }}
      >
        <Title example={example} />
      </p>
      <p
        className={cx('break-all', !still && 'scene-in')}
        style={{ width: `${ENCODED_COLUMNS + 0.5}ch` }}
      >
        <span ref={text} className="opacity-50">
          {still ? plain : encoded}
        </span>
      </p>
    </div>
  );
}

/**
 * Loose evidence scattered behind the emblem, and one attack at a time put
 * together from it.
 *
 * Every movement here is a CSS transform or a fade, which the browser composites
 * without painting or running script — redrawing the page's worth of canvas for
 * words this slow was both the costly way and the one that showed as stutter.
 * For the same reason the words do not drift one by one: they share a few layers
 * sliding past each other. The exception is the one line being decoded.
 */
export function IndicatorField({
  layout,
  still,
  leaving,
}: {
  layout: SceneLayout;
  still: boolean;
  leaving: boolean;
}) {
  /** Counts from -1: the first round belongs to the emblem. */
  const [round, setRound] = useState(still ? 0 : -1);
  const { width, height, seed } = layout;

  useEffect(() => {
    if (still) return;
    // Not long after the emblem stands, then one after the other.
    let timer = window.setTimeout(function next() {
      setRound((count) => count + 1);
      timer = window.setTimeout(next, ROUND_SECONDS * 1_000);
    }, 3_000);
    return () => window.clearTimeout(timer);
  }, [still]);

  const example = useMemo(() => programme(randomFrom(seed)), [seed]);
  const scene = useMemo(() => {
    if (round < 0) return null;
    const random = randomFrom(seed + round);
    const next = example(round);
    if (next.kind === 'case') {
      const { evidence } = next.example;
      const stage = stageCase(layout, titleOf(next.example), evidence, random);
      return stage && { ...next, stage };
    }
    const stage = stageEncoded(layout, next.example.encoded, random);
    return stage && { ...next, stage };
  }, [example, layout, round, seed]);

  return (
    <div
      className={cx(
        'absolute inset-0 text-xs leading-[18px] transition-opacity duration-300',
        !still && 'field-in',
        leaving && 'opacity-0',
      )}
    >
      {Array.from({ length: LAYERS }, (_, layer) => (
        <div
          key={layer}
          className={cx('absolute inset-0', !still && (layer === 0 ? 'field-near' : 'field-far'))}
        >
          {layout.indicators
            .filter((indicator) => indicator.layer === layer)
            .map((indicator) => (
              <span
                key={indicator.id}
                className={cx(
                  'absolute flex items-center gap-2 whitespace-nowrap transition-opacity duration-1000',
                  // Out of the way of whatever is being shown.
                  scene && overlaps(indicatorBox(indicator), scene.stage.bounds)
                    ? 'opacity-0'
                    : 'opacity-15',
                )}
                style={{ left: indicator.x - 1.5, top: indicator.y - 9 }}
              >
                <span className="h-[3px] w-[3px] bg-current" />
                {indicator.label}
              </span>
            ))}
        </div>
      ))}

      {scene && (
        <div className={cx('absolute inset-0', !still && 'field-near')}>
          <div
            key={`${round}-${width}-${height}`}
            className={cx('absolute inset-0', !still && 'scene-hold')}
          >
            {scene.kind === 'case' ? (
              <LinkedCase example={scene.example} stage={scene.stage} still={still} />
            ) : (
              <Decoded example={scene.example} stage={scene.stage} still={still} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
