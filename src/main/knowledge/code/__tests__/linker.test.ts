// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildGlossary } from '../../../../shared/knowledge/concepts';
import { project } from '../../../../shared/knowledge/project';
import type {
  CodeEvidenceDraft,
  Correction,
  ItemExtractor,
  SourceItem,
} from '../../../../shared/knowledge/types';
import { issue } from '../../../../test/knowledge/fixture';
import { createCodeExtractors } from '../index';
import { codeConcepts, globPattern } from '../linker';
import {
  APPSETTINGS,
  ENV,
  PAGE,
  PAYMENTS_YAML,
  REFUNDS,
  SERVICE,
  file,
} from './sources';

const glossary = buildGlossary(
  [
    { name: 'Travel protection', origin: 'component' as const },
    { name: '3DS', origin: 'label' as const },
    { name: 'Refund window', origin: 'component' as const },
    { name: 'Checkout', origin: 'component' as const },
    { name: 'Payment receipt', origin: 'label' as const },
    { name: 'Amex', origin: 'label' as const },
  ].map((candidate) => ({ itemId: 'jira:PAY-1', candidate })),
  [
    correction('concept.path', {
      concept: 'concept:checkout',
      path: 'relay-web:src/checkout/**',
    }),
    correction('concept.reject', { concept: 'concept:amex' }),
  ],
);

function correction(kind: string, body: object, at = 1): Correction {
  return {
    id: `c${at}-${kind}`,
    at,
    by: 'acc-sofia',
    body: { kind, ...body } as Correction['body'],
  };
}

const evidence = (
  fields: Partial<Omit<CodeEvidenceDraft, 'conceptIds'>>,
): Omit<CodeEvidenceDraft, 'conceptIds'> => ({
  repo: 'relay-web',
  rev: 'HEAD',
  path: 'src/a.ts',
  line: 1,
  symbol: null,
  kind: 'call',
  detail: 'x',
  ...fields,
});

describe('globPattern', () => {
  it('reads ** across folders and * within one', () => {
    const folder = globPattern('relay-web:src/checkout/**');
    expect(folder.test('relay-web:src/checkout/CheckoutPage.tsx')).toBe(true);
    expect(folder.test('relay-web:src/checkout/threeds/redirect.ts')).toBe(
      true,
    );
    expect(folder.test('relay-web:src/checkouts/a.ts')).toBe(false);
    expect(folder.test('other:src/checkout/a.ts')).toBe(false);
    const one = globPattern('relay-web:src/*.ts');
    expect(one.test('relay-web:src/a.ts')).toBe(true);
    expect(one.test('relay-web:src/x/a.ts')).toBe(false);
    const anywhere = globPattern('relay-web:**/payments.yaml');
    expect(anywhere.test('relay-web:payments.yaml')).toBe(true);
    expect(anywhere.test('relay-web:config/prod/payments.yaml')).toBe(true);
    expect(globPattern('relay-web:src/a.ts').test('relay-web:src/a.ts')).toBe(
      true,
    );
    expect(globPattern('relay-web:src/a.ts').test('relay-web:src/abts')).toBe(
      false,
    );
  });
});

describe('knowledge.code-concepts', () => {
  const linked = (fields: Partial<Omit<CodeEvidenceDraft, 'conceptIds'>>) =>
    codeConcepts.concepts(evidence(fields), glossary);

  it('ties evidence to the concepts its symbol and detail name', () => {
    expect(
      linked({
        symbol: 'TravelProtectionService.complete',
        detail: 'sendPaymentReceipt',
      }),
    ).toEqual(['concept:payment-receipt', 'concept:travel-protection']);
    expect(linked({ kind: 'value', detail: 'REFUND_WINDOW_DAYS' })).toEqual([
      'concept:refund-window',
    ]);
    expect(linked({ kind: 'value', detail: 'threeDS.brands' })).toEqual([
      'concept:3ds',
    ]);
    expect(linked({ kind: 'value', detail: 'ThreeDSecureEnabled' })).toEqual(
      [],
    );
  });

  it('ties evidence to the concepts whose code paths hold its file', () => {
    expect(linked({ path: 'src/checkout/threeds/a.ts', detail: 'go' })).toEqual(
      ['concept:checkout'],
    );
    expect(
      linked({
        path: 'src/checkout/CheckoutPage.tsx',
        symbol: 'CheckoutPage',
        kind: 'guard',
        detail: 'checkout.newFlow',
      }),
    ).toEqual(['concept:checkout']);
    expect(linked({ repo: 'other', path: 'src/checkout/a.ts' })).toEqual([]);
  });

  it('never gives a rejected concept', () => {
    expect(linked({ kind: 'value', detail: 'AMEX_ENABLED' })).toEqual([]);
  });
});

