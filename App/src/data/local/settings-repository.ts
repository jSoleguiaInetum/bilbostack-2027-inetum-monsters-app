import { resolveAppSettings, type AppSettings } from '../../lib/settings'
import type { SettingsRepository } from '../ports/settings-repository'
import { readJson, STORAGE_KEYS, writeJson } from './storage'

function readSettings(): AppSettings {
  return resolveAppSettings(readJson<Partial<Record<string, unknown>>>(
    STORAGE_KEYS.settings,
    {},
  ))
}

async function get(): Promise<AppSettings> {
  return readSettings()
}

async function update(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = resolveAppSettings({ ...readSettings(), ...patch })
  writeJson(STORAGE_KEYS.settings, next)
  return next
}

export const localSettingsRepository: SettingsRepository = { get, update }
