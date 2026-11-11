import { describe, expect, it } from 'vitest';
import {
  aspNetTokens,
  joinPaths,
  matchRoute,
  nextRoute,
  normalizePath,
  urlPath,
  verbOf,
} from './routes';

describe('routes', () => {
  it('reads the verb from any framework’s name', () => {
    expect(
      [
        'get',
        'Post',
        'HttpDelete',
        'MapPut',
        'GetAsync',
        'PostAsJsonAsync',
        'GetFromJsonAsync',
        'all',
      ].map(verbOf),
    ).toEqual(['GET', 'POST', 'DELETE', 'PUT', 'GET', 'POST', 'GET', 'ANY']);
    expect(verbOf('fetch')).toBeNull();
  });

  it('writes every parameter style the same', () => {
    expect(normalizePath('/orders/:id')).toBe('/orders/:param');
    expect(normalizePath('api/orders/{id:int}/')).toBe('/api/orders/:param');
    expect(normalizePath('/blog/[slug]/[[...rest]]')).toBe(
      '/blog/:param/:param',
    );
    expect(normalizePath('/x/${id}?full=1')).toBe('/x/:param');
  });

  it('joins prefixes, with ASP.NET’s tokens and absolute routes', () => {
    expect(joinPaths('orders', ':id')).toBe('/orders/:param');
    expect(joinPaths('api', '/health')).toBe('/health');
    expect(
      aspNetTokens('api/[controller]/[action]', 'InvoicesController', 'List'),
    ).toBe('api/Invoices/List');
  });

  it('reads Next.js routes from file paths', () => {
    expect(nextRoute('web/app/api/orders/[id]/route.ts')).toEqual({
      path: '/api/orders/:param',
      style: 'app',
    });
    expect(nextRoute('app/(shop)/cart/route.ts')).toEqual({
      path: '/cart',
      style: 'app',
    });
    expect(nextRoute('pages/api/orders/index.ts')).toEqual({
      path: '/api/orders',
      style: 'pages',
    });
    expect(nextRoute('src/app/page.tsx')).toBeNull();
  });

  it('matches a call’s URL to a route: whole path resolved, a tail by name', () => {
    const route = { verb: 'GET', path: '/api/orders/:param' };
    expect(matchRoute({ verb: 'GET', url: '/api/orders/${id}' }, route)).toBe(
      'resolved',
    );
    expect(
      matchRoute(
        { verb: 'GET', url: 'https://shop.example/api/orders/7' },
        route,
      ),
    ).toBe('resolved');
    expect(
      matchRoute({ verb: 'GET', url: '${BASE}/v2/api/orders/1' }, route),
    ).toBe('name-match');
    expect(
      matchRoute({ verb: 'POST', url: '/api/orders/1' }, route),
    ).toBeNull();
    expect(
      matchRoute({ verb: 'GET', url: '/api/invoices/1' }, route),
    ).toBeNull();
    // Case doesn't matter (ASP.NET), and a parameter alone matches nothing.
    expect(matchRoute({ verb: 'GET', url: '/API/Orders/1' }, route)).toBe(
      'resolved',
    );
    expect(
      matchRoute({ verb: 'GET', url: '/7' }, { verb: 'GET', path: '/:param' }),
    ).toBeNull();
    expect(urlPath('https://billing/api/x?y=1')).toBe('/api/x');
  });
});
