const apiOrigin = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(apiOrigin + path, options)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('The analysis service could not be reached. Check the local API and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    const detail = data?.detail
    if (typeof detail === 'string') throw new Error(detail)
    if (Array.isArray(detail)) {
      throw new Error(
        detail
          .map((item) => [item.loc?.slice(1).join('.'), item.msg].filter(Boolean).join(' — '))
          .join('. '),
      )
    }
    throw new Error(
      response.status >= 500 || data === null
        ? 'The analysis service is unavailable. Check the local API and try again.'
        : `The request could not be completed (HTTP ${response.status}).`,
    )
  }
  return data as T
}
