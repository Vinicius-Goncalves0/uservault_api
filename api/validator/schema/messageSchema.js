import { z } from 'zod';

import { ORDER_STATUS_VALUES } from '../../service/orderService.js';
import { paginationQuerySchema } from './paginationSchema.js';

export const messageQuerySchema = paginationQuerySchema.extend({
  order_id: z.coerce
    .number({ error: 'The order_id must be a number.' })
    .int({ error: 'The order_id must be an integer.' })
    .positive({ error: 'The order_id must be greater than zero.' })
    .optional(),

  status: z
    .enum(ORDER_STATUS_VALUES, {
      error: `The status must be one of: ${ORDER_STATUS_VALUES.join(', ')}.`,
    })
    .optional(),
});
