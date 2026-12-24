/**
 * The organisation's own privacy notice.
 *
 * Whoever runs an installation answers for the data in it and has to tell their
 * people about it. They upload the text they wrote; the application only shows it.
 */

/** One file per language. The labels are what the readers of each expect to see. */
export const PRIVACY_NOTICE_LANGUAGES = { en: 'English', tr: 'Türkçe' } as const;
export type PrivacyNoticeLanguage = keyof typeof PRIVACY_NOTICE_LANGUAGES;

export const PrivacyNoticeFormat = { PDF: 'PDF', MARKDOWN: 'MARKDOWN' } as const;
export type PrivacyNoticeFormat = (typeof PrivacyNoticeFormat)[keyof typeof PrivacyNoticeFormat];

export const PRIVACY_NOTICE_MAX_PDF_BYTES = 5 * 1024 * 1024;
/** Drawn in the reader's browser, so far smaller; the sample text is 5 KB. */
export const PRIVACY_NOTICE_MAX_MARKDOWN_BYTES = 256 * 1024;

export interface PrivacyNoticeSettings {
  /** Off by default: an uploaded file is a draft until somebody publishes it. */
  enabled: boolean;
  updatedAt: string | null;
  updatedById: string | null;
}

export const DEFAULT_PRIVACY_NOTICE_SETTINGS: PrivacyNoticeSettings = {
  enabled: false,
  updatedAt: null,
  updatedById: null,
};

/** What anybody may see, signed in or not. Empty while nothing is published. */
export interface PublishedPrivacyNotice {
  items: { language: PrivacyNoticeLanguage; format: PrivacyNoticeFormat; uploadedAt: string }[];
}

export interface PrivacyNoticeAdminView {
  enabled: boolean;
  files: {
    language: PrivacyNoticeLanguage;
    format: PrivacyNoticeFormat;
    filename: string;
    size: number;
    uploadedAt: string;
  }[];
}
