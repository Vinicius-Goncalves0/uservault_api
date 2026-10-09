export function canManageProduct(loggedUser) {
  return loggedUser.role === 'admin';
}