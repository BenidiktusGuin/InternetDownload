import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mapCliError } from '../utils/cliErrors.js';
import { fetchYtDlpInfo } from './ytdlpWorker.js';

const execFileAsync = promisify(execFile);

const CLI_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024; // 10 MB untuk mengantisipasi metadata album/format yang besar
const MAX_CACHE_ENTRIES = 20;
const CACHE_TTL_MS = 5 * 60 * 1000;

// In-memory LRU+TTL cache sederhana untuk metadata gallery-dl (yt-dlp cache dikelola di worker Python)
const metadataCache = new Map();

function getCachedMetadata(cacheKey) {
  if (!metadataCache.has(cacheKey)) return null;
  const cached = metadataCache.get(cacheKey);
  if (Date.now() >= cached.expiresAt) {
    metadataCache.delete(cacheKey);
    return null;
  }
  metadataCache.delete(cacheKey);
  metadataCache.set(cacheKey, cached);
  return cached.value;
}

function setCachedMetadata(cacheKey, value) {
  if (metadataCache.has(cacheKey)) {
    metadataCache.delete(cacheKey);
  } else if (metadataCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = metadataCache.keys().next().value;
    metadataCache.delete(oldestKey);
  }
  metadataCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

/**
 * Menjalankan perintah CLI secara aman tanpa shell (mencegah command injection).
 */
async function runCliCommand(command, args) {
  try {
    const { stdout } = await execFileAsync(command, args, {
      timeout: CLI_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    return stdout;
  } catch (error) {
    throw mapCliError(command, error, 'mengambil metadata');
  }
}

/**
 * Mem-parsing stdout dari `gallery-dl --dump-json` menjadi objek metadata ringkas.
 * gallery-dl mengeluarkan array tuple: [2, {dirMeta}] dan [3, "fileUrl", {fileMeta}].
 */
function parseGalleryDlMetadata(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new Error('Output metadata gallery-dl kosong.');
  }

  let entries;
  try {
    const parsed = JSON.parse(trimmed);
    entries = Array.isArray(parsed) && Array.isArray(parsed[0]) ? parsed : [parsed];
  } catch {
    // Fallback jika gallery-dl mengeluarkan beberapa JSON per baris (NDJSON)
    entries = trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }

  // Kode 3 menandakan entri file/gambar individual; kode 2 menandakan metadata direktori/post
  const fileEntries = entries.filter((entry) => Array.isArray(entry) && entry[0] === 3);
  const firstFile = fileEntries[0];
  const firstDir = entries.find((entry) => Array.isArray(entry) && entry[0] === 2);

  const fileMeta = firstFile && typeof firstFile[2] === 'object' ? firstFile[2] : {};
  const dirMeta = firstDir && typeof firstDir[1] === 'object' ? firstDir[1] : {};
  const meta = { ...dirMeta, ...fileMeta };

  const directUrl = firstFile && typeof firstFile[1] === 'string' ? firstFile[1] : null;
  const itemCount = fileEntries.length > 0 ? fileEntries.length : 1;

  return {
    title: meta.title || meta.description || meta.filename || meta.id || 'Untitled',
    thumbnail: meta.thumbnail || meta.preview_url || directUrl || null,
    platform: meta.category || meta.subcategory || 'gallery-dl',
    duration: null,
    quality: `Original • ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`,
    itemCount,
  };
}

/**
 * Mengambil metadata media berdasarkan mode ('video' | 'audio' | 'image') dengan cache in-memory.
 */
export async function fetchMediaMetadata(url, mode) {
  const startedAt = performance.now();

  if (mode === 'image') {
    const cacheKey = `${mode}:${url}`;
    const cached = getCachedMetadata(cacheKey);
    if (cached) {
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(3);
      console.log(`[timing] Fetch Info (${mode}, cache=HIT): ${elapsedSec}s`);
      return cached;
    }

    // Batasi 1-5 item awal & paksa IPv4 (-4) agar preview album cepat
    const stdout = await runCliCommand('gallery-dl', ['--dump-json', '-4', '--range', '1-5', url]);
    const metadata = parseGalleryDlMetadata(stdout);
    setCachedMetadata(cacheKey, metadata);

    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(3);
    console.log(`[timing] Fetch Info (${mode}, cache=MISS): ${elapsedSec}s`);
    return metadata;
  }

  const { metadata, cached } = await fetchYtDlpInfo(url, mode);
  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(3);
  console.log(`[timing] Fetch Info (${mode}, cache=${cached ? 'HIT' : 'MISS'}): ${elapsedSec}s`);
  return metadata;
}
