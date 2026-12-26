export type DataErrorCode =
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'UNAUTHORIZED'
  | 'RATE_LIMIT'
  | 'NOT_IMPLEMENTED'
  | 'OPPONENT_BUSY'
  | 'ALREADY_FOUGHT'
  | 'YOU_ARE_BUSY'
  | 'ROOM_EXPIRED'
  | 'NOT_YOUR_CHALLENGE'
  | 'NOT_SUPPORTED'
  | 'NETWORK'
  | 'UNKNOWN'

export class DataError extends Error {
  code: DataErrorCode
  serverCode?: string

  constructor(code: DataErrorCode, message: string, serverCode?: string) {
    super(message)
    this.name = 'DataError'
    this.code = code
    this.serverCode = serverCode
  }
}

export function toDataError(error: unknown): DataError {
  if (error instanceof DataError) return error
  if (error instanceof Error) return new DataError('UNKNOWN', error.message)
  return new DataError('UNKNOWN', 'Error de datos desconocido')
}
