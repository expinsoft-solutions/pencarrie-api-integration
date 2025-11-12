import type {
  PencarrieApiError,
  PencarrieConfig,
  StockCSVData,
  StockCSVEntry,
} from "../types/pencarrie";

const DEFAULT_BASE_URL =
  process.env.NEXT_PUBLIC_PENCARRIE_BASE_URL || "https://pencarrie.com/gateway";

/**
 * Call Pencarrie API and return CSV response (for pcgetstockcsv)
 */
async function callPencarrieAPICSV(
  functionName: string,
  customerCode: string,
  baseUrl: string = DEFAULT_BASE_URL
): Promise<string> {
  console.log("📡 Making API call to Pencarrie:", {
    baseUrl,
    customerCode,
    functionName,
  });

  const formData = new FormData();
  formData.append("function", functionName);
  formData.append("code", customerCode);

  try {
    console.log("🌐 Fetching from:", baseUrl);
    const response = await fetch(baseUrl, {
      method: "POST",
      body: formData,
    });
    
    console.log("📥 Response received:", {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
    });

    if (!response.ok) {
      const error: PencarrieApiError = {
        message: `API request failed: ${response.statusText} (${response.status})`,
        status: response.status,
        statusText: response.statusText,
      };
      throw error;
    }

    const csvText = await response.text();
    return csvText;
  } catch (error: any) {
    // Check for CORS errors
    if (
      error instanceof TypeError &&
      (error.message.includes("Failed to fetch") ||
        error.message.includes("CORS") ||
        error.message.includes("network") ||
        error.message.includes("Access-Control"))
    ) {
      throw {
        message:
          "CORS Error: The Pencarrie API does not support CORS. " +
          "Please contact Pencarrie support to enable CORS for your domain.",
        status: 0,
        statusText: "CORS Error",
      } as PencarrieApiError;
    }

    // Re-throw if it's already a PencarrieApiError
    if (error && typeof error === "object" && "message" in error) {
      throw error;
    }

    // Otherwise wrap it
    throw {
      message:
        error instanceof Error ? error.message : "Unknown error occurred",
    } as PencarrieApiError;
  }
}

/**
 * Parse stock CSV response
 * Format: SKU,quantity (e.g., "001M BLK 28/R,32")
 */
function parseStockCSV(csvContent: string): StockCSVData {
  const lines = csvContent.split("\n").filter((line) => line.trim());
  const entries: StockCSVEntry[] = [];
  const skuMap = new Map<string, number>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Find the last comma - everything before is SKU, after is quantity
    const lastCommaIndex = trimmed.lastIndexOf(",");
    if (lastCommaIndex === -1) continue;

    const sku = trimmed.substring(0, lastCommaIndex).trim();
    const quantityStr = trimmed.substring(lastCommaIndex + 1).trim();
    const quantity = parseInt(quantityStr, 10);

    if (sku && !isNaN(quantity)) {
      entries.push({ sku, quantity });
      skuMap.set(sku, quantity);
    }
  }

  return { entries, skuMap };
}

/**
 * Get all stock as CSV
 *
 * Returns all stock on the system as CSV containing SKU and free-to-sell quantities.
 * This is designed for bulk updates. Limited to once per 15 minutes.
 *
 * @param config - Pencarrie configuration with customer code
 * @returns Stock CSV data with SKU to quantity mapping
 *
 * @example
 * ```ts
 * const stockCSV = await getStockCSV({ customerCode: 'ABCD' });
 * const quantity = stockCSV.skuMap.get('001M BLK 28/R'); // Get quantity for a SKU
 * ```
 */
export async function getStockCSV(
  config: PencarrieConfig
): Promise<StockCSVData> {
  try {
    const baseUrl = config.baseUrl || DEFAULT_BASE_URL;
    const csvString = await callPencarrieAPICSV(
      "pcgetstockcsv",
      config.customerCode,
      baseUrl
    );

    const stockData = parseStockCSV(csvString);

    return stockData;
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
