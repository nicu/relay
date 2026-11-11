import { describe, expect, it } from 'vitest';
import { decodeEntities, htmlToMarkdown, looksLikeHtml } from './html';

const PAGE = `<!doctype html>
<html><head><title>Supplier portal &amp; spec</title>
<style>body { color: red }</style><script>alert('x')</script></head>
<body>
<header><nav><a href="/">Home</a> <a href="/docs">Docs</a></nav></header>
<main>
  <h1>Supplier portal</h1>
  <p>Suppliers keep their <b>own</b> prices &mdash; see <a href="/csv">the CSV format</a>.</p>
  <h2>Price lists</h2>
  <ul>
    <li><p>Upload a CSV</p></li>
    <li>Rows that fail
      <ol><li>are reported</li><li>by line</li></ol>
    </li>
  </ul>
  <table>
    <tr><th>Column</th><th>Required</th></tr>
    <tr><td>sku</td><td>yes</td></tr>
  </table>
  <pre><code>price,currency
12.40,EUR</code></pre>
</main>
<aside>Related posts</aside>
<footer>© Northwind</footer>
</body></html>`;

describe('htmlToMarkdown', () => {
  const page = htmlToMarkdown(PAGE, 'https://docs.example.com/portal/spec');

  it('keeps the main content as Markdown: headings, paragraphs, lists, tables, code', () => {
    expect(page.markdown).toBe(
      [
        '# Supplier portal',
        '',
        'Suppliers keep their own prices — see [the CSV format](https://docs.example.com/csv).',
        '',
        '## Price lists',
        '',
        '- Upload a CSV',
        '- Rows that fail',
        '  1. are reported',
        '  2. by line',
        '',
        '| Column | Required |',
        '| --- | --- |',
        '| sku | yes |',
        '',
        '```',
        'price,currency',
        '12.40,EUR',
        '```',
      ].join('\n'),
    );
  });

  it('drops scripts, styles, navigation, sidebars and footers', () => {
    expect(page.markdown).not.toMatch(/alert|color: red|Home|Related posts|©/);
  });

  it('takes the title from <title>, else the first heading', () => {
    expect(page.title).toBe('Supplier portal & spec');
    expect(
      htmlToMarkdown('<body><h2>Only heading</h2><p>x</p></body>').title,
    ).toBe('Only heading');
  });

  it('knows a sign-in page', () => {
    const login = htmlToMarkdown(
      '<body><form><input type="password"></form><p>Sign in</p></body>',
    );
    expect(login.signIn).toBe(true);
  });

  it('decodes entities and tells HTML from Markdown', () => {
    expect(decodeEntities('a &lt;b&gt; &#39;c&#x27; &unknown;')).toBe(
      "a <b> 'c' &unknown;",
    );
    expect(looksLikeHtml(PAGE)).toBe(true);
    expect(looksLikeHtml('# Title\n\nA paragraph.')).toBe(false);
  });
});
