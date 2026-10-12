import { z } from 'zod';

export const stockMovementSchema = z.object({
  type: z
    .enum(['in', 'out'], { error: 'The type must be "in" or "out"', }),
  quantity: z
    .number({ error: 'The quantity must be a number.' })
    .int({ error: 'The quantity must be an integer.' })
    .positive({ error: 'The quantity must be greater than zero.' }),
});