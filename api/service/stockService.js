import { AppDataSource } from "../config/data-source.js";

const productRepo = AppDataSource.getRepository('Products');

export async function stockMovements(productId, { type, quantity }) {
  const item = await productRepo.findOneBy({ id: productId });

  if (!item) {
    return null;
  }

  const newQuantity = type === 'in'
    ? item.quantity + quantity
    : item.quantity - quantity;

  if (newQuantity < 0) {
    return {
      insufficientStock: true,
      available: item.quantity,
    };
  }

  await productRepo.update(
    { id: productId },
    { quantity: newQuantity }
  );

  return productRepo.findOneBy({ id: productId });
}