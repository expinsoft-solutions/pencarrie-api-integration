import type { NextApiRequest, NextApiResponse } from "next";
import { callPencarrieAPI } from "../../../services/pencarrie-api-client";

// ============================================================================
// Types
// ============================================================================

type StockResponse = {
  success: boolean;
  data?: {
    entries: Array<{ sku: string; quantity: number }>;
    skuMap: Record<string, number>;
  };
  error?: string;
};

// ============================================================================
// Constants
// ============================================================================

const PENCARRIE_FUNCTION = "pcgetstockcsv";

// ============================================================================
// Parsing Functions
// ============================================================================

/**
 * Parse CSV line: "SKU,quantity" format
 */
function parseStockLine(
  line: string
): { sku: string; quantity: number } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const lastCommaIndex = trimmed.lastIndexOf(",");
  if (lastCommaIndex === -1) return null;

  const sku = trimmed.substring(0, lastCommaIndex).trim();
  const quantityStr = trimmed.substring(lastCommaIndex + 1).trim();
  const quantity = parseInt(quantityStr, 10);

  if (sku && !isNaN(quantity)) {
    return { sku, quantity };
  }

  return null;
}

/**
 * Parse CSV response from Pencarrie API
 */
function parseStockCSV(csvText: string): {
  entries: Array<{ sku: string; quantity: number }>;
  skuMap: Record<string, number>;
} {
  const lines = csvText.split("\n").filter((line) => line.trim());
  const entries: Array<{ sku: string; quantity: number }> = [];
  const skuMap: Record<string, number> = {};

  for (const line of lines) {
    const parsed = parseStockLine(line);
    if (parsed) {
      entries.push(parsed);
      skuMap[parsed.sku] = parsed.quantity;
    }
  }

  return { entries, skuMap };
}

// ============================================================================
// API Route Handler
// ============================================================================

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<StockResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
    });
  }

  try {
    // Call Pencarrie API using centralized client
    const csvText = await callPencarrieAPI(PENCARRIE_FUNCTION, {
      customerCode: req.body.customerCode,
    });

    const { entries, skuMap } = parseStockCSV(csvText);

    return res.status(200).json({
      success: true,
      data: { entries, skuMap },
    });
  } catch (error: unknown) {
    console.error("Pencarrie Stock API Error:", error);

    const errorMessage =
      error instanceof Error
        ? error.message
        : "Failed to fetch stock from Pencarrie API";

    return res.status(500).json({
      success: false,
      error: errorMessage,
    });
  }
}
