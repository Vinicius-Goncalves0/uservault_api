import { Router } from 'express';

import {
  checkoutSchema,
  createOrderSchema,
  updateOrderStatusSchema,
} from '../validator/schema/orderSchema.js';
import { paginationQuerySchema } from '../validator/schema/paginationSchema.js';
import { accessValidator, isValidId, validateBody, validateQuery } from '../validator/validator.js';
import { validateAuth } from '../middleware/authMiddleware.js';

import * as orderService from '../service/orderService.js';
import { OrderError } from '../service/orderService.js';

const orderRouter = Router();

function validateOrderId(req, res, next) {
  const orderId = Number(req.params.orderId);

  if (!isValidId(orderId)) {
    return res.status(400).json({ error: 'Invalid order id' });
  }

  req.orderId = orderId;
  next();
}

function sendOrderError(res, error, fallbackMessage) {
  if (error instanceof OrderError) {
    return res.status(error.status).json(error.body);
  }

  console.error(fallbackMessage, error);
  return res.status(500).json({ error: 'Internal server error' });
}

orderRouter.post('/', validateAuth, validateBody(createOrderSchema), async (req, res) => {
  try {
    const order = await orderService.createOrder(req.loggedUser.id, { items: req.body.items });

    return res.status(201).json(order);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json(error.body);
    }

    console.error('Error creating order:', error);
    return res.status(500).json({ error: 'Failed to create order' });
  }
});

orderRouter.get('/', validateAuth, validateQuery(paginationQuerySchema), async (req, res) => {
  try {
    const { page, limit, include_total: includeTotal, cursor } = req.validatedQuery;
    const { orders, total, nextCursor } = await orderService.readOrders(req.loggedUser, {
      page, limit, includeTotal, cursor,
    });

    if (orders.length === 0) {
      return res.status(404).json({ error: 'No orders found.' });
    }

    const pagination = cursor === undefined
      ? { page, limit }
      : { cursor, limit, next_cursor: nextCursor };
    if (total !== undefined) {
      pagination.total = total;
      pagination.total_pages = Math.ceil(total / limit);
    }

    return res.status(200).json({
      data: orders,
      pagination,
    });
  } catch (error) {
    console.error('Error fetching orders:', error);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

orderRouter.get('/:orderId', validateAuth, validateOrderId, async (req, res) => {
  try {
    const order = await orderService.readOrderById(req.orderId, req.loggedUser);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    return res.status(200).json(order);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json(error.body);
    }

    console.error('Error fetching order:', error);
    return res.status(500).json({ error: 'Failed to fetch order' });
  }
});

orderRouter.patch('/:orderId/status', validateAuth, validateOrderId, validateBody(updateOrderStatusSchema), async (req, res) => {
  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  try {
    const order = await orderService.updateOrderStatus(req.orderId, req.body.status);

    return res.status(200).json(order);
  } catch (error) {
    return sendOrderError(res, error, 'Error updating order status:');
  }
});

orderRouter.post('/:orderId/checkout', validateAuth, validateOrderId, validateBody(checkoutSchema), async (req, res) => {
  const { method, card_number: cardNumber, holder_name: holderName } = req.body.payment;

  try {
    const checkout = await orderService.checkoutOrder(req.orderId, req.loggedUser, {
      method,
      cardNumber,
      holderName,
    });

    return res.status(200).json(checkout);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json(error.body);
    }

    console.error('Error checking out order:', error);
    return res.status(500).json({ error: 'Failed to checkout order' });
  }
});

export { orderRouter };
