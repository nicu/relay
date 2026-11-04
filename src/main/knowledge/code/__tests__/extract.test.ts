// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  ItemExtractor,
  ItemOutput,
} from '../../../../shared/knowledge/types';
import { createCodeExtractors, fileKind } from '../index';
import {
  APPSETTINGS,
  ENV,
  PAGE,
  PAYMENTS_YAML,
  REFUNDS,
  SERVICE,
  file,
} from './sources';

vi.mock('electron', () => {
  throw new Error('Code extractors run in a utility process: no Electron.');
});

let extractor: ItemExtractor;
beforeAll(async () => {
  extractor = (await createCodeExtractors()).items[0];
});

function extract(path: string, text: string): ItemOutput {
  const output = extractor.extract(file(path, text));
  for (const one of output.code ?? []) {
    expect([one.repo, one.rev, one.path]).toEqual(['relay-web', 'HEAD', path]);
  }
  return output;
}

/** Evidence as one line each: `19 call sendPaymentReceipt in TravelProtectionService.complete`. */
const lines = (output: ItemOutput) =>
  (output.code ?? []).map(
    (one) =>
      `${one.line} ${one.kind} ${one.detail}` +
      (one.value === undefined ? '' : ` = ${one.value}`) +
      (one.symbol ? ` in ${one.symbol}` : ''),
  );

describe('TypeScript', () => {
  it('reads a service: its calls, constants, concept and doc comments', () => {
    const output = extract('src/travel/TravelProtectionService.ts', SERVICE);
    expect(lines(output)).toEqual([
      '19 call sendPaymentReceipt in TravelProtectionService.complete',
      '27 call computeTotal in TravelProtectionService.getTotal',
      '31 value REFUND_WINDOW_DAYS = 30',
      '32 value SUPPORTED_BRANDS = ["visa","mastercard"]',
    ]);
    expect(output.candidates).toEqual([
      { name: 'Travel', origin: 'folder', path: 'relay-web:src/travel/**' },
      {
        name: 'Travel protection',
        origin: 'identifier',
        path: 'relay-web:src/travel/TravelProtectionService.ts',
      },
    ]);
    expect(output.passages).toEqual([
      {
        locator: 'symbol:TravelProtectionService',
        kind: 'code-comment',
        headingPath: [],
        text: 'Sells travel protection with a booking.\n\nOnly the payment receipt is sent; see ReceiptSender.',
        author: null,
        writtenAt: Date.parse('2026-10-05T09:00:00Z'),
      },
      {
        locator: 'symbol:TravelProtectionService.complete',
        kind: 'code-comment',
        headingPath: [],
        text: 'Completes the purchase.',
        author: null,
        writtenAt: Date.parse('2026-10-05T09:00:00Z'),
      },
    ]);
  });

  it('reads a React page behind flags: a wrapper, a constant, LaunchDarkly', () => {
    const output = extract('src/checkout/CheckoutPage.tsx', PAGE);
    expect(lines(output)).toEqual([
      '5 guard checkout.newFlow in CheckoutPage',
      '10 guard FLAGS.EXPRESS_PAY in CheckoutPage',
      '11 guard dark-checkout in CheckoutPage',
      '12 call submitPayment in CheckoutPage',
    ]);
    expect(output.candidates).toEqual([
      { name: 'Checkout', origin: 'folder', path: 'relay-web:src/checkout/**' },
      {
        name: 'Checkout',
        origin: 'identifier',
        path: 'relay-web:src/checkout/CheckoutPage.tsx',
      },
    ]);
    expect(output.passages).toEqual([]);
  });

  it('counts a flag check only in a condition, and with a constant name', () => {
    const output = extract(
      'src/cart.ts',
      `export function cart(user: User) {
  const on = flags.isOn('cart.v2');
  if (flags.isOn(user.flag)) open();
  return isEnabled('cart.v3') || unleash.isEnabled("cart.v4") ? 1 : 0;
}
`,
    );
    expect(lines(output)).toEqual([
      '2 call isOn in cart',
      '3 call isOn in cart',
      '3 call open in cart',
      '4 guard cart.v3 in cart',
      '4 guard cart.v4 in cart',
    ]);
  });

  it('reads email templates from the calls that send them', () => {
    const output = extract(
      'src/emails/sender.ts',
      `export async function sendPolicy(to: string) {
  await sendEmail('travel-protection-policy', to);
  await mailer.send({ to });
  notify('user@example.com');
  render('emails/payment-receipt');
  console.log('email-sent');
}
`,
    );
    expect(lines(output)).toEqual([
      '2 call sendEmail in sendPolicy',
      '2 template travel-protection-policy in sendPolicy',
      '3 call send in sendPolicy',
      '4 call notify in sendPolicy',
      '5 call render in sendPolicy',
      '5 template emails/payment-receipt in sendPolicy',
    ]);
    expect(output.candidates).toEqual([
      { name: 'Emails', origin: 'folder', path: 'relay-web:src/emails/**' },
      {
        name: 'Policy',
        origin: 'identifier',
        path: 'relay-web:src/emails/sender.ts',
      },
    ]);
  });

  it('names acronyms in declarations, and leaves what is not exported', () => {
    const output = extract(
      'src/checkout/threeds/redirect.ts',
      `export class ThreeDSRedirect {}
export interface PaymentOptions {}
export enum CardBrand { Visa = 'visa' }
class Hidden {}
export const sendPaymentReceipt = async () => deliver();
`,
    );
    expect(
      output.candidates?.map((one) => `${one.origin}: ${one.name}`),
    ).toEqual([
      'identifier: 3DS redirect',
      'identifier: Card brand',
      'folder: Checkout',
      'identifier: Payment',
      'identifier: Payment receipt',
      'folder: Threeds',
    ]);
    expect(lines(output)).toEqual(['5 call deliver in sendPaymentReceipt']);
  });
});

