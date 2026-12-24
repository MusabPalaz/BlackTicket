import { useRef, type ReactNode } from 'react';
import { BRANDING } from '@black-ticket/shared';
import { SignInBackdrop } from '@/components/brand/SignInBackdrop';
import { PrivacyNoticeLink } from '@/features/privacy/PrivacyNoticeLink';
import { cx } from '@/components/ui';

/**
 * Chrome for the screens you see before the app proper: sign-in, the landing
 * after single sign-on, and the forced password change.
 *
 * There is no panel. The form stands directly on the surface to the left, and
 * the emblem is a backdrop so large that it runs off the right edge. Below `lg`
 * there is no room beside the form, so the emblem moves above it, whole.
 *
 * Where the emblem goes is decided here, by an empty box the backdrop measures;
 * the same goes for the form, which the backdrop keeps clear. Nothing that moves
 * is ever behind a field.
 */
export function AuthLayout({
  title,
  description,
  children,
  footer,
  settled,
  leaving = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Show the emblem already assembled, on every screen but the first. */
  settled?: boolean;
  /** Signed in: the form fades while the backdrop clears. */
  leaving?: boolean;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLElement>(null);

  return (
    <div className="relative isolate flex min-h-full flex-col justify-center overflow-hidden px-6 py-10 lg:pl-[clamp(4rem,9vw,14rem)]">
      <SignInBackdrop slot={slot} form={form} settled={settled} leaving={leaving} />

      <div
        ref={slot}
        aria-hidden="true"
        className="auth-emblem max-lg:mx-auto max-lg:mb-8 max-lg:aspect-[2.09] max-lg:w-full max-lg:max-w-md lg:absolute"
      />

      <main
        ref={form}
        className={cx(
          'relative mx-auto w-full max-w-[21.25rem] transition-opacity duration-300 lg:mx-0',
          leaving && 'opacity-0',
        )}
      >
        <header className="mb-6">
          <p className="text-[2.125rem] leading-tight font-semibold tracking-tight">
            {BRANDING.productName}
          </p>
          <h1 className="mt-4 text-base font-semibold">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-[var(--color-content-muted)]">{description}</p>
          )}
        </header>

        {children}

        <div className="mt-6 space-y-1 text-xs text-[var(--color-content-muted)]">
          {footer && <p>{footer}</p>}
          <p>Authorised access only. Every action is recorded.</p>
          <PrivacyNoticeLink className="inline-block underline hover:text-[var(--color-content)]" />
        </div>
      </main>
    </div>
  );
}
