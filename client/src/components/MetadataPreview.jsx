import { Clock, Download, Globe, Layers, Sparkles } from 'lucide-react';
import { DOWNLOAD_MODES } from './ModeSelector';
import CircularProgress from './CircularProgress';

/**
 * Mengubah durasi detik menjadi format mm:ss atau hh:mm:ss.
 */
function formatDuration(totalSeconds) {
  if (typeof totalSeconds !== 'number' || Number.isNaN(totalSeconds)) return null;

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const pad = (val) => String(val).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/**
 * Preview metadata media yang terintegrasi rapi, termasuk progress melingkar saat unduhan berjalan.
 */
export default function MetadataPreview({
  metadata,
  selectedMode,
  onDownload,
  downloadState,
}) {
  if (!metadata) return null;

  const modeConfig = DOWNLOAD_MODES.find((item) => item.id === selectedMode);
  const formattedDuration = selectedMode !== 'image' ? formatDuration(metadata.duration) : null;
  const hasStartedDownload = Boolean(downloadState?.status);

  return (
    <section
      aria-label="Media preview"
      className="mt-5 bg-white rounded-3xl border border-black/[0.06] shadow-[0_8px_30px_rgba(0,0,0,0.04)] p-5 sm:p-6 transition-all"
    >
      <div className="flex flex-col sm:flex-row gap-5">
        {/* Thumbnail Preview */}
        <div className="relative w-full sm:w-52 shrink-0 aspect-video sm:aspect-[16/10] rounded-2xl overflow-hidden bg-[#F2F2F4] border border-black/5">
          {metadata.thumbnail ? (
            <img
              src={metadata.thumbnail}
              alt={metadata.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[13px] text-[#86868B]">
              No Preview
            </div>
          )}
        </div>

        {/* Detail Metadata & Tombol Download Awal */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            {/* Indikator Mode Terpilih */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D94F78]/10 text-[#D94F78] text-[12px] font-medium">
              <span>
                {modeConfig ? `${modeConfig.label} — ${modeConfig.qualityLabel}` : selectedMode}
              </span>
            </div>

            <h2 className="text-[17px] sm:text-[18px] font-semibold leading-snug text-[#1D1D1F] line-clamp-2">
              {metadata.title}
            </h2>

            {/* Baris Info Platform, Durasi, Kualitas */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[#86868B]">
              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>{metadata.platform}</span>
              </span>

              {formattedDuration && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formattedDuration}</span>
                </span>
              )}

              {metadata.quality && (
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{metadata.quality}</span>
                </span>
              )}

              {selectedMode === 'image' && metadata.itemCount > 1 && (
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Album (.zip)</span>
                </span>
              )}
            </div>
          </div>

          <div className="pt-1">
            {hasStartedDownload ? (
              <CircularProgress
                progress={downloadState.progress}
                status={downloadState.status}
                error={downloadState.error}
                onRetry={onDownload}
              />
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-[#86868B]">
                  Ready to save with original title
                </span>

                <button
                  type="button"
                  onClick={onDownload}
                  className="inline-flex items-center justify-center gap-2 shrink-0 rounded-2xl bg-[#D94F78] hover:bg-[#C6426A] active:scale-[0.98] px-5 py-2.5 text-[14px] font-medium text-white shadow-[0_4px_14px_rgba(217,79,120,0.22)] transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
