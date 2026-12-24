import { useQuery } from '@tanstack/react-query';
import {
  PrivacyNoticeFormat,
  type PrivacyNoticeLanguage,
  type PublishedPrivacyNotice,
} from '@black-ticket/shared';
import { api, BASE_URL } from '@/lib/api';

export const PRIVACY_NOTICE_KEY = ['privacy-notice'] as const;

/** Asked for before anyone is signed in. If it fails, the link is simply left out. */
export function usePrivacyNotice() {
  return useQuery({
    queryKey: PRIVACY_NOTICE_KEY,
    queryFn: () => api.get<PublishedPrivacyNotice>('/privacy-notice'),
    retry: false,
    staleTime: 60_000,
  });
}

export const noticeFileUrl = (language: PrivacyNoticeLanguage) =>
  `${BASE_URL}/privacy-notice/${language}`;

/** The page, or the file itself when a single PDF is all the page could offer. */
export function noticeHref(items: PublishedPrivacyNotice['items']): string | null {
  const [first, second] = items;
  if (!first) return null;
  return !second && first.format === PrivacyNoticeFormat.PDF
    ? noticeFileUrl(first.language)
    : '/privacy';
}
