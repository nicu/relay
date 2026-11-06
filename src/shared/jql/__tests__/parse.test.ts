import { describe, expect, it } from 'vitest';
import {
  jqlField,
  jqlFieldOf,
  jqlMoment,
  parseJql,
  type JqlNode,
  type JqlQuery,
} from '..';
import { SEARCH_OPERATORS } from '../../issue-search';

function parsed(text: string): JqlQuery {
  const result = parseJql(text);
  if (!result.ok) throw new Error(result.error.message);
  return result.query;
}

/** The tree in a line: `(and status = "Done" (not ...))`. */
function shape(node: JqlNode | null): string {
  if (!node) return '';
  if (node.kind === 'not') return `(not ${shape(node.item)})`;
  if (node.kind !== 'clause')
    return `(${node.kind} ${node.items.map(shape).join(' ')})`;
  const value = (v: typeof node.value): string => {
    if (!v) return '';
    if (v.kind === 'empty') return 'EMPTY';
    if (v.kind === 'function') return `${v.name}(${v.args.join(',')})`;
    if (v.kind === 'list') return `[${v.items.map(value).join(',')}]`;
    return v.quoted ? `"${v.text}"` : v.text;
  };
  return `${node.field} ${node.operator} ${value(node.value)}`.trim();
}

function errorOf(text: string) {
  const result = parseJql(text);
  if (result.ok) throw new Error(`"${text}" parsed`);
  return {
    ...result.error,
    marked: text.slice(result.error.start, result.error.end),
  };
}

describe('parseJql', () => {
  it('reads every operator', () => {
    const cases: [string, string][] = [
      ['status = Done', 'status = Done'],
      ['status != "In Review"', 'status != "In Review"'],
      ['summary ~ invoice', 'summary ~ invoice'],
      ['summary !~ "price list"', 'summary !~ "price list"'],
      ['status IN (Done, "To Do")', 'status in [Done,"To Do"]'],
      ['status not in (Done)', 'status not in [Done]'],
      ['assignee IS EMPTY', 'assignee is EMPTY'],
      ['duedate is not null', 'duedate is not EMPTY'],
      ['created > -7d', 'created > -7d'],
      ['created >= startOfDay(-1)', 'created >= startOfDay(-1)'],
      ['updated < now()', 'updated < now()'],
      ['due <= endOfDay()', 'due <= endOfDay()'],
      ['assignee = currentUser()', 'assignee = currentUser()'],
      ['sprint in openSprints()', 'sprint in openSprints()'],
      ['"Epic Link" = NW-100', 'Epic Link = NW-100'],
      ['cf[10016] > 3', 'cf[10016] > 3'],
      ['assignee = EMPTY', 'assignee is EMPTY'],
      ['status WAS Done', 'status was Done'],
      ['status was not in (Done)', 'status was not in [Done]'],
      ['assignee CHANGED', 'assignee changed'],
    ];
    for (const [text, expected] of cases) {
      expect(shape(parsed(text).where), text).toBe(expected);
    }
  });

  it('binds AND tighter than OR, and NOT tightest', () => {
    expect(shape(parsed('a = 1 OR b = 2 AND c = 3').where)).toBe(
      '(or a = 1 (and b = 2 c = 3))',
    );
    expect(shape(parsed('NOT a = 1 AND b = 2').where)).toBe(
      '(and (not a = 1) b = 2)',
    );
    expect(shape(parsed('(a = 1 OR b = 2) AND c = 3').where)).toBe(
      '(and (or a = 1 b = 2) c = 3)',
    );
    expect(shape(parsed('a = 1 && !(b = 2 || c = 3)').where)).toBe(
      '(and a = 1 (not (or b = 2 c = 3)))',
    );
  });

  it('reads ORDER BY, with or without a direction', () => {
    const query = parsed(
      'project = NW ORDER BY priority DESC, updated asc, key',
    );
    expect(query.orderBy.map((sort) => [sort.field, sort.direction])).toEqual([
      ['priority', 'desc'],
      ['updated', 'asc'],
      ['key', null],
    ]);
    expect(query.whereEnd).toBe('project = NW '.length);
    expect(parsed('ORDER BY created').where).toBeNull();
    expect(parsed('   ').where).toBeNull();
  });

  it('keeps history predicates for Jira', () => {
    const [clause] = [
      parsed('status changed FROM "To Do" TO Done AFTER -7d').where,
    ];
    expect(clause?.kind === 'clause' && clause.predicates).toEqual([
      expect.objectContaining({ name: 'from' }),
      expect.objectContaining({ name: 'to' }),
      expect.objectContaining({ name: 'after' }),
    ]);
    const during = parsed('assignee was me DURING ("2026-01-01", now())').where;
    expect(during?.kind === 'clause' && during.predicates[0].name).toBe(
      'during',
    );
  });

  it('keeps each clause where it was written', () => {
    const text = 'project = NW AND status was Done';
    const where = parsed(text).where;
    if (where?.kind !== 'and') throw new Error('not an AND');
    expect(
      where.items.map((item) => text.slice(item.span.start, item.span.end)),
    ).toEqual(['project = NW', 'status was Done']);
  });

  it('points at what it can’t read', () => {
    expect(errorOf('status =')).toMatchObject({
      message: 'Expected a value after =.',
      start: 8,
    });
    expect(errorOf('status Done')).toMatchObject({
      message: 'Expected an operator after “status”, like = or IN, not “Done”.',
      marked: 'Done',
    });
    expect(errorOf('status = "Done')).toMatchObject({
      message: 'This quote isn’t closed.',
      marked: '"Done',
    });
    expect(errorOf('(status = Done')).toMatchObject({
      message: 'This bracket isn’t closed.',
      marked: '(',
    });
    expect(errorOf('status in Done')).toMatchObject({ marked: 'Done' });
    expect(errorOf('status = Done project = NW')).toMatchObject({
      message: 'Expected AND, OR or ORDER BY before “project”.',
      marked: 'project',
    });
    expect(errorOf('status = Done)')).toMatchObject({ marked: ')' });
    expect(errorOf('AND status = Done')).toMatchObject({ marked: 'AND' });
    expect(errorOf('status is Done')).toMatchObject({
      message: 'Expected EMPTY or NULL after IS.',
    });
    expect(errorOf('project = NW ORDER created')).toMatchObject({
      message: 'Expected BY after ORDER.',
    });
    expect(errorOf('status = Done & x = 1')).toMatchObject({ marked: '&' });
    expect(errorOf('status in (Done,')).toMatchObject({
      message: 'Expected a value after “(”.',
    });
  });

  it('refuses an operator a known field doesn’t take, as Jira does', () => {
    expect(errorOf('labels ~ ui')).toMatchObject({
      message: '“labels” doesn’t take ~.',
    });
    expect(errorOf('summary = invoice').message).toBe(
      '“summary” doesn’t take =.',
    );
    expect(errorOf('rank = 1').message).toContain('only orders');
    // An unknown field may be Jira's: not an error.
    expect(parseJql('"Team size" ~ big').ok).toBe(true);
    expect(parseJql('priority > Low').ok).toBe(true);
  });
});

