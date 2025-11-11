import type { StockCSVData } from "../types/pencarrie";

/**
 * Get stock quantity for a specific SKU
 */
export function getStockQuantity(
  stockData: StockCSVData,
  sku: string
): number | null {
  const quantity = stockData.skuMap.get(sku.trim());
  return quantity !== undefined ? quantity : null;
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
 * Get statistics about stock matching
 */
export function getStockMatchStats<T extends Record<string, any>>(
  products: T[],
  stockData: StockCSVData,
  skuField: string = "sku"
): {
  total: number;
  matched: number;
  unmatched: number;
  matchedPercentage: number;
  totalStockQuantity: number;
} {
  let matched = 0;
  let totalStockQuantity = 0;

  for (const product of products) {
    const sku = product[skuField];
    if (sku) {
      const quantity = getStockQuantity(stockData, String(sku));
      if (quantity !== null) {
        matched++;
        totalStockQuantity += quantity;
      }
    }
  }

  const total = products.length;
  const unmatched = total - matched;
  const matchedPercentage = total > 0 ? (matched / total) * 100 : 0;

  return {
    total,
    matched,
    unmatched,
    matchedPercentage,
    totalStockQuantity,
  };
}
