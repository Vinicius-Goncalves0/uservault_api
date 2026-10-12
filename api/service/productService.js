import { AppDataSource } from "../config/data-source.js";

const productRepo = AppDataSource.getRepository('Products');

export async function createProduct({ name, price }) {
  const newProduct = productRepo.create({ name, price });
  const savedProduct = await productRepo.save(newProduct);

  return productRepo.findOneBy({ id: savedProduct.id });
};

export async function readAllProducts() {
  return productRepo.find();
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