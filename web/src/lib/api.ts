export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: any) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// Vitrine no GitHub Pages (vite build --mode pages): respostas públicas congeladas em demo-api.json, sem servidor
let demoData: Promise<Record<string, unknown>> | undefined;
async function demoRequest<T>(method: Method, url: string): Promise<T> {
  if (method !== 'GET') throw new ApiError(0, 'Esta é uma versão de demonstração: agendamentos, compras e o painel funcionam no site completo.');
  demoData ??= fetch(`${import.meta.env.BASE_URL}demo-api.json`).then((r) => r.json());
  const d = await demoData;
  const hit = d[url] ?? d[url.split('?')[0]];
  if (hit === undefined) throw new ApiError(404, 'Indisponível na versão de demonstração.');
  return structuredClone(hit) as T;
}

async function request<T>(method: Method, url: string, body?: unknown): Promise<T> {
  if (import.meta.env.MODE === 'pages') return demoRequest<T>(method, url);
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'fetch',
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Verifique sua internet e tente novamente.');
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new ApiError(res.status, data?.error || `Erro ${res.status}`, data);
    if (res.status === 401 && url.startsWith('/api/admin')) window.dispatchEvent(new CustomEvent('auth:expired'));
    if (res.status === 403 && data?.details?.code === 'MUST_CHANGE_PASSWORD') window.dispatchEvent(new CustomEvent('auth:must-change'));
    throw err;
  }
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => request<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T = any>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T = any>(url: string) => request<T>('DELETE', url),
  upload: <T = any>(url: string, form: FormData) => request<T>('POST', url, form),
};

export const qs = (params: Record<string, unknown>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
};
