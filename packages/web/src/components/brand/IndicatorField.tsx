import { useEffect, useMemo, useState } from 'react';
import { cx } from '@/components/ui';
import {
  LAYERS,
  LINK_SECONDS,
  pickGroup,
  type Group,
  type Indicator,
  type SceneLayout,
} from './sign-in-scene';

/** Seconds between one member of a group being linked and the next. */
const STAGGER = 0.25;

function Mark({ indicator, className }: { indicator: Indicator; className?: string }) {
  return (
    <span
      className={cx('absolute flex items-center gap-2 whitespace-nowrap', className)}
      style={{ left: indicator.x - 1.5, top: indicator.y - 9 }}
    >
      <span className="h-[3px] w-[3px] bg-current" />
      <span className="text-xs leading-[18px]">{indicator.label}</span>
    </span>
  );
}

/** Lines drawn from a few indicators to one of them, which turns into a case. */
function Links({ group, still }: { group: Group; still: boolean }) {
  const { centre, members } = group;
  const after = (seconds: number) => (still ? undefined : { animationDelay: `${seconds}s` });

  return (
    <div className={cx('absolute inset-0', !still && 'link-group')}>
      {members.map(({ indicator, from }, index) => {
        const [dx, dy] = [centre.x - from.x, centre.y - from.y];
        return (
          <div key={indicator.id}>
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
            <span className={cx('block', !still && 'link-in')} style={after(index * STAGGER)}>
              <Mark indicator={indicator} className="opacity-35" />
            </span>
          </div>
        );
      })}

      {/* Opaque and wide enough to cover the word it takes the place of. */}
      <span
        className={cx(
          'absolute flex h-7 w-24 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface)]',
          !still && 'link-in',
        )}
        style={{ left: centre.x - 48, top: centre.y - 14, ...after(1.3) }}
      >
        <span className="absolute inset-0 rounded-[inherit] border border-current opacity-30" />
        <span className="text-xs opacity-50">one case</span>
      </span>
    </div>
  );
}

/**
 * Indicators scattered behind the emblem, a few of them linked now and then.
 *
 * Every movement here is a CSS transform or a fade, which the browser composites
 * without painting or running script — redrawing the page's worth of canvas for
 * words this slow was both the costly way and the one that showed as stutter.
 * For the same reason the words do not drift one by one: they share two layers
 * sliding past each other, and a group stays within one so its lines hold on.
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
  const [round, setRound] = useState(0);
  const { width, height, seed } = layout;

  useEffect(() => {
    if (still) return;
    const timer = window.setInterval(() => setRound((count) => count + 1), LINK_SECONDS * 1_000);
    return () => window.clearInterval(timer);
  }, [still]);

  const layers = useMemo(
    () =>
      Array.from({ length: LAYERS }, (_, layer) =>
        layout.indicators.filter((indicator) => indicator.layer === layer),
      ),
    [layout],
  );
  const linking = round % LAYERS;
  const group = useMemo(
    // The first round belongs to the emblem.
    () => (round > 0 || still ? pickGroup(layers[linking] ?? [], layout, seed + round) : null),
    [layers, layout, linking, round, seed, still],
  );

  return (
    <div
      className={cx(
        'absolute inset-0 transition-opacity duration-300',
        !still && 'field-in',
        leaving && 'opacity-0',
      )}
    >
      {layers.map((indicators, layer) => (
        <div
          key={layer}
          className={cx('absolute inset-0', !still && (layer === 0 ? 'field-near' : 'field-far'))}
        >
          {indicators.map((indicator) => (
            <Mark key={indicator.id} indicator={indicator} className="opacity-15" />
          ))}
          {group && layer === linking && (
            <Links key={`${round}-${width}-${height}`} group={group} still={still} />
          )}
        </div>
      ))}
    </div>
  );
}
