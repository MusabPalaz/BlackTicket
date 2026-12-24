import { useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Permission, mentionedUsernames } from '@black-ticket/shared';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useToast } from '@/components/Toast';
import { Button, Card, EmptyState, ErrorState, Skeleton, Textarea, cx } from '@/components/ui';
import { IconInbox } from '@/components/icons';
import { formatDateTime } from '@/components/case-bits';
import type { CaseNote, PersonRef } from './types';

/** The mention being typed: an `@` with nothing but username characters up to the caret. */
const OPEN_MENTION = /(?:^|[^a-z0-9._@-])@([a-z0-9._-]*)$/i;

/** Splits a note so the people it addresses can be picked out from the text. */
function NoteBody({ body, people }: { body: string; people: PersonRef[] }) {
  const known = new Set(people.map((person) => person.username.toLowerCase()));
  const addressed = mentionedUsernames(body).filter((name) => known.has(name));
  if (addressed.length === 0) return <>{body}</>;

  // Longest first, so @ana.kaya is not read as @ana followed by text.
  const names = [...addressed]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.]/g, '\\.'));
  return (
    <>
      {body.split(new RegExp(`(@(?:${names.join('|')}))`, 'gi')).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="font-medium text-[var(--color-accent)]">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * Notes on the case itself: what was tried, who was called, what is awaited.
 *
 * Answers to a playbook question still belong on their task; this is for the
 * rest, and the newest note is what the handover screen shows the next shift.
 */
export function CaseNotesTab({
  caseId,
  readOnly,
  people,
  onChanged,
}: {
  caseId: string;
  readOnly: boolean;
  people: PersonRef[];
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const username = useAuthStore((state) => state.user?.username);
  const canWrite = useAuthStore((state) => state.hasPermission)(Permission.TASK_MANAGE) && !readOnly;

  const input = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  /** What follows the `@` at the caret, or null when no mention is being typed. */
  const [mention, setMention] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState(0);

  const notes = useQuery({
    queryKey: ['case-notes', caseId],
    queryFn: () => api.get<{ items: CaseNote[] }>(`/cases/${caseId}/notes`),
  });

  const add = useMutation({
    mutationFn: (body: string) =>
      api.post<CaseNote & { mentioned: string[] }>(`/cases/${caseId}/notes`, { body }),
    onSuccess: (note) => {
      setDraft('');
      if (note.mentioned.length > 0) {
        toast.success('Note added', `Notified ${note.mentioned.map((name) => `@${name}`).join(', ')}.`);
      }
      void queryClient.invalidateQueries({ queryKey: ['case-notes', caseId] });
      onChanged();
    },
    onError: (caught) =>
      toast.error(caught instanceof ApiError ? caught.detail : 'Could not reach the server.'),
  });

  const matches =
    mention === null
      ? []
      : people
          .filter(
            (person) =>
              person.username !== username &&
              (person.username.toLowerCase().includes(mention) ||
                person.fullName.toLowerCase().includes(mention)),
          )
          .slice(0, 6);

  function track(element: HTMLTextAreaElement) {
    const typed = OPEN_MENTION.exec(element.value.slice(0, element.selectionStart));
    setMention(typed ? typed[1]!.toLowerCase() : null);
    setHighlighted(0);
  }

  function insert(person: PersonRef) {
    const element = input.current;
    if (!element || mention === null) return;
    const caret = element.selectionStart;
    const start = caret - mention.length;
    const next = `${draft.slice(0, start)}${person.username} ${draft.slice(caret)}`;
    setDraft(next);
    setMention(null);
    const position = start + person.username.length + 1;
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(position, position);
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (matches.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setHighlighted((index) => (index + step + matches.length) % matches.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insert(matches[highlighted]!);
        return;
      }
      if (event.key === 'Escape') {
        // Closes the list only; the shortcut underneath would leave the field.
        event.stopPropagation();
        setMention(null);
        return;
      }
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && draft.trim() && !add.isPending) {
      event.preventDefault();
      add.mutate(draft);
    }
  }

  const items = notes.data?.items ?? [];

  return (
    <div className="space-y-4">
      {canWrite && (
        <Card bodyClassName="p-4">
          <div className="relative">
            <Textarea
              ref={input}
              value={draft}
              rows={3}
              maxLength={10_000}
              aria-label="New note"
              placeholder="What you tried, who you called, what you are waiting for. Type @ to notify a colleague."
              onChange={(event) => {
                setDraft(event.target.value);
                track(event.target);
              }}
              onClick={(event) => track(event.currentTarget)}
              onBlur={() => setMention(null)}
              onKeyDown={onKeyDown}
            />
            {matches.length > 0 && (
              <ul
                aria-label="People to mention"
                className="absolute top-full left-0 z-20 mt-1 w-full max-w-sm overflow-hidden rounded-[var(--radius-control)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] shadow-[var(--shadow-overlay)]"
              >
                {matches.map((person, index) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      // Before the field loses focus, which would close the list.
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insert(person);
                      }}
                      onMouseEnter={() => setHighlighted(index)}
                      className={cx(
                        'flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm',
                        index === highlighted && 'bg-[var(--color-surface-overlay)]',
                      )}
                    >
                      <span>{person.fullName}</span>
                      <span className="font-mono text-xs text-[var(--color-content-muted)]">
                        @{person.username}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-content-faint)]">
              Notes stay on the record; they cannot be edited or removed.
            </p>
            <Button loading={add.isPending} disabled={!draft.trim()} onClick={() => add.mutate(draft)}>
              Add note
            </Button>
          </div>
        </Card>
      )}

      {notes.isLoading && <Skeleton className="h-24" />}
      {notes.isError && <ErrorState onRetry={() => void notes.refetch()} />}

      {notes.isSuccess && items.length === 0 && (
        <Card>
          <EmptyState
            icon={<IconInbox className="h-8 w-8" />}
            title="No notes yet"
            description="The newest note is what the next shift reads on the handover screen."
          />
        </Card>
      )}

      {items.length > 0 && (
        <Card>
          <ol className="divide-y divide-[var(--color-border-subtle)]">
            {items.map((note) => (
              <li key={note.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs text-[var(--color-content-muted)]">
                  <span className="font-medium text-[var(--color-content)]">
                    {note.author.fullName}
                  </span>{' '}
                  · {formatDateTime(note.createdAt)}
                </p>
                <p className="mt-1 text-sm break-words whitespace-pre-wrap">
                  <NoteBody body={note.body} people={people} />
                </p>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
