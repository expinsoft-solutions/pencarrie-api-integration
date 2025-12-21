import type { NextApiRequest, NextApiResponse } from "next";
import type { RalawiseProductData } from "../../../services/ralawise-api-client";
import { getRalawiseStockMap } from "../../../utils/ralawise-stock-cache";
import { extractRalawiseId } from "../../../utils/stock-matcher";

type Data = {
  success: boolean;
  data?: {
    skuMap: Record<string, RalawiseProductData>;
  };
  error?: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Data>
) {
  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ success: false, error: "Method not allowed" });
  }

  try {
    const { skus } = req.body;

    if (!Array.isArray(skus)) {
      return res
        .status(400)
        .json({ success: false, error: "Invalid SKUs format" });
    }

    if (skus.length === 0) {
      return res.status(200).json({ success: true, data: { skuMap: {} } });
    }

    // Fetch the full stock map from cached CSV
    // This will download and parse the CSV if not cached/valid
    const fullStockMap = await getRalawiseStockMap();
    
    const skuMap: Record<string, RalawiseProductData> = {};

    for (const sku of skus) {
      if (typeof sku !== 'string') continue;
      
      // Extract specific ID from the SKU (e.g. RAL+ZA061BKYEL+P1 -> ZA061BKYEL)
      const id = extractRalawiseId(sku);
      
      // Lookup in map (keys are raw from CSV, usually match the extracted ID)
      // TODO: Add normalization if matching issues arise
      const quantity = fullStockMap.get(id);

      if (quantity !== undefined) {
        skuMap[sku] = {
          quantity,
          // Metadata not available in current CSV parser implementation
          name: undefined,
          color: undefined,
          size: undefined
        };
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        skuMap,
      },
    });
  } catch (error) {
    console.error("Ralawise API Error:", error);
    
    // Check for specific configuration errors
    if (error instanceof Error && error.message.includes("RALAWISE_FILE_PATH")) {
        return res.status(500).json({
            success: false,
            error: "Configuration Error: RALAWISE_FILE_PATH not set"
        });
    }

    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
}
