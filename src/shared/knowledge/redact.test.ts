import { describe, expect, it } from 'vitest';
import { REDACTED, redactSecrets } from './redact';

describe('redacting secrets from files', () => {
  it('replaces secret-named values in .env, keeping the rest', () => {
    expect(
      redactSecrets(
        [
          'STRIPE_SECRET_KEY=sk_live_abc123def456',
          'DB_PASSWORD="hunter2"',
          'API_KEY=',
          'THREEDS_V1_FALLBACK=false',
          'REFUND_WINDOW_DAYS=30',
          'FEATURE_NEW_CHECKOUT=true',
        ].join('\n'),
      ),
    ).toBe(
      [
        `STRIPE_SECRET_KEY=${REDACTED}`,
        `DB_PASSWORD="${REDACTED}"`,
        'API_KEY=',
        'THREEDS_V1_FALLBACK=false',
        'REFUND_WINDOW_DAYS=30',
        'FEATURE_NEW_CHECKOUT=true',
      ].join('\n'),
    );
  });

  it('replaces them in JSON and YAML, line for line', () => {
    const json = [
      '{',
      '  "ConnectionStrings": {',
      '    "Default": "Server=db;Database=app;User Id=sa;Password=P@ss;"',
      '  },',
      '  "Payments": { "ClientSecret": "abc", "TimeoutMs": 20000 },',
      '  "FeatureManagement": { "NewCheckout": true }',
      '}',
    ].join('\n');
    const out = redactSecrets(json);
    expect(out.split('\n')).toHaveLength(7);
    expect(out).toContain(`Password=${REDACTED};`);
    expect(out).toContain('"NewCheckout": true');
    expect(out).toContain(
      `"Payments": { "ClientSecret": "${REDACTED}", "TimeoutMs": 20000 },`,
    );
    expect(
      redactSecrets('payments:\n  apiKey: abcdef\n  brands: [visa, amex]'),
    ).toBe(`payments:\n  apiKey: ${REDACTED}\n  brands: [visa, amex]`);
  });

  it('replaces hard-coded secrets in code, and known token shapes anywhere', () => {
    expect(
      redactSecrets(`export const WEBHOOK_TOKEN = 'abc123';\nconst ttl = 30;`),
    ).toBe(`export const WEBHOOK_TOKEN = '${REDACTED}';\nconst ttl = 30;`);
    expect(redactSecrets('private const string ApiKey = "x-123";')).toBe(
      `private const string ApiKey = "${REDACTED}";`,
    );
    expect(
      redactSecrets('see AKIAABCDEFGHIJKLMNOP and ghp_' + 'a'.repeat(36)),
    ).toBe(`see ${REDACTED} and ${REDACTED}`);
    expect(redactSecrets('url: postgres://admin:s3cret@db:5432/app')).toBe(
      `url: postgres://${REDACTED}@db:5432/app`,
    );
  });

  it('blanks a private key block, keeping its line count', () => {
    const key = [
      '-----BEGIN RSA PRIVATE KEY-----',
      'MIIEow',
      'AbCd',
      '-----END RSA PRIVATE KEY-----',
    ].join('\n');
    expect(redactSecrets(key)).toBe(
      [
        '-----BEGIN RSA PRIVATE KEY-----',
        REDACTED,
        REDACTED,
        '-----END RSA PRIVATE KEY-----',
      ].join('\n'),
    );
  });

  it('leaves ordinary code and prose alone', () => {
    const code = [
      'export class TravelProtectionService {',
      '  complete(order: Order) {',
      '    this.receipts.sendPaymentReceipt(order);',
      '  }',
      '}',
      '// The token bucket refills every second.',
      "const passwordField = form.get('password');",
    ].join('\n');
    expect(redactSecrets(code)).toBe(code);
  });
});
