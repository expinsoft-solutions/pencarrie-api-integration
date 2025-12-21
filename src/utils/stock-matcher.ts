import type { StockCSVData } from "../types/pencarrie";

/**
 * Extract the middle part of SKU between first and second "+"
 * Example: "PEN+001M.BLK.28/R+P1" → "001M.BLK.28/R"
 * If no "+" found, returns the original SKU
 */
function extractSkuMiddlePart(sku: string): string {
  const trimmed = sku.trim();
  const firstPlus = trimmed.indexOf("+");

  if (firstPlus === -1) {
    // No "+" found, return as is
    return trimmed;
  }

  const afterFirstPlus = trimmed.substring(firstPlus + 1);
  const secondPlus = afterFirstPlus.indexOf("+");

  if (secondPlus === -1) {
    // Only one "+" found, return everything after first "+"
    return afterFirstPlus;
  }

  // Return middle part between first and second "+"
  return afterFirstPlus.substring(0, secondPlus);
}

/**
 * Normalize SKU for comparison (extract middle part, replace dots with spaces, and convert to uppercase)
 *
 * Example: "001M.BLK.28/R" → "001M BLK 28/R"
 */
export function normalizeSkuForComparison(sku: string): string {
  const middlePart = extractSkuMiddlePart(sku);
  // Replace dots with spaces for matching
  return middlePart.replace(/\./g, " ").toUpperCase().trim();
}

/**
 * Get stock quantity for a specific SKU
 *
 * Note: The full SKU is displayed in the UI, but matching uses only the middle
 * part between "+" characters for comparison.
 *
 * Example:
 * - Display: "PEN+001M.BLK.28/R+P1" (full SKU shown in table)
 * - Matching: "001M.BLK.28/R" (middle part used for stock lookup)
 *
 * @param stockData - Stock CSV data from Pencarrie API
 * @param sku - Full SKU from product (e.g., "PEN+001M.BLK.28/R+P1")
 * @returns Stock quantity if found, null otherwise
 */
export function getStockQuantity(
  stockData: StockCSVData,
  sku: string
): number | null {
  // Extract and normalize the middle part for matching
  const normalizedSku = normalizeSkuForComparison(sku);

  // Try exact match first (in case stock data has full SKU format)
  const exactMatch = stockData.skuMap.get(sku.trim());
  if (exactMatch !== undefined) {
    return exactMatch;
  }

  // Try normalized match using middle part
  // This handles cases where stock data SKU format differs from product SKU format
  // Use Array.from() to avoid downlevelIteration issues
  const stockEntries = Array.from(stockData.skuMap.entries());
  for (const [stockSku, stockQuantity] of stockEntries) {
    const normalizedStockSku = normalizeSkuForComparison(stockSku);
    if (normalizedSku === normalizedStockSku) {
      return stockQuantity;
    }
  }

  return null;
}

/**
 * Add stock quantities to product records
 *
 * @param products - Array of product records (each should have a SKU field)
 * @param stockData - Stock CSV data from getStockCSV()
 * @param skuField - Name of the field containing the SKU (default: "sku")
 * @returns Products with added "stockQuantity" field
 */
export function addStockToProducts<T extends Record<string, any>>(
  products: T[],
  stockData: StockCSVData,
  skuField: string = "sku"
): Array<T & { stockQuantity: number | null }> {
  return products.map((product) => {
    const sku = product[skuField];
    const quantity = sku ? getStockQuantity(stockData, String(sku)) : null;

    return {
      ...product,
      stockQuantity: quantity,
    };
  });
}

/**
 * Extract Ralawise product ID from full SKU format
 * Format: RAL+{ID}+P1
 * Example: RAL+ZA061BKYEL+P1 -> ZA061BKYEL
 */
export function extractRalawiseId(sku: string): string {
  if (!sku.startsWith("RAL+")) return sku;
  
  const parts = sku.split("+");
  // Case: RAL+ID+P1 (standard)
  if (parts.length >= 3) {
    return parts.slice(1, -1).join("+");
  }
  // Case: RAL+ID
  if (parts.length === 2) {
    return parts[1];
  }
  
  return sku;
}
