import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { renderApp } from '../../../test/render';
import { useChatEscape } from '../../hooks/useChatEscape';
import { useCommandHandler } from '../../hooks/useCommands';

function Harness({ onFold }: { onFold: () => void }) {
  useCommandHandler('assistant.minimize', onFold);
  const { ref } = useChatEscape();
  return (
    <section ref={ref}>
      <input data-testid="field" />
      <div data-testid="editor" contentEditable />
    </section>
  );
}

describe('Esc in the chat', () => {
  it('folds it into its tab', () => {
    globalThis.fakeBridge.setPreferences({
      assistant: {
        ...DEFAULT_PREFERENCES.assistant,
        provider: 'anthropic',
        model: 'claude-test',
      },
    });
    const onFold = vi.fn();
    renderApp(<Harness onFold={onFold} />);
    fireEvent.keyDown(screen.getByTestId('field'), { key: 'Escape' });
    expect(onFold).toHaveBeenCalledTimes(1);
    // The ask box handles its own Esc (it leaves the box first).
    fireEvent.keyDown(screen.getByTestId('editor'), { key: 'Escape' });
    expect(onFold).toHaveBeenCalledTimes(1);
  });
});
