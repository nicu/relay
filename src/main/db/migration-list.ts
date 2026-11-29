// A database's migrations, from its folder's files (docs/data-layer.md ›
// Migrations): each `NNNN_name.sql` is a step, run in the order of its name;
// a `NNNN_name.ts` beside it says what SQL can't (`present`, `compacts`), or
// is the step itself (`step`) when no SQL could say it. No list is kept by
// hand. Pure, so `scripts/check-migrations.mjs` reads the same rule.

import type { DatabaseSync } from 'node:sqlite';

/** A migration's step: SQL, or a function for a step SQL can't say. */
export type Step = string | ((db: DatabaseSync) => void);

export interface Migration {
  /** Its file's name, recorded once it has run: never changed or reused. */
  name: string;
  step: Step;
  /**
   * For one past the steps every build shared while user_version counted
   * them: whether a database counted past it really has it (a build from
   * another branch had a different one at its place).
   */
  present?: (db: DatabaseSync) => boolean;
  /**
   * It frees much of the file (drops a big table): once it has run, the
   * database is compacted (`compactIfFreed`), outside its transaction.
   */
  compacts?: boolean;
}

/** What a migration's `.ts` file exports. */
export type MigrationCode = Partial<Omit<Migration, 'name'>>;

/** Numbering that shipped before the check, left as it is. */
export interface PastNumbering {
  /** Numbers two files share. */
  shared?: readonly string[];
  /** Numbers no file has any more. */
  missing?: readonly string[];
}

/**
 * The account database's: two files each at 0034 and 0037, made on
 * branches at once; 0041 (captures) removed once 0043 dropped its table.
 * Both are recorded by name in users' databases, so they stay.
 */
export const ACCOUNT_PAST: PastNumbering = {
  shared: ['0034', '0037'],
  missing: ['0041'],
};

const NUMBERED = /^(\d{4})_[a-z0-9_]+$/;

/** A file's migration name: its name without folder or extension. */
export const migrationName = (file: string) =>
  file.replace(/^.*\//, '').replace(/\.(sql|ts)$/, '');

/**
 * What's wrong with these names' numbering: a name that isn't `NNNN_name`,
 * a number two share, one skipped (each from 0001 on). `past` is the
 * numbering that shipped before the check.
 */
export function numberingProblems(
  names: readonly string[],
  past: PastNumbering = {},
): string[] {
  const problems: string[] = [];
  const byNumber = new Map<string, string[]>();
  for (const name of names) {
    const number = NUMBERED.exec(name)?.[1];
    if (!number) {
      problems.push(`${name} isn’t named NNNN_name`);
      continue;
    }
    byNumber.set(number, [...(byNumber.get(number) ?? []), name]);
  }
  for (const [number, shared] of byNumber)
    if (shared.length > 1 && !past.shared?.includes(number))
      problems.push(`${shared.join(' and ')} share ${number}`);
  const last = Math.max(0, ...[...byNumber.keys()].map(Number));
  for (let n = 1; n <= last; n++) {
    const number = String(n).padStart(4, '0');
    if (!byNumber.has(number) && !past.missing?.includes(number))
      problems.push(`no migration is numbered ${number}`);
  }
  return problems;
}

/**
 * The migrations in `sql` and `code` (a folder's files by path, as
 * `import.meta.glob` gives them), in the order of their names. Throws on
 * misnumbering, a `.ts` with no step and no SQL beside it, or a step said
 * twice: the app doesn't start on a list it can't trust.
 */
export function migrationsFrom(
  sql: Record<string, string>,
  code: Record<string, MigrationCode>,
  past: PastNumbering = {},
): Migration[] {
  const sqlByName = new Map(
    Object.entries(sql).map(([file, text]) => [migrationName(file), text]),
  );
  const codeByName = new Map(
    Object.entries(code).map(([file, exports]) => [
      migrationName(file),
      exports,
    ]),
  );
  const names = [
    ...new Set([...sqlByName.keys(), ...codeByName.keys()]),
  ].sort();
  const problems = numberingProblems(names, past);
  const migrations = names.flatMap((name): Migration[] => {
    const text = sqlByName.get(name);
    const { step, present, compacts } = codeByName.get(name) ?? {};
    if (step !== undefined && text !== undefined) {
      problems.push(`${name} has both SQL and a step`);
      return [];
    }
    const said = step ?? text;
    if (said === undefined) {
      problems.push(`${name} has no SQL and no step`);
      return [];
    }
    return [
      {
        name,
        step: said,
        ...(present ? { present } : {}),
        ...(compacts ? { compacts } : {}),
      },
    ];
  });
  if (problems.length > 0)
    throw new Error(`Relay’s migrations can’t run: ${problems.join('; ')}.`);
  return migrations;
}
