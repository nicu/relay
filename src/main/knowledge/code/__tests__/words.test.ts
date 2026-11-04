// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { conceptName, folderName, splitWords } from '../words';

describe('words', () => {
  it('splits identifiers, keeping acronyms and numbers with them', () => {
    expect(splitWords('TravelProtectionService')).toEqual([
      'Travel',
      'Protection',
      'Service',
    ]);
    expect(splitWords('ThreeDSRedirect')).toEqual(['Three', 'DS', 'Redirect']);
    expect(splitWords('REFUND_WINDOW_DAYS')).toEqual([
      'REFUND',
      'WINDOW',
      'DAYS',
    ]);
    expect(splitWords('threeDS.brands')).toEqual(['three', 'DS', 'brands']);
    expect(splitWords('3DSecure')).toEqual(['3D', 'Secure']);
    expect(splitWords('travel-protection-policy')).toEqual([
      'travel',
      'protection',
      'policy',
    ]);
  });

  it('names a declaration as a concept', () => {
    expect(conceptName('TravelProtectionService', 'type')).toBe(
      'Travel protection',
    );
    expect(conceptName('ThreeDSRedirect', 'type')).toBe('3DS redirect');
    expect(conceptName('IRefundService', 'interface')).toBe('Refund');
    expect(conceptName('sendPaymentReceipt', 'function')).toBe(
      'Payment receipt',
    );
    expect(conceptName('CheckoutPageViewModel', 'type')).toBe('Checkout');
    expect(conceptName('AmexCardsController', 'type')).toBe('Amex cards');
    expect(conceptName('Service', 'type')).toBeNull();
    expect(conceptName('Go', 'function')).toBeNull();
  });

  it('names meaningful folders, never generic ones', () => {
    expect(folderName('travel-protection')).toBe('Travel protection');
    expect(folderName('Acme.Payments')).toBe('Payments');
    expect(folderName('threeDS')).toBe('3DS');
    for (const generic of [
      'src',
      'lib',
      'app',
      'components',
      'utils',
      'services',
      'index',
      'test',
      'tests',
      '__tests__',
      'Controllers',
      'Models',
      '.github',
      'Acme.Api',
    ])
      expect(folderName(generic)).toBeNull();
  });
});
