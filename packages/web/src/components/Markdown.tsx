import { Fragment, type ReactNode } from 'react';
import { lexer, type Token, type Tokens } from 'marked';

/**
 * Markdown as React elements.
 *
 * The library only reads the text; nothing here writes HTML, so a file cannot
 * bring markup or script of its own. HTML in it is shown as the text it is.
 */
export function Markdown({ text }: { text: string }) {
  return <div className="space-y-4 text-sm leading-relaxed break-words">{blocks(lexer(text))}</div>;
}

const HEADING = [
  'text-2xl font-semibold tracking-tight',
  'pt-4 text-lg font-semibold tracking-tight',
  'pt-2 text-base font-semibold',
  'text-sm font-semibold',
  'text-sm font-semibold',
  'text-sm font-semibold',
];

function blocks(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => <Fragment key={index}>{block(token)}</Fragment>);
}

function block(token: Token): ReactNode {
  switch (token.type) {
    case 'space':
    case 'def':
      return null;
    case 'heading': {
      const { depth, tokens } = token as Tokens.Heading;
      const Tag = `h${depth}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      return <Tag className={HEADING[depth - 1]}>{inline(tokens)}</Tag>;
    }
    case 'paragraph':
      return <p>{inline((token as Tokens.Paragraph).tokens)}</p>;
    case 'hr':
      return <hr className="border-[var(--color-border-subtle)]" />;
    case 'blockquote':
      return (
        <blockquote className="space-y-3 border-l-2 border-[var(--color-border-strong)] pl-4 text-[var(--color-content-muted)]">
          {blocks((token as Tokens.Blockquote).tokens)}
        </blockquote>
      );
    case 'code':
      return (
        <pre className="overflow-x-auto rounded-md bg-[var(--color-surface-overlay)] p-3 font-mono text-xs">
          {(token as Tokens.Code).text}
        </pre>
      );
    case 'list': {
      const { ordered, start, items } = token as Tokens.List;
      const content = items.map((item, index) => (
        <li key={index} className="space-y-2">
          {blocks(item.tokens)}
        </li>
      ));
      return ordered ? (
        <ol start={start || 1} className="list-decimal space-y-1.5 pl-6">
          {content}
        </ol>
      ) : (
        <ul className="list-disc space-y-1.5 pl-6">{content}</ul>
      );
    }
    case 'table': {
      const { header, rows } = token as Tokens.Table;
      const cell = 'border border-[var(--color-border-subtle)] px-3 py-2 align-top';
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-[var(--color-surface-overlay)]">
              <tr>
                {header.map((column, index) => (
                  <th
                    key={index}
                    scope="col"
                    className={cell}
                    style={{ textAlign: column.align ?? undefined }}
                  >
                    {inline(column.tokens)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {row.map((column, position) => (
                    <td
                      key={position}
                      className={cell}
                      style={{ textAlign: column.align ?? undefined }}
                    >
                      {inline(column.tokens)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'html':
      return isComment(token.raw) ? null : (
        <p className="whitespace-pre-wrap">{token.raw.trim()}</p>
      );
    default:
      // What a tight list item holds: inline text where a block would be.
      return inline([token]);
  }
}

function inline(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => <Fragment key={index}>{piece(token)}</Fragment>);
}

function piece(token: Token): ReactNode {
  switch (token.type) {
    case 'text': {
      const { text, tokens } = token as Tokens.Text;
      return tokens ? inline(tokens) : decodeEntities(text);
    }
    case 'strong':
      return <strong className="font-semibold">{inline((token as Tokens.Strong).tokens)}</strong>;
    case 'em':
      return <em>{inline((token as Tokens.Em).tokens)}</em>;
    case 'del':
      return <del>{inline((token as Tokens.Del).tokens)}</del>;
    case 'codespan':
      return (
        <code className="rounded bg-[var(--color-surface-overlay)] px-1 py-0.5 font-mono text-[0.9em]">
          {(token as Tokens.Codespan).text}
        </code>
      );
    case 'br':
      return <br />;
    case 'checkbox':
      return (token as Tokens.Checkbox).checked ? '☑ ' : '☐ ';
    case 'link': {
      const { href, tokens } = token as Tokens.Link;
      // Anything but a web or mail address: a relative link would lead into this
      // application, and javascript: would run in it.
      if (!/^(https?:\/\/|mailto:)/i.test(href)) return inline(tokens);
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--color-accent)] underline"
        >
          {inline(tokens)}
        </a>
      );
    }
    case 'image':
      // The page loads nothing from elsewhere, so what a picture says has to do.
      return (token as Tokens.Image).text;
    case 'html':
      if (isComment(token.raw)) return null;
      return /^<br\s*\/?>$/i.test(token.raw.trim()) ? <br /> : token.raw;
    default:
      return 'text' in token ? String(token.text) : token.raw;
  }
}

function isComment(html: string): boolean {
  return /^\s*<!--[\s\S]*-->\s*$/.test(html);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '©',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

/** The parser leaves these as written; the few people type by hand are enough. */
function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|([a-z]+));/gi, (whole, code?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const point = Number(code);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}
