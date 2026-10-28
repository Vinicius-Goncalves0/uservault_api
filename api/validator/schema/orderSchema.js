import { z } from 'zod';

import { ORDER_STATUS_VALUES } from '../../service/orderService.js';

export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z
          .number({ error: 'The product_id must be a number.' })
          .int({ error: 'The product_id must be an integer.' })
          .positive({ error: 'The product_id must be greater than zero.' }),
        quantity: z
          .number({ error: 'The quantity must be a number.' })
          .int({ error: 'The quantity must be an integer.' })
          .positive({ error: 'The quantity must be greater than zero.' })
          .max(1000, 'The quantity must be at most 1000.'),
      }),
    )
    .min(1, 'The order must have at least 1 item.')
    .max(50, 'The order must have at most 50 items.'),
});

export const checkoutSchema = z
  .object({
    payment: z.object({
      method: z.enum(['card', 'pix', 'boleto'], {
        error: 'The payment method must be card, pix or boleto.',
      }),
      card_number: z
        .string({ error: 'The card_number must be a string.' })
        .regex(/^\d{13,19}$/, 'The card_number must contain 13 to 19 digits.')
        .optional(),
      holder_name: z
        .string({ error: 'The holder_name must be a string.' })
        .trim()
        .min(3, 'The holder_name must be between 3 and 99 characters long.')
        .max(99, 'The holder_name must be between 3 and 99 characters long.')
        .optional(),
    }),
  })
  .superRefine((data, ctx) => {
    if (data.payment.method === 'card' && !data.payment.card_number) {
      ctx.addIssue({
        code: 'custom',
        path: ['payment', 'card_number'],
        message: 'The card_number is required when the payment method is card.',
      });
    }
  });

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUS_VALUES, {
    error: `The status must be one of: ${ORDER_STATUS_VALUES.join(', ')}.`,
  }),
});
