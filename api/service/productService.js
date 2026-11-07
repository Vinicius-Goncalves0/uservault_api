import { AppDataSource } from "../config/data-source.js";
import { MoreThan } from 'typeorm';

const productRepo = AppDataSource.getRepository('Products');

export async function createProduct({ name, price }) {
  const newProduct = productRepo.create({ name, price });
  const savedProduct = await productRepo.save(newProduct);

  return productRepo.findOneBy({ id: savedProduct.id });
};

export async function readAllProducts({
  page = 1,
  limit = 50,
  includeTotal = false,
  cursor,
} = {}) {
  const usesCursor = cursor !== undefined;
  const results = await productRepo.find({
    where: usesCursor ? { id: MoreThan(cursor) } : {},
    order: { id: 'ASC' },
    skip: usesCursor ? 0 : (page - 1) * limit,
    take: usesCursor ? limit + 1 : limit,
  });
  const total = includeTotal ? await productRepo.count() : undefined;
  const hasNextPage = usesCursor && results.length > limit;
  const products = hasNextPage ? results.slice(0, limit) : results;

  return {
    products,
    total,
    nextCursor: hasNextPage ? products.at(-1).id : null,
  };
};

export async function updateProduct(productId, { name, price }) {
  const product = await productRepo.findOneBy({ id: productId });

  if (!product) {
    return null;
  }

  if (name) {
    product.name = name;
  }

  if (price) {
    product.price = price;
  }

  return productRepo.save(product);
};

export async function deleteProduct(productId) {
  return productRepo.delete({ id: productId });
};
