import type { SettingsRepository } from '../ports'
import { toAppSettings, type AppSettingsDto } from './dto'
import type { HttpClient } from './http-client'

export function createApiSettingsRepository(client: HttpClient): SettingsRepository {
  async function get() {
    return toAppSettings(await client.request<AppSettingsDto>('/settings'))
  }

  async function update(patch: Parameters<SettingsRepository['update']>[0]) {
    const dto = await client.request<AppSettingsDto>('/settings', {
      method: 'PATCH',
      body: { ...patch },
    })
    return toAppSettings(dto)
  }

  return { get, update }
}
