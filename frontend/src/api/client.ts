import { API_BASE_URL } from '../config/env'
import type { ApiEnvelope, RequestOptions } from '../types/api'
import type { ApiMeta, WithMeta } from '../types/provenance'
import { getAccessToken } from '../auth/supabase'

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

async function requestEnvelope<T>(
  path: string,
  method: HttpMethod,
  body?: unknown,
  options: RequestOptions = {},
): Promise<WithMeta<T>> {
  const controller = new AbortController()
  let timedOut = false
  const timeout = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs ?? 15000)
  const abortFromCaller = () => controller.abort()
  options.signal?.addEventListener('abort', abortFromCaller, { once: true })

  try {
    const accessToken = await getAccessToken()
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

    const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | T | null

    if (!response.ok && !options.acceptStatuses?.includes(response.status)) {
      const message =
        payload && typeof payload === 'object' && 'error' in payload && payload.error
          ? String(payload.error)
          : `Request failed with ${response.status}`
      throw new Error(message)
    }

    const meta =
      payload && typeof payload === 'object' && 'meta' in payload
        ? ((payload as { meta?: ApiMeta }).meta ?? null)
        : null
    if (options.unwrapData !== false && payload && typeof payload === 'object' && 'data' in payload) {
      return { data: payload.data as T, meta }
    }

    return { data: payload as T, meta }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(timedOut ? 'Request timed out. The Flask API took too long to respond.' : 'Request canceled.', {
        cause: error,
      })
    }
    if (error instanceof TypeError) {
      // fetch() rejects with a bare TypeError when the server is unreachable, asleep, or blocked by CORS.
      throw new Error('Cannot reach the StockSense server. It may be waking up (the free server sleeps when idle) or offline. Try again in a moment.', { cause: error })
    }
    throw error
  } finally {
    options.signal?.removeEventListener('abort', abortFromCaller)
    window.clearTimeout(timeout)
  }
}

async function request<T>(
  path: string,
  method: HttpMethod,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  return (await requestEnvelope<T>(path, method, body, options)).data
}

export const apiClient = {
  /** GET that also returns the response provenance (meta), used to label data as live, cached, and so on. */
  getWithMeta: <T>(path: string, options?: RequestOptions) => requestEnvelope<T>(path, 'GET', undefined, options),
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, 'GET', undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, 'POST', body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, 'PUT', body, options),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, 'DELETE', undefined, options),
}
