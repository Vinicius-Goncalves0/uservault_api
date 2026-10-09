import { Router } from "express";

import { createProductSchema } from '../validator/product/productSchema.js'

import { createProduct } from "../service/productService.js";

const productRouter = Router();

//create new product
productRouter.post('/', async (req, res) => {
  const result = createProductSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ message: 'Name and price are required.' });
  }

  const { name, price } = result.data;

  try {
    const product = await createProduct({ name, price })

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
productRouter.get('/', async (req, res) => { });

//update product
productRouter.patch('/:id', async (req, res) => { });

//delete product
productRouter.delete('/:id', async (req, res) => { });

export { productRouter };