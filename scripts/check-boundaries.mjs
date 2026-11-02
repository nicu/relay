// Boundaries an import rule can't see (docs/testing.md):
// - only src/renderer/data/ calls the data bridge;
// - presenters' and layouts' CSS sets no colour, type or radius;
// - colours are tokens: no literal outside tokens.css, but for a mask's black
//   and the colour wheel;
// - containers hold no top-level helpers: a lowercase function or arrow-function
//   const goes to src/shared, renderer/view-models or renderer/hooks. Data and small
//   capitalised components stay;
// - ternaries are welcome, two levels deep at most: `a ? x : b ? y : z` reads
//   well, and past that a named function or a lookup does. A callback starts
//   again, since it reads on its own;
// - data is compared with isEqual (src/shared/equal.ts), not by comparing
//   JSON.stringify's strings: those differ by key order and lose undefined;
// - only src/main/outbound/ hands the system a link, a file, a login item, a
//   system-wide shortcut, a notification or a relaunch (docs/security.md): everything
//   else goes through `context.outbound`, which checks links and keeps demo
//   mode inside the app.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((entry) => path.join(dir, String(entry)).split(path.sep).join('/'))
    .filter((file) => /\.(tsx?|css)$/.test(file));

const LOOKS =
  /^\s*(color|background(-color)?|border(-top|-bottom|-left|-right)?(-color)?|box-shadow|font-size|font-weight|font-family|border-radius|fill|stroke)\s*:/;
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\boklch\(/;
const SKIP_LITERAL = [
  'styles/tokens.css',
  'primitives/scrollStrip.module.css',
  'primitives/SeedPicker.module.css',
];

const CONTAINER = /^src\/renderer\/containers\/(?!.*__tests__).*\.tsx$/;

/** A value's function behind parentheses and `as` or `satisfies`. */
const isFunction = (value) => {
  const inner = value && ts.skipOuterExpressions(value);
  return (
    inner !== undefined &&
    (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner))
  );
};

/** The lowercase functions at a file's top level, with where they start. */
const topLevelHelpers = (file, source) => {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const helpers = tree.statements.flatMap((statement) => {
    if (ts.isFunctionDeclaration(statement)) {
      return statement.name ? [statement.name] : [];
    }
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations
      .filter((declaration) => isFunction(declaration.initializer))
      .map((declaration) => declaration.name);
  });
  return helpers
    .filter((name) => ts.isIdentifier(name) && /^[a-z_$]/.test(name.text))
    .map((name) => ({
      name: name.text,
      line: tree.getLineAndCharacterOfPosition(name.getStart(tree)).line + 1,
    }));
};

const MAX_TERNARY_DEPTH = 2;

const parse = (file, source) =>
  ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

const lineOf = (tree, node) =>
  tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;

/** Where ternaries in a file go deeper than the limit, the first level past it. */
const deepTernaries = (tree) => {
  const found = [];
  const walk = (node, depth) => {
    const here = ts.isConditionalExpression(node) ? depth + 1 : depth;
    if (ts.isConditionalExpression(node) && here === MAX_TERNARY_DEPTH + 1) {
      found.push(lineOf(tree, node));
    }
    const next = ts.isFunctionLike(node) ? 0 : here;
    ts.forEachChild(node, (child) => walk(child, next));
  };
  walk(tree, 0);
  return found;
};

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

const isStringify = (node) => {
  const inner = ts.skipOuterExpressions(node);
  return (
    ts.isCallExpression(inner) &&
    inner.expression.getText() === 'JSON.stringify'
  );
};

/** Where a file compares JSON.stringify's strings. */
const stringifiedCompares = (tree) => {
  const found = [];
  const walk = (node) => {
    if (
      ts.isBinaryExpression(node) &&
      EQUALITY.has(node.operatorToken.kind) &&
      (isStringify(node.left) || isStringify(node.right))
    ) {
      found.push(lineOf(tree, node));
    }
    ts.forEachChild(node, walk);
  };
  walk(tree);
  return found;
};

const OUTBOUND =
  /\bshell\.(openExternal|openPath|showItemInFolder|trashItem|writeShortcutLink)\b|\bglobalShortcut\.register|\bset(LoginItemSettings|AsDefaultProtocolClient)\(|\bnew Notification\(|\bgetApplicationNameForProtocol\(|\bapp\.relaunch\(/;

const problems = [];
const code = (dir) =>
  files(dir).filter(
    (file) => /\.tsx?$/.test(file) && !file.startsWith('src/test/mocks/'),
  );
for (const file of [...code('src'), ...code('e2e')]) {
  const tree = parse(file, readFileSync(file, 'utf8'));
  for (const line of deepTernaries(tree)) {
    problems.push(
      `${file}:${line}: a ternary this deep reads badly: name it, or use a lookup`,
    );
  }
  for (const line of stringifiedCompares(tree)) {
    problems.push(
      `${file}:${line}: compare data with isEqual (src/shared/equal.ts), not JSON.stringify`,
    );
  }
}
for (const file of code('src')) {
  if (file.startsWith('src/main/outbound/') || file.includes('__tests__')) {
    continue;
  }
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (OUTBOUND.test(line)) {
        problems.push(
          `${file}:${index + 1}: only src/main/outbound/ hands things to the system: use context.outbound`,
        );
      }
    });
}
for (const file of files('src/renderer')) {
  const source = readFileSync(file, 'utf8');
  const lines = source.split('\n');
  if (CONTAINER.test(file)) {
    for (const { name, line } of topLevelHelpers(file, source)) {
      problems.push(
        `${file}:${line}: containers hold no top-level helpers: move ${name} to src/shared, view-models/ or hooks/`,
      );
    }
  }
  lines.forEach((line, index) => {
    const at = `${file}:${index + 1}`;
    if (
      file.match(/\.tsx?$/) &&
      !file.startsWith('src/renderer/data/') &&
      !file.includes('__tests__') &&
      line.includes('window.relay.data')
    ) {
      problems.push(`${at}: only data hooks call the data bridge`);
    }
    if (!file.endsWith('.css')) return;
    if (
      /renderer\/(presenters|layouts)\//.test(file) &&
      LOOKS.test(line) &&
      !/:\s*(none|0|transparent)\s*;/.test(line)
    ) {
      problems.push(`${at}: looks belong in a primitive: ${line.trim()}`);
    }
    if (
      !SKIP_LITERAL.some((skip) => file.endsWith(skip)) &&
      LITERAL.test(line)
    ) {
      problems.push(`${at}: a colour belongs in tokens.css: ${line.trim()}`);
    }
  });
}
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`\n${problems.length} boundary problem(s).`);
  process.exit(1);
}
