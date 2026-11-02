// Every kind of op, in one table.

import { attachmentKinds } from './attachments';
import { commentKinds } from './comments';
import { createKinds } from './create';
import { fieldKinds } from './fields';
import { relationKinds } from './relations';
import { statusKinds } from './status';
import type { OpContext, OpTable } from './types';
import { worklogKinds } from './worklogs';

export const opTable = (ctx: OpContext): OpTable => ({
  ...createKinds(ctx),
  ...attachmentKinds(ctx),
  ...relationKinds(ctx),
  ...fieldKinds(ctx),
  ...commentKinds(ctx),
  ...statusKinds(ctx),
  ...worklogKinds(ctx),
});
