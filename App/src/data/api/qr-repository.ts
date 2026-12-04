import type { QrRepository } from '../ports/qr-repository'
import { DataError } from '../errors'
import { toQrPayload } from '../../qr/qr-codec'
import { toAdminQr, type AdminQrDto, type QrResolutionDto } from './dto'
import type { HttpClient } from './http-client'

export function createApiQrRepository(client: HttpClient): QrRepository {
  async function list() {
    const dtos = await client.request<AdminQrDto[]>('/admin/qrs')
    return dtos.map(toAdminQr)
  }

  async function create(input: Parameters<QrRepository['create']>[0]) {
    const dto = await client.request<AdminQrDto>('/admin/qrs', {
      method: 'POST',
      body: input,
    })
    return toAdminQr(dto)
  }

  async function deleteQr(id: string) {
    await client.request<void>(`/admin/qrs/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async function resolve(content: string) {
    const dto = await client.request<QrResolutionDto>('/qr/resolve', {
      method: 'POST',
      body: { content },
    })
    const payload = toQrPayload(dto?.payload)
    if (!payload) throw new DataError('UNKNOWN', 'Respuesta de QR inválida')
    return { payload, signed: dto.signed === true }
  }

  return { list, create, delete: deleteQr, resolve }
}
