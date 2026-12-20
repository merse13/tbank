export const API_BASE_URL = (
  (import.meta.env.VITE_API_URL as string | undefined) || '/api'
).replace(/\/+$/, '')

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalized}`
}

function resolveRequestUrl(path: string): string {
  if (path === '/api') return API_BASE_URL
  if (path.startsWith('/api/')) return apiUrl(path.slice('/api'.length))
  return path
}

export class ApiError extends Error {
  code: string
  status: number

  constructor(message: string, code = 'ERROR', status = 500) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(resolveRequestUrl(path), init)
  const contentType = response.headers.get('content-type') || ''

  if (!response.ok) {
    if (contentType.includes('application/json')) {
      const payload = await response.json().catch(() => null)
      const err = payload?.error
      throw new ApiError(
        err?.message || 'Не удалось выполнить запрос. Попробуйте ещё раз.',
        err?.code || 'REQUEST_ERROR',
        response.status,
      )
    }
    throw new ApiError(
      'Сервер временно недоступен. Проверьте, что backend запущен.',
      'NETWORK_ERROR',
      response.status,
    )
  }

  return (await response.json()) as T
}

export async function uploadImage(file: File): Promise<{ url: string }> {
  const formData = new FormData()
  formData.append('file', file)
  return request<{ url: string }>('/api/uploads', {
    method: 'POST',
    body: formData,
  })
}
