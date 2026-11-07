import { z } from 'zod';
import { paginationQuerySchema } from './paginationSchema.js';

export const productQuerySchema = paginationQuerySchema;

export const createProductSchema = z.object({
  name: z
    .string()
    .refine((name) => name.trim().length > 0, 'Product name and price are required')
    .min(3, 'Product name must be between 3 and 99 characters long')
    .max(99, 'Product name must be between 3 and 99 characters long'),

  price: z
    .number({ error: 'Product price must be a number' })
    .positive('Price must be greater than 0'),
});

export const updateProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Product name must be between 3 and 99 characters long')
    .max(99, 'Product name must be between 3 and 99 characters long')
    .optional(),

  price: z
    .number({ error: 'Product price must be a number' })
    .positive('Price must be greater than 0')
    .optional(),
}).refine(
  (data) => data.name !== undefined || data.price !== undefined,
  { message: 'Provide a product name or price to update' },
);
