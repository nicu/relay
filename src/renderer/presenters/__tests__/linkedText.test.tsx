import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MentionNamesContext } from '../../primitives';
import { LinkedTextPresenter } from '../LinkedTextPresenter';

const linkFor = () => ({
  href: '#',
  onOpen: () => undefined,
  onOpenInTab: () => undefined,
  onOpenExternal: () => undefined,
  onMenu: () => undefined,
});

describe('a mention in text', () => {
  it('is the person, the words after it staying text', () => {
    render(
      <MentionNamesContext.Provider value={['Trudy Turner']}>
        <p data-testid="said">
          <LinkedTextPresenter
            text="@Trudy Turner Hi, Trudy!"
            linkFor={linkFor}
            mentions
          />
        </p>
      </MentionNamesContext.Provider>,
    );
    expect(screen.getByTestId('linked-text-mention')).toHaveTextContent(
      /^@Trudy Turner$/,
    );
    expect(screen.getByTestId('said')).toHaveTextContent(
      '@Trudy Turner Hi, Trudy!',
    );
  });
});
