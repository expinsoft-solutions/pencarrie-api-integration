import type { NextApiRequest, NextApiResponse } from "next";
import { ralawiseClient } from "../../../services/ralawise-api-client";

import { RalawiseProductData } from "../../../services/ralawise-api-client";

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

    // Limit batch size if needed, but client handles basic chunking.
    // We rely on the service to handle concurrency.
    const skuMap = await ralawiseClient.getStockForSkus(skus);

    return res.status(200).json({
      success: true,
      data: {
        skuMap,
      },
    });
  } catch (error) {
    console.error("Ralawise API Error:", error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
}
