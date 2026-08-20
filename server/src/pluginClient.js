const BASE_URL = process.env.PLUGIN_API_URL || 'http://127.0.0.1:8081';
const TOKEN = process.env.PLUGIN_API_TOKEN || '';

class PluginError extends Error {
  constructor(status, body) {
    super(`Plugin API error ${status}: ${body}`);
    this.status = status;
  }
}

async function call(method, path, body) {
  const res = await fetch(BASE_URL + path, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  if (!res.ok) {
    throw new PluginError(res.status, text);
  }
  return text ? JSON.parse(text) : null;
}

export const plugin = {
  get: (path) => call('GET', path),
  post: (path, body) => call('POST', path, body ?? {})
};

export { PluginError };
