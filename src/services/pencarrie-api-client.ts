/**
 * Centralized Pencarrie API Client (Server-side only)
 *
 * This client handles all direct API calls to Pencarrie.
 * Use this in API routes (server-side) to avoid CORS issues.
 */

// ============================================================================
// Types
// ============================================================================

export interface PencarrieApiClientConfig {
  customerCode?: string;
  baseUrl?: string;
}

export interface PencarrieApiResponse {
  success: boolean;
  data?: unknown;
  error?: string;
  rawResponse?: string;
}

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_BASE_URL = "https://pencarrie.com/gateway";

// ============================================================================
// Internal Helpers
// ============================================================================

/**
 * Get customer code from config or environment variables
 */
function getCustomerCode(config?: PencarrieApiClientConfig): string {
  return (
    config?.customerCode ||
    process.env.PENCARRIE_CUSTOMER_CODE ||
    process.env.NEXT_PUBLIC_PENCARRIE_CUSTOMER_CODE ||
    ""
  );
}

/**
 * Get base URL from config or environment variables
 */
function getBaseUrl(config?: PencarrieApiClientConfig): string {
  return (
    config?.baseUrl ||
    process.env.PENCARRIE_BASE_URL ||
    process.env.NEXT_PUBLIC_PENCARRIE_BASE_URL ||
    DEFAULT_BASE_URL
  );
}

/**
 * Call Pencarrie API with a specific function
 *
 * @param functionName - Pencarrie API function name (e.g., "pcgetstockcsv")
 * @param config - Optional configuration (customerCode, baseUrl)
 * @param additionalParams - Additional form parameters to include
 * @returns Raw response text from the API
 *
 * @example
 * ```ts
 * const response = await callPencarrieAPI("pcgetstockcsv", {
 *   customerCode: "C0335223"
 * });
 * ```
 */
export async function callPencarrieAPI(
  functionName: string,
  config?: PencarrieApiClientConfig,
  additionalParams?: Record<string, string>
): Promise<string> {
  const customerCode = getCustomerCode(config);
  const baseUrl = getBaseUrl(config);

  if (!customerCode) {
    throw new Error(
      "Customer code is required. Set PENCARRIE_CUSTOMER_CODE environment variable or provide it in config."
    );
  }

  // Prepare form data
  const formData = new URLSearchParams();
  formData.append("function", functionName);
  formData.append("code", customerCode);

  // Add any additional parameters
  if (additionalParams) {
    Object.entries(additionalParams).forEach(([key, value]) => {
      formData.append(key, value);
    });
  }

  // Make API call
  const response = await fetch(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData.toString(),
  });

  if (!response.ok) {
    throw new Error(
      `Pencarrie API error: ${response.statusText} (${response.status})`
    );
  }

  return await response.text();
}

/**
 * Call Pencarrie API and return structured response
 *
 * @param functionName - Pencarrie API function name
 * @param config - Optional configuration
 * @param additionalParams - Additional form parameters
 * @returns Structured response with success/error handling
 */
export async function callPencarrieAPIStructured(
  functionName: string,
  config?: PencarrieApiClientConfig,
  additionalParams?: Record<string, string>
): Promise<PencarrieApiResponse> {
  try {
    const rawResponse = await callPencarrieAPI(
      functionName,
      config,
      additionalParams
    );

    return {
      success: true,
      data: rawResponse,
      rawResponse,
    };
  } catch (error: unknown) {
    const errorMessage =
      error instanceof Error ? error.message : "Failed to call Pencarrie API";

    return {
      success: false,
      error: errorMessage,
    };
  }
}

// ============================================================================
// Public API Functions
// ============================================================================

/**
 * Common Pencarrie API Functions
 *
 * These are helper functions for commonly used Pencarrie API endpoints.
 * You can add more as needed.
 */

/**
 * Get stock as CSV
 *
 * @param config - Optional configuration
 * @returns CSV text with SKU and quantity data
 */
export async function getStockCSV(
  config?: PencarrieApiClientConfig
): Promise<string> {
  return callPencarrieAPI("pcgetstockcsv", config);
}

/**
 * Get stock for a specific product
 *
 * @param sku - Product SKU
 * @param config - Optional configuration
 * @returns Stock data (format depends on API response)
 */
export async function getStock(
  sku: string,
  config?: PencarrieApiClientConfig
): Promise<string> {
  return callPencarrieAPI("pcgetstock", config, { sku });
}

/**
 * Get stock prices
 *
 * @param sku - Product SKU
 * @param config - Optional configuration
 * @returns Price data (format depends on API response)
 */
export async function getStockPrices(
  sku: string,
  config?: PencarrieApiClientConfig
): Promise<string> {
  return callPencarrieAPI("pcgetstockprices", config, { sku });
}
