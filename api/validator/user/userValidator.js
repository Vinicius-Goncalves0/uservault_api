export function isValidId(id) {
  return Number.isSafeInteger(id) && id > 0;
}

export function canManageUser(id, loggedUser) {
  return loggedUser.id === id || loggedUser.role === 'admin';
}