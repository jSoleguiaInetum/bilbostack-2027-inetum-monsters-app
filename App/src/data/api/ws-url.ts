import { API_BASE_URL } from '../config'

export function buildWsUrl(
  path: string,
  baseUrl: string = API_BASE_URL,
  location: Pick<Location, 'protocol' | 'host'> = window.location,
): string {
  if (baseUrl) return `${baseUrl.replace(/^http/, 'ws').replace(/\/+$/, '')}${path}`
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}${path}`
}
