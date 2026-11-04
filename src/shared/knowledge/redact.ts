// Secrets out of what product knowledge keeps (docs/security.md): a
// repository's config, `.env` files and code can hold committed passwords,
// tokens and keys. They'd land in local SQLite and could reach an answer, a
// window or an MCP client, so every file is redacted as it's read, before
// it enters the log. Line by line and in place: line numbers stay right for
// code evidence. Every pattern is linear: the text is untrusted.

export const REDACTED = '[redacted]';

/** A key whose value is a secret, by its name: `DB_PASSWORD`, `apiKey`, `"ClientSecret"`. */
const SECRET_NAME =
  /(?:secret|token|passw(?:or)?d|\bpwd\b|api[_-]?key|private[_-]?key|access[_-]?key|credential|connection[_-]?string|\bdsn\b|\bsalt\b|signing[_-]?key|client[_-]?secret|auth[_-]?key|webhook[_-]?url|\bcert(?:ificate)?\b)/i;

/**
 * `name = value`, `name: value`, `"name": "value"`, `const NAME = "value"`:
 * the name (maybe quoted), the separator, then the value.
 */
const ASSIGNMENT =
  /^(\s*(?:export\s+)?(?:(?:public|private|protected|internal|static|readonly|const|let|var)\s+)*(?:[\w.]+\s+)?["']?)([\w.-]+)(["']?\s*[:=]\s*)(.*)$/;

/** A value that is plainly not a secret: a boolean, a number, empty, null, a reference. */
const HARMLESS =
  /^(?:["']?(?:true|false|null|none|~|-?\d+(?:\.\d+)?)?["']?\s*[,;]?\s*)$/i;

/** Token shapes that are secrets wherever they appear. */
const TOKENS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, // Slack
  /\bsk-(?:live|test|proj|ant)?[A-Za-z0-9_-]{20,}\b/g, // Stripe, OpenAI, Anthropic
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API key
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // a JWT
];

/** `"name": "value"`, wherever it is on a line. */
const QUOTED_PAIR = /"([\w.-]+)"(\s*:\s*)"[^"\n]*"/g;

/** `scheme://user:password@host`: the credentials. */
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:"']+:[^\s/@"']+@/gi;

/** `Password=…;` in a connection string. */
const CONNECTION_PASSWORD =
  /\b(password|pwd|accountkey|sharedaccesskey)(\s*=\s*)[^;"'\s]+/gi;

const BEGIN_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const END_KEY = /-----END [A-Z ]*PRIVATE KEY-----/;

/** The value with its quotes and trailing punctuation kept, its content replaced. */
function redactValue(value: string): string {
  const quoted = /^(\s*)(["'`])(.*?)(\2)(.*)$/.exec(value);
  if (quoted)
    return `${quoted[1]}${quoted[2]}${REDACTED}${quoted[4]}${quoted[5]}`;
  // A bare value only when it's one token (`.env`, YAML): code like
  // `passwordField = form.get('x')` is an expression, not a secret.
  const bare = /^(\s*)([^\s,;#(){}[\]]+)(\s*[,;]?\s*(?:#.*)?)$/.exec(value);
  return bare ? `${bare[1]}${REDACTED}${bare[3]}` : value;
}

function redactLine(line: string): string {
  let out = line;
  const assignment = ASSIGNMENT.exec(out);
  if (
    assignment &&
    SECRET_NAME.test(assignment[2]) &&
    !HARMLESS.test(assignment[4])
  ) {
    out = `${assignment[1]}${assignment[2]}${assignment[3]}${redactValue(assignment[4])}`;
  }
  // Quoted pairs anywhere on the line: a one-line JSON object holds several.
  out = out.replace(QUOTED_PAIR, (pair, name: string, between: string) =>
    SECRET_NAME.test(name) ? `"${name}"${between}"${REDACTED}"` : pair,
  );
  out = out
    .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
    .replace(CONNECTION_PASSWORD, `$1$2${REDACTED}`);
  for (const token of TOKENS) out = out.replace(token, REDACTED);
  return out;
}

/** The text with every secret it can recognise replaced, line for line. */
export function redactSecrets(text: string): string {
  const lines = text.split('\n');
  let inKey = false;
  for (let i = 0; i < lines.length; i++) {
    if (inKey) {
      inKey = !END_KEY.test(lines[i]);
      if (inKey) lines[i] = REDACTED;
      continue;
    }
    if (BEGIN_KEY.test(lines[i])) {
      inKey = true;
      continue;
    }
    lines[i] = redactLine(lines[i]);
  }
  return lines.join('\n');
}
