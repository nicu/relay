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
//   system-wide shortcut, a notification, the badge, a bounce or a relaunch
//   (docs/security.md): everything else goes through `context.outbound`,
//   which checks links and keeps demo mode inside the app;
// - nor, in src/main, updates (`autoUpdater`, `netGet`), child processes
//   (`execFile`, `spawn`), native dialogs (`dialog.`) or file writes
//   (`writeFile`): today's exceptions are listed in MAIN_EXCEPTIONS, each with
//   why, and later phases move them behind `context.outbound`;
// - in the renderer, only hooks/ and data/ reach the preload bridge
//   (`window.relay.`);
// - presenters and primitives import only types from view-models/: a
//   container computes the values and passes them (VIEW_MODEL_EXCEPTIONS
//   lists today's exceptions, each with why).
// - the renderer is drawn for 1x (docs/ui-structure.md): no fractional px,
//   no line height as a ratio (a `--line-*` token, or 0 or 1), and a rule
//   that sets a font size sets its line height with it.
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
  /\bshell\.(openExternal|openPath|showItemInFolder|trashItem|writeShortcutLink)\b|\bglobalShortcut\.register|\bset(LoginItemSettings|AsDefaultProtocolClient|BadgeCount|OverlayIcon)\(|\bdock\??\.bounce\(|\bflashFrame\(|\bnew Notification\(|\bgetApplicationNameForProtocol\(|\bapp\.relaunch\(/;

/** What src/main hands the system directly, by kind. */
const MAIN_OUTBOUND = {
  update: /\bautoUpdater\b|\bnetGet\b/,
  'child process': /\b(execFile|execFileSync|spawn|spawnSync)\b/,
  dialog: /\bdialog\./,
  'file write': /\bwriteFile(Sync)?\(/,
};

/**
 * Where src/main does one of MAIN_OUTBOUND's today, and why. A new place is
 * a lint error; an entry that no longer matches is one too, so the list
 * only shrinks. (Consistency audit §6, "Outbound gaps".)
 */
const MAIN_EXCEPTIONS = [
  {
    file: 'src/main/features/updates.ts',
    kind: 'update',
    why: 'checks for and downloads updates with Squirrel (installing is outbound.installUpdate)',
  },
  {
    file: 'src/main/demo/index.ts',
    kind: 'update',
    why: 'demo mode stubs autoUpdater so it never checks',
  },
  {
    file: 'src/main/demo/seed.ts',
    kind: 'file write',
    why: 'writes the files the demo repository commits change',
  },
  {
    file: 'src/main/demo/avatars.ts',
    kind: 'file write',
    why: "puts the demo people's faces in the avatar cache, as features/avatars.ts does",
  },
  {
    file: 'src/main/assistant/tools/run.ts',
    kind: 'child process',
    why: "the Assistant's read-only code tools in a linked repository",
  },
  {
    file: 'src/main/assistant/cli/process.ts',
    kind: 'child process',
    why: 'the Assistant worker drives a coding agent (Claude Code, Codex) over its stdin and stdout, each action it takes asked in the chat',
  },
  {
    file: 'src/main/assistant/cli/claude-code.ts',
    kind: 'file write',
    why: "Claude Code's instructions and Relay's tool server for the turn, in that temp folder",
  },
  {
    file: 'src/main/accounts.ts',
    kind: 'file write',
    why: "the accounts list in the app's data folder",
  },
  {
    file: 'src/main/features/mcp.ts',
    kind: 'file write',
    why: 'the MCP port file the stdio bridge reads',
  },
  {
    file: 'src/main/browser/proof.ts',
    kind: 'file write',
    why: 'the browser bridge key file the native host reads, as the MCP port file',
  },
  {
    file: 'src/main/features/avatars.ts',
    kind: 'file write',
    why: 'the avatar cache',
  },
  {
    file: 'src/main/browser/captures.ts',
    kind: 'file write',
    why: "browser captures in the app's data folder",
  },
  {
    file: 'src/main/updates/sign.ts',
    kind: 'file write',
    why: 'signs release files at publish time',
  },
  {
    file: 'src/main/sync/pending-files.ts',
    kind: 'file write',
    why: 'attachments waiting in the outbox, and their undo copies',
  },
  {
    file: 'src/main/attachments/images.ts',
    kind: 'file write',
    why: 'the attachment image cache',
  },
];

/** Renderer files outside hooks/ and data/ that reach `window.relay.`, and why. */
const BRIDGE_EXCEPTIONS = [
  {
    file: 'src/renderer/demoClock.ts',
    why: "the window's first script, before React: the demo's clock",
  },
];

/** Presenters that still compute a value from view-models/, and why. */
const VIEW_MODEL_EXCEPTIONS = [];

const problems = [];
const warnings = [];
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
const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line);
const usedExceptions = new Set();
for (const file of [...code('src/main'), 'src/main.ts']) {
  if (file.startsWith('src/main/outbound/') || file.includes('__tests__')) {
    continue;
  }
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (isComment(line)) return;
      for (const [kind, pattern] of Object.entries(MAIN_OUTBOUND)) {
        if (!pattern.test(line)) continue;
        const allowed = MAIN_EXCEPTIONS.find(
          (entry) => entry.file === file && entry.kind === kind,
        );
        if (allowed) usedExceptions.add(allowed);
        else
          problems.push(
            `${file}:${index + 1}: a ${kind} goes through context.outbound (src/main/outbound/), or MAIN_EXCEPTIONS says why not`,
          );
      }
    });
}
for (const entry of MAIN_EXCEPTIONS) {
  if (!usedExceptions.has(entry))
    problems.push(
      `scripts/check-boundaries.mjs: ${entry.file} no longer has a ${entry.kind}: take it off MAIN_EXCEPTIONS`,
    );
}

/** Whether an import declaration brings in a value, not only types. */
const importsValue = (statement) => {
  const clause = statement.importClause;
  if (!clause) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name) return true;
  const bindings = clause.namedBindings;
  if (!bindings) return false;
  if (!ts.isNamedImports(bindings)) return true;
  return bindings.elements.some((element) => !element.isTypeOnly);
};

/** Where a file imports a value, not a type, from view-models/. */
const viewModelValueImports = (tree) =>
  tree.statements
    .filter(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        statement.moduleSpecifier.text.includes('view-models/') &&
        importsValue(statement),
    )
    .map((statement) => lineOf(tree, statement));

const BRIDGE_ROLES = /^src\/renderer\/(hooks|data)\//;
const DRAWS =
  /^src\/renderer\/(presenters|primitives)\/(?!.*__tests__).*\.tsx?$/;
for (const file of files('src/renderer')) {
  if (!/\.tsx?$/.test(file) || file.includes('__tests__')) continue;
  const source = readFileSync(file, 'utf8');
  if (DRAWS.test(file)) {
    const excepted = VIEW_MODEL_EXCEPTIONS.some((entry) => entry.file === file);
    for (const line of viewModelValueImports(parse(file, source))) {
      (excepted ? warnings : problems).push(
        `${file}:${line}: presenters and primitives import only types from view-models/: a container computes the values`,
      );
    }
  }
  if (
    BRIDGE_ROLES.test(file) ||
    BRIDGE_EXCEPTIONS.some((entry) => entry.file === file)
  ) {
    continue;
  }
  source.split('\n').forEach((line, index) => {
    if (!isComment(line) && line.includes('window.relay.'))
      problems.push(
        `${file}:${index + 1}: only hooks/ and data/ reach the preload bridge (window.relay.)`,
      );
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
    if (/\b\d+\.\d+px\b/.test(line)) {
      problems.push(`${at}: whole pixels only, for 1x: ${line.trim()}`);
    }
    if (/line-height:\s*(\d*\.\d+|[2-9]\d*)\s*;|--leading/.test(line)) {
      problems.push(
        `${at}: a line height is a --line-* token, never a ratio: ${line.trim()}`,
      );
    }
  });
  if (file.endsWith('.css') && !file.endsWith('styles/tokens.css')) {
    for (const block of source.matchAll(/\{([^{}]*)\}/g)) {
      const body = block[1];
      if (
        /font-size:\s*var\(--text-/.test(body) &&
        !/line-height:/.test(body)
      ) {
        const line = source.slice(0, block.index).split('\n').length;
        problems.push(
          `${file}:${line}: a rule that sets a font size sets its --line-* too`,
        );
      }
    }
  }
}
for (const warning of warnings) console.warn(`warning: ${warning}`);
if (warnings.length > 0)
  console.warn(`${warnings.length} boundary warning(s), excepted for now.\n`);
console.log(
  `Boundaries: ${MAIN_EXCEPTIONS.length} main outbound exception(s), ${BRIDGE_EXCEPTIONS.length} bridge exception(s), ${VIEW_MODEL_EXCEPTIONS.length} view-model exception(s).`,
);
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`\n${problems.length} boundary problem(s).`);
  process.exit(1);
}
