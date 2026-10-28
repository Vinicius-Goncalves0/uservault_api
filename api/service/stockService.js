import { AppDataSource } from "../config/data-source.js";

const productRepo = AppDataSource.getRepository('Products');

export async function stockMovements(productId, { type, quantity }) {
  const adjustment = type === 'in' ? quantity : -quantity;
  const [updatedItem] = await AppDataSource.query(
    `UPDATE products
     SET quantity = quantity + $1
     WHERE id = $2 AND quantity + $1 >= 0
     RETURNING id, name, price, quantity`,
    [adjustment, productId],
  );

  if (updatedItem) {
    return updatedItem;
  }

  const item = await productRepo.findOneBy({ id: productId });
  if (!item) {
    return null;
  }

  if (type === 'out') {
    return {
      insufficientStock: true,
      available: item.quantity,
    };
  }
}