describe('the projection with the code extractors', () => {
  it('finds concepts in code and ties its evidence to them', async () => {
    const extractors = await createCodeExtractors();
    const components: ItemExtractor = {
      id: 'test.components',
      version: 1,
      kinds: ['jira.issue'],
      extract: (item) =>
        item.kind === 'jira.issue'
          ? {
              candidates: [
                ...item.content.components.map((name) => ({
                  name,
                  origin: 'component' as const,
                })),
                ...item.content.labels.map((name) => ({
                  name,
                  origin: 'label' as const,
                })),
              ],
            }
          : {},
    };
    const items: SourceItem[] = [
      issue({
        key: 'TRV-52',
        summary: 'Sell travel protection at checkout',
        components: ['Travel protection'],
      }),
      issue({ key: 'PAY-7', summary: 'Amex through 3DS', labels: ['3DS'] }),
      issue({
        key: 'TRV-55',
        summary: 'Refunds within 14 days',
        components: ['Refund window'],
      }),
      file('src/travel/TravelProtectionService.ts', SERVICE),
      file('src/checkout/CheckoutPage.tsx', PAGE),
      file('Payments/Refunds/RefundService.cs', REFUNDS),
      file('src/Api/appsettings.Production.json', APPSETTINGS),
      file('config/payments.yaml', PAYMENTS_YAML),
      file('.env.production', ENV),
    ];
    const set = project(
      items,
      {
        items: [...extractors.items, components],
        passages: [],
        code: extractors.code,
      },
      [
        correction('concept.add', { name: 'Payments' }),
        correction(
          'concept.path',
          { concept: 'concept:payments', path: 'relay-web:Payments/**' },
          2,
        ),
      ],
    );

    expect(
      set.concepts.map((one) =>
        `${one.id} [${one.origins.join(' ')}] ${one.paths.join(' ')}`.trim(),
      ),
    ).toEqual([
      'concept:3ds [label]',
      'concept:checkout [folder identifier] relay-web:src/checkout/** relay-web:src/checkout/CheckoutPage.tsx',
      'concept:payments [user] relay-web:Payments/**',
      'concept:refund-window [component]',
      'concept:travel-protection [component identifier] relay-web:src/travel/TravelProtectionService.ts',
    ]);

    expect(
      set.code
        .filter((one) => one.conceptIds.length)
        .map(
          (one) =>
            `${one.path}:${one.line} ${one.kind} ${one.detail} → ${one.conceptIds.join(' ')}`,
        )
        .sort(),
    ).toEqual([
      '.env.production:3 value REFUND_WINDOW_DAYS → concept:refund-window',
      '.env.production:4 value FEATURE_NEW_CHECKOUT → concept:checkout',
      'Payments/Refunds/RefundService.cs:10 guard NewCheckout → concept:checkout concept:payments',
      'Payments/Refunds/RefundService.cs:13 value RefundWindowDays → concept:payments concept:refund-window',
      'Payments/Refunds/RefundService.cs:14 value Brands → concept:payments',
      'Payments/Refunds/RefundService.cs:19 guard FeatureFlags.InstantRefunds → concept:payments',
      'Payments/Refunds/RefundService.cs:22 guard NewCheckout → concept:checkout concept:payments',
      'Payments/Refunds/RefundService.cs:24 call Render → concept:payments',
      'Payments/Refunds/RefundService.cs:24 template RefundConfirmation → concept:payments',
      'Payments/Refunds/RefundService.cs:27 call ReverseCharge → concept:payments',
      'Payments/Refunds/RefundService.cs:28 guard instant-refunds → concept:payments',
      'Payments/Refunds/RefundService.cs:29 guard LegacyRefunds → concept:payments',
      'config/payments.yaml:3 value threeDS.brands → concept:3ds',
      'config/payments.yaml:7 value threeDS.challenge → concept:3ds',
      'config/payments.yaml:8 value threeDS.timeout → concept:3ds',
      'src/Api/appsettings.Production.json:10 value Payments.Brands → concept:payments',
      'src/Api/appsettings.Production.json:10 value Payments.TimeoutSeconds → concept:payments',
      'src/Api/appsettings.Production.json:5 value FeatureManagement.NewCheckout → concept:checkout',
      'src/checkout/CheckoutPage.tsx:10 guard FLAGS.EXPRESS_PAY → concept:checkout',
      'src/checkout/CheckoutPage.tsx:11 guard dark-checkout → concept:checkout',
      'src/checkout/CheckoutPage.tsx:12 call submitPayment → concept:checkout',
      'src/checkout/CheckoutPage.tsx:5 guard checkout.newFlow → concept:checkout',
      'src/travel/TravelProtectionService.ts:19 call sendPaymentReceipt → concept:travel-protection',
      'src/travel/TravelProtectionService.ts:27 call computeTotal → concept:travel-protection',
      'src/travel/TravelProtectionService.ts:31 value REFUND_WINDOW_DAYS → concept:refund-window concept:travel-protection',
      'src/travel/TravelProtectionService.ts:32 value SUPPORTED_BRANDS → concept:travel-protection',
    ]);

    expect(
      set.passages.map((one) => `${one.itemId} ${one.locator} (${one.kind})`),
    ).toEqual(
      expect.arrayContaining([
        'git:relay-web#HEAD/src/travel/TravelProtectionService.ts symbol:TravelProtectionService (code-comment)',
        'git:relay-web#HEAD/Payments/Refunds/RefundService.cs symbol:RefundService.Refund (code-comment)',
      ]),
    );
  });
});
