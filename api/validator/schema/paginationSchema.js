import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  include_total: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  cursor: z.coerce.number().int().nonnegative().optional(),
});
