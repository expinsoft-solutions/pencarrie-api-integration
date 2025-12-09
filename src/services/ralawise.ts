export type RalawiseStockResponse = {
  success: boolean;
  data?: {
    skuMap: Record<string, RalawiseProductData>;
  };
  error?: string;
};

import { RalawiseProductData } from "./ralawise-api-client";

export async function getRalawiseStock(
  skus: string[]
): Promise<Record<string, RalawiseProductData>> {
  if (!skus.length) return {};

  try {
    const response = await fetch("/api/ralawise/stock", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ skus }),
    });

    if (!response.ok) {
      throw new Error(`Ralawise stock check failed: ${response.statusText}`);
    }

    const result = (await response.json()) as RalawiseStockResponse;

    if (!result.success || !result.data) {
      throw new Error(result.error || "Failed to fetch Ralawise stock");
    }

    return result.data.skuMap;
  } catch (error) {
    console.error("Error fetching Ralawise stock:", error);
    // Return empty map on error to avoid breaking the UI for partial failures?
    // Or rethrow to show error toast?
    // Let's rethrow so the UI knows.
    throw error;
  }
}
