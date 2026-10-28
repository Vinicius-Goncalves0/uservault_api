export function seedProduct(
  database,
  { id, name = 'Sample product', price = '19.90', quantity = 10 } = {},
) {
  return database.insert('Products', {
    ...(id === undefined ? {} : { id }),
    name,
    price,
    quantity,
  });
}

export function seedUser(
  database,
  { id, name = 'Sample user', password = 'hashed-password', role = 'user' } = {},
) {
  return database.insert('Users', {
    ...(id === undefined ? {} : { id }),
    name,
    password,
    role,
  });
}
