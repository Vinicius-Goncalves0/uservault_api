import { z } from 'zod';

export const createUserSchema = z.object({
  name: z
    .string({ error: 'Name and password are required' })
    .refine((name) => name.trim().length > 0, 'Name and password are required')
    .refine((name) => !/\p{N}/u.test(name), 'Name must not contain numbers')
    .min(3, 'Name must be between 3 and 99 characters long')
    .max(99, 'Name must be between 3 and 99 characters long'),

  password: z
    .string({ error: 'Name and password are required' })
    .refine((password) => password.trim().length > 0, 'Name and password are required')
    .min(6, 'Password must be between 6 and 16 characters long')
    .max(16, 'Password must be between 6 and 16 characters long')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/\d/, 'Password must contain a number')
    .regex(/[^A-Za-z0-9\s]/, 'Password must contain a symbol'),
});

export const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Name must be between 3 and 99 characters long')
    .max(99, 'Name must be between 3 and 99 characters long')
    .refine((name) => !/\p{N}/u.test(name), 'Name must not contain numbers')
    .optional(),

  password: z
    .string()
    .trim()
    .min(6, 'Password must be between 6 and 16 characters long')
    .max(16, 'Password must be between 6 and 16 characters long')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/\d/, 'Password must contain a number')
    .regex(/[^A-Za-z0-9\s]/, 'Password must contain a symbol')
    .optional(),
}).refine(
  (data) => data.name !== undefined || data.password !== undefined,
  { message: 'Provide a name or a password to update' },
);