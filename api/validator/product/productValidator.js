export function isValidId(id) {
  return Number.isSafeInteger(id) && id > 0;
}

export function canManageProduct(loggedUser) {
  return loggedUser.role === 'admin';
}