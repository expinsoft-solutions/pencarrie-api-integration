type ProductsApiResponse = {
  success: boolean;
  data?: Record<string, string>[];
  error?: string;
};

/**
 * Fetch the complete set of products from the cached CSV via API route.
 */
export async function getAllProducts(): Promise<Record<string, string>[]> {
  const response = await fetch("/api/products?all=true");
  const payload = (await response.json()) as ProductsApiResponse;

  if (!response.ok || !payload.success || !payload.data) {
    const message =
      payload.error ||
      `Unable to fetch products: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  return payload.data;
}

