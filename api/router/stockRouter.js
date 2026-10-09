import { Router } from 'express';

import { stockMovementSchema } from '../validator/schema/stockSchema.js';
import { accessValidator, isValidId, validateBody } from '../validator/validator.js';
import { validateAuth } from '../middleware/authMiddleware.js';

import * as stockService from '../service/stockService.js';

const stockRouter = Router();

stockRouter.patch('/:productId/stock-movements', validateAuth, validateBody(stockMovementSchema), async (req, res) => {
  const { type, quantity } = req.body;
  const productId = Number(req.params.productId);

  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  if (!isValidId(productId)) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }

  try {
    const product = await stockService.stockMovements(productId, { type, quantity });

    if (!product) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (product.insufficientStock) {
      return res.status(409).json({
        error: 'Insufficient stock.',
        message: `There are only ${product.available} items in stock.`,
      });
    }

    res.status(200).json({
      id: product.id,
      name: product.name,
      price: new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(product.price),
      quantity: product.quantity,
    });
  } catch (error) {
    console.error('Error adding stock to the product:', error);
    return res.status(500).json({ error: 'Error adding stock to the product' });
  }
});

export { stockRouter };