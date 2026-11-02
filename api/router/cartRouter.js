import { Router } from 'express';

import { validateAuth } from '../middleware/authMiddleware.js';
import { checkoutSchema } from '../validator/schema/orderSchema.js';
import { addCartItemSchema } from '../validator/schema/cartSchema.js';
import { isValidId, validateBody } from '../validator/validator.js';

import * as cartService from '../service/cartService.js';
import { CartError } from '../service/cartService.js';
import * as orderService from '../service/orderService.js';
import { OrderError } from '../service/orderService.js';

const cartRouter = Router();

function sendCartError(res, error, fallbackMessage) {
  if (error instanceof CartError || error instanceof OrderError) {
    return res.status(error.status).json(error.body);
  }

  console.error(fallbackMessage, error);
  return res.status(500).json({ error: 'Internal server error' });
}

cartRouter.get('/', validateAuth, async (req, res) => {
  try {
    return res.status(200).json(await cartService.getCart(req.loggedUser.id));
  } catch (error) {
    return sendCartError(res, error, 'Error fetching cart:');
  }
});

cartRouter.post('/items', validateAuth, validateBody(addCartItemSchema), async (req, res) => {
  try {
    const { product_id: productId, quantity } = req.body;
    const cart = await cartService.addItem(req.loggedUser.id, productId, quantity);

    return res.status(200).json(cart);
  } catch (error) {
    return sendCartError(res, error, 'Error adding item to cart:');
  }
});

cartRouter.delete('/items/:productId', validateAuth, async (req, res) => {
  const productId = Number(req.params.productId);

  if (!isValidId(productId)) {
    return res.status(400).json({ error: 'Invalid product id.' });
  }

  try {
    return res.status(200).json(await cartService.removeItem(req.loggedUser.id, productId));
  } catch (error) {
    return sendCartError(res, error, 'Error removing item from cart:');
  }
});

cartRouter.post('/checkout', validateAuth, validateBody(checkoutSchema), async (req, res) => {
  try {
    const { items } = await cartService.getCart(req.loggedUser.id);

    if (items.length === 0) {
      return res.status(409).json({ error: 'Cart is empty.' });
    }

    const order = await orderService.createOrder(
      req.loggedUser.id,
      { items: items.map(({ product_id, quantity }) => ({ product_id, quantity })) },
    );

    const { method, card_number: cardNumber, holder_name: holderName } = req.body.payment;
    const checkout = await orderService.checkoutOrder(order.id, req.loggedUser, {
      method,
      cardNumber,
      holderName,
    });

    await cartService.clearCart(req.loggedUser.id);
    return res.status(200).json(checkout);
  } catch (error) {
    if (error instanceof OrderError && error.status === 402) {
      try {
        await cartService.clearCart(req.loggedUser.id);
      } catch (cleanupError) {
        return sendCartError(res, cleanupError, 'Error clearing cart after declined payment:');
      }
    }

    return sendCartError(res, error, 'Error checking out cart:');
  }
});

export { cartRouter };
