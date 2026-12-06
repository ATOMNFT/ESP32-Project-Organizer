class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new ApiError(result?.error || 'The organizer could not complete the request.', response.status);
  }
  return { data: await response.json() as T };
}
export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: (path: string) => request('DELETE', path),
};

type User = { name: string };

export const auth = {
  async getSession() {
    return (await api.get<{ user: User | null; initialized: boolean }>('/api/session')).data;
  },
  async signIn(password: string) {
    return (await api.post<{ user: User }>('/api/session', { password })).data.user;
  },
  async signOut() {
    await api.delete('/api/session');
  },
};

// randomUUID requires HTTPS. getRandomValues also works on a private LAN over HTTP.
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
