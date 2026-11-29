// Supabase REST client using fetch without an additional SDK.
// Use a publishable or anon key, never a service-role key or database password.
const origin = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

class CloudError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function cloudConfigured(): boolean {
  return !!origin && !!key;
}
export async function request<T>(path: string, method = 'GET', body?: unknown,
  accessToken?: string | null, headers: Record<string, string> = {}): Promise<T> {
  if (!cloudConfigured()) throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env');
  const endpoint = new URL(origin);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.origin !== origin)
    throw new Error('The Supabase URL must be an HTTPS origin.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${origin}${path}`, {
    method, headers: {
      apikey: key,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    }, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new CloudError(response.status, detail?.msg || detail?.message || detail?.error_description ||
        detail?.error || `Supabase request failed (${response.status})`);
    }
    if (response.status === 204 || response.headers.get('content-length') === '0') return undefined as T;
    const raw = await response.text();
    return raw ? JSON.parse(raw) as T : undefined as T;
  } finally {
    clearTimeout(timeout);
  }
}
