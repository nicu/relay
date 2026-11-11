// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { decodeWords, parseEml } from '../eml';
import { decodeEntities, htmlToText } from '../html';

vi.mock('electron', () => {
  throw new Error('capture reading needs no Electron');
});

describe('HTML to text', () => {
  it('keeps the words: paragraphs, lines, list items, links that say something else', () => {
    const html = `<html><head><title>x</title><style>p{color:red}</style></head>
      <body><p>Hi&nbsp;Alex,</p><p>Totals are <b>off</b> on
      <a href="https://jira.example/browse/PAY-12">PAY-12</a>.<br>See <a href="https://x.example/report">the report</a></p>
      <ul><li>One</li><li>Two &amp; three</li></ul>
      <script>alert(1)</script><img src="https://tracker.example/pixel.gif"></body></html>`;
    expect(htmlToText(html)).toBe(
      [
        'Hi Alex,',
        '',
        'Totals are off on PAY-12.',
        'See the report (https://x.example/report)',
        '',
        '- One',
        '- Two & three',
      ].join('\n'),
    );
  });

  it('keeps preformatted text as written', () => {
    expect(htmlToText('<pre>a  b\n  c</pre>')).toBe('a  b\n  c');
  });

  it('decodes entities by name and number', () => {
    expect(decodeEntities('&lt;&#39;&#x2019;&hellip;&unknown;')).toBe(
      "<'’…&unknown;",
    );
  });
});

const PLAIN = [
  'From: =?UTF-8?B?QW5hIFBvcMOn?= <ana@client.example>',
  'To: Alex <alex@northwind.example>',
  'Subject: =?iso-8859-1?Q?Factura_=E9rronea?= for',
  ' PAY-12',
  'Date: Tue, 4 Nov 2026 10:12:00 +0100',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Totals are off by a cent =E2=80=94 again.=',
  ' Second half.',
].join('\r\n');

describe('an .eml file', () => {
  it('reads its headers (encoded words, folded lines) and its quoted-printable text', () => {
    expect(parseEml(PLAIN)).toEqual({
      from: 'Ana Popç <ana@client.example>',
      to: 'Alex <alex@northwind.example>',
      subject: 'Factura érronea for PAY-12',
      date: 'Tue, 4 Nov 2026 10:12:00 +0100',
      text: 'Totals are off by a cent — again. Second half.',
    });
  });

  it('takes the plain part of an alternative, skipping attachments', () => {
    const raw = [
      'From: Ana <ana@client.example>',
      'Subject: Mixed',
      'Content-Type: multipart/mixed; boundary="outer"',
      '',
      'preamble',
      '--outer',
      'Content-Type: multipart/alternative; boundary=inner',
      '',
      '--inner',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>HTML version</p>',
      '--inner',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from('Plain version ✓').toString('base64'),
      '--inner--',
      '--outer',
      'Content-Type: text/plain',
      'Content-Disposition: attachment; filename="notes.txt"',
      '',
      'attached, not the message',
      '--outer--',
    ].join('\n');
    expect(parseEml(raw).text).toBe('Plain version ✓');
  });

  it('reads an HTML-only message as text', () => {
    const raw = [
      'From: Ana <ana@client.example>',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<div>Line one</div><div>Line <i>two</i></div>',
    ].join('\n');
    expect(parseEml(raw).text).toBe('Line one\nLine two');
  });

  it('decodes adjacent encoded words without the space between them', () => {
    expect(decodeWords('=?utf-8?Q?a?= =?utf-8?Q?b?= c')).toBe('ab c');
  });
});
