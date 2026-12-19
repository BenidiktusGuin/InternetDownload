import { Clock, Download, Globe } from 'lucide-react';
import { DOWNLOAD_MODES } from './ModeSelector';
import CircularProgress from './CircularProgress';

function formatDuration(totalSeconds) {
  if (typeof totalSeconds !== 'number' || Number.isNaN(totalSeconds)) return null;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (val) => String(val).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/**
 * Preview metadata ringkas. Muncul hanya setelah metadata berhasil diambil.
 */
export default function MetadataPreview({ metadata, selectedMode, onDownload, downloadState }) {
  if (!metadata) return null;

  const modeConfig = DOWNLOAD_MODES.find((item) => item.id === selectedMode);
  const duration = selectedMode !== 'image' ? formatDuration(metadata.duration) : null;
  const hasStartedDownload = Boolean(downloadState?.status);
  const formatLabel = modeConfig?.label || selectedMode;

  return (
    <section
      aria-label="Media preview"
      className="mt-4 bg-white rounded-[24px] border border-black/[0.07] shadow-[0_8px_28px_rgba(0,0,0,0.04)] p-4 sm:p-5 animate-result-enter"
    >
      <div className="flex items-center gap-4 sm:gap-5">
        <div className="relative w-[104px] sm:w-[128px] shrink-0 aspect-[4/3] rounded-2xl overflow-hidden bg-[#EFEEEB] border border-black/[0.05]">
          {metadata.thumbnail ? (
            <img
              src={metadata.thumbnail}
              alt={metadata.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-[11px] font-medium tracking-[0.02em] text-[#8A8A8E]">No preview</span>
            </div>
          )}
          {duration && (
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/55 text-white text-[10px] font-medium tabular-nums backdrop-blur-[2px]">
              {duration}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[15px] sm:text-[17px] font-semibold leading-[1.3] tracking-[-0.02em] text-[#1D1D1F] truncate pr-2">
                {metadata.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[#6E6E73]">
                {metadata.platform && (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Globe className="w-3.5 h-3.5 text-[#8A8A8E] shrink-0" />
                    <span className="truncate">{metadata.platform}</span>
                  </span>
                )}
                {duration && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#8A8A8E] shrink-0" />
                    <span>{duration}</span>
                  </span>
                )}
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F6F1F2] text-[#A24D64] text-[11px] font-medium">
                  {formatLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end min-h-[38px]">
            {hasStartedDownload ? (
              <CircularProgress
                progress={downloadState.progress}
                status={downloadState.status}
                error={downloadState.error}
                onRetry={onDownload}
              />
            ) : (
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D94F78] hover:bg-[#C6426A] active:scale-[0.98] px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_6px_16px_rgba(217,79,120,0.18)] hover:shadow-[0_8px_20px_rgba(217,79,120,0.24)] transition-all duration-200 ease-out cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
