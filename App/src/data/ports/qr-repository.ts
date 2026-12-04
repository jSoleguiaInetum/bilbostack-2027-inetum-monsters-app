import type { AdminQr, AdminQrInput, QrResolution } from '../../qr/types'

export interface QrRepository {
  list(): Promise<AdminQr[]>
  create(input: AdminQrInput): Promise<AdminQr>
  delete(id: string): Promise<void>
  resolve(content: string): Promise<QrResolution>
}
