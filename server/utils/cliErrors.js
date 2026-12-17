/**
 * Memetakan error mentah dari CLI (yt-dlp / gallery-dl) menjadi pesan ringkas dan status HTTP 400/500.
 */
export function mapCliError(command, error, contextLabel = 'memproses media') {
  if (error.code === 'ENOENT') {
    const err = new Error(
      `Tool CLI '${command}' tidak ditemukan di sistem. Pastikan sudah terinstal dan masuk PATH.`
    );
    err.statusCode = 500;
    return err;
  }

  if (error.killed || error.signal === 'SIGTERM' || error.code === 'ETIMEDOUT') {
    const err = new Error(`Proses ${command} melebihi batas waktu. Coba lagi beberapa saat.`);
    err.statusCode = 500;
    return err;
  }

  const rawText = `${error.stderr || ''}\n${error.message || ''}`.trim();
  const normalized = rawText.toLowerCase();

  if (
    normalized.includes('private video') ||
    normalized.includes('members-only') ||
    normalized.includes('sign in to confirm') ||
    normalized.includes('login required') ||
    normalized.includes('http error 401') ||
    normalized.includes('http error 403')
  ) {
    const err = new Error('Media bersifat privat, terbatas, atau memerlukan login.');
    err.statusCode = 400;
    return err;
  }

  if (
    normalized.includes('video unavailable') ||
    normalized.includes('has been removed') ||
    normalized.includes('does not exist') ||
    normalized.includes('not found') ||
    normalized.includes('http error 404')
  ) {
    const err = new Error('Media tidak ditemukan atau sudah dihapus.');
    err.statusCode = 400;
    return err;
  }

  if (
    normalized.includes('unsupported url') ||
    normalized.includes('no suitable') ||
    normalized.includes('not a valid url')
  ) {
    const err = new Error(`Situs atau link ini tidak didukung oleh ${command}.`);
    err.statusCode = 400;
    return err;
  }

  if (
    normalized.includes('unable to download') ||
    normalized.includes('name resolution') ||
    normalized.includes('temporary failure in name resolution') ||
    normalized.includes('connection')
  ) {
    const err = new Error('Gagal terhubung ke sumber media. Periksa koneksi internet Anda.');
    err.statusCode = 500;
    return err;
  }

  // Ambil baris ERROR pertama yang bersih bila tidak masuk kategori umum di atas
  const errorLine = rawText
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('ERROR:'))
    ?.replace(/^ERROR:\s*/i, '');

  const summary = (errorLine || `Gagal ${contextLabel} via ${command}.`).slice(0, 180);
  const err = new Error(summary);
  err.statusCode = 400;
  return err;
}
