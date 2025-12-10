import { z } from "zod";

// ============================================================================
// Types & Schemas
// ============================================================================

const AuthResponseSchema = z.object({
  access_token: z.string().optional(), // Standard OAuth2
  token: z.string().optional(), // Custom
  // Add other potential fields if strictly defined
});

// Based on the user provided example
const RalawiseStockResponseSchema = z.object({
  productGroup: z
    .object({
      name: z.string().optional(),
      products: z
        .array(
          z.object({
            colourDescription: z.string().optional(),
            variants: z.array(
              z.object({
                sku: z.string(),
                sizeCode: z.string().optional(),
                availableStock: z.object({
                  quantity: z.number(),
                }),
              })
            ),
          })
        )
        .optional(),
    })
    .optional(),
  // Error/Info messages
  Messages: z
    .array(
      z.object({
        errorMessage: z.string(),
        level: z.string(),
      })
    )
    .optional(),
});

type RalawiseConfig = {
  user?: string;
  password?: string;
  baseUrl?: string;
};

export type RalawiseProductData = {
  quantity: number;
  name?: string;
  color?: string;
  size?: string;
};

/**
 * Extract Ralawise product ID from full SKU format
 * Format: RAL+{ID}+P1
 * Example: RAL+ZA061BKYEL+P1 -> ZA061BKYEL
 */
function extractRalawiseId(sku: string): string {
  const parts = sku.split("+");
  if (parts.length >= 3 && parts[0] === "RAL") {
    // Extract everything between RAL and the last part (P1, P2, etc.)
    return parts.slice(1, -1).join("+");
  }
  // If format doesn't match, return original SKU
  return sku;
}

export class RalawiseApiClient {
  private token: string | null = null;
  private tokenExpiry: number | null = null;
  private loginPromise: Promise<string> | null = null;
  private static instance: RalawiseApiClient;
  private config: RalawiseConfig;

  private constructor(config?: RalawiseConfig) {
    this.config = {
      user: config?.user || process.env.RALAWISE_USER,
      password: config?.password || process.env.RALAWISE_PASSWORD,
      baseUrl:
        config?.baseUrl ||
        process.env.RALAWISE_BASE_URL ||
        "https://api.ralawise.com/v1",
    };
  }

  public static getInstance(config?: RalawiseConfig): RalawiseApiClient {
    if (!RalawiseApiClient.instance) {
      RalawiseApiClient.instance = new RalawiseApiClient(config);
    }
    return RalawiseApiClient.instance;
  }

  /**
   * Get valid access token (cached or fresh)
   */
  private async getToken(): Promise<string> {
    // Return cached token if still valid (with 2 min buffer)
    if (
      this.token &&
      this.tokenExpiry &&
      Date.now() < this.tokenExpiry - 120000
    ) {
      return this.token;
    }

    // Deduplicate concurrent login requests
    if (this.loginPromise) {
      return this.loginPromise;
    }

    this.loginPromise = this.login().finally(() => {
      this.loginPromise = null;
    });

    return this.loginPromise;
  }

  /**
   * Authenticate and cache token
   * Note: The exact login endpoint wasn't provided, assuming /login based on typical REST patterns
   * or possibly /token.
   */
  private async login(): Promise<string> {
    if (!this.config.user || !this.config.password) {
      throw new Error("Ralawise credentials (user, password) are missing.");
    }

    console.log("🔄 Authenticating with Ralawise...");

    // URL based on user input
    const loginUrl = `${this.config.baseUrl}/login`;

    const response = await fetch(loginUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user: this.config.user,
        password: this.config.password,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Ralawise login failed: ${response.status} ${text}`);
    }

    // The user said it returns a JWT.
    // Usually { "token": "..." } or text body.
    // I'll assume JSON.
    const data = await response.json();

    // Check for common token fields
    const token = data.token || data.access_token || data.jwt;

    if (!token) {
      throw new Error("No token found in Ralawise login response");
    }

    this.token = token;
    // Token expires in 20 mins (1200 seconds). Set expiry to now + 20 mins
    this.tokenExpiry = Date.now() + 20 * 60 * 1000;

    console.log("✅ Ralawise authentication successful.");
    return token;
  }

  /**
   * Fetch stock and metadata for a single SKU
   */
  public async getStock(
    sku: string,
    retryCount = 0
  ): Promise<RalawiseProductData | null> {
    try {
      const token = await this.getToken();

      // Extract the Ralawise product ID from the full SKU (e.g., RAL+ZA061BKYEL+P1 -> ZA061BKYEL)
      const productId = extractRalawiseId(sku);

      const response = await fetch(
        `${this.config.baseUrl}/inventory/${encodeURIComponent(productId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.status === 401) {
        // Token might be invalid, clear it and retry once
        if (retryCount >= 1) {
          console.error("Ralawise token expired and retry failed.");
          return null;
        }

        console.warn("Ralawise token expired or invalid, retrying...");
        this.token = null;
        this.tokenExpiry = null;
        return this.getStock(sku, retryCount + 1);
      }

      if (!response.ok) {
        // 404 usually means product not found
        if (response.status === 404) return null;
        console.error(
          `Ralawise stock fetch failed for ${sku}: ${response.status}`
        );
        return null;
      }

      const rawData = await response.json();
      const parsed = RalawiseStockResponseSchema.safeParse(rawData);

      if (!parsed.success) {
        console.error(
          `Failed to parse Ralawise response for ${sku}:`,
          parsed.error
        );
        return null;
      }

      // Traverse structure: productGroup -> products[0] -> variants -> find matching SKU?
      // The API is /inventory/{sku}, so we expect the response to contain data for that SKU.
      // However, the structure has `variants` array.
      // We'll traverse and look for the specific SKU or sum up if ambiguous (but likely just one).

      const productGroup = parsed.data.productGroup;
      const product = productGroup?.products?.[0];
      const variants = product?.variants;

      if (!variants) return null;

      // Find specific variant logic if needed, or assume first matched SKU
      // content for simplicity since we query by SKU
      const variant = variants.find((v) => v.sku === sku) || variants[0];

      if (!variant) return null;

      return {
        quantity: variant.availableStock.quantity,
        name: productGroup?.name,
        color: product?.colourDescription,
        size: variant.sizeCode,
      };
    } catch (error) {
      console.error(`Ralawise stock fetch error for ${sku}:`, error);
      return null;
    }
  }

  /**
   * Batch fetch stock for multiple SKUs
   */
  public async getStockForSkus(
    skus: string[]
  ): Promise<Record<string, RalawiseProductData>> {
    const results: Record<string, RalawiseProductData> = {};
    const batchSize = 20;

    for (let i = 0; i < skus.length; i += batchSize) {
      const batch = skus.slice(i, i + batchSize);
      const promises = batch.map(async (sku) => {
        try {
          const data = await this.getStock(sku);
          if (data) {
            results[sku] = data;
          }
        } catch (error) {
          console.error(`Error fetching Ralawise stock for ${sku}:`, error);
        }
      });

      await Promise.all(promises);
    }

    return results;
  }
}

// Export singleton for easy usage
export const ralawiseClient = RalawiseApiClient.getInstance();
