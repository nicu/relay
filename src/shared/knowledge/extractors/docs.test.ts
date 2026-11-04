import { describe, expect, it } from 'vitest';
import { ADR } from '../../../test/knowledge/text/items';
import type { ItemOf } from '../types';
import { docs, headingSlug, inlineText, isAdr, markdownPassages } from './docs';

const README = `---
title: Payments
---
# Payments

How payments work. See [the runbook](https://wiki.example.com/runbook)
for **incidents**.

<div align="center">
  <img src="logo.png">
</div>

Brands
------

1. Amex cards must go through 3DS.
2. Visa:
   - frictionless when allowed
   - challenged otherwise

   continued under Visa.

After the list.

| Brand | 3DS |
| ----- | --- |
| Amex  | required |

\`\`\`yaml
brands: [visa, amex]
\`\`\`

## Brands

* [ ] Add Diners.

---
import Tabs from '@theme/Tabs';
`;

const read = (path: string, text: string) =>
  markdownPassages(path, text, { kind: 'doc', author: null, writtenAt: 0 }).map(
    (one) => `${one.locator} [${one.headingPath.join(' › ')}] ${one.text}`,
  );

const file = (
  path: string,
  rev = 'HEAD',
  text = README,
): ItemOf<'git.file'> => ({
  ...ADR,
  id: `git:relay-web#${rev}/${path}`,
  content: { ...ADR.content, path, rev, text },
});

describe('docs', () => {
  it('splits Markdown into paragraphs, list items and table rows, skipping code, HTML and front matter', () => {
    expect(read('README.md', README)).toEqual([
      'README.md#payments/0 [] How payments work. See the runbook for incidents.',
      'README.md#brands/0.0 [Brands] Amex cards must go through 3DS.',
      'README.md#brands/0.1 [Brands] Visa: continued under Visa.',
      'README.md#brands/0.1.0 [Brands] frictionless when allowed',
      'README.md#brands/0.1.1 [Brands] challenged otherwise',
      'README.md#brands/1 [Brands] After the list.',
      'README.md#brands/2/row1 [Brands] Brand: Amex · 3DS: required',
      'README.md#brands-1/0.0 [Brands] Add Diners.',
    ]);
  });

  it('keeps an ADR’s title in the heading path', () => {
    expect(
      docs.extract(ADR).passages?.map((one) => one.headingPath.join(' › ')),
    ).toContain('7. Payment receipt only for travel protection › Decision');
    expect(isAdr('docs/adr/0007-x.md')).toBe(true);
    expect(isAdr('adr/0001.md')).toBe(true);
    expect(isAdr('services/payments/decisions/use-adyen.md')).toBe(true);
    expect(isAdr('docs/guide.md')).toBe(false);
  });

  it('reads only Markdown at HEAD', () => {
    expect(docs.extract(file('docs/payments.mdx')).passages).toHaveLength(8);
    expect(docs.extract(file('docs/payments.md', 'v2.3.0'))).toEqual({});
    expect(docs.extract(file('src/payments.ts'))).toEqual({});
  });

  it('names sections as GitHub anchors them', () => {
    expect(headingSlug('7. Payment receipt — only!')).toBe(
      '7-payment-receipt--only',
    );
    expect(
      inlineText('Use `sendPaymentReceipt()` and ![logo](x.png) <br/>'),
    ).toBe('Use sendPaymentReceipt() and logo');
  });
});
