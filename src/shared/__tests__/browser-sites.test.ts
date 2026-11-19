import { describe, expect, it } from 'vitest';
import {
  hostOf,
  isOn,
  normalizePattern,
  originsOf,
  parentDomain,
  removeRule,
  setRule,
} from '../browser-sites';
import { parseTabRef, tabRef } from '../browser';

describe('the extension’s sites', () => {
  it('is off everywhere until a site is turned on', () => {
    expect(isOn([], 'booking.acme.com')).toBe(false);
  });

  it('turns on a host alone, or a domain with every subdomain', () => {
    const host = [{ pattern: 'booking.acme.com', on: true }];
    expect(isOn(host, 'booking.acme.com')).toBe(true);
    expect(isOn(host, 'admin.acme.com')).toBe(false);

    const domain = [{ pattern: '*.acme.com', on: true }];
    expect(isOn(domain, 'acme.com')).toBe(true);
    expect(isOn(domain, 'a.b.acme.com')).toBe(true);
    expect(isOn(domain, 'notacme.com')).toBe(false);
  });

  it('lets the most specific rule decide', () => {
    const rules = [
      { pattern: '*.acme.com', on: true },
      { pattern: 'admin.acme.com', on: false },
      { pattern: '*.dev.acme.com', on: false },
      { pattern: 'book.dev.acme.com', on: true },
    ];
    expect(isOn(rules, 'shop.acme.com')).toBe(true);
    expect(isOn(rules, 'admin.acme.com')).toBe(false);
    expect(isOn(rules, 'x.dev.acme.com')).toBe(false);
    expect(isOn(rules, 'book.dev.acme.com')).toBe(true);
  });

  it('keeps one rule per pattern', () => {
    const rules = setRule(setRule([], 'acme.com', true), 'acme.com', false);
    expect(rules).toEqual([{ pattern: 'acme.com', on: false }]);
    expect(removeRule(rules, 'acme.com')).toEqual([]);
  });

  it('takes hosts and wildcards, nothing else', () => {
    expect(normalizePattern(' Booking.Acme.com ')).toBe('booking.acme.com');
    expect(normalizePattern('*.acme.com')).toBe('*.acme.com');
    expect(normalizePattern('localhost')).toBe('localhost');
    expect(normalizePattern('https://acme.com')).toBeNull();
    expect(normalizePattern('acme.com/path')).toBeNull();
    expect(normalizePattern('*.')).toBeNull();
    expect(normalizePattern('a..b')).toBeNull();
  });

  it('reads a web page’s host and the domain offered for it', () => {
    expect(hostOf('https://Booking.acme.com:8443/x')).toBe('booking.acme.com');
    expect(hostOf('chrome://extensions')).toBeNull();
    expect(parentDomain('booking.staging.acme.com')).toBe('staging.acme.com');
    expect(parentDomain('acme.com')).toBe('acme.com');
    expect(parentDomain('localhost')).toBeNull();
    expect(parentDomain('127.0.0.1')).toBeNull();
  });

  it('asks Chrome for just the rule’s sites', () => {
    expect(originsOf('booking.acme.com')).toEqual(['*://booking.acme.com/*']);
    expect(originsOf('*.acme.com')).toEqual([
      '*://acme.com/*',
      '*://*.acme.com/*',
    ]);
  });
});

describe('tab ids', () => {
  it('carry the connection and Chrome’s id', () => {
    expect(tabRef('c2', 41)).toBe('c2.41');
    expect(parseTabRef('c2.41')).toEqual({ connection: 'c2', tabId: 41 });
    expect(parseTabRef('41')).toBeNull();
  });
});
