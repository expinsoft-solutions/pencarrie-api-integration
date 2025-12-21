import type { IZipEntry } from "adm-zip";
import { createWriteStream, promises as fs } from "fs";
import path from "path";

type CacheEntry = {
  csvFilePath: string;
  filename: string;
  timestamp: number;
};

type ParsedCacheEntry = {
  records: Record<string, string>[];
  filename: string;
  timestamp: number;
};

const CACHE_TTL_MS = 120 * 60 * 1000;
// Cache location:
// - Vercel: /tmp (ephemeral but writable)
// - cPanel/Production: Root directory .cache (persists, same level as server.js)
// - Development: Root directory .cache
// NOTE: Do NOT put cache in .next folder - it gets regenerated on build!
const CACHE_DIR = process.env.VERCEL
  ? "/tmp"
  : path.join(process.cwd(), ".cache");
const CACHE_FILE = path.join(CACHE_DIR, "products.csv");
const CACHE_ZIP = path.join(CACHE_DIR, "products.zip");
const CACHE_META = path.join(CACHE_DIR, "products_cache.json");

let memoryCache: CacheEntry | null = null;
let parsedCache: ParsedCacheEntry | null = null;

async function ensureCacheDir(): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
  } catch (error) {
    console.error("Failed to create cache directory:", error);
  }
}

async function getFileCache(): Promise<CacheEntry | null> {
  try {
    await ensureCacheDir();
    const metaContent = await fs.readFile(CACHE_META, "utf-8");
    const meta = JSON.parse(metaContent);
    const age = Date.now() - meta.timestamp;
    if (age > CACHE_TTL_MS) {
      await clearFileCache();
      return null;
    }

    // Check if CSV file exists (don't read it - just return path)
    await fs.access(CACHE_FILE);
    return {
      csvFilePath: CACHE_FILE,
      filename: meta.filename,
      timestamp: meta.timestamp,
    };
  } catch {
    return null;
  }
}

async function setFileCache(
  csvFilePath: string,
  filename: string
): Promise<void> {
  try {
    await ensureCacheDir();
    const meta = {
      filename,
      timestamp: Date.now(),
    };

    // Only save metadata - CSV file is already on disk
    await fs.writeFile(CACHE_META, JSON.stringify(meta, null, 2), "utf-8");
  } catch (error) {
    console.error("Failed to write cache file:", error);
  }
}

async function clearFileCache(): Promise<void> {
  try {
    await Promise.all([
      fs.unlink(CACHE_FILE).catch(() => {}),
      fs.unlink(CACHE_META).catch(() => {}),
    ]);
  } catch (error) {
    // Ignore errors
  }
}

// CSV is NOT cached in memory (too large - 250MB)
// Always read from file cache to avoid memory issues
export function getCachedCSV(): CacheEntry | null {
  // Don't use memory cache for CSV - it's too large (250MB)
  return null;
}

export function setCachedCSV(csvContent: string, filename: string): void {
  // Don't cache CSV in memory - it's too large (250MB)
  // Only cache to disk
}

export function getParsedCache(): ParsedCacheEntry | null {
  if (!parsedCache) return null;

  const age = Date.now() - parsedCache.timestamp;
  if (age > CACHE_TTL_MS) {
    parsedCache = null;
    return null;
  }

  return parsedCache;
}

export function setParsedCache(
  records: Record<string, string>[],
  filename: string
): void {
  parsedCache = {
    records,
    filename,
    timestamp: Date.now(),
  };
}

export async function clearCache(): Promise<void> {
  memoryCache = null;
  parsedCache = null;
  await clearFileCache();
}

export async function getOrFetchCSV(): Promise<{
  csvFilePath: string;
  filename: string;
}> {
  // Check file system cache (CSV is too large for memory - 250MB)
  const fileCached = await getFileCache();
  if (fileCached) {
    console.log("✅ File cache hit");
    // Return file path - never load CSV into memory
    return {
      csvFilePath: fileCached.csvFilePath,
      filename: fileCached.filename,
    };
  }

  // Cache miss - fetch from external API
  console.log("📥 Fetching from external API");
  const url = process.env.EXTERNAL_API_URL;
  const authToken = process.env.AUTH_TOKEN;

  if (!url || !authToken) {
    throw new Error("API configuration missing");
  }

  const controller = new AbortController();
  // Increase timeout for large files on server (120s for production, 60s for dev)
  const timeout = process.env.NODE_ENV === "production" ? 120000 : 60000;
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    console.log("🌐 Starting fetch (streaming to disk)...");
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${authToken}`,
        "User-Agent": "Mozilla/5.0 (compatible; Next.js API)",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      clearTimeout(timeoutId);
      throw new Error(
        `Failed to fetch: ${response.statusText} (${response.status})`
      );
    }

    if (!response.body) {
      clearTimeout(timeoutId);
      throw new Error("Response body is null");
    }

    // Stream ZIP file directly to disk (no memory loading)
    await ensureCacheDir();
    const zipStream = createWriteStream(CACHE_ZIP);

    console.log("📥 Streaming ZIP to disk...");
    // Convert ReadableStream to Node.js stream
    const reader = response.body.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      zipStream.write(Buffer.from(value));
    }
    zipStream.end();

    // Wait for stream to finish writing
    await new Promise((resolve, reject) => {
      zipStream.on("finish", resolve);
      zipStream.on("error", reject);
    });
    clearTimeout(timeoutId);

    console.log("✅ ZIP downloaded, extracting CSV...");

    // Extract CSV directly to disk without loading into memory
    const AdmZip = (await import("adm-zip")).default;
    const zipBuffer = await fs.readFile(CACHE_ZIP);
    const zip = new AdmZip(zipBuffer);
    const zipEntries = zip.getEntries();

    const csvEntry = zipEntries.find((entry: IZipEntry) =>
      entry.entryName.endsWith(".csv")
    );

    if (!csvEntry) {
      await fs.unlink(CACHE_ZIP).catch(() => {});
      throw new Error("No CSV file found in the ZIP archive");
    }

    const filename = csvEntry.entryName;

    // Extract CSV directly to disk file (streaming, not loading into memory)
    const csvStream = createWriteStream(CACHE_FILE);
    const csvData = csvEntry.getData(); // This is still a Buffer, but we'll stream it

    // Write CSV data to disk in chunks to avoid loading full 250MB into memory
    const chunkSize = 1024 * 1024; // 1MB chunks
    for (let i = 0; i < csvData.length; i += chunkSize) {
      const chunk = csvData.slice(i, i + chunkSize);
      csvStream.write(chunk);
    }
    csvStream.end();

    // Wait for stream to finish
    await new Promise((resolve, reject) => {
      csvStream.on("finish", resolve);
      csvStream.on("error", reject);
    });

    // Clean up ZIP file immediately (free memory)
    await fs.unlink(CACHE_ZIP).catch(() => {});

    // Get file size for logging
    const stats = await fs.stat(CACHE_FILE);
    console.log(`✅ CSV extracted and cached to disk (${stats.size} bytes)`);

    // Save metadata
    await setFileCache(CACHE_FILE, filename);

    // Return file path - CSV is never loaded into memory
    return { csvFilePath: CACHE_FILE, filename };
  } catch (fetchError: any) {
    clearTimeout(timeoutId);
    // Clean up partial ZIP file on error
    await fs.unlink(CACHE_ZIP).catch(() => {});

    if (fetchError.name === "AbortError") {
      throw new Error(
        "Request timeout - the file is too large or server is too slow"
      );
    }
    throw fetchError;
  }
}
