import { Router } from "express";

import { createProductSchema, updateProductSchema } from '../validator/product/productSchema.js'
import { canManageProduct, isValidId } from '../validator/product/productValidator.js'
import { validateAuth } from '../middleware/authMiddleware.js'

import * as productService from "../service/productService.js";

const productRouter = Router();

//create new product
productRouter.post('/', validateAuth, async (req, res) => {
  if (!canManageProduct(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  const result = createProductSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ message: 'Name and price are required.' });
  }

  const { name, price } = result.data;

  try {
    const product = await productService.createProduct({ name, price })

    res.status(201).json({
      id: product.id,
      name: product.name,
      price: new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(product.price),
    });
  } catch (error) {
    console.error('Error creating product:', product);
    return res.status(500).json({ error: 'Failed to create product' });
  }
});

//read product
productRouter.get('/', async (req, res) => {
  try {
    const products = await productService.readAllProducts();

    if (products.length === 0) {
      return res.status(404).json({ error: 'No products found.' });
    }

    res.status(200).json(
      products.map(({ id, name, price }) => ({ id, name, price }))
    );
  } catch (error) {
    console.error('Error fetching products:', error);
    return res.status(500).json({ error: 'Failed to fetch products' });
  }
});

//update product
productRouter.patch('/:id', validateAuth, async (req, res) => {
  if (!canManageProduct(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  const id = Number(req.params.id);

  if (!isValidId(id)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  const result = updateProductSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const { name, price } = result.data;

  try {
    const product = await productService.updateProduct(id, { name, price });

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.status(200).json({
      id: product.id,
      name: product.name,
      price: product.price,
    });
  } catch (error) {
    console.error('Error updating product:', error);
    return res.status(500).json({ error: 'Failed to update product' });
  }
});

//delete product
productRouter.delete('/:id', validateAuth, async (req, res) => {
  const id = Number(req.params.id);

  if (!isValidId(id)) {
    return res.status(400).json({ error: 'Invalid product id' });
  }

  if (!canManageProduct(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  try {
    const result = await productService.deleteProduct(id);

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