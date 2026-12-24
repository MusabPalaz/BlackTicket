import { Link } from 'react-router-dom';
import { type ObservableType, normalizeObservable } from '@black-ticket/shared';
import { Badge, Button } from '@/components/ui';
import { ResolutionChip, SeverityChip, formatDateTime } from '@/components/case-bits';
import type { RadarResponse } from '@/features/cases/CaseRadar';

function CaseLink({ item }: { item: { caseId: string; reference: string } }) {
  return (
    <Link
      to={`/cases/${item.caseId}`}
      className="font-mono text-[var(--color-content)] underline decoration-[var(--color-border-strong)] underline-offset-2 hover:text-[var(--color-accent)]"
    >
      {item.reference}
    </Link>
  );
}

/**
 * What the team already knows about an alert, before anything is decided on it:
 * the open cases that share an indicator with it, or else how the last closed one
 * ended.
 */
export function AlertMatches({
  radar,
  onMerge,
  mergingInto,
}: {
  radar: RadarResponse;
  /** Left out for someone who may not triage. */
  onMerge?: (caseId: string) => void;
  /** The case a merge of this alert is on its way to. */
  mergingInto: string | null;
}) {
  if (radar.openCases.length > 0) {
    return (
      <ul className="mt-3 space-y-2 rounded-[var(--radius-control)] border border-[var(--color-severity-medium)]/50 bg-[var(--color-severity-medium)]/8 p-3">
        {radar.openCases.map((open) => (
          <li key={open.caseId} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 basis-72 text-sm text-[var(--color-content-muted)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--color-severity-medium)]">
                  Seen on an open case
                </span>
                <CaseLink item={open} />
                <SeverityChip value={open.severity} />
                <span>
                  {open.status.replace('_', ' ')} · {open.assignee ?? 'unassigned'}
                </span>
              </div>
              <p className="mt-0.5 break-words">
                {open.title} — shares{' '}
                <span className="font-mono text-xs">
                  {open.shared.slice(0, 3).join(', ')}
                </span>
                {open.shared.length > 3 && ` and ${open.shared.length - 3} more`}
              </p>
            </div>
            {onMerge && (
              <Button
                variant="secondary"
                size="sm"
                loading={mergingInto === open.caseId}
                disabled={mergingInto !== null}
                onClick={() => onMerge(open.caseId)}
              >
                Merge into {open.reference}
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  }

  const verdict = radar.indicators
    .flatMap((indicator) => (indicator.lastVerdict ? [indicator.lastVerdict] : []))
    .sort((a, b) => b.closedAt.localeCompare(a.closedAt))[0];
  if (!verdict) return null;

  return (
    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-[var(--color-content-muted)]">
      <span>Seen before · last verdict</span>
      <ResolutionChip value={verdict.resolution} />
      <CaseLink item={verdict} />
      <span>· {formatDateTime(verdict.closedAt)}</span>
    </p>
  );
}

/** Beside one indicator: how many cases it is on, and whether it links them. */
export function IndicatorSightings({
  radar,
  type,
  value,
}: {
  radar: RadarResponse;
  type: ObservableType;
  value: string;
}) {
  const normalized = normalizeObservable(type, value);
  if (!normalized.ok) return null;
  const known = radar.indicators.find(
    (indicator) =>
      indicator.type === normalized.value.type && indicator.value === normalized.value.normalized,
  );
  if (!known) return null;

  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-content-muted)]">
      seen on {known.sightings} case{known.sightings === 1 ? '' : 's'}
      {known.whitelisted ? (
        <Badge>whitelisted · will not link</Badge>
      ) : known.noisy ? (
        <Badge tone="warn">noisy · will not link</Badge>
      ) : null}
    </span>
  );
}
