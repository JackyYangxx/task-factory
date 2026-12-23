import { resetSnapshotLoggedOut } from './db';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const BASE = '/api/v1';
const TIMEOUT_MS = 15_000;

const AUTH_401_EXEMPT = new Set([
  '/auth/login',
  '/auth/setup',
  '/auth/register',
  '/auth/me',
]);

function pathnameOf(path: string): string {
  const queryIndex = path.indexOf('?');
  return queryIndex === -1 ? path : path.slice(0, queryIndex);
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers:
        body !== undefined && !(body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : undefined,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'TIMEOUT', '请求超时，请检查网络后重试。');
    }
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请确认后端服务已启动。');
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // non-json response
  }

  if (!response.ok) {
    if (response.status === 401 && !AUTH_401_EXEMPT.has(pathnameOf(path))) {
      resetSnapshotLoggedOut();
    }
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      response.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `请求失败（${response.status}）`,
    );
  }

  return data as T;
}
