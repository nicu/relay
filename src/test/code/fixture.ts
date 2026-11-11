// Three small repositories for the code index's tests
// (docs/plans/code-index.md › Tests): `shop-api` (TypeScript: Express and
// Nest routes, a service behind an interface bound by a Nest provider, a
// re-exporting index), `shop-web` (TSX calling the API with fetch and axios,
// running a command) and `billing` (C#: an ASP.NET controller, a service
// registered with AddScoped, a minimal API). shop-api calls billing, and
// shop-web calls shop-api, by their literal paths.

import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const SHOP_API: Record<string, string> = {
  'src/server.ts': `import { createOrder } from './orders/create';

export const app = express();

app.get('/api/health', (req, res) => {
  res.send(healthReport());
});
app.post('/api/orders', createOrder);

function healthReport() {
  return 'ok';
}
`,
  'src/orders/create.ts': `import { computeTotal } from '../pricing';

/** Places an order from the cart's lines. */
export function createOrder(req: Request, res: Response) {
  const total = computeTotal(req.body.lines);
  res.json({ total });
}
`,
  'src/pricing/index.ts': `export { computeTotal } from './total';
`,
  'src/pricing/total.ts': `/** The order's total: each line's price times its quantity. */
export function computeTotal(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
}
`,
  'src/orders/orders.service.ts': `export interface OrdersRepo {
  find(id: string): Promise<Order>;
}

/** Orders, read through a repository. */
export class OrdersService {
  constructor(private readonly repo: OrdersRepo) {}

  /** Finds one order by its id. */
  find(id: string) {
    return this.repo.find(id);
  }
}
`,
  'src/orders/sql-repo.ts': `import type { OrdersRepo } from './orders.service';

export class SqlOrdersRepo implements OrdersRepo {
  async find(id: string) {
    const invoice = await fetch(\`\${BILLING_URL}/api/invoices/\${id}\`);
    return invoice.json();
  }
}
`,
  'src/orders/orders.controller.ts': `import { Controller, Get, Param } from '@nestjs/common';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Get(':id')
  find(@Param('id') id: string) {
    return this.service.find(id);
  }
}
`,
  'src/app.module.ts': `import { OrdersRepo } from './orders/orders.service';
import { SqlOrdersRepo } from './orders/sql-repo';

export const providers = [{ provide: OrdersRepo, useClass: SqlOrdersRepo }];
`,
  // Build output: never indexed.
  'dist/server.js': `app.get('/api/old', () => {});
`,
};

export const SHOP_WEB: Record<string, string> = {
  'src/api.ts': `/** Loads an order for the order page. */
export function loadOrder(id: string) {
  return fetch(\`/orders/\${id}\`);
}

export const placeOrder = (order: Order) => axios.post('/api/orders', order);
`,
  'src/OrderPage.tsx': `import { loadOrder, placeOrder } from './api';

export function OrderPage({ id }: { id: string }) {
  const order = loadOrder(id);
  return <button onClick={() => { placeOrder(order); runCommand('order.placed'); }}>Place</button>;
}
`,
};

export const BILLING: Record<string, string> = {
  'Controllers/InvoicesController.cs': `using Billing.Services;
namespace Billing.Controllers;

/// <summary>Invoices over HTTP.</summary>
[ApiController]
[Route("api/[controller]")]
public class InvoicesController : ControllerBase
{
    private readonly IInvoiceService _invoices;

    public InvoicesController(IInvoiceService invoices) { _invoices = invoices; }

    [HttpGet("{id}")]
    public Invoice Get(string id) => _invoices.Find(id);
}
`,
  'Services/InvoiceService.cs': `namespace Billing.Services;

public interface IInvoiceService
{
    Invoice Find(string id);
}

public class InvoiceService : IInvoiceService
{
    /// <summary>Finds an invoice, or loads it.</summary>
    public Invoice Find(string id)
    {
        return Load(id);
    }

    private Invoice Load(string id) => new Invoice(id);
}
`,
  'Program.cs': `var builder = WebApplication.CreateBuilder(args);
builder.Services.AddScoped<IInvoiceService, InvoiceService>();
var app = builder.Build();
app.MapGet("/health", () => "ok");
app.Run();
`,
};

/** Writes `files` into `dir` and commits them; the repository's folder. */
export function writeRepo(
  dir: string,
  files: Record<string, string>,
  message = 'Initial commit',
): string {
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(result.stderr);
  };
  mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  }
  // A folder not yet a repository of its own becomes one.
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: dir,
    encoding: 'utf8',
  });
  if (top.status !== 0 || realpathSync(top.stdout.trim()) !== realpathSync(dir))
    git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'dev@shop.example');
  git('config', 'user.name', 'Dev');
  git('add', '.');
  git('commit', '-q', '-m', message);
  return dir;
}
