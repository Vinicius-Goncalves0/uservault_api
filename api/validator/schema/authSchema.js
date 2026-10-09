import { z } from 'zod';

export const authSchema = z.object({
  name: z
    .string({ error: 'Name and password are required' })
    .trim()
    .min(1, 'Name and password are required'),

  password: z
    .string({ error: 'Name and password are required' })
    .trim()
    .min(1, 'Name and password are required'),
});