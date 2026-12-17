import ErrorBanner from './ErrorBanner';

/**
 * Indikator progress melingkar kecil (36px) yang diletakkan sejajar di samping teks status.
 */
export default function CircularProgress({ progress = 0, status = 'Connecting', error = '', onRetry }) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const isCompleted = status === 'Completed' && clamped === 100;
  const isFailed = status === 'Failed';

  const size = 36;
  const strokeWidth = 3;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped / 100);

  return (
    <div className="space-y-1.5" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* Ring Progress SVG Ringkas (36px) */}
          <div
            className="relative shrink-0 flex items-center justify-center"
            style={{ width: size, height: size }}
          >
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="-rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#E5E5EA"
                strokeWidth={strokeWidth}
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={isFailed ? '#86868B' : '#D94F78'}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            </svg>

            {/* Persentase di dalam lingkaran, atau checkmark halus saat 100% */}
            <div className="absolute inset-0 flex items-center justify-center">
              {isCompleted ? (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 28 28"
                  fill="none"
                  className="animate-checkmark-pop"
                  aria-hidden="true"
                >
                  <path
                    d="M6.5 14.5L11.5 19.5L21.5 9"
                    stroke="#D94F78"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-checkmark-draw"
                  />
                </svg>
              ) : (
                <span
                  className={`text-[9.5px] font-semibold tracking-tight tabular-nums leading-none ${
                    isFailed ? 'text-[#86868B]' : 'text-[#1D1D1F]'
                  }`}
                >
                  {clamped}%
                </span>
              )}
            </div>
          </div>

          {/* Teks Status di Samping Lingkaran */}
          <div className="min-w-0">
            <p
              className={`text-[13px] font-medium truncate ${
                isFailed ? 'text-[#D94F78]' : 'text-[#1D1D1F]'
              }`}
            >
              {status}
            </p>
            {isCompleted && (
              <p className="text-[12px] text-[#86868B]">
                Saved to Downloads
              </p>
            )}
          </div>
        </div>

        {isFailed && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 px-3.5 py-1.5 rounded-xl bg-[#D94F78] hover:bg-[#C6426A] text-[13px] font-medium text-white transition-colors cursor-pointer"
          >
            Try Again
          </button>
        )}
      </div>

      {isFailed && <ErrorBanner message={error} />}
    </div>
  );
}
