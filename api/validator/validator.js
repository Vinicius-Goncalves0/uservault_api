export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({ errors: result.error.issues });
    }

    req.body = result.data;
    next();
  };
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      return res.status(400).json({ errors: result.error.issues });
    }

    req.validatedQuery = result.data;
    next();
  };
}

export function accessValidator(loggedUser) {
  return loggedUser.role === 'admin';
}

export function selfAccessValidator(id, loggedUser) {
  return loggedUser.id === id || loggedUser.role === 'admin';
}

export function isValidId(id) {
  return Number.isSafeInteger(id) && id > 0;
}
