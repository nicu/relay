// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { extractFacts, withoutDecorations } from '../extract';

describe('a file’s facts', () => {
  it('reads TypeScript declarations, imports, calls and what detectors find', async () => {
    const facts = (await extractFacts(
      'src/orders.controller.ts',
      `import { total } from './total';
import * as db from '../db';
export { a as b } from './c';

/** Orders over HTTP. */
@Controller('orders')
export class OrdersController {
  constructor(private readonly svc: OrdersService) {}

  @Get(':id')
  @UseGuards(Auth)
  find(@Param('id') id: string) {
    return this.svc.find(id);
  }
}

router.post('/api/orders', async (req, res) => {
  res.json(total(req.body));
});
commands.handle('orders.sync', syncOrders);
fetch(\`\${base}/api/orders\`, { method: 'PUT' });
`,
    ))!;
    expect(
      facts.symbols.map(({ qualified, kind, signature, line, endLine }) => [
        qualified,
        kind,
        signature,
        line,
        endLine,
      ]),
    ).toEqual([
      ['OrdersController', 'class', 'export class OrdersController', 7, 15],
      [
        'OrdersController.constructor',
        'constructor',
        'constructor(private readonly svc: OrdersService)',
        8,
        8,
      ],
      [
        'OrdersController.find',
        'method',
        "find(@Param('id') id: string)",
        12,
        14,
      ],
      ['POST /api/orders', 'function', 'async (req, res)', 17, 19],
    ]);
    expect(facts.symbols[0]).toMatchObject({
      doc: 'Orders over HTTP.',
      members: [{ name: 'svc', type: 'OrdersService' }],
    });
    expect(facts.imports).toEqual([
      {
        specifier: './total',
        names: [{ imported: 'total', local: 'total' }],
        line: 1,
      },
      { specifier: '../db', names: [], namespace: 'db', line: 2 },
      {
        specifier: './c',
        names: [{ imported: 'a', local: 'b' }],
        reexport: true,
        line: 3,
      },
    ]);
    // Decorators aren't calls; a call in an inline handler is the handler's.
    expect(facts.calls.map((one) => [one.callee, one.from])).toEqual([
      ['this.svc.find', 'OrdersController.find'],
      ['router.post', null],
      ['res.json', 'POST /api/orders'],
      ['total', 'POST /api/orders'],
      ['commands.handle', null],
      ['fetch', null],
    ]);
    expect(
      facts.detected.map(({ detector, from, fields }) => [
        detector,
        from,
        fields,
      ]),
    ).toEqual([
      [
        'express-route',
        null,
        { method: 'post', path: '/api/orders', handler: 'POST /api/orders' },
      ],
      ['nest-controller', 'OrdersController', { path: 'orders' }],
      ['nest-route', 'OrdersController.find', { method: 'Get', path: ':id' }],
      ['fetch', null, { url: '${base}/api/orders', verb: 'PUT' }],
      ['command-handler', null, { id: 'orders.sync', handler: 'syncOrders' }],
    ]);
  });

  it('reads C#: members by type, bases, attributes and registrations', async () => {
    const facts = (await extractFacts(
      'Api/InvoicesController.cs',
      `namespace Billing.Api;

/// <summary>Invoices over HTTP.</summary>
[Route("api/[controller]")]
public class InvoicesController : ControllerBase, IHasRoutes
{
    private readonly IInvoiceService _invoices;

    [HttpPost("{id}/send")]
    public async Task<Invoice> Send(string id) => await _invoices.SendAsync(id);
}

public static class Startup
{
    public static void Configure(IServiceCollection services)
    {
        services.AddSingleton<IInvoiceService, InvoiceService>();
        var x = http.GetFromJsonAsync<Invoice>($"api/invoices/{id}");
    }
}
`,
    ))!;
    expect(facts.namespace).toBe('Billing.Api');
    expect(facts.symbols[0]).toMatchObject({
      qualified: 'InvoicesController',
      doc: 'Invoices over HTTP.',
      bases: ['ControllerBase', 'IHasRoutes'],
      members: [{ name: '_invoices', type: 'IInvoiceService' }],
      signature: 'public class InvoicesController : ControllerBase, IHasRoutes',
    });
    expect(facts.calls[0]).toEqual({
      callee: '_invoices.SendAsync',
      from: 'InvoicesController.Send',
      line: 10,
    });
    expect(
      facts.detected.map(({ detector, from, fields }) => [
        detector,
        from,
        fields,
      ]),
    ).toEqual([
      ['aspnet-controller', 'InvoicesController', { path: 'api/[controller]' }],
      [
        'aspnet-action',
        'InvoicesController.Send',
        { method: 'HttpPost', path: '{id}/send' },
      ],
      [
        'http-client',
        'Startup.Configure',
        { method: 'GetFromJsonAsync', url: 'api/invoices/{id}' },
      ],
      [
        'aspnet-di',
        'Startup.Configure',
        { interface: 'IInvoiceService', implementation: 'InvoiceService' },
      ],
    ]);
  });

  it('leaves languages it doesn’t read', async () => {
    expect(await extractFacts('README.md', '# Hi')).toBeNull();
    expect(
      withoutDecorations('[HttpGet("a[b]")] @Get(\':id\') public X Y()'),
    ).toBe('public X Y()');
  });
});
