import { useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import UrlInputCard from './components/UrlInputCard';
import MetadataPreview from './components/MetadataPreview';

const INITIAL_DOWNLOAD_STATE = {
  status: null,
  progress: 0,
  error: '',
};

const ACTIVE_DOWNLOAD_STATUSES = new Set([
  'Connecting',
  'Downloading',
  'Merging audio and video',
  'Processing',
]);

/**
 * Membaca pesan error JSON dari response API secara aman (fallback jika server mati / non-JSON).
 */
async function readApiError(response, fallbackMessage) {
  try {
    const data = await response.json();
    return data?.error || fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}

export default function App() {
  // State utama alur aplikasi: input URL, mode terpilih, metadata, dan progress unduhan nyata
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState('video');
  const [metadata, setMetadata] = useState(null);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState('');
  const [downloadState, setDownloadState] = useState(INITIAL_DOWNLOAD_STATE);

  const eventSourceRef = useRef(null);
  const isDownloadingActive = ACTIVE_DOWNLOAD_STATUSES.has(downloadState.status);

  const closeActiveStream = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  };

  useEffect(() => closeActiveStream, []);

  // Menempel teks URL langsung dari clipboard browser
  const handlePasteUrl = async () => {
    setError('');
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText.trim()) {
        setError('Clipboard kosong.');
        return;
      }
      setUrl(clipboardText.trim());
      if (downloadState.status === 'Failed') {
        setDownloadState(INITIAL_DOWNLOAD_STATE);
      }
    } catch {
      setError('Akses clipboard ditolak browser. Silakan tempel manual (Ctrl+V).');
    }
  };

  const handleChangeUrl = (nextUrl) => {
    setUrl(nextUrl);
    if (error) setError('');
    if (!nextUrl.trim()) {
      closeActiveStream();
      setMetadata(null);
      setDownloadState(INITIAL_DOWNLOAD_STATE);
    } else if (downloadState.status === 'Failed') {
      setDownloadState(INITIAL_DOWNLOAD_STATE);
    }
  };

  // Saat mode berubah, reset preview & error lama agar tampilan selalu sesuai mode aktif
  const handleChangeMode = (nextMode) => {
    closeActiveStream();
    setMode(nextMode);
    setMetadata(null);
    if (error) setError('');
    setDownloadState(INITIAL_DOWNLOAD_STATE);
  };

  // Mengambil metadata asli dari backend via POST /api/info
  const handleFetchInfo = async (e) => {
    e.preventDefault();
    closeActiveStream();
    setError('');
    setDownloadState(INITIAL_DOWNLOAD_STATE);

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError('Masukkan URL media terlebih dahulu.');
      return;
    }

    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('URL harus menggunakan protokol http atau https.');
        return;
      }
    } catch {
      setError('Format URL tidak valid.');
      return;
    }

    setIsFetching(true);
    setMetadata(null);

    try {
      const response = await fetch('/api/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmedUrl, mode }),
      });

      if (!response.ok) {
        const message = await readApiError(response, 'Gagal mengambil metadata media.');
        setError(message);
        return;
      }

      const data = await response.json();
      setMetadata(data);
    } catch {
      setError('Tidak dapat terhubung ke backend lokal. Pastikan server berjalan di port 5000.');
    } finally {
      setIsFetching(false);
    }
  };

  // Memicu download langsung dari endpoint backend tanpa buffering seluruh file ke RAM (Blob)
  const fetchPreparedFile = (jobId, fallbackFilename) => {
    const downloadUrl = `/api/download/file/${encodeURIComponent(jobId)}`;
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = fallbackFilename || 'media-download';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setDownloadState({
      status: 'Completed',
      progress: 100,
      error: '',
    });
  };

  // Memulai unduhan dengan streaming progress nyata via SSE (/api/download/progress)
  const handleDownload = () => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;

    closeActiveStream();
    setDownloadState({
      status: 'Connecting',
      progress: 0,
      error: '',
    });

    const params = new URLSearchParams({ url: trimmedUrl, mode });
    const eventSource = new EventSource(`/api/download/progress?${params.toString()}`);
    eventSourceRef.current = eventSource;

    let isTerminal = false;

    eventSource.addEventListener('progress', (event) => {
      const data = JSON.parse(event.data);
      setDownloadState({
        status: data.status,
        progress: data.progress,
        error: '',
      });
    });

    eventSource.addEventListener('ready', (event) => {
      isTerminal = true;
      closeActiveStream();
      const data = JSON.parse(event.data);
      setDownloadState({
        status: 'Processing',
        progress: 99,
        error: '',
      });
      void fetchPreparedFile(data.jobId, data.filename);
    });

    eventSource.addEventListener('failed', (event) => {
      isTerminal = true;
      closeActiveStream();
      const data = JSON.parse(event.data);
      setDownloadState({
        status: 'Failed',
        progress: data.progress ?? 0,
        error: data.error || 'Gagal mengunduh media.',
      });
    });

    eventSource.onerror = () => {
      if (isTerminal) return;
      isTerminal = true;
      closeActiveStream();
      setDownloadState((prev) => ({
        status: 'Failed',
        progress: prev.progress,
        error: 'Koneksi ke server lokal terputus.',
      }));
    };
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F5] text-[#1D1D1F]">
      <Header />

      <main className="flex-1 w-full max-w-2xl mx-auto px-6 pt-10 pb-16 flex flex-col justify-center">
        {/* Hero Section */}
        <section className="text-center mb-9">
          <h1 className="text-4xl sm:text-[52px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#1D1D1F]">
            Media, locally.
          </h1>
          <p className="mt-3 text-[16px] sm:text-[18px] text-[#86868B] leading-relaxed">
            Download your media. Keep it yours.
          </p>
        </section>

        {/* Kartu Input URL & Mode */}
        <UrlInputCard
          url={url}
          onChangeUrl={handleChangeUrl}
          onPasteUrl={handlePasteUrl}
          selectedMode={mode}
          onChangeMode={handleChangeMode}
          onSubmit={handleFetchInfo}
          isFetching={isFetching}
          disabled={isDownloadingActive}
          error={error}
        />

        {/* Preview Metadata & Circular Progress */}
        <MetadataPreview
          metadata={metadata}
          selectedMode={mode}
          onDownload={handleDownload}
          downloadState={downloadState}
        />
      </main>

      {/* Catatan Lokal Minimalis */}
      <footer className="w-full max-w-2xl mx-auto px-6 pb-8 text-center">
        <p className="text-[12px] text-[#86868B] leading-relaxed">
          All media is processed locally on your machine. No external servers, no tracking, no history stored.
        </p>
      </footer>
    </div>
  );
}
