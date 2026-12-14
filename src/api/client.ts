// ── TerraFlux Base API Client & HTTP Transport ─────────────────────────────

import { firebaseAuth } from '../firebase';

const resolveApiBase = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }
  // In production, default to relative origin (for reverse proxies / same-origin deployments)
  if (import.meta.env.PROD) {
    return '';
  }
  // In local development, fallback to local backend port
  return 'http://localhost:8000';
};

const API_BASE = resolveApiBase();

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function authenticatedFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  if (!endpoint.startsWith('/api/')) throw new Error('Invalid TerraFlux API path.');
  const user = firebaseAuth().currentUser;
  if (!user) throw new ApiError('Sign in to continue.', 401);
  const token = await user.getIdToken();
  if (firebaseAuth().currentUser !== user) throw new ApiError('Your account changed. Try again.', 401);

  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');

  return fetch(`${API_BASE}${endpoint}`, { ...options, headers, redirect: 'error' });
}

export async function apiResponseError(response: Response): Promise<ApiError> {
  const payload = await response.json().catch(() => null);
  const detail = payload?.detail ?? payload;
  const message = (typeof detail === 'string' ? detail : detail?.message)
    || `HTTP ${response.status}: ${response.statusText}`;
  return new ApiError(message, response.status, detail);
}

export async function apiClient<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await authenticatedFetch(endpoint, options);
  if (!response.ok) throw await apiResponseError(response);
  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return (await response.json()) as T;
  return (await response.text()) as T;
}

export { API_BASE };
