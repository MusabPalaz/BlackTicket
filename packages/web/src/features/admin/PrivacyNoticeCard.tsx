import { useRef, useState, type ChangeEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PRIVACY_NOTICE_LANGUAGES,
  PRIVACY_NOTICE_MAX_PDF_BYTES,
  PrivacyNoticeFormat,
  type PrivacyNoticeAdminView,
  type PrivacyNoticeLanguage,
} from '@black-ticket/shared';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/components/case-bits';
import { useConfirm } from '@/components/ConfirmDialog';
import { Markdown } from '@/components/Markdown';
import { Alert, Badge, Button, Card } from '@/components/ui';
import { PRIVACY_NOTICE_KEY } from '@/features/privacy/privacy-notice';

const ENDPOINT = '/admin/settings/privacy-notice';
const KEY = ['admin-privacy-notice'] as const;
const LANGUAGES = Object.keys(PRIVACY_NOTICE_LANGUAGES) as PrivacyNoticeLanguage[];

function fileSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * The organisation's privacy notice: its own file, shown to its own people.
 *
 * An upload stays a draft until it is published. After that a new file goes live
 * at once, which is why replacing one then asks first.
 */
export function PrivacyNoticeCard() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const picker = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<PrivacyNoticeLanguage>('en');
  const [preview, setPreview] = useState<{ language: PrivacyNoticeLanguage; text: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const notice = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<PrivacyNoticeAdminView>(ENDPOINT),
  });

  const handlers = {
    onSuccess: (view: PrivacyNoticeAdminView) => {
      setError(null);
      setPreview(null);
      queryClient.setQueryData(KEY, view);
      void queryClient.invalidateQueries({ queryKey: PRIVACY_NOTICE_KEY });
    },
    onError: failed,
  };

  function failed(caught: unknown) {
    setError(caught instanceof ApiError ? caught.detail : 'Could not reach the server.');
  }

  const upload = useMutation({
    mutationFn: ({ language, file }: { language: PrivacyNoticeLanguage; file: File }) => {
      const form = new FormData();
      form.append('file', file);
      return api.upload<PrivacyNoticeAdminView>(`${ENDPOINT}/${language}`, form);
    },
    ...handlers,
  });
  const publish = useMutation({
    mutationFn: (enabled: boolean) => api.put<PrivacyNoticeAdminView>(ENDPOINT, { enabled }),
    ...handlers,
  });
  const remove = useMutation({
    mutationFn: (language: PrivacyNoticeLanguage) =>
      api.delete<PrivacyNoticeAdminView>(`${ENDPOINT}/${language}`),
    ...handlers,
  });

  if (!notice.data) {
    return (
      <Card title="Privacy Notice">
        <p className="text-sm text-[var(--color-content-muted)]">
          {notice.isError ? 'Could not load the privacy notice.' : 'Loading…'}
        </p>
      </Card>
    );
  }

  const { enabled, files } = notice.data;
  const busy = upload.isPending || publish.isPending || remove.isPending;

  function choose(language: PrivacyNoticeLanguage) {
    setTarget(language);
    picker.current?.click();
  }

  async function onPicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Emptied, or choosing the same file again after correcting it does nothing.
    event.target.value = '';
    if (!file) return;
    if (file.size > PRIVACY_NOTICE_MAX_PDF_BYTES) {
      setError(`The file is ${fileSize(file.size)}. It can be 5 MB at most.`);
      return;
    }
    if (enabled) {
      const ok = await confirm({
        title: 'Publish this file now?',
        body: (
          <p>
            The notice is published, so everybody sees <strong>{file.name}</strong> as soon as it is
            uploaded. To look at it first, withdraw the notice.
          </p>
        ),
        confirmLabel: 'Upload and publish',
        tone: 'primary',
      });
      if (!ok) return;
    }
    upload.mutate({ language: target, file });
  }

  async function onView(language: PrivacyNoticeLanguage, format: PrivacyNoticeFormat) {
    if (preview?.language === language) {
      setPreview(null);
      return;
    }
    try {
      const blob = await api.blob(`${ENDPOINT}/${language}`);
      setError(null);
      if (format === PrivacyNoticeFormat.MARKDOWN) {
        setPreview({ language, text: await blob.text() });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `privacy-notice-${language}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (caught) {
      failed(caught);
    }
  }

  async function onRemove(language: PrivacyNoticeLanguage) {
    const last = enabled && files.length === 1;
    const ok = await confirm({
      title: `Delete the ${PRIVACY_NOTICE_LANGUAGES[language]} file?`,
      body: (
        <p>
          {last
            ? 'It is the only one, so the notice is withdrawn and its link disappears.'
            : 'The file is not kept. To bring it back you have to upload it again.'}
        </p>
      ),
      confirmLabel: 'Delete',
    });
    if (ok) remove.mutate(language);
  }

  return (
    <Card
      title="Privacy Notice"
      description="Your organisation’s own text about the data in this system."
      actions={enabled ? <Badge tone="good">Published</Badge> : <Badge>Not published</Badge>}
    >
      <div className="space-y-4">
        <p className="text-sm text-[var(--color-content-muted)]">
          Once published, it is linked from the sign-in screen, the profile menu and the account
          page.{' '}
          <strong className="font-medium text-[var(--color-content)]">
            It can be read without signing in
          </strong>
          , so put nothing confidential in it. PDF up to 5 MB, or Markdown (.md) up to 256 KB.
        </p>

        <input
          ref={picker}
          type="file"
          accept=".pdf,.md,.markdown"
          className="hidden"
          aria-label="Privacy notice file"
          onChange={(event) => void onPicked(event)}
        />

        <ul className="divide-y divide-[var(--color-border-subtle)] border-y border-[var(--color-border-subtle)]">
          {LANGUAGES.map((language) => {
            const file = files.find((candidate) => candidate.language === language);
            const uploading = upload.isPending && target === language;
            return (
              <li key={language} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="w-16 text-sm">{PRIVACY_NOTICE_LANGUAGES[language]}</span>
                <span className="min-w-0 flex-1 basis-40 text-xs text-[var(--color-content-muted)]">
                  {file ? (
                    <>
                      <span
                        className="block truncate text-sm text-[var(--color-content)]"
                        title={file.filename}
                      >
                        {file.filename}
                      </span>
                      {fileSize(file.size)} · {formatDateTime(file.uploadedAt)}
                    </>
                  ) : (
                    'No file'
                  )}
                </span>
                <span className="flex items-center gap-1">
                  {file && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void onView(language, file.format)}
                      >
                        {file.format === PrivacyNoticeFormat.PDF
                          ? 'Download'
                          : preview?.language === language
                            ? 'Close preview'
                            : 'Preview'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void onRemove(language)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={uploading}
                    disabled={busy}
                    onClick={() => choose(language)}
                  >
                    {file ? 'Replace' : 'Upload'}
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>

        {preview && (
          <div
            lang={preview.language}
            className="max-h-96 overflow-y-auto rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5"
          >
            <Markdown text={preview.text} />
          </div>
        )}

        {error && <Alert>{error}</Alert>}

        <div className="flex justify-end">
          <Button
            type="button"
            variant={enabled ? 'secondary' : 'primary'}
            loading={publish.isPending}
            disabled={busy || (!enabled && files.length === 0)}
            onClick={() => publish.mutate(!enabled)}
          >
            {enabled ? 'Withdraw' : 'Publish'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
