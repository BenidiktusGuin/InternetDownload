export const ALLOWED_MODES = new Set(['video', 'audio', 'image']);

/**
 * Memastikan URL valid (http/https) dan mode termasuk dalam pilihan yang diizinkan.
 */
export function validateDownloadParams(rawUrl, mode) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, message: 'Parameter "url" wajib diisi.' };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return { valid: false, message: 'Format URL tidak valid.' };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { valid: false, message: 'URL harus menggunakan protokol http atau https.' };
  }

  if (!ALLOWED_MODES.has(mode)) {
    return {
      valid: false,
      message: 'Parameter "mode" harus bernilai "video", "audio", atau "image".',
    };
  }

  return { valid: true, url: parsedUrl.toString(), mode };
}
