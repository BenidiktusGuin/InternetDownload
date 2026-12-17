import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import { mapCliError } from '../utils/cliErrors.js';
import { downloadWithYtDlp } from './ytdlpWorker.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const TEMP_ROOT = path.resolve(CURRENT_DIR, '..', 'temp');

const MAX_STDERR_BYTES = 16_384;

/**
 * Membuat folder kerja terisolasi di server/temp/<jobId> untuk setiap request download.
 */
export async function createJobDir() {
  const jobId = randomUUID();
  const jobDir = path.join(TEMP_ROOT, jobId);
  await fs.mkdir(jobDir, { recursive: true });
  return { jobId, jobDir };
}

/**
 * Menghapus folder sementara <jobId> beserta seluruh isinya secara aman.
 */
export async function cleanupJobDir(jobDir) {
  try {
    await fs.rm(jobDir, { recursive: true, force: true });
  } catch (err) {
    console.error(`Gagal membersihkan folder sementara ${jobDir}:`, err.message);
  }
}

/**
 * Membersihkan karakter ilegal & karakter kontrol agar aman untuk sistem file dan header Content-Disposition.
 */
export function sanitizeFilename(filename) {
  const trimmed = String(filename ?? '').trim();
  const extMatch = /\.([A-Za-z0-9]{1,10})$/.exec(trimmed);
  const rawExt = extMatch ? extMatch[0] : '';
  const rawBase = extMatch ? trimmed.slice(0, -rawExt.length) : trimmed;

  const cleanBase = rawBase
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s_]+|[.\s_]+$/g, '')
    .slice(0, 180);

  const cleanExt = rawExt.replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g, '');
  return `${cleanBase || 'download'}${cleanExt}`;
}

/**
 * Menjaga agar persentase progress bergerak naik secara halus (monoton) dan tidak mengirim duplikat.
 */
function createProgressTracker(onProgress) {
  let lastProgress = 0;
  let lastStatus = '';

  const emit = (status, rawProgress = lastProgress) => {
    const clamped = Math.max(lastProgress, Math.min(99, Math.round(rawProgress)));
    if (status === lastStatus && clamped === lastProgress) return;
    lastStatus = status;
    lastProgress = clamped;
    onProgress?.({ status, progress: clamped });
  };

  return { emit, getLastProgress: () => lastProgress };
}

/**
 * Memetakan event progress dari persistent yt-dlp worker menjadi progress nyata.
 */
function createYtDlpEventHandler(mode, tracker) {
  let streamIndex = 0;

  const mapStreamRatio = (ratio) => {
    if (mode === 'audio') {
      return 2 + ratio * 88; // 2% -> 90%
    }
    // Mode video umumnya mengunduh stream video (#1) lalu stream audio (#2)
    return streamIndex <= 1 ? 2 + ratio * 80 : 82 + ratio * 12;
  };

  return (evt) => {
    if (evt.type === 'progress') {
      if (evt.event === 'destination') {
        streamIndex += 1;
        tracker.emit('Downloading');
        return;
      }

      const downloaded = Number(evt.downloaded);
      const total = Number(evt.total);
      if (Number.isFinite(downloaded) && Number.isFinite(total) && total > 0) {
        const ratio = Math.min(1, Math.max(0, downloaded / total));
        tracker.emit('Downloading', mapStreamRatio(ratio));
      } else {
        tracker.emit('Downloading');
      }
      return;
    }

    if (evt.type === 'postprocess') {
      if (evt.postprocessor === 'Merger' || evt.postprocessor === 'FFmpegMerger') {
        tracker.emit('Merging audio and video', 95);
      } else {
        tracker.emit('Processing', 96);
      }
    }
  };
}

/**
 * Mem-parsing baris output gallery-dl (satu baris per file terunduh) menjadi progress nyata.
 */
function createGalleryDlLineHandler(tracker) {
  let downloadedFiles = 0;

  return (line) => {
    if (!line || line.startsWith('[')) return;
    downloadedFiles += 1;
    const smoothProgress = 10 + Math.round(78 * (1 - 1 / (1 + downloadedFiles * 0.45)));
    tracker.emit('Downloading', Math.min(88, smoothProgress));
  };
}

/**
 * Menjalankan tool CLI via spawn (tanpa shell) dan menghentikan child process jika request dibatalkan.
 */
