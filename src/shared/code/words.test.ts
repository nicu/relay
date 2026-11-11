import { describe, expect, it } from 'vitest';
import { codeNameWords, topicWords } from './words';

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

describe('topicWords', () => {
  it('drops words that name no code, unless nothing else is left', () => {
    expect(topicWords('how the 3DS handling works')).toEqual(['3ds']);
    expect(topicWords('Invoice total')).toEqual(['invoice', 'total']);
    expect(topicWords('the handling')).toEqual(['the', 'handling']);
  });
});
