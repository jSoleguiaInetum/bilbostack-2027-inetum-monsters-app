export class AppError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, message: string, code = 'APP_ERROR') {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
  }
}

export function badRequest(message: string): AppError {
  return new AppError(400, message, 'VALIDATION')
}

export function unauthorized(message = 'No autenticado'): AppError {
  return new AppError(401, message, 'UNAUTHORIZED')
}

export function notFound(message = 'Recurso no encontrado'): AppError {
  return new AppError(404, message, 'NOT_FOUND')
}

export function conflict(message: string): AppError {
  return new AppError(409, message, 'CONFLICT')
}

export function tooManyRequests(message: string): AppError {
  return new AppError(429, message, 'RATE_LIMIT')
}

export function notImplemented(message: string): AppError {
  return new AppError(501, message, 'NOT_IMPLEMENTED')
}
