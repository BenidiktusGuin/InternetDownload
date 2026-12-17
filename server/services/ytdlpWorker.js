import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapCliError } from '../utils/cliErrors.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(CURRENT_DIR, 'ytdlp_worker.py');
const PYTHON_BIN = process.env.PYTHON_BIN || 'python3';
const INFO_TIMEOUT_MS = 30_000;

let workerProcess = null;
let readyPromise = null;
let stdoutBuffer = '';
let stderrTail = '';
const pendingRequests = new Map();

function resetWorkerState(reasonError) {
  workerProcess = null;
  readyPromise = null;
  stdoutBuffer = '';

  for (const [, entry] of pendingRequests) {
    entry.cleanup();
    entry.reject(reasonError);
  }
  pendingRequests.clear();
}

function handleWorkerLine(rawLine) {
  const line = rawLine.trim();
  if (!line) return;

  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }

  if (msg.type === 'ready') {
    console.log(`[timing] yt-dlp worker siap dalam ${msg.startupSec}s`);
    return;
  }

  const entry = pendingRequests.get(msg.id);
  if (!entry) return;

  if (msg.type === 'progress' || msg.type === 'postprocess') {
    entry.onEvent?.(msg);
    return;
  }

  pendingRequests.delete(msg.id);
  entry.cleanup();

  if (msg.type === 'result') {
    entry.resolve(msg);
    return;
  }

  if (msg.type === 'cancelled') {
    const abortErr = new Error(msg.error || 'Proses download dibatalkan oleh klien.');
    abortErr.name = 'AbortError';
    entry.reject(abortErr);
    return;
  }

  entry.reject(
    mapCliError(
      'yt-dlp',
      { stderr: msg.error || '', message: msg.error || 'yt-dlp worker error' },
      entry.contextLabel
    )
  );
}

/**
 * Memastikan persistent Python worker yt-dlp berjalan dan siap menerima request NDJSON.
 */
export function ensureYtDlpWorker() {
  if (workerProcess && !workerProcess.killed && readyPromise) {
    return readyPromise;
  }

  readyPromise = new Promise((resolveReady, rejectReady) => {
    const child = spawn(PYTHON_BIN, ['-u', WORKER_SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    workerProcess = child;
    stdoutBuffer = '';
    stderrTail = '';
    let isReady = false;

    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        if (!isReady) {
          try {
            const parsed = JSON.parse(rawLine.trim());
            if (parsed.type === 'ready') {
              isReady = true;
              resolveReady();
            }
          } catch {
            // Abaikan baris non-JSON selama startup
          }
        }
        handleWorkerLine(rawLine);
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrTail = `${stderrTail}${text}`.slice(-4096);
    });

    child.on('error', (error) => {
      const mapped = mapCliError('yt-dlp', error, 'menjalankan worker yt-dlp');
      if (!isReady) rejectReady(mapped);
      resetWorkerState(mapped);
    });

    child.on('close', (code) => {
      const err = mapCliError(
        'yt-dlp',
        { stderr: stderrTail, message: `worker exited with code ${code}` },
        'memproses media'
      );
      if (!isReady) rejectReady(err);
      resetWorkerState(err);
    });
  });

  return readyPromise;
}

function sendWorkerRequest(payload, { contextLabel, timeoutMs = 0, signal = null, onEvent = null }) {
  return ensureYtDlpWorker().then(
    () =>
      new Promise((resolve, reject) => {
        if (signal?.aborted) {
          const abortErr = new Error('Proses dibatalkan oleh klien.');
          abortErr.name = 'AbortError';
          reject(abortErr);
          return;
        }

        if (!workerProcess || !workerProcess.stdin.writable) {
          reject(new Error('Worker yt-dlp tidak aktif.'));
          return;
        }

        const id = randomUUID();
        let timeoutTimer = null;

        const sendCancel = () => {
          if (workerProcess?.stdin.writable) {
            workerProcess.stdin.write(`${JSON.stringify({ op: 'cancel', targetId: id })}\n`);
          }
        };

        const cleanup = () => {
          if (timeoutTimer) clearTimeout(timeoutTimer);
          signal?.removeEventListener('abort', onAbort);
        };

        const onAbort = () => {
          sendCancel();
          pendingRequests.delete(id);
          cleanup();
          const abortErr = new Error('Proses download dibatalkan karena koneksi terputus.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        };

        if (timeoutMs > 0) {
          timeoutTimer = setTimeout(() => {
            sendCancel();
            pendingRequests.delete(id);
            cleanup();
            reject(
              mapCliError('yt-dlp', { code: 'ETIMEDOUT', message: 'timeout' }, contextLabel)
            );
          }, timeoutMs);
        }

        signal?.addEventListener('abort', onAbort, { once: true });

        pendingRequests.set(id, {
          resolve,
          reject,
          cleanup,
          onEvent,
          contextLabel,
        });

        workerProcess.stdin.write(`${JSON.stringify({ ...payload, id })}\n`);
      })
  );
}

/**
 * Mengambil metadata yt-dlp melalui persistent worker (tanpa cold start Python per request).
 */
export async function fetchYtDlpInfo(url, mode) {
  const res = await sendWorkerRequest(
    { op: 'info', url, mode },
    { contextLabel: 'mengambil metadata', timeoutMs: INFO_TIMEOUT_MS }
  );
  return {
    metadata: res.data,
    cached: Boolean(res.cached),
    elapsedSec: res.elapsedSec,
  };
}

/**
 * Mengunduh media via persistent yt-dlp worker (memanfaatkan info cache + fragmen paralel).
 */
export async function downloadWithYtDlp(url, mode, jobDir, signal, onEvent = null) {
  const res = await sendWorkerRequest(
    { op: 'download', url, mode, jobDir },
    { contextLabel: 'mengunduh media', signal, onEvent }
  );
  return {
    cached: Boolean(res.cached),
    elapsedSec: res.elapsedSec,
  };
}

/**
 * Menghentikan persistent worker yt-dlp dengan bersih saat server shutdown.
 */
export function shutdownYtDlpWorker() {
  if (!workerProcess) return;
  try {
    workerProcess.stdin.end();
    workerProcess.kill('SIGTERM');
  } catch {
    // Abaikan error saat proses sudah berhenti
  }
  workerProcess = null;
  readyPromise = null;
}
