import { Button, SettingsRow } from '../primitives';

export interface SearchOperatorRowView {
  /** The operator's name, for the row's id. */
  name: string;
  /** How it's written (`from:person`), and other names it answers to. */
  label: string;
  /** The searched run of `label`, `[start, end)`. */
  match?: [number, number];
  detail: string;
  examples: string[];
}

/** One search operator: its syntax and what it finds left; examples to try right. */
export function SearchOperatorRowPresenter({
  row,
  onTry,
}: {
  row: SearchOperatorRowView;
  onTry: (query: string) => void;
}) {
  return (
    <SettingsRow
      testId={{ id: 'search-operator-row', 'data-operator': row.name }}
      rowId={`search.${row.name}`}
      label={row.label}
      match={row.match}
      description={row.detail}
    >
      {row.examples.map((example) => (
        <Button
          testId={{
            id: 'search-operator-row-example',
            'data-example': example,
          }}
          key={example}
          size="control"
          variant="raised"
          icon="search"
          label={`Search for ${example}`}
          onClick={() => onTry(example)}
        >
          {example}
        </Button>
      ))}
    </SettingsRow>
  );
}
