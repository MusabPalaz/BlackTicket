import { PRIVACY_NOTICE_MAX_MARKDOWN_BYTES } from '@black-ticket/shared';
import { describe, expect, it } from 'vitest';
import { cleanFilename, readNoticeFile } from './notice-file';

const read = (name: string, content: string | Buffer) =>
  readNoticeFile(name, Buffer.isBuffer(content) ? content : Buffer.from(content));

describe('reading an uploaded privacy notice', () => {
  it('takes PDF and Markdown', () => {
    expect(read('Notice.PDF', '%PDF-1.7\n…')).toMatchObject({ ok: true, format: 'PDF' });
    expect(read('aydınlatma.md', '# Aydınlatma metni')).toMatchObject({
      ok: true,
      format: 'MARKDOWN',
    });
  });

  it.each([
    ['a Word file', 'notice.docx', Buffer.from('PK\u0003\u0004')],
    ['a Word file renamed to .md', 'notice.md', Buffer.from('PK\u0003\u0004\u0000')],
    ['a web page', 'notice.html', '<h1>Notice</h1>'],
    ['a web page renamed to .pdf', 'notice.pdf', '<h1>Notice</h1>'],
    ['a PDF renamed to .md', 'notice.md', '%PDF-1.7'],
    ['an empty file', 'notice.md', ''],
    ['nothing but space', 'notice.md', ' \n\n'],
    ['Markdown that is too long', 'notice.md', 'x'.repeat(PRIVACY_NOTICE_MAX_MARKDOWN_BYTES + 1)],
  ])('refuses %s', (_what, name, content) => {
    expect(read(name, content).ok).toBe(false);
  });

  it('asks for UTF-8 instead of showing broken Turkish letters', () => {
    const windows1254 = Buffer.from([0x23, 0x20, 0x4b, 0x69, 0xfe, 0x69]); // "# Kişi"
    expect(read('notice.md', windows1254)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('UTF-8'),
    });
  });

  it('drops the mark Windows editors put in front', () => {
    const file = read('notice.md', '\ufeff# Notice');
    expect(file.ok && file.content.toString()).toBe('# Notice');
  });

  it('keeps only a harmless name', () => {
    expect(cleanFilename('C:\\fakepath\\KVKK metni\r\n\u202e.md')).toBe('KVKK metni.md');
  });
});
