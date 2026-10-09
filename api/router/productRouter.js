import { Router } from "express";
import { z } from 'zod';
import { createProduct, readAllProducts, updateProduct, deleteProduct } from "../service/productService";

const productRouter = Router();

//create new product
productRouter.post('/', async (req, res) => {
  const result = productSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ message: 'Name and price are required.' });
  }

  const { name, price } = req.body ?? {};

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

const productSchema = z.object({
  name: z.string().trim().min(1),
  price: z.number().nonnegative(),
});

export { productRouter };