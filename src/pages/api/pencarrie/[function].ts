import type { NextApiRequest, NextApiResponse } from "next";
import { callPencarrieAPI } from "../../../services/pencarrie-api-client";

// ============================================================================
// Types
// ============================================================================

type PencarrieFunctionResponse = {
  success: boolean;
  data?: string;
  error?: string;
};

// ============================================================================
// API Route Handler
// ============================================================================

/**
 * Generic Pencarrie API route handler
 *
 * Usage:
 * - POST /api/pencarrie/pcgetstockcsv
 * - POST /api/pencarrie/pcgetstock
 * - POST /api/pencarrie/[any-function-name]
 *
 * Request body (optional):
 * {
 *   customerCode?: string,  // Overrides env var
 *   baseUrl?: string,       // Overrides env var
 *   ...additionalParams      // Any other form parameters
 * }
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<PencarrieFunctionResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
    });
  }

  try {
    const { function: functionName, ...queryParams } = req.query;
    const functionNameStr = Array.isArray(functionName)
      ? functionName[0]
      : functionName;

    if (!functionNameStr || typeof functionNameStr !== "string") {
      return res.status(400).json({
        success: false,
        error: "Function name is required",
      });
    }

    // Extract customerCode and baseUrl from body, fallback to query params
    const { customerCode, baseUrl, ...additionalParams } = req.body || {};

    // Call Pencarrie API using centralized client
    const response = await callPencarrieAPI(
      functionNameStr,
      {
        customerCode:
          customerCode || (queryParams.customerCode as string | undefined),
        baseUrl: baseUrl || (queryParams.baseUrl as string | undefined),
      },
      additionalParams as Record<string, string>
    );

    return res.status(200).json({
      success: true,
      data: response,
    });
  } catch (error: unknown) {
    const functionName = Array.isArray(req.query.function)
      ? req.query.function[0]
      : req.query.function;

    console.error(`Pencarrie API Error (${functionName}):`, error);

    const errorMessage =
      error instanceof Error ? error.message : "Failed to call Pencarrie API";

    return res.status(500).json({
      success: false,
      error: errorMessage,
    });
  }
}
