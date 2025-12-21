import Files from 'files.com/lib/Files';
import File from 'files.com/lib/models/File';

// Ensure API key and Base URL are set
const API_KEY = process.env.RALAWISE_FILES_API_KEY;
const BASE_URL = process.env.RALAWISE_BASE_URL;

if (API_KEY) {
  Files.setApiKey(API_KEY);
}

if (BASE_URL) {
  let normalizedBase = BASE_URL.trim();
  
  // Ensure it has protocol
  if (!normalizedBase.startsWith("http://") && !normalizedBase.startsWith("https://")) {
    normalizedBase = `https://${normalizedBase}`;
  }

  // Files.com SDK appends /api/rest/v1 internally.
  // If the user provided a full path, let's extract just the origin.
  try {
    const url = new URL(normalizedBase);
    normalizedBase = url.origin;
    console.log(`🌐 Files.com: Base URL normalized to origin: "${normalizedBase}"`);
  } catch (e) {
    normalizedBase = normalizedBase.replace(/\/$/, "");
    console.log(`🌐 Files.com: Base URL set (fallback): "${normalizedBase}"`);
  }
  
  Files.setBaseUrl(normalizedBase);
}

/**
 * Downloads a file from Files.com directly to a local path using native SDK methods.
 */
export async function downloadRemoteFile(remotePath: string, localPath: string): Promise<void> {
  if (!API_KEY) {
    throw new Error('RALAWISE_FILES_API_KEY is not set');
  }

  // Decode and normalize path (handle both encoded and raw spaces)
  let path = decodeURIComponent(remotePath.trim());
  
  // Ensure we don't have leading/trailing slashes that might confuse the SDK's slash handling
  path = path.replace(/^\/+/, '').replace(/\/+$/, '');

  console.log(`📥 Files.com: Downloading "${path}" to "${localPath}"`);

  try {
    const file = await new File({ path }).download();
    await file.downloadToFile(localPath);
    console.log(`✅ Files.com: Download complete.`);
  } catch (error: any) {
    console.error(`❌ Files.com Error downloading "${path}":`, error);
    throw error;
  }
}

// Keeping for backward compatibility
export async function getFileDownloadUrl(path: string): Promise<string> {
  const file = await new File({ path: path.trim() }).download();
  const uri = file.downloadUri || (file.attributes as any)?.download_uri;
  if (!uri) throw new Error('Could not get download URI');
  return uri;
}
