// Realistic sources for the code extractors' tests, and git.file items holding them.

import type { ItemOf } from '../../../../shared/knowledge/types';

export function file(
  path: string,
  text: string,
  { rev = 'HEAD', blob = `blob:${path}` } = {},
): ItemOf<'git.file'> {
  return {
    id: `git:relay-web#${rev}/${path}`,
    source: 'git',
    kind: 'git.file',
    occurredAt: Date.parse('2026-10-05T09:00:00Z'),
    author: null,
    content: { repo: 'relay-web', rev, path, blob, text },
  };
}

export const SERVICE = `import { logger } from '../log';
import type { Order } from '../orders';

/**
 * Sells travel protection with a booking.
 *
 * Only the payment receipt is sent; see {@link ReceiptSender}.
 * @param receipts Sends receipts.
 */
export class TravelProtectionService {
  private readonly prices = new Map<string, number>();

  constructor(private receipts: ReceiptSender) {}

  /** Completes the purchase. */
  async complete(order: Order) {
    logger.info('completing', order.id);
    const price = this.prices.get(order.id);
    await this.receipts.sendPaymentReceipt(order, price);
    JSON.stringify(order);
    order.items.map((item) => item.id).filter(Boolean);
    return this.getTotal(order);
  }

  /** Not documented: private. */
  private getTotal(order: Order) {
    return computeTotal(order);
  }
}

export const REFUND_WINDOW_DAYS = 30;
export const SUPPORTED_BRANDS = ['visa', 'mastercard'] as const;
export const internal = 4;
`;

export const PAGE = `import { flags } from '../flags';

export default function CheckoutPage() {
  const total = useTotal();
  if (flags.isOn('checkout.newFlow')) {
    return <NewCheckout total={total} />;
  }
  return (
    <div>
      {isFeatureEnabled(FLAGS.EXPRESS_PAY) && <ExpressPay />}
      {client.variation('dark-checkout', false) ? <Dark /> : null}
      <LegacyCheckout onPay={() => submitPayment(total)} />
    </div>
  );
}
`;

export const REFUNDS = `using Microsoft.FeatureManagement;
using Microsoft.FeatureManagement.Mvc;

namespace Acme.Payments.Refunds;

/// <summary>
/// Refunds a booking within the <see cref="RefundPolicy.Window"/>.
/// </summary>
/// <param name="booking">The booking.</param>
[FeatureGate("NewCheckout")]
public class RefundService : IRefundService
{
    private const int RefundWindowDays = 30;
    public static readonly string[] Brands = { "visa", "mastercard", "amex" };
    private readonly IFeatureManager _features;
    private static int calls = 0;

    /// <summary>Refunds it.</summary>
    [FeatureGate(FeatureFlags.InstantRefunds)]
    public async Task Refund(Booking booking)
    {
        if (await _features.IsEnabledAsync("NewCheckout"))
        {
            _mailer.Render("RefundConfirmation");
        }
        _logger.LogInformation("refunded");
        await _payments.ReverseCharge(booking.Id).ConfigureAwait(false);
        var ok = _ld.BoolVariation("instant-refunds", context, false) && booking.Paid;
        if (!_features.IsEnabled(nameof(FeatureFlags.LegacyRefunds))) { }
    }
}

public interface IRefundService
{
    Task Refund(Booking booking);
}
`;

export const APPSETTINGS = `{
  "Logging": { "LogLevel": { "Default": "Warning" } },
  // Flags per environment.
  "FeatureManagement": {
    "NewCheckout": true,
    "InstantRefunds": {
      "EnabledFor": [{ "Name": "Percentage", "Parameters": { "Value": 50 } }]
    }
  },
  "Payments": { "Brands": ["visa", "amex"], "TimeoutSeconds": 20 }
}
`;

export const PAYMENTS_YAML = `# Payment settings
threeDS:
  brands:
    - visa
    - mastercard
    - amex  # since 2.3.2
  challenge: "always"
  timeout: 20
providers:
  - name: adyen
    region: eu
  - name: stripe
retries: [1, 2, 5]
limits: {daily: 1000, currency: EUR}
notice: |
  Cards are checked.
  Twice.
empty:
`;

export const ENV = `# Production
API_URL=https://api.example.com
REFUND_WINDOW_DAYS=30
export FEATURE_NEW_CHECKOUT="true" # rollout
GREETING='hello # not a comment'
`;
