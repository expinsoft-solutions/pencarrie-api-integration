type MatchProductsResponse = {
  success: boolean;
  data?: Record<string, string>[];
  error?: string;
};

export async function getProductsBySkus(
  normalizedSkus: string[]
): Promise<Record<string, string>[]> {
  if (!normalizedSkus.length) {
    return [];
  }

  const response = await fetch("/api/products/match", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ skus: normalizedSkus }),
  });

  const payload = (await response.json()) as MatchProductsResponse;

  if (!response.ok || !payload.success || !payload.data) {
    const message =
      payload.error ||
      `Unable to fetch product matches: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  return payload.data;
}