describe('the field model', () => {
  it('names a JQL field for each search operator that has one', () => {
    const mapped = SEARCH_OPERATORS.map((spec) => spec.name).filter((name) =>
      jqlFieldOf(name),
    );
    expect(mapped).toEqual([
      'comment',
      'description',
      'summary',
      'assignee',
      'reporter',
      'status',
      'project',
      'type',
      'priority',
      'label',
      'component',
      'version',
      'epic',
      'parent',
      'is',
      'updated',
      'created',
      'due',
      'resolved',
    ]);
  });

  it('finds a field by any of its names, any case', () => {
    expect(jqlField('issuetype')?.id).toBe('issuetype');
    expect(jqlField('Type')?.id).toBe('issuetype');
    expect(jqlField('Epic  Link')?.id).toBe('epic');
    expect(jqlField('Story Points')?.id).toBe('points');
    expect(jqlField('Team size')).toBeUndefined();
  });
});

describe('jqlMoment', () => {
  // Wednesday 2026-11-04, 15:30 local.
  const now = new Date(2026, 10, 4, 15, 30).getTime();
  const clock = { now, weekStartsOn: 1 };
  const at = (text: string) => {
    const where = parsed(`created > ${text}`).where;
    if (where?.kind !== 'clause' || !where.value) throw new Error(text);
    return jqlMoment(where.value, clock);
  };
  const local = (...parts: number[]) =>
    new Date(
      ...(parts as [number, number, number, number, number, number, number]),
    ).getTime();

  it('reads dates and durations', () => {
    expect(at('"2026-10-21"')).toEqual({ at: local(2026, 9, 21), day: true });
    expect(at('"2026/10/21 14:05"')).toEqual({
      at: local(2026, 9, 21, 14, 5),
      day: false,
    });
    expect(at('-7d')?.at).toBe(local(2026, 9, 28, 15, 30));
    expect(at('-2h')?.at).toBe(now - 2 * 3_600_000);
    expect(at('-30m')?.at).toBe(now - 30 * 60_000);
    expect(at('1M')?.at).toBe(local(2026, 11, 4, 15, 30));
    expect(at('soon')).toBeNull();
  });

  it('reads the date functions, with increments', () => {
    expect(at('now()')?.at).toBe(now);
    expect(at('startOfDay()')).toEqual({ at: local(2026, 10, 4), day: true });
    expect(at('startOfDay(-1)')?.at).toBe(local(2026, 10, 3));
    expect(at('endOfDay()')?.at).toBe(local(2026, 10, 5) - 1);
    expect(at('startOfWeek()')?.at).toBe(local(2026, 10, 2));
    expect(at('startOfWeek(-1)')?.at).toBe(local(2026, 9, 26));
    expect(at('endOfWeek()')?.at).toBe(local(2026, 10, 9) - 1);
    expect(at('startOfMonth()')?.at).toBe(local(2026, 10, 1));
    expect(at('startOfMonth(+1)')?.at).toBe(local(2026, 11, 1));
    expect(at('endOfMonth()')?.at).toBe(local(2026, 11, 1) - 1);
    expect(at('startOfYear()')?.at).toBe(local(2026, 0, 1));
    expect(at('startOfDay("-2d")')?.at).toBe(local(2026, 10, 2));
    expect(at('startOfWeek(x)')).toBeNull();
  });
});
