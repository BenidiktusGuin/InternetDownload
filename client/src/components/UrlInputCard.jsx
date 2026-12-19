import { ClipboardPaste, Loader2, X } from 'lucide-react';
import ModeSelector from './ModeSelector';
import ErrorBanner from './ErrorBanner';

/**
 * Form utilitas utama: URL, paste, pilihan mode, dan aksi fetch.
 * Dirender tanpa shell kartu agar menyatu dengan kartu utama.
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
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-2.5">
        <label htmlFor="media-url" className="sr-only">
          Media URL
        </label>

        <div className="group flex items-center gap-2 rounded-2xl border border-black/[0.09] bg-[#FBFBFA] px-3.5 py-3 transition-all duration-200 ease-out focus-within:bg-white focus-within:border-[#D94F78]/40 focus-within:shadow-[0_0_0_4px_rgba(217,79,120,0.07)]">
          <input
            id="media-url"
            type="url"
            value={url}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="Paste a media link"
            disabled={isDisabled}
            autoComplete="off"
            spellCheck={false}
            className="w-full min-w-0 bg-transparent text-[15px] leading-6 text-[#1D1D1F] placeholder:text-[#9A9A9D] focus:outline-none disabled:opacity-60"
          />

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onChangeUrl('')}
              disabled={isDisabled || !url}
              aria-label="Clear URL"
              className={`p-1.5 rounded-lg transition-all duration-150 ${
                url
                  ? 'text-[#8A8A8E] hover:text-[#1D1D1F] hover:bg-black/[0.04] active:scale-[0.96] opacity-100 cursor-pointer'
                  : 'opacity-0 pointer-events-none'
              }`}
              tabIndex={url ? 0 : -1}
            >
              <X className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onPasteUrl}
              disabled={isDisabled}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium text-[#5F5F62] hover:text-[#1D1D1F] hover:bg-black/[0.04] active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste</span>
            </button>
          </div>
        </div>

        <ErrorBanner message={error} />
      </div>

      <ModeSelector
        selectedMode={selectedMode}
        onChangeMode={onChangeMode}
        disabled={isDisabled}
      />

      <button
        type="submit"
        disabled={isDisabled}
        className="group w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D94F78] hover:bg-[#C6426A] active:scale-[0.985] px-5 py-3.5 text-[15px] font-medium text-white shadow-[0_8px_24px_rgba(217,79,120,0.2)] hover:shadow-[0_10px_28px_rgba(217,79,120,0.26)] transition-all duration-200 ease-out cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none"
      >
        {isFetching ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Fetching info…</span>
          </>
        ) : (
          <span>Fetch media info</span>
        )}
      </button>
    </form>
  );
}
