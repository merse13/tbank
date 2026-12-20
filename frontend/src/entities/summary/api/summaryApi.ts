import { apiUrl, request } from '@/shared/api'
import type { Summary } from '../model/types'

export async function getSummary(): Promise<Summary> {
  return request<Summary>('/api/summary')
}

export function getExportCsvUrl(): string {
  return apiUrl('/reports/export.csv')
}
