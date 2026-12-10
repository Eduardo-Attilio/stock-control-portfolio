import { cookies, headers } from 'next/headers'
import axios, { isAxiosError } from 'axios'
import type { ApiPageResponse, ApiResponse } from '@/types/api'

const networkCodes = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNABORTED',
  'ERR_BAD_REQUEST', 'ERR_BAD_RESPONSE', 'ERR_NETWORK', 'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID',
])
const apiResourcePattern = /^\/api\/(auth|users|sectors|categories|products|moves|dashboard)(?:\/|$)/
export const apiUnavailableMessage = 'Serviço temporariamente indisponível. Tente novamente mais tarde.'

export class ApiUnavailableError extends Error {
  constructor(readonly status?: number) {
    super('Stock Control service is temporarily unavailable.')
    // The technical diagnosis is logged separately, including in development.
    this.stack = ''
  }
}

export function logApiFailure(message: string, metadata?: Record<string, string | number | undefined>) {
  // React can replay console calls from server renders in the browser in development.
  process.stderr.write(`${message}${metadata ? ` ${JSON.stringify(metadata)}` : ''}\n`)
}

export function readApiPage<T>({ data, error, total }: ApiResponse<T[]> & { total?: number }): ApiPageResponse<T> {
  if (error === null && Array.isArray(data) && typeof total === 'number' && Number.isSafeInteger(total) && total >= data.length) {
    return { data, error, total }
  }
  logApiFailure('Stock Control API returned an invalid paginated response')
  throw new ApiUnavailableError()
}

export function getApiClientErrorMessage(error: unknown): string | undefined {
  if (!isAxiosError(error) || !error.response) return
  const { status, data } = error.response
  if (status >= 400 && status < 500 && typeof data?.error === 'string') return data.error
}

export async function getServerApi() {
  const cookieStore = await cookies()
  const token = cookieStore.get('session_token')?.value
  const baseURL = process.env.API_BASE_URL?.trim()
  if (!baseURL) {
    logApiFailure('API_BASE_URL is missing or empty. Configure the environment variable.')
    throw new ApiUnavailableError()
  }
  const url = URL.canParse(baseURL) ? new URL(baseURL) : null
  if (!url || !/^https?:\/\//i.test(baseURL) || url.username || url.password || /[?#]/.test(baseURL) ||
      /\/api\/*$/i.test(url.pathname)) {
    logApiFailure('API_BASE_URL must be an HTTP(S) base URL without credentials, query, fragment or trailing /api.')
    throw new ApiUnavailableError()
  }

  const api = axios.create({
    baseURL,
    timeout: 18_000,
    maxRedirects: 0,
    maxContentLength: 16 * 1024 * 1024,
    maxBodyLength: 6 * 1024 * 1024,
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
  })

  api.interceptors.request.use(async config => {
    if (config.url && ['/api/auth/login', '/api/auth/activate', '/api/auth/reset-password',
      '/api/auth/change-password', '/api/auth/me'].includes(config.url) && config.method !== 'get') {
      const origin = (await headers()).get('x-stock-auth-origin')
      if (origin) config.headers.set('x-stock-auth-origin', origin)
    }
    return config
  })

  api.interceptors.response.use(response => {
    const { data, config, status } = response
    if (config.responseType === 'arraybuffer' && config.url?.startsWith('/api/auth/avatars/') &&
        /^image\/(png|jpeg)$/.test(String(response.headers['content-type']))) return response
    if (!data || typeof data !== 'object' || !Object.hasOwn(data, 'error') || !Object.hasOwn(data, 'data')) {
      logApiFailure('Stock Control API returned an unexpected response', {
        method: config.method, resource: config.url?.match(apiResourcePattern)?.[1], status,
      })
      throw new ApiUnavailableError(status)
    }
    return response
  }, (error: unknown) => {
    if (isAxiosError(error) && error.config?.responseType === 'arraybuffer' &&
        error.response && [401, 403, 404].includes(error.response.status)) throw error
    if (!getApiClientErrorMessage(error)) {
      const failure = isAxiosError(error) ? error : undefined
      const code = failure?.code
      logApiFailure('Stock Control API request failed', {
        method: failure?.config?.method,
        resource: failure?.config?.url?.match(apiResourcePattern)?.[1],
        status: failure?.response?.status,
        code: code && networkCodes.has(code) ? code : undefined,
      })
      throw new ApiUnavailableError(failure?.response?.status)
    }
    throw error
  })

  return api
}
