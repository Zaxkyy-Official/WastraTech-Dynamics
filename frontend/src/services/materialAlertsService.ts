import { API_ENDPOINTS } from '../constants';
import apiClient from './apiClient';
import type { ApiSuccess, StockAlertItem, StockAlertsResponse } from '../types/api';

export type { StockAlertItem, StockAlertsResponse };

/** UC-F05: owner-only; data dari SQL view v_material_stock_alerts. */
export async function fetchStockAlerts(signal?: AbortSignal): Promise<StockAlertsResponse> {
  const response = await apiClient.get<ApiSuccess<StockAlertsResponse>>(
    API_ENDPOINTS.MATERIAL_ALERTS,
    { signal }
  );
  return response.data.data;
}
