import jwt from 'jsonwebtoken';

export async function startServer(createApp) {
  const server = createApp().listen(0, '127.0.0.1');

  if (!server.listening) {
    await new Promise((resolve, reject) => {
      const onError = (error) => reject(error);

      server.once('error', onError);
      server.once('listening', () => {
        server.off('error', onError);
        resolve();
      });
    });
  }

  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  return {
    origin,
    async request(path, { method = 'GET', token, body, headers = {} } = {}) {
      const requestHeaders = { ...headers };

      if (token) {
        requestHeaders.Authorization = `Bearer ${token}`;
      }

      if (body !== undefined) {
        requestHeaders['Content-Type'] = 'application/json';
      }

      const response = await fetch(`${origin}${path}`, {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      const text = await response.text();
      let parsed = text;

      try {
        parsed = text.length > 0 ? JSON.parse(text) : undefined;
      } catch {
        parsed = text;
      }

      return { status: response.status, body: parsed, text, headers: response.headers };
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections?.();
      });
    },
  };
}

export function signToken({ id, name = `user-${id}`, role = 'user', tokenVersion = 1 }, options = {}) {
  return jwt.sign({ id, name, role, tokenVersion }, process.env.JWT_SECRET, {
    expiresIn: '1h',
    ...options,
  });
}

export async function withSilencedErrors(callback) {
  const original = console.error;

  console.error = () => {};

  try {
    return await callback();
  } finally {
    console.error = original;
  }
}
