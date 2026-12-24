import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BRANDING,
  PRIVACY_NOTICE_LANGUAGES,
  PrivacyNoticeFormat,
  type PrivacyNoticeLanguage,
} from '@black-ticket/shared';
import { api, ApiError } from '@/lib/api';
import { Markdown } from '@/components/Markdown';
import { Alert, cx } from '@/components/ui';
import { noticeFileUrl, PRIVACY_NOTICE_KEY, usePrivacyNotice } from './privacy-notice';

/** The organisation's own notice, readable without signing in. */
export function PrivacyNoticePage() {
  const notice = usePrivacyNotice();
  const [chosen, setChosen] = useState<PrivacyNoticeLanguage | null>(null);

  const items = notice.data?.items ?? [];
  const current =
    items.find((item) => item.language === chosen) ??
    items.find((item) => navigator.language.toLowerCase().startsWith(item.language)) ??
    items[0];

  const text = useQuery({
    queryKey: [...PRIVACY_NOTICE_KEY, current?.language, current?.uploadedAt],
    queryFn: () => api.get<string>(`/privacy-notice/${current?.language}`),
    enabled: current?.format === PrivacyNoticeFormat.MARKDOWN,
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 px-6 py-10">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] pb-4">
          <p className="text-sm text-[var(--color-content-muted)]">
            <span className="font-semibold text-[var(--color-content)]">
              {BRANDING.productName}
            </span>
            {' · Privacy notice'}
          </p>
          {items.length > 1 && (
            <div className="flex gap-1">
              {items.map(({ language }) => (
                <button
                  key={language}
                  type="button"
                  lang={language}
                  aria-pressed={language === current?.language}
                  onClick={() => setChosen(language)}
                  className={cx(
                    'rounded-[var(--radius-control)] px-3 py-1 text-xs',
                    language === current?.language
                      ? 'bg-[var(--color-surface-overlay)] text-[var(--color-content)]'
                      : 'text-[var(--color-content-muted)] hover:text-[var(--color-content)]',
                  )}
                >
                  {PRIVACY_NOTICE_LANGUAGES[language]}
                </button>
              ))}
            </div>
          )}
        </header>

        <main lang={current?.language}>
          {notice.isPending || (text.isLoading && !text.data) ? (
            <p className="text-sm text-[var(--color-content-muted)]">Loading…</p>
          ) : notice.isError || text.isError ? (
            <Alert>{describe(notice.error ?? text.error)}</Alert>
          ) : !current ? (
            <p className="text-sm text-[var(--color-content-muted)]">
              No privacy notice is published here.
            </p>
          ) : current.format === PrivacyNoticeFormat.PDF ? (
            <a
              href={noticeFileUrl(current.language)}
              target="_blank"
              rel="noopener"
              className="text-sm text-[var(--color-accent)] underline"
            >
              Open the notice (PDF)
            </a>
          ) : (
            <Markdown text={text.data ?? ''} />
          )}
        </main>
      </div>
    </div>
  );
}

function describe(error: unknown): string {
  return error instanceof ApiError ? error.detail : 'Could not reach the server.';
}