function spawnCli(command, args, signal, onStdoutLine = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Proses dibatalkan oleh klien.');
      abortErr.name = 'AbortError';
      return reject(abortErr);
    }

    const child = spawn(command, args, {
      stdio: ['ignore', onStdoutLine ? 'pipe' : 'ignore', 'pipe'],
    });
    let stderr = '';
    let stdoutBuffer = '';
    let forceKillTimer = null;

    if (onStdoutLine && child.stdout) {
      child.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk.toString('utf8');
        const lines = stdoutBuffer.split(/\r?\n|\r/);
        stdoutBuffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (line) onStdoutLine(line);
        }
      });
    }

    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_STDERR_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    const onAbort = () => {
      child.kill('SIGTERM');
      forceKillTimer = setTimeout(() => {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
      }, 3000);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    const cleanupListeners = () => {
      signal?.removeEventListener('abort', onAbort);
      if (forceKillTimer) clearTimeout(forceKillTimer);
    };

    child.on('error', (error) => {
      cleanupListeners();
      reject(mapCliError(command, error, 'mengunduh media'));
    });

    child.on('close', (code) => {
      cleanupListeners();
      if (onStdoutLine && stdoutBuffer.trim()) {
        onStdoutLine(stdoutBuffer.trim());
      }

      if (signal?.aborted) {
        const abortErr = new Error('Proses download dibatalkan karena koneksi terputus.');
        abortErr.name = 'AbortError';
        return reject(abortErr);
      }

      if (code === 0) {
        return resolve();
      }

      return reject(mapCliError(command, { stderr, message: `exit code ${code}` }, 'mengunduh media'));
    });
  });
}

/**
 * Mengumpulkan seluruh path file reguler di dalam direktori (rekursif, karena gallery-dl membuat subfolder).
 */
async function collectFilesRecursively(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nestedFiles = await collectFilesRecursively(fullPath);
      files.push(...nestedFiles);
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files.sort();
}

/**
 * Mengemas beberapa file gambar menjadi satu arsip .zip tanpa re-kompresi berat di CPU.
 */
function createZipFromFiles(files, zipPath, rootDir, signal, tracker = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Proses zip dibatalkan oleh klien.');
      abortErr.name = 'AbortError';
      return reject(abortErr);
    }

    const output = fsSync.createWriteStream(zipPath);
    const archive = new ZipArchive({ store: true });

    const onAbort = () => {
      archive.abort();
      output.destroy();
      const abortErr = new Error('Proses zip dibatalkan karena koneksi terputus.');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };

    const cleanupListeners = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    archive.on('progress', ({ entries }) => {
      if (tracker && entries?.total > 0) {
        const ratio = entries.processed / entries.total;
        tracker.emit('Processing', 90 + ratio * 8);
      }
    });

    output.on('close', () => {
      cleanupListeners();
      resolve();
    });
    output.on('error', (err) => {
      cleanupListeners();
      reject(err);
    });
    archive.on('error', (err) => {
      cleanupListeners();
      reject(err);
    });

    archive.pipe(output);
    for (const filePath of files) {
      archive.file(filePath, { name: path.relative(rootDir, filePath) });
    }
    archive.finalize();
  });
}

/**
 * Menjalankan proses unduh sesuai mode dengan pelaporan progress nyata dan mengembalikan file siap kirim.
 */
export async function prepareDownloadFile(url, mode, jobDir, signal, onProgress = null) {
  const startedAt = performance.now();
  const tracker = createProgressTracker(onProgress);
  tracker.emit('Connecting', 0);

  let usedCache = false;
  if (mode === 'video' || mode === 'audio') {
    const result = await downloadWithYtDlp(
      url,
      mode,
      jobDir,
      signal,
      createYtDlpEventHandler(mode, tracker)
    );
    usedCache = result.cached;
  } else {
    // Paksa IPv4 (-4) pada gallery-dl tanpa menekan baris output path file
    await spawnCli(
      'gallery-dl',
      ['-4', '-d', jobDir, url],
      signal,
      createGalleryDlLineHandler(tracker)
    );
  }

  tracker.emit('Processing', 96);

  // 2. Pengecekan hasil file di folder sementara
  const files = await collectFilesRecursively(jobDir);
  if (files.length === 0) {
    const err = new Error('Tidak ada file media yang berhasil diunduh dari URL tersebut.');
    err.statusCode = 400;
    throw err;
  }

  // Untuk video, audio, atau gambar tunggal: kirim langsung file tersebut
  if (mode !== 'image' || files.length === 1) {
    const targetFile = files[0];
    tracker.emit('Processing', 99);
    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(3);
    console.log(`[timing] Download (${mode}, infoCache=${usedCache ? 'HIT' : 'MISS'}): ${elapsedSec}s`);
    return {
      filePath: targetFile,
      downloadName: sanitizeFilename(path.basename(targetFile)),
    };
  }

  // Untuk album (> 1 gambar): gabungkan menjadi satu file .zip sebelum dikirim
  const parentFolder = path.basename(path.dirname(files[0]));
  const rawZipName = parentFolder && parentFolder !== path.basename(jobDir) ? parentFolder : 'images-album';
  const zipName = sanitizeFilename(`${rawZipName}.zip`);
  const zipPath = path.join(jobDir, zipName);

  tracker.emit('Processing', 90);
  await createZipFromFiles(files, zipPath, jobDir, signal, tracker);
  tracker.emit('Processing', 99);

  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(3);
  console.log(`[timing] Download (${mode}, album zip): ${elapsedSec}s`);

  return {
    filePath: zipPath,
    downloadName: zipName,
  };
}
