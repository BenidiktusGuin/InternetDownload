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
    <div className="min-h-screen flex flex-col bg-[#F8F7F5] text-[#1D1D1F] overflow-x-hidden isolate">
      <Header />

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-8 py-10 sm:py-14 lg:py-16">
        <div className="relative isolate">
          {/* Ambient depth */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-visible">
            <div
              className="absolute -top-16 left-[-2%] h-[340px] w-[340px] rounded-full blur-3xl animate-ambient-drift"
              style={{ background: 'radial-gradient(circle at 30% 30%, rgba(243,198,211,0.75) 0%, rgba(243,198,211,0.0) 72%)' }}
            />
            <div
              className="absolute top-10 right-[-4%] h-[420px] w-[420px] rounded-full blur-3xl"
              style={{ background: 'radial-gradient(circle at 40% 35%, rgba(247,221,230,0.9) 0%, rgba(247,221,230,0.0) 74%)' }}
            />
            <div
              className="absolute bottom-[-40px] left-[28%] h-[260px] w-[420px] rounded-full blur-3xl"
              style={{ background: 'radial-gradient(circle at 50% 50%, rgba(255,244,247,0.95) 0%, rgba(255,244,247,0.0) 75%)' }}
            />
          </div>

          <div className="relative z-[1] grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
            {/* Left: identity (stable height) */}
            <section className="lg:col-span-5 animate-fade-up">
              <div className="min-h-[260px] sm:min-h-[340px] lg:min-h-[430px] bg-white/78 backdrop-blur-[2px] rounded-[30px] border border-black/[0.06] shadow-[0_8px_30px_rgba(0,0,0,0.03)] p-7 sm:p-9 lg:p-10 flex flex-col justify-end transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(0,0,0,0.045)]">
                <h1 className="text-[46px] sm:text-[58px] lg:text-[64px] font-semibold tracking-[-0.05em] leading-[0.94] text-[#1D1D1F]">
                  Media,
                  <br />
                  <span className="text-[#D94F78]">kept close.</span>
                </h1>
                <p className="mt-6 max-w-[300px] text-[15px] sm:text-[16px] leading-[1.8] text-[#6E6E73]">
                  Your media, downloaded directly to your device.
                </p>
              </div>
            </section>

            {/* Right: utility (stable position) */}
            <section className="lg:col-span-7 animate-fade-up" style={{ animationDelay: '70ms' }}>
              <div className="bg-white rounded-[30px] border border-black/[0.08] shadow-[0_16px_46px_rgba(0,0,0,0.06)] p-6 sm:p-8 transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_20px_54px_rgba(0,0,0,0.075)]">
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
              </div>

              <MetadataPreview
                key={metadata ? `${metadata.platform}|${metadata.title}|${mode}` : 'empty'}
                metadata={metadata}
                selectedMode={mode}
                onDownload={handleDownload}
                downloadState={downloadState}
              />
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
