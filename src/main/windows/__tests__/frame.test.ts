// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ nativeTheme: { shouldUseDarkColors: false } }));
vi.mock('../../outbound/process', () => ({ runProcess: vi.fn() }));

const { resolveWindowFrame } = await import('../frame');

describe('resolveWindowFrame', () => {
  it.runIf(process.platform === 'darwin')(
    'the Mac frame the page draws (the Guide) keeps the Mac’s glass',
    () => {
      expect(resolveWindowFrame(undefined, 'auto', true)).toEqual({
        platform: 'macos',
        captions: 'drawn',
        glass: true,
      });
      expect(resolveWindowFrame()).toEqual({
        platform: 'macos',
        captions: 'overlay',
        glass: true,
      });
    },
  );

  it('a previewed frame of another platform has no glass', () => {
    const other = process.platform === 'win32' ? 'macos' : 'windows';
    expect(resolveWindowFrame(other, 'auto', true)).toEqual({
      platform: other,
      captions: 'drawn',
    });
  });
});
