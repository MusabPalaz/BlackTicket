import { PRIVACY_NOTICE_MAX_MARKDOWN_BYTES, PrivacyNoticeFormat } from '@black-ticket/shared';

const PDF_SIGNATURE = Buffer.from('%PDF-');
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
/** Control characters other than tab, line feed, form feed and carriage return. */
// eslint-disable-next-line no-control-regex
const BINARY = /[\u0000-\u0008\u000b\u000e-\u001f]/;

export type NoticeFile =
  { ok: true; format: PrivacyNoticeFormat; content: Buffer } | { ok: false; reason: string };

/**
 * What an uploaded file is, read from its content.
 *
 * The name only has to agree with it: a browser's content type and an extension
 * are both the sender's claim, and the format decides how the file is served.
 */
export function readNoticeFile(filename: string, content: Buffer): NoticeFile {
  if (content.length === 0) return { ok: false, reason: 'The file is empty.' };

  if (content.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
    return /\.pdf$/i.test(filename)
      ? { ok: true, format: PrivacyNoticeFormat.PDF, content }
      : { ok: false, reason: 'This is a PDF, but its name does not end in .pdf.' };
  }

  if (!/\.(md|markdown)$/i.test(filename)) {
    return {
      ok: false,
      reason: /\.pdf$/i.test(filename)
        ? 'The name ends in .pdf, but the file is not a PDF.'
        : 'Only PDF and Markdown (.md) files can be uploaded.',
    };
  }
  if (content.length > PRIVACY_NOTICE_MAX_MARKDOWN_BYTES) {
    return {
      ok: false,
      reason: `A Markdown file can be ${PRIVACY_NOTICE_MAX_MARKDOWN_BYTES / 1024} KB at most.`,
    };
  }

  const text = content.subarray(0, 3).equals(UTF8_BOM) ? content.subarray(3) : content;
  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(text);
  } catch {
    return { ok: false, reason: 'The file is not saved as UTF-8. Save it as UTF-8 and try again.' };
  }
  if (BINARY.test(decoded)) return { ok: false, reason: 'The file is not a text file.' };
  if (!decoded.trim()) return { ok: false, reason: 'The file is empty.' };
  return { ok: true, format: PrivacyNoticeFormat.MARKDOWN, content: text };
}

/** The last part of the name, without what could break a line in a log or a list. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).at(-1) ?? '';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(-200);
}
