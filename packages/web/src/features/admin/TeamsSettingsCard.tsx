import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TeamsEvent } from '@black-ticket/shared';
import { api, ApiError } from '@/lib/api';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';

interface TeamsSettingsView {
  enabled: boolean;
  webhookConfigured: boolean;
  events: TeamsEvent[];
  updatedAt: string | null;
  pending: number;
  failed: number;
  lastError: string | null;
}

const ENDPOINT = '/admin/settings/teams';

const EVENT_LABEL: Record<TeamsEvent, string> = {
  'case-opened': 'A high or critical case is opened',
  'sla-breach': 'A case misses its SLA target',
  'alert-backlog': 'The alert queue is backing up',
  'hold-due': 'The reminder on a case on hold is due',
};

/**
 * One Teams channel for the shift, beside the mailbox that reaches people.
 *
 * Only the address of a Teams workflow is needed: no app registration, and no
 * permission in the tenant beyond posting to that one channel.
 */
export function TeamsSettingsCard() {
  const settings = useQuery({
    queryKey: ['teams-settings'],
    queryFn: () => api.get<TeamsSettingsView>(ENDPOINT),
  });

  if (!settings.data) {
    return (
      <Card title="Microsoft Teams Channel">
        <p className="text-sm text-[var(--color-content-muted)]">
          {settings.isError ? 'Could not load the Teams settings.' : 'Loading…'}
        </p>
      </Card>
    );
  }

  /* Keyed on the stored revision: a save remounts the form from what persisted. */
  return <TeamsEditor key={settings.data.updatedAt ?? 'initial'} current={settings.data} />;
}

function TeamsEditor({ current }: { current: TeamsSettingsView }) {
  const queryClient = useQueryClient();
  const [webhookUrl, setWebhookUrl] = useState('');
  const [events, setEvents] = useState<TeamsEvent[]>(current.events);
  const [probe, setProbe] = useState<{ ok: boolean; detail: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function failed(caught: unknown) {
    setError(caught instanceof ApiError ? caught.detail : 'Could not reach the server.');
  }

  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      api.put<TeamsSettingsView>(ENDPOINT, {
        enabled,
        events,
        ...(webhookUrl.trim() ? { webhookUrl: webhookUrl.trim() } : {}),
      }),
    onSuccess: (saved) => {
      setError(null);
      queryClient.setQueryData(['teams-settings'], saved);
    },
    onError: failed,
  });

  const test = useMutation({
    mutationFn: () => api.post<{ ok: boolean; detail: string }>(`${ENDPOINT}/test`, {}),
    onSuccess: (result) => {
      setError(null);
      setProbe(result);
    },
    onError: failed,
  });

  return (
    <Card
      title="Microsoft Teams Channel"
      description="Posts what the whole shift should see to one channel."
      actions={current.enabled ? <Badge tone="good">On</Badge> : <Badge>Off</Badge>}
    >
      <form
        className="space-y-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          save.mutate(current.enabled);
        }}
      >
        <p className="text-sm text-[var(--color-content-muted)]">
          In Teams, open the channel’s menu, choose <strong>Workflows</strong> and add one that posts
          to the channel when a webhook request is received. Paste the address it gives you here.
          Anyone with that address can post to the channel, so it is stored encrypted and never
          shown again.
        </p>

        <Field
          label="Workflow address"
          hint={
            current.webhookConfigured
              ? 'Stored. Leave blank to keep it.'
              : 'Starts with https:// and is served by Microsoft.'
          }
        >
          <Input
            type="password"
            value={webhookUrl}
            onChange={(event) => setWebhookUrl(event.target.value)}
            autoComplete="off"
            placeholder={current.webhookConfigured ? '••••••••' : ''}
            className="font-mono text-xs"
          />
        </Field>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium tracking-wide text-[var(--color-content-muted)] uppercase">
            Post when
          </legend>
          {Object.values(TeamsEvent).map((event) => (
            <label key={event} className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={events.includes(event)}
                onChange={(change) =>
                  setEvents((chosen) =>
                    change.target.checked
                      ? [...chosen, event]
                      : chosen.filter((other) => other !== event),
                  )
                }
              />
              {EVENT_LABEL[event]}
            </label>
          ))}
        </fieldset>

        <p className="text-xs text-[var(--color-content-faint)]">
          For a TLP:RED case only the case number is posted, not its title or severity.
        </p>

        {(current.pending > 0 || current.failed > 0) && (
          <p className="text-sm text-[var(--color-content-muted)]">
            {current.pending} waiting
            {current.failed > 0 && (
              <span className="ml-2 text-[var(--color-severity-medium)]">
                {current.failed} failed
              </span>
            )}
            {current.lastError && <span className="block text-xs">{current.lastError}</span>}
          </p>
        )}

        {error && <Alert>{error}</Alert>}
        {probe && <Alert tone={probe.ok ? 'success' : 'warning'}>{probe.detail}</Alert>}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={!current.webhookConfigured}
            loading={test.isPending}
            onClick={() => test.mutate()}
          >
            Send test message
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={save.isPending || (!current.webhookConfigured && !webhookUrl.trim())}
            onClick={() => save.mutate(!current.enabled)}
          >
            {current.enabled ? 'Turn off' : 'Save and turn on'}
          </Button>
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}
