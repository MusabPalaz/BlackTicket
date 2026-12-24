import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CaseStatus, type Severity } from '@black-ticket/shared';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import {
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatTile,
  cx,
} from '@/components/ui';
import { IconInbox } from '@/components/icons';
import {
  SeverityChip,
  StatusChip,
  formatDateTime,
  formatRelativeDeadline,
} from '@/components/case-bits';
import type { PersonRef } from '@/features/cases/types';

interface HandoverCase {
  id: string;
  reference: string;
  title: string;
  status: CaseStatus;
  severity: Severity;
  assignee: PersonRef | null;
  slaDueAt: string | null;
  holdReason: string | null;
  holdUntil: string | null;
  lastNote: { body: string; author: string; createdAt: string } | null;
}

interface Handover {
  counts: {
    open: number;
    unassigned: number;
    overdue: number;
    dueSoon: number;
    onHold: number;
    waitingAlerts: number;
  };
  oldestAlertAt: string | null;
  cases: HandoverCase[];
}

type Filter = 'all' | 'mine' | 'unassigned' | 'hold';

/**
 * What one shift leaves to the next: every open case, soonest deadline first,
 * with who has it, why it waits and the last thing anyone wrote on it.
 */
export function HandoverPage() {
  const userId = useAuthStore((state) => state.user?.id);
  const [filter, setFilter] = useState<Filter>('all');

  const handover = useQuery({
    queryKey: ['handover'],
    queryFn: () => api.get<Handover>('/cases/handover'),
    refetchInterval: 60_000,
  });

  const counts = handover.data?.counts;
  const cases = handover.data?.cases ?? [];
  const included: Record<Filter, (item: HandoverCase) => boolean> = {
    all: () => true,
    mine: (item) => item.assignee?.id === userId,
    unassigned: (item) => item.assignee === null,
    hold: (item) => item.status === CaseStatus.PENDING,
  };
  const shown = cases.filter(included[filter]);

  return (
    <div className="space-y-5 p-8">
      <PageHeader
        title="Shift Handover"
        description="Open cases, soonest deadline first, with the last note on each. Refreshes every minute."
      />

      {handover.isLoading && <Skeleton className="h-64" />}
      {handover.isError && <ErrorState onRetry={() => void handover.refetch()} />}

      {handover.data && counts && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card bodyClassName="p-4">
              <StatTile label="Open cases" value={counts.open} hint={`${counts.onHold} on hold`} />
            </Card>
            <Card bodyClassName="p-4">
              <StatTile
                label="Unassigned"
                value={counts.unassigned}
                tone={counts.unassigned > 0 ? 'urgent' : 'neutral'}
              />
            </Card>
            <Card bodyClassName="p-4">
              <StatTile
                label="Past SLA"
                value={counts.overdue}
                hint={`${counts.dueSoon} more due within 4 hours`}
                tone={counts.overdue > 0 ? 'urgent' : 'neutral'}
              />
            </Card>
            <Card bodyClassName="p-4">
              <Link to="/alerts" className="block">
                <StatTile
                  label="Alerts waiting"
                  value={counts.waitingAlerts}
                  hint={
                    handover.data.oldestAlertAt
                      ? `oldest from ${formatDateTime(handover.data.oldestAlertAt)}`
                      : undefined
                  }
                />
              </Link>
            </Card>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All'],
                ['mine', 'Mine'],
                ['unassigned', 'Unassigned'],
                ['hold', 'On hold'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cx(
                  'rounded-full border px-3 py-1 text-sm',
                  filter === key
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-[var(--color-border-subtle)] text-[var(--color-content-muted)] hover:text-[var(--color-content)]',
                )}
              >
                {label} ({cases.filter(included[key]).length})
              </button>
            ))}
          </div>

          {counts.open > cases.length && (
            <p className="text-sm text-[var(--color-severity-medium)]">
              Showing the {cases.length} most urgent of {counts.open} open cases.{' '}
              <Link to="/cases" className="underline">
                See all in Cases
              </Link>
            </p>
          )}

          {shown.length === 0 ? (
            <Card>
              <EmptyState icon={<IconInbox className="h-8 w-8" />} title="No cases here" />
            </Card>
          ) : (
            <ul className="space-y-3">
              {shown.map((item) => (
                <HandoverRow key={item.id} item={item} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function HandoverRow({ item }: { item: HandoverCase }) {
  const sla = formatRelativeDeadline(item.slaDueAt, false);
  return (
    <li>
      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to={`/cases/${item.id}`}
            className="font-mono text-sm text-[var(--color-content)] underline decoration-[var(--color-border-strong)] underline-offset-2 hover:text-[var(--color-accent)]"
          >
            {item.reference}
          </Link>
          <SeverityChip value={item.severity} />
          <StatusChip value={item.status} />
          <span
            className={cx(
              'text-sm',
              item.assignee
                ? 'text-[var(--color-content-muted)]'
                : 'text-[var(--color-severity-medium)]',
            )}
          >
            {item.assignee?.fullName ?? 'Unassigned'}
          </span>
          <span
            className={cx(
              'text-sm sm:ml-auto',
              sla.overdue
                ? 'text-[var(--color-severity-critical)]'
                : 'text-[var(--color-content-muted)]',
            )}
          >
            SLA {sla.label}
          </span>
        </div>
        <p className="mt-1.5 text-sm font-medium break-words">{item.title}</p>

        {item.status === CaseStatus.PENDING && (
          <p className="mt-2 text-sm break-words text-[var(--color-severity-medium)]">
            On hold: {item.holdReason ?? 'no reason given'}
            {item.holdUntil && ` · reminder ${formatDateTime(item.holdUntil)}`}
          </p>
        )}

        {item.lastNote ? (
          <div className="mt-2 border-l-2 border-[var(--color-border-subtle)] pl-3">
            <p className="line-clamp-3 text-sm break-words whitespace-pre-wrap">
              {item.lastNote.body}
            </p>
            <p className="mt-0.5 text-xs text-[var(--color-content-faint)]">
              {item.lastNote.author} · {formatDateTime(item.lastNote.createdAt)}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-[var(--color-content-faint)]">No notes yet</p>
        )}
      </Card>
    </li>
  );
}
