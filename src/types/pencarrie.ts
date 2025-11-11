// Pencarrie API Types

export interface PencarrieConfig {
  customerCode: string;
  baseUrl?: string; // Defaults to sandbox if not provided
}

export interface StockCSVEntry {
  sku: string;
  quantity: number;
}

export interface StockCSVData {
  entries: StockCSVEntry[];
  skuMap: Map<string, number>; // Map of SKU -> quantity for quick lookup
}

export interface PencarrieApiError {
  message: string;
  status?: number;
  statusText?: string;
}

