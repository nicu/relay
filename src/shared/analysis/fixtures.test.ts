// @vitest-environment node
// Every fixture (fixtures/<name>.txt) analysed with fixtures/vocabulary.json
// and compared with its <name>.expected.json (fixtures.ts says how).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareExpected, parseFixture, type Expected } from './fixtures';
import { analyze } from './index';
import type { Vocabulary } from './types';

const DIR = path.join(__dirname, 'fixtures');
const read = (name: string) => readFileSync(path.join(DIR, name), 'utf8');

const vocabulary = JSON.parse(read('vocabulary.json')) as Vocabulary;
const names = readdirSync(DIR)
  .filter((file) => file.endsWith('.txt'))
  .map((file) => file.slice(0, -'.txt'.length))
  .sort();

describe('analyzer fixtures', () => {
  it('has a fixture corpus, each case with its expectations', () => {
    expect(names.length).toBeGreaterThanOrEqual(30);
    for (const name of names) {
      expect(readdirSync(DIR)).toContain(`${name}.expected.json`);
    }
  });

  it.each(names)('%s', (name) => {
    const input = parseFixture(read(`${name}.txt`));
    const expected = JSON.parse(read(`${name}.expected.json`)) as Expected;
    expect(compareExpected(expected, analyze(input, vocabulary))).toEqual([]);
  });

  it.each(names)('%s reads the same twice', (name) => {
    const input = parseFixture(read(`${name}.txt`));
    expect(analyze(input, vocabulary)).toEqual(analyze(input, vocabulary));
  });
});
