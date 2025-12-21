
import { parse } from "csv-parse";
import { createReadStream, promises as fs } from "fs";
import path from "path";
import { downloadRemoteFile } from "../services/files-com-client";

type StockCacheEntry = {
  csvFilePath: string;
  timestamp: number;
};

// Cache TTL: 1 hour
const CACHE_TTL_MS = 60 * 60 * 1000;

// Cache location
const CACHE_DIR = process.env.VERCEL
  ? "/tmp"
  : path.join(process.cwd(), ".cache");
const CACHE_FILE = path.join(CACHE_DIR, "ralawise_stock.csv");
const CACHE_META = path.join(CACHE_DIR, "ralawise_cache.json");

export type RalawiseStockEntry = {
    first_code: string; // SKU
    stock_quantity: number;
    // Add other fields if needed, but we mostly care about stock
};

async function ensureCacheDir(): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
  } catch (error) {
    console.error("Failed to create cache directory:", error);
  }
}

async function getFileCache(): Promise<StockCacheEntry | null> {
  try {
    await ensureCacheDir();
    const metaContent = await fs.readFile(CACHE_META, "utf-8");
    const meta = JSON.parse(metaContent);
    const age = Date.now() - meta.timestamp;
    
    if (age > CACHE_TTL_MS) {
      // Expired
      return null;
    }

    await fs.access(CACHE_FILE);
    return {
      csvFilePath: CACHE_FILE,
      timestamp: meta.timestamp,
    };
  } catch {
    return null;
  }
}

async function setFileCache(): Promise<void> {
  try {
    await ensureCacheDir();
    const meta = {
      timestamp: Date.now(),
    };
    await fs.writeFile(CACHE_META, JSON.stringify(meta, null, 2), "utf-8");
  } catch (error) {
    console.error("Failed to write cache metadata:", error);
  }
}

export async function getOrFetchRalawiseStockCSV(): Promise<string> {
  // 1. Check cache
  const cached = await getFileCache();
  if (cached) {
    console.log("✅ Ralawise stock cache hit");
    return cached.csvFilePath;
  }

  console.log("📥 Fetching Ralawise stock from Files.com...");
  const filePath = process.env.RALAWISE_FILE_PATH;
  
  if (!filePath) {
      throw new Error("RALAWISE_FILE_PATH env var is not set");
  }

  try {
      await ensureCacheDir();
      await downloadRemoteFile(filePath, CACHE_FILE);

      console.log("✅ Ralawise stock downloaded and cached");
      await setFileCache();
      
      return CACHE_FILE;
  } catch (error) {
      console.error("Failed to download Ralawise stock:", error);
      throw error;
  }
}

/**
 * Parses the cached CSV and returns a map of SKU -> Quantity
 * Expects CSV headers: "First Code", "Stock Quantity" (based on typical Ralawise format, adaptable)
 * Actually, let's try to detect or use standard Ralawise headers.
 * Common Ralawise headers: "First Code" (SKU), "Stock Quantity"
 */
/**
 * Parses the cached CSV and returns a map of SKU -> Quantity
 * Uses stream parsing to handle large files efficiently.
 */
export async function getRalawiseStockMap(): Promise<Map<string, number>> {
    const csvPath = await getOrFetchRalawiseStockCSV();
    const stockMap = new Map<string, number>();

    // Column detection variables
    let skuKey: string | null = null;
    let qtyKey: string | null = null;

    const parser = createReadStream(csvPath).pipe(parse({
        columns: true, 
        skip_empty_lines: true,
        trim: true,
        bom: true
    }));

    for await (const row of parser) {
        // Detect keys on first row if not set
        if (!skuKey || !qtyKey) {
            const keys = Object.keys(row);
            const lowerKeys = keys.map(k => k.toLowerCase());
            
            // Try to find SKU column
            const skuCandidates = ['sku', 'first code', 'code', 'product_code'];
            for (const candidate of skuCandidates) {
                const idx = lowerKeys.indexOf(candidate);
                if (idx !== -1) {
                    skuKey = keys[idx];
                    break;
                }
            }

            // Try to find Quantity column
            const qtyCandidates = ['free', 'stock quantity', 'quantity', 'free stock', 'stock', 'qty'];
            for (const candidate of qtyCandidates) {
                const idx = lowerKeys.indexOf(candidate);
                if (idx !== -1) {
                    qtyKey = keys[idx];
                    break;
                }
            }
            
            // If still not found, we might skip this row or try next? 
            // Usually header row is the first one processed by 'columns: true'.
            if (!skuKey || !qtyKey) {
                 console.warn("Could not detect SKU or Quantity columns in Ralawise CSV", keys);
                 // Fallback: use first column as SKU, second potentially as QTY? Dangerous.
                 // Let's assume standard "First Code" and "Stock Quantity" if detection fails
                 skuKey = skuKey || 'First Code';
                 qtyKey = qtyKey || 'Stock Quantity';
            }
        }

        const sku = row[skuKey];
        const qty = row[qtyKey];

        if (sku && qty !== undefined) {
            // Ralawise CSV might have numeric strings or "100+"
            const quantity = parseInt(String(qty).replace(/[^0-9-]/g, ''), 10);
            if (!isNaN(quantity)) {
                stockMap.set(sku, quantity);
            }
        }
    }

    return stockMap;
}
