import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe('showing an uploaded Markdown file', () => {
  it('draws what a notice is made of', () => {
    const page = html(
      [
        '# Aydınlatma metni',
        '',
        '**Kimin** verisi, `[kurum]`; R&amp;D &lt;b&gt;.',
        '',
        '- bir',
        '- iki',
        '',
        '| Veri | Süre |',
        '|---|---|',
        '| Oturum | 30 gün |',
        '',
        '> Uyarı',
      ].join('\n'),
    );
    expect(page).toMatch(/<h1[^>]*>Aydınlatma metni<\/h1>/);
    expect(page).toMatch(/<strong[^>]*>Kimin<\/strong> verisi/);
    expect(page).toContain('R&amp;D &lt;b&gt;.');
    expect(page.match(/<li/g)).toHaveLength(2);
    expect(page).toMatch(/<th [^>]*>Veri<\/th>/);
    expect(page).toMatch(/<td [^>]*>30 gün<\/td>/);
    expect(page).toContain('<blockquote');
  });

  it('shows HTML as text instead of running it', () => {
    const page = html('<script>alert(1)</script>\n\nText <img src=x onerror=alert(1)> here');
    expect(page).not.toMatch(/<(script|img)/);
    expect(page).toContain('&lt;script&gt;');
    expect(page).toContain('&lt;img');
  });

  it('links only to the web and to mail', () => {
    const page = html(
      '[a](javascript:alert(1)) [b](/admin/users) [c](data:text/html,x) [d](https://kvkk.gov.tr) <dpo@example.com>',
    );
    expect(page.match(/href="[^"]*"/g)).toEqual([
      'href="https://kvkk.gov.tr"',
      'href="mailto:dpo@example.com"',
    ]);
    expect(page).toContain('rel="noopener noreferrer"');
  });

  it('loads no pictures and leaves comments out', () => {
    const page = html('![our logo](https://tracker.example/x.png)\n\n<!-- internal: ask legal -->');
    expect(page).toContain('our logo');
    expect(page).not.toContain('tracker.example');
    expect(page).not.toContain('ask legal');
  });
});
