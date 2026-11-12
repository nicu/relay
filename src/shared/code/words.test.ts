import { describe, expect, it } from 'vitest';
import { codeNameWords } from './words';

describe('codeNameWords', () => {
  it('keeps a number with the word after it, and splits acronyms from words', () => {
    expect(codeNameWords('useProcessPaymentAnd3DS')).toEqual(
      expect.arrayContaining(['use', 'process', 'payment', 'and', 'ds', '3ds']),
    );
    expect(codeNameWords('on3DsAuthenticationCancel')).toEqual(
      expect.arrayContaining(['on', '3ds', 'authentication', 'cancel']),
    );
    expect(codeNameWords('Payment3DSChallengeStartedProps')).toEqual(
      expect.arrayContaining(['payment', '3ds', 'challenge', 'started']),
    );
    expect(codeNameWords('ThreeDSProvider')).toEqual([
      'three',
      'ds',
      'provider',
    ]);
    expect(codeNameWords('src/orders-service')).toEqual([
      'src',
      'orders',
      'service',
    ]);
  });
});
