import { ClipboardPaste, Loader2, X } from 'lucide-react';
import ModeSelector from './ModeSelector';
import ErrorBanner from './ErrorBanner';

/**
 * Kartu input utama: input URL, tombol Paste & Clear, pemilih mode, dan tombol Fetch Media Info.
 */
export default function UrlInputCard({
  url,
  onChangeUrl,
  onPasteUrl,
  selectedMode,
  onChangeMode,
  onSubmit,
  isFetching,
  disabled = false,
  error,
}) {
  const isDisabled = isFetching || disabled;

  return (
    <form
      onSubmit={onSubmit}
      className="bg-white rounded-3xl border border-black/[0.06] shadow-[0_8px_30px_rgba(0,0,0,0.04)] p-5 sm:p-6 space-y-5"
    >
      {/* Baris Input URL + Tombol Clear & Paste */}
      <div className="space-y-2">
        <label htmlFor="media-url" className="block text-[13px] font-medium text-[#1D1D1F]">
          Media URL
        </label>

        <div className="flex items-center gap-2 rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA] px-3.5 py-2 transition-all focus-within:bg-white focus-within:border-[#D94F78]/65 focus-within:ring-4 focus-within:ring-[#D94F78]/10">
          <input
            id="media-url"
            type="url"
            value={url}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=..."
            disabled={isDisabled}
            autoComplete="off"
            spellCheck={false}
            className="w-full bg-transparent text-[15px] text-[#1D1D1F] placeholder:text-[#86868B]/70 focus:outline-none disabled:opacity-60"
          />

          {url && (
            <button
              type="button"
              onClick={() => onChangeUrl('')}
              disabled={isDisabled}
              aria-label="Clear URL"
              className="p-1.5 rounded-lg text-[#86868B] hover:text-[#1D1D1F] hover:bg-black/5 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onPasteUrl}
            disabled={isDisabled}
            className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 rounded-xl bg-white border border-black/8 text-[13px] font-medium text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-[#F5F5F7] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-[#86868B]" />
            <span>Paste</span>
          </button>
        </div>

        <ErrorBanner message={error} />
      </div>

      {/* Pilihan 3 Mode Unduhan */}
      <div className="space-y-2">
        <span className="block text-[13px] font-medium text-[#1D1D1F]">
          Format &amp; Quality
        </span>
        <ModeSelector
          selectedMode={selectedMode}
          onChangeMode={onChangeMode}
          disabled={isDisabled}
        />
      </div>

      {/* Tombol Aksi Utama */}
      <button
        type="submit"
        disabled={isDisabled}
        className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D94F78] hover:bg-[#C6426A] active:scale-[0.995] px-5 py-3.5 text-[15px] font-medium text-white shadow-[0_6px_20px_rgba(217,79,120,0.24)] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isFetching ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Fetching Media Info...</span>
          </>
        ) : (
          <span>Fetch Media Info</span>
        )}
      </button>
    </form>
  );
}
