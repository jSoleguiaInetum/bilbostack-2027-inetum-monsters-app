import { DataError } from '../errors'
import type { SyncBattlesRepository } from '../ports'

function notSupportedError(): DataError {
  return new DataError('NOT_SUPPORTED', 'El combate síncrono solo está disponible en modo api')
}

function reject(): Promise<never> {
  return Promise.reject(notSupportedError())
}

export const localSyncBattlesRepository: SyncBattlesRepository = {
  challenge: () => reject(),
  getChallenge: () => reject(),
  accept: () => reject(),
  decline: () => reject(),
  cancel: () => reject(),
  finalize: () => reject(),
  connectInbox: () => { throw notSupportedError() },
  connectRoom: () => { throw notSupportedError() },
}
