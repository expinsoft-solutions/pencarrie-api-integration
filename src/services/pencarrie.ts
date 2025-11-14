import type {
  PencarrieApiError,
  PencarrieConfig,
  StockCSVData,
} from "../types/pencarrie";

/**
 * Fetches stock data from Pencarrie API via backend route
 *
 * The backend route handles the actual API call to avoid CORS issues.
 * Customer code is retrieved from environment variables on the backend.
 *
 * @param config - Configuration object (customerCode is optional, backend uses env var)
 * @returns Stock data with SKU to quantity mapping
 *
 * @example
 * ```ts
 * const stock = await getStockCSV({ customerCode: "" });
 * const quantity = stock.skuMap.get('SKU-123');
 * ```
 */
export async function getStockCSV(
  config: PencarrieConfig
): Promise<StockCSVData> {
  try {
    const response = await fetch("/api/pencarrie/stock", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customerCode: config.customerCode || "",
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw {
        message:
          errorData.error ||
          `API request failed: ${response.statusText} (${response.status})`,
        status: response.status,
        statusText: response.statusText,
      } as PencarrieApiError;
    }

    const result = await response.json();

    if (!result.success || !result.data) {
      throw {
        message: result.error || "Failed to fetch stock data",
        status: 0,
        statusText: "API Error",
      } as PencarrieApiError;
    }

    // Convert Record to Map for efficient lookups
    const skuMap = new Map<string, number>();
    Object.entries(result.data.skuMap).forEach(([sku, quantity]) => {
      skuMap.set(sku, quantity as number);
    });

    return {
      entries: result.data.entries,
      skuMap,
    };
  } catch (error) {
    if (error && typeof error === "object" && "message" in error) {
      throw error;
    }
    throw {
      message:
        error instanceof Error ? error.message : "Unknown error occurred",
    } as PencarrieApiError;
  }
}
