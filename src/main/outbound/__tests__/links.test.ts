// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkLink, checkWebLink, isLocalHost } from '../links';

const AGENT = { schemes: ['claude:', 'claude-cli:', 'codex:'] };

describe('what may open outside the app', () => {
  it('opens https and mail links at once, as parsed', () => {
    expect(checkLink('https://northwind.atlassian.net/browse/ONE-1')).toEqual(
      expect.objectContaining({
        href: 'https://northwind.atlassian.net/browse/ONE-1',
        concern: null,
      }),
    );
    expect(
      checkLink('mailto:ana@example.com?subject=Hi&body=See%20ONE-1'),
    ).toEqual(expect.objectContaining({ concern: null }));
  });

  it('opens what it parsed, not the text as given', () => {
    // Whitespace and controls go, the scheme is lower case, `\` is `/`.
    expect(checkLink('  \tHTTPS://Example.COM/a b\n')?.href).toBe(
      'https://example.com/a%20b',
    );
    expect(checkLink('http:/\\evil.example/x')?.href).toBe(
      'http://evil.example/x',
    );
    expect(checkLink('https://exa\tmple.com/')?.href).toBe(
      'https://example.com/',
    );
  });

  it('asks before plain http, this machine and the local network', () => {
    expect(checkLink('http://example.com/')?.concern).toBe('insecure');
    for (const url of [
      'https://localhost:3000/',
      'https://127.0.0.1/',
      'http://2130706433/', // 127.0.0.1, as a number
      'http://0x7f.1/',
      'https://[::1]/',
      'https://[::ffff:7f00:1]/',
      'https://192.168.1.1/',
      'https://10.0.0.8/',
      'https://printer.local/',
      'https://169.254.169.254/latest/meta-data/',
    ])
      expect(checkLink(url)?.concern, url).toBe('local');
  });

  it('asks before an international host name, showing it both ways', () => {
    // Cyrillic "а" in place of the Latin one.
    const link = checkLink('https://\u0430pple.com/login');
    expect(link?.concern).toBe('lookalike');
    expect(link?.href).toBe('https://xn--pple-43d.com/login');
    expect(link?.shownHost).toBe('\u0430pple.com');
    expect(checkLink('https://xn--pple-43d.com/')?.concern).toBe('lookalike');
  });

  it('refuses every other scheme, however it is written', () => {
    for (const url of [
      'javascript:void(0)',
      'JAVASCRIPT:void(0)',
      '  javascript:void(0)',
      'java\nscript:void(0)',
      'jav&#x61;script:void(0)',
      '%6Aavascript:void(0)',
      'vbscript:x',
      'data:text/plain,hello',
      'file:///C:/Temp/notes.txt',
      'file://server/share/notes.txt',
      'ms-settings:display',
      'search-ms:query=x',
      'smb://server/share',
      'ftp://example.com/',
      'chrome://settings',
      'app://relay/index.html',
      'jira-attachment://file/1/full',
      'claude://code/new?q=hi',
    ])
      expect(checkLink(url), url).toBeNull();
  });

  it('refuses paths and what is not a URL at all', () => {
    for (const url of [
      '\\\\server\\share\\notes.txt',
      '//server/share',
      'C:\\Temp\\notes.txt',
      '/tmp/notes.txt',
      'example.com',
      '',
      'https://',
      42,
      undefined,
      null,
      { href: 'https://example.com' },
      `https://example.com/${'a'.repeat(9000)}`,
    ])
      expect(checkLink(url), String(url)).toBeNull();
  });

  it('refuses a link carrying a user name or password', () => {
    expect(checkLink('https://user:pass@example.com/')).toBeNull();
    expect(checkLink('https://atlassian.net@evil.example/')).toBeNull();
    expect(checkLink('mailto:a@b.c')).not.toBeNull();
  });

  it('fills only the plain fields of a mail link', () => {
    expect(checkLink('mailto:a@example.com?cc=b@example.com')).not.toBeNull();
    expect(
      checkLink('mailto:a@example.com?attach=C:\\Temp\\notes.txt'),
    ).toBeNull();
    expect(checkLink('mailto:a@example.com?Attach=/tmp/notes.txt')).toBeNull();
  });

  it('opens the AI apps’ schemes only for a caller that names them', () => {
    const url = 'claude://code/new?q=Work%20on%20ONE-1&folder=%2Frepo';
    expect(checkLink(url)).toBeNull();
    expect(checkLink(url, AGENT)).toEqual(
      expect.objectContaining({ href: url, concern: null }),
    );
    expect(checkLink('codex://new?prompt=x', AGENT)).not.toBeNull();
    expect(checkLink('javascript:void(0)', AGENT)).toBeNull();
    expect(checkLink('claude://user:pw@code/new', AGENT)).toBeNull();
  });
});

describe('a host on this machine or the local network', () => {
  it('is loopback, private, link-local or .local', () => {
    for (const host of [
      'localhost',
      'app.localhost',
      'nas.local',
      '0.0.0.0',
      '172.16.0.1',
      '100.64.0.1',
      '100.127.255.254',
      '198.18.0.1',
      '198.19.255.254',
      '[fd00::1]',
      '[fe80::1]',
    ])
      expect(isLocalHost(host), host).toBe(true);
  });

  it('is not a public one', () => {
    for (const host of [
      'example.com',
      '8.8.8.8',
      '172.32.0.1',
      '100.63.255.255',
      '100.128.0.1',
      '198.17.0.1',
      '198.20.0.1',
      '[2001:db8::1]',
    ])
      expect(isLocalHost(host), host).toBe(false);
  });
});

describe('a page the browser may load', () => {
  it('is an http or https link, as parsed', () => {
    expect(checkWebLink(' https://book.acme.test/rooms ')?.href).toBe(
      'https://book.acme.test/rooms',
    );
    expect(checkWebLink('http://localhost:5173/')?.href).toBe(
      'http://localhost:5173/',
    );
  });

  it('refuses mail, every other scheme and links with a password', () => {
    for (const url of [
      'mailto:ana@acme.test',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'chrome://settings',
      'data:text/html,<b>hi</b>',
      'https://ana:secret@book.acme.test/',
      'not a link',
      42,
    ]) {
      expect(checkWebLink(url), String(url)).toBeNull();
    }
  });
});
