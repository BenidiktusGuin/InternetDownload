import express from "express";
import cors from "cors";
import { fetchMediaMetadata } from "./services/metadata.js";
import {
  cleanupJobDir,
  createJobDir,
  prepareDownloadFile,
} from "./services/download.js";
import { validateDownloadParams } from "./utils/validation.js";
import {
  ensureYtDlpWorker,
  shutdownYtDlpWorker,
} from "./services/ytdlpWorker.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, "../client/dist");

const app = express();
const PORT = process.env.PORT || 5000;
const JOB_PICKUP_TTL_MS = 60_000;

// Menyimpan job sementara yang siap diambil oleh /api/download/file/:jobId
const activeJobs = new Map();

async function cleanupJob(jobId) {
  const job = activeJobs.get(jobId);
  if (!job) return;
  activeJobs.delete(jobId);
  if (job.cleanupTimer) clearTimeout(job.cleanupTimer);
  await cleanupJobDir(job.jobDir);
}

app.use(
  cors({
    exposedHeaders: ["Content-Disposition", "Content-Length"],
  }),
);
app.use(express.json());

app.post("/api/info", async (req, res) => {
  const { url, mode } = req.body ?? {};
  const validation = validateDownloadParams(url, mode);

  if (!validation.valid) {
    return res.status(400).json({ error: validation.message });
  }

  try {
    const metadata = await fetchMediaMetadata(validation.url, validation.mode);
    return res.json(metadata);
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ error: error.message });
  }
});

/**
- Mengirim progress unduhan secara real-time melalui Server-Sent Events (SSE).
 */
app.get("/api/download/progress", async (req, res) => {
  const validation = validateDownloadParams(req.query.url, req.query.mode);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.message });
  }

  const { jobId, jobDir } = await createJobDir();
  const abortController = new AbortController();
  let completedReady = false;
  let lastProgress = 0;

  activeJobs.set(jobId, {
    jobDir,
    filePath: null,
    downloadName: null,
    cleanupTimer: null,
  });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const sendEvent = (eventName, payload) => {
    if (res.writableEnded) return;
    res.write(`event: ${eventName}\ndata:${JSON.stringify(payload)}\n\n`);
  };

  // Jika klien menutup koneksi SSE sebelum file siap, hentikan CLI & bersihkan folder temp
  res.on("close", () => {
    if (!completedReady) {
      abortController.abort();
      void cleanupJob(jobId);
    }
  });

  try {
    const { filePath, downloadName } = await prepareDownloadFile(
      validation.url,
      validation.mode,
      jobDir,
      abortController.signal,
      ({ status, progress }) => {
        lastProgress = progress;
        sendEvent("progress", { status, progress });
      },
    );

    if (abortController.signal.aborted) {
      await cleanupJob(jobId);
      return;
    }

    const job = activeJobs.get(jobId);
    if (!job) {
      await cleanupJobDir(jobDir);
      return;
    }

    // Beri batas waktu 60 detik agar temp tetap bersih bila klien batal mengambil file
    job.filePath = filePath;
    job.downloadName = downloadName;
    job.cleanupTimer = setTimeout(() => {
      void cleanupJob(jobId);
    }, JOB_PICKUP_TTL_MS);

    completedReady = true;
    sendEvent("ready", {
      status: "Processing",
      progress: 99,
      jobId,
      filename: downloadName,
    });
    res.end();
  } catch (error) {
    if (error.name !== "AbortError" && !res.writableEnded) {
      sendEvent("failed", {
        status: "Failed",
        progress: lastProgress,
        error: error.message,
      });
      res.end();
    }
    await cleanupJob(jobId);
  }
});

/**
- Mengirim file hasil unduhan berdasarkan jobId lalu menghapus folder sementara otomatis.
 */
app.get("/api/download/file/:jobId", async (req, res) => {
  const { jobId } = req.params;
  const job = activeJobs.get(jobId);

  if (!job || !job.filePath) {
    return res
      .status(404)
      .json({ error: "File unduhan tidak ditemukan atau sudah kedaluwarsa." });
  }

  if (job.cleanupTimer) {
    clearTimeout(job.cleanupTimer);
    job.cleanupTimer = null;
  }

  res.on("close", () => {
    if (!res.writableEnded) {
      void cleanupJob(jobId);
    }
  });

  return res.download(job.filePath, job.downloadName, async (err) => {
    await cleanupJob(jobId);
    if (err && !res.headersSent) {
      res.status(500).json({ error: "Gagal mengirim file ke browser." });
    }
  });
});

app.get("/api/download", async (req, res) => {
  const validation = validateDownloadParams(req.query.url, req.query.mode);

  if (!validation.valid) {
    return res.status(400).json({ error: validation.message });
  }

  // Buat folder sementara terisolasi per request: server/temp/<jobId>
  const { jobDir } = await createJobDir();
  const abortController = new AbortController();
  let cleaned = false;

  const safeCleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    await cleanupJobDir(jobDir);
  };

  // Kondisi 3 cleanup: batalkan proses & hapus temp jika koneksi browser terputus di tengah jalan
  res.on("close", () => {
    if (!res.writableEnded) {
      abortController.abort();
      if (res.headersSent) {
        void safeCleanup();
      }
    }
  });

  try {
    const { filePath, downloadName } = await prepareDownloadFile(
      validation.url,
      validation.mode,
      jobDir,
      abortController.signal,
    );

    if (abortController.signal.aborted) {
      await safeCleanup();
      return;
    }

    // Kondisi 2 cleanup: kirim file ke browser, lalu hapus folder sementara setelah selesai/gagal kirim
    res.download(filePath, downloadName, async (err) => {
      await safeCleanup();
      if (err && !res.headersSent) {
        res.status(500).json({ error: "Gagal mengirim file ke browser." });
      }
    });
  } catch (error) {
    // Kondisi 1 cleanup: hapus folder sementara jika proses CLI atau pengemasan zip gagal
    await safeCleanup();

    if (error.name === "AbortError" || res.writableEnded) {
      return;
    }

    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ error: error.message });
  }
});

// Sajikan hasil build frontend (client/dist)
app.use(express.static(CLIENT_DIST));

app.get("/{*splat}", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(CLIENT_DIST, "index.html"));
});

app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Format JSON request tidak valid." });
  }
  const statusCode = err?.statusCode === 400 ? 400 : 500;
  return res.status(statusCode).json({
    error: err?.message || "Terjadi kesalahan internal pada server.",
  });
});

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
  // Pre-warm worker yt-dlp di background agar request pertama tidak kena cold start Python
  ensureYtDlpWorker().catch((err) => {
    console.error("Gagal melakukan pre-warm worker yt-dlp:", err.message);
  });
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    shutdownYtDlpWorker();
    process.exit(0);
  });
}
