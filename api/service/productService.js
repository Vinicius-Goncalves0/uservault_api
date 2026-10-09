import { AppDataSource } from "../config/data-source.js";

const productRepo = AppDataSource.getRepository('Products');

export async function createProduct({ name, price }) {
  const newProduct = productRepo.create({ name, price });
  return productRepo.save(newProduct);
};

export async function readAllProducts() {
  return productRepo.find();
};

export async function updateProduct(id, { name, price }) {
  const product = await productRepo.findOneBy({ id });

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

export async function deleteProduct(id) {
  return productRepo.delete(id);
};