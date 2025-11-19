import { parse } from "csv-parse";
import { createReadStream } from "fs";
import type { NextApiResponse } from "next";
import {
  AuthenticatedRequest,
  withAuth,
} from "../../../server/middleware/auth";
import { getOrFetchCSV } from "../../../utils/cache";
import { normalizeSkuForComparison } from "../../../utils/stock-matcher";

type MatchRequestBody = {
  skus?: string[];
};

type MatchResponse = {
  success: boolean;
  data?: Record<string, string>[];
  filename?: string;
  error?: string;
};

const SKU_FIELD_CANDIDATES = [
  "sku",
  "﻿sku",
  "product code",
  "product_code",
  "code",
  "item code",
];

const normalizeHeader = (header: string) =>
  header.replace(/^\uFEFF/, "").trim().toLowerCase();

function detectSkuField(row: Record<string, string>): string | null {
  const keys = Object.keys(row);
  for (const key of keys) {
    const normalized = normalizeHeader(key);
    if (SKU_FIELD_CANDIDATES.includes(normalized)) {
      return key;
    }
  }
  return null;
}

async function handler(
  req: AuthenticatedRequest,
  res: NextApiResponse<MatchResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
    });
  }

  const body = req.body as MatchRequestBody;
  if (!body?.skus || !Array.isArray(body.skus) || body.skus.length === 0) {
    return res.status(400).json({
      success: false,
      error: "Request body must include an array of skus",
    });
  }

  const normalizedTargets = new Set(
    body.skus
      .map((sku) => (sku ? normalizeSkuForComparison(String(sku)) : ""))
      .filter((sku) => sku.length > 0)
  );

  if (!normalizedTargets.size) {
    return res.status(200).json({ success: true, data: [] });
  }

  try {
    const { csvFilePath, filename } = await getOrFetchCSV();

    const matches: Record<string, string>[] = [];
    let skuField: string | null = null;
    const pending = new Set(normalizedTargets);

    await new Promise<void>((resolve, reject) => {
      const fileStream = createReadStream(csvFilePath, { encoding: "utf-8" });
      const parser = parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });

      const handleMatch = (row: Record<string, string>) => {
        if (!skuField) {
          skuField = detectSkuField(row);
          if (!skuField) {
            return;
          }
        }

        const rowSku = row[skuField];
        if (!rowSku) {
          return;
        }

        const normalizedRowSku = normalizeSkuForComparison(String(rowSku));
        if (pending.has(normalizedRowSku)) {
          matches.push(row);
          pending.delete(normalizedRowSku);

          if (pending.size === 0) {
            fileStream.destroy();
            parser.end();
            resolve();
          }
        }
      };

      parser.on("data", handleMatch);
      parser.on("end", () => resolve());
      parser.on("error", reject);
      fileStream.on("error", reject);

      fileStream.pipe(parser);
    });

    return res.status(200).json({
      success: true,
      data: matches,
      filename,
    });
  } catch (error) {
    console.error("❌ Product match error:", error);
    return res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export default withAuth(handler);