describe('C#', () => {
  it('reads a service: gates, flag checks, constants, templates, calls and docs', () => {
    const output = extract('Payments/Refunds/RefundService.cs', REFUNDS);
    expect(lines(output)).toEqual([
      '10 guard NewCheckout in RefundService',
      '13 value RefundWindowDays = 30 in RefundService',
      '14 value Brands = ["visa","mastercard","amex"] in RefundService',
      '19 guard FeatureFlags.InstantRefunds in RefundService.Refund',
      '22 guard NewCheckout in RefundService.Refund',
      '24 call Render in RefundService.Refund',
      '24 template RefundConfirmation in RefundService.Refund',
      '27 call ReverseCharge in RefundService.Refund',
      '28 guard instant-refunds in RefundService.Refund',
      '29 guard LegacyRefunds in RefundService.Refund',
    ]);
    expect(output.candidates).toEqual([
      { name: 'Payments', origin: 'folder', path: 'relay-web:Payments/**' },
      {
        name: 'Refund',
        origin: 'identifier',
        path: 'relay-web:Payments/Refunds/RefundService.cs',
      },
      {
        name: 'Refunds',
        origin: 'folder',
        path: 'relay-web:Payments/Refunds/**',
      },
    ]);
    expect(
      output.passages?.map((one) => [one.locator, one.kind, one.text]),
    ).toEqual([
      [
        'symbol:RefundService',
        'code-comment',
        'Refunds a booking within the Window.',
      ],
      ['symbol:RefundService.Refund', 'code-comment', 'Refunds it.'],
    ]);
  });

  it('reads `const int RefundWindowDays = 30` and other literal fields', () => {
    const output = extract(
      'src/Acme.Refunds/RefundPolicy.cs',
      `namespace Acme.Refunds
{
    public static class RefundPolicy
    {
        public const int RefundWindowDays = 30;
        public const decimal Fee = -0.5m;
        public const string Template = @"refund-""policy""";
        internal static readonly IReadOnlyList<string> Brands = new List<string> { "visa", "amex" };
        public static readonly TimeSpan Window = TimeSpan.FromDays(RefundWindowDays);
        public readonly int NotStatic = 3;
    }
}
`,
    );
    expect(lines(output)).toEqual([
      '5 value RefundWindowDays = 30 in RefundPolicy',
      '6 value Fee = -0.5 in RefundPolicy',
      '7 value Template = "refund-\\"policy\\"" in RefundPolicy',
      '8 value Brands = ["visa","amex"] in RefundPolicy',
    ]);
    expect(output.candidates?.map((one) => one.name)).toEqual([
      'Refund policy',
      'Refunds',
    ]);
  });
});

