// Filling an HTML template: `{{name}}` is the value, escaped for HTML;
// `{{#name}}…{{/name}}` keeps what's inside only when the value isn't empty
// (a "VAT id:" row with no VAT id goes). A name the invoice doesn't have
// fills as empty and is reported, so a typo shows instead of vanishing.

/** Text as HTML shows it: never markup. */
export function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface Filled {
  html: string;
  /** Names the template uses that the invoice doesn't have, once each. */
  unknown: string[];
}

const NAME = '\\s*([\\w.]+)\\s*';

export function fillTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): Filled {
  const unknown = new Set<string>();
  const value = (name: string) => {
    if (!(name in values)) unknown.add(name);
    return values[name] ?? '';
  };
  const sections = new RegExp(
    `\\{\\{#${NAME}\\}\\}([\\s\\S]*?)\\{\\{/\\s*\\1\\s*\\}\\}`,
    'g',
  );
  let html = template;
  // Inner sections first: repeat until none is left.
  for (let previous = ''; previous !== html;) {
    previous = html;
    html = html.replace(sections, (_, name: string, inner: string) =>
      value(name).trim() ? inner : '',
    );
  }
  html = html.replace(
    new RegExp(`\\{\\{${NAME}\\}\\}`, 'g'),
    (_, name: string) => escapeHtml(value(name)),
  );
  return { html, unknown: [...unknown] };
}

/**
 * What the page may load and run, nothing: inline styles, and images and
 * fonts written into it (`data:`). No script, nothing from the network.
 */
export const LOCKED_DOWN =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/**
 * The filled page, locked down (`LOCKED_DOWN`) as the first thing in its
 * `<head>`, so a template of the user's runs nothing and fetches nothing
 * wherever it's opened.
 */
export function lockDown(html: string) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${LOCKED_DOWN}">`;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return `${html.slice(0, at)}\n${meta}${html.slice(at)}`;
  }
  const body = html.replace(/^\s*<!DOCTYPE[^>]*>/i, '');
  return `<!DOCTYPE html>\n<head>${meta}</head>\n${body}`;
}
