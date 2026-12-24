import type { ComponentProps } from 'react';
import { noticeHref, usePrivacyNotice } from './privacy-notice';

/** Nothing at all until an administrator has published a notice. */
export function PrivacyNoticeLink({
  className,
  ...props
}: Pick<ComponentProps<'a'>, 'className' | 'role' | 'onClick'>) {
  const notice = usePrivacyNotice();
  const href = noticeHref(notice.data?.items ?? []);
  if (!href) return null;
  // A tab of its own, so a half-typed sign-in is still there afterwards.
  return (
    <a {...props} href={href} target="_blank" rel="noopener" className={className}>
      Privacy notice
    </a>
  );
}
