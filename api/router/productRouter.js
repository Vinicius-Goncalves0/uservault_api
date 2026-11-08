import { Router } from "express";

import { createProductSchema, productQuerySchema, updateProductSchema } from '../validator/schema/productSchema.js'
import { accessValidator, isValidId, validateBody, validateQuery } from '../validator/validator.js'
import { validateAuth } from '../middleware/authMiddleware.js'

import * as productService from "../service/productService.js";

const productRouter = Router();

productRouter.post('/', validateAuth, validateBody(createProductSchema), async (req, res) => {
  const { name, price } = req.body;

  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  try {
    const product = await productService.createProduct({ name, price })

    res.status(201).json({
      id: product.id,
      name: product.name,
      price: new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(product.price),
      quantity: product.quantity,
    });
  } catch (error) {
    console.error('Error creating product:', error);
    return res.status(500).json({ error: 'Failed to create product' });
  }
});

productRouter.get('/', validateQuery(productQuerySchema), async (req, res) => {
  try {
    const { page, limit, include_total: includeTotal, cursor } = req.validatedQuery;
    const { products, total, nextCursor } = await productService.readAllProducts({
      page,
      limit,
      includeTotal,
      cursor,
    });

    if (products.length === 0) {
      return res.status(404).json({ error: 'No products found.' });
    }

    const pagination = cursor === undefined
      ? { page, limit }
      : { cursor, limit, next_cursor: nextCursor };
    if (total !== undefined) {
      pagination.total = total;
      pagination.total_pages = Math.ceil(total / limit);
    }

    res.status(200).json({
      data: products.map(({ id, name, price, quantity }) => ({ id, name, price, quantity })),
      pagination,
    });
  } catch (error) {
    console.error('Error fetching products:', error);
    return res.status(500).json({ error: 'Failed to fetch products' });
  }
});

productRouter.patch('/:productId', validateAuth, validateBody(updateProductSchema), async (req, res) => {
  const { name, price } = req.body;
  const productId = Number(req.params.productId);

  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  if (!isValidId(productId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  try {
    const product = await productService.updateProduct(productId, { name, price });

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.status(200).json({
      id: product.id,
      name: product.name,
      price: new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(product.price),
      quantity: product.quantity,
    });
  } catch (error) {
    console.error('Error updating product:', error);
    return res.status(500).json({ error: 'Failed to update product' });
  }
});

productRouter.delete('/:productId', validateAuth, async (req, res) => {
  const productId = Number(req.params.productId);

  if (!isValidId(productId)) {
    return res.status(400).json({ error: 'Invalid product id' });
  }

  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  try {
    const result = await productService.deleteProduct(productId);

    if (result.affected === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.status(204).send();
  } catch (error) {
    console.error('Error deleting product:', error);
    return res.status(500).json({ error: 'Failed to delete product' });
  }
});

export { productRouter };
