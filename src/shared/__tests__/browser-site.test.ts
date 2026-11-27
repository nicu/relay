import { describe, expect, it } from 'vitest';
import { siteOf } from '../browser';

describe('siteOf', () => {
  it('names a page’s site by its host, lower case, without www', () => {
    expect(siteOf('https://www.Shop.example/cart?x=1')).toBe('shop.example');
    expect(siteOf('http://localhost:5173/')).toBe('localhost');
  });

  it('is null for anything but a web page', () => {
    expect(siteOf('chrome://settings')).toBeNull();
    expect(siteOf('not a url')).toBeNull();
  });
});