describe('Config', () => {
  it('reads appsettings: values at dotted paths, FeatureManagement entries as flags', () => {
    expect(
      lines(extract('src/Api/appsettings.Production.json', APPSETTINGS)),
    ).toEqual([
      '2 value Logging.LogLevel.Default = "Warning"',
      '5 value FeatureManagement.NewCheckout = true',
      '6 value FeatureManagement.InstantRefunds = {"EnabledFor":[{"Name":"Percentage","Parameters":{"Value":50}}]}',
      '10 value Payments.Brands = ["visa","amex"]',
      '10 value Payments.TimeoutSeconds = 20',
    ]);
  });

  it('reads other JSON without reading FeatureManagement as flags', () => {
    expect(
      lines(
        extract(
          'config/flags.json',
          '{"FeatureManagement": {"A": {"On": true}}, "list": [{"x": 1}]}',
        ),
      ),
    ).toEqual(['1 value FeatureManagement.A.On = true']);
  });

  it('reads YAML: lists of scalars, flow lists and mappings, block text', () => {
    expect(lines(extract('config/payments.yaml', PAYMENTS_YAML))).toEqual([
      '3 value threeDS.brands = ["visa","mastercard","amex"]',
      '7 value threeDS.challenge = "always"',
      '8 value threeDS.timeout = 20',
      '13 value retries = [1,2,5]',
      '14 value limits.currency = "EUR"',
      '14 value limits.daily = 1000',
      '15 value notice = "Cards are checked.\\nTwice.\\n"',
      '18 value empty = null',
    ]);
  });

  it('reads .env: every key a string, quotes and comments as the shell has them', () => {
    expect(lines(extract('.env.production', ENV))).toEqual([
      '2 value API_URL = "https://api.example.com"',
      '3 value REFUND_WINDOW_DAYS = "30"',
      '4 value FEATURE_NEW_CHECKOUT = "true"',
      '5 value GREETING = "hello # not a comment"',
    ]);
  });

  it('reads a template file as one template, by its base name', () => {
    const output = extract(
      'src/emails/templates/travel-protection-policy.mjml',
      '<mjml><mj-body>Your policy</mj-body></mjml>\n',
    );
    expect(output).toEqual({
      code: [
        {
          repo: 'relay-web',
          rev: 'HEAD',
          path: 'src/emails/templates/travel-protection-policy.mjml',
          line: 1,
          symbol: null,
          kind: 'template',
          detail: 'travel-protection-policy',
        },
      ],
    });
  });
});

describe('What is read', () => {
  it('knows each file by its path', () => {
    expect(
      [
        'src/a.ts',
        'src/b.tsx',
        'src/c.mjs',
        'Api/Controller.cs',
        'appsettings.json',
        'appsettings.Development.json',
        'config/a.json',
        'config/a.yml',
        '.env',
        'deploy/.env.staging',
        'Views/Emails/Receipt.cshtml',
        'Views/Home/Index.cshtml',
        'mail/receipt.hbs',
        'package.json',
        'tsconfig.app.json',
        '.github/workflows/ci.yml',
        'node_modules/x/index.js',
        'dist/app.min.js',
        'README.md',
      ].map((path) => `${path}: ${fileKind(path)}`),
    ).toEqual([
      'src/a.ts: typescript',
      'src/b.tsx: tsx',
      'src/c.mjs: tsx',
      'Api/Controller.cs: csharp',
      'appsettings.json: appsettings',
      'appsettings.Development.json: appsettings',
      'config/a.json: json',
      'config/a.yml: yaml',
      '.env: env',
      'deploy/.env.staging: env',
      'Views/Emails/Receipt.cshtml: template',
      'Views/Home/Index.cshtml: null',
      'mail/receipt.hbs: template',
      'package.json: null',
      'tsconfig.app.json: null',
      '.github/workflows/ci.yml: null',
      'node_modules/x/index.js: null',
      'dist/app.min.js: null',
      'README.md: null',
    ]);
  });

  it('skips deleted files and files over 256 KB', () => {
    const deleted = file('src/a.ts', SERVICE);
    (deleted.content as { deleted?: boolean }).deleted = true;
    expect(extractor.extract(deleted)).toEqual({});
    const big = `export const BIG = 1;\n${'// filler\n'.repeat(27_000)}`;
    expect(extractor.extract(file('src/big.ts', big))).toEqual({});
    expect(
      lines(extractor.extract(file('src/ok.ts', big.slice(0, 200_000)))),
    ).toEqual(['1 value BIG = 1']);
  });

  it('gives the same output for the same blob at another path or revision', () => {
    const first = extractor.extract(file('src/travel/a.ts', SERVICE));
    const again = extractor.extract(
      file('src/travel/a.ts', SERVICE, { blob: 'other' }),
    );
    expect(again).toEqual(first);
    const tagged = extractor.extract(
      file('src/travel/a.ts', SERVICE, { rev: 'v2.2.0' }),
    );
    expect(tagged.code?.map((one) => one.rev)).toEqual(
      first.code?.map(() => 'v2.2.0'),
    );
  });

  it('reads code it cannot follow as nothing, without throwing', () => {
    expect(
      lines(extract('src/broken.ts', 'export class {{{ if (( flags.isOn(')),
    ).toEqual([]);
  });
});
