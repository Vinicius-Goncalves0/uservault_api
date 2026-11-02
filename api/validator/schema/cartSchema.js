import { z } from 'zod';

export const addCartItemSchema = z.object({
  product_id: z
    .number({ error: 'The product_id must be a number.' })
    .int({ error: 'The product_id must be an integer.' })
    .positive({ error: 'The product_id must be greater than zero.' }),
  quantity: z
    .number({ error: 'The quantity must be a number.' })
    .int({ error: 'The quantity must be an integer.' })
    .positive({ error: 'The quantity must be greater than zero.' })
    .max(1000, 'The quantity must be at most 1000.'),
});
