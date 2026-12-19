import ErrorBanner from './ErrorBanner';

const STATUS_LABELS = {
  Connecting: 'Connecting',
  Downloading: 'Downloading',
  'Merging audio and video': 'Merging',
  Processing: 'Processing',
  Completed: 'Done',
  Failed: 'Failed',
};

/**
 * Indikator progres unduhan kecil dan ringkas.
 */
export default function CircularProgress({ progress = 0, status = 'Connecting', error = '', onRetry }) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const isCompleted = status === 'Completed' && clamped === 100;
  const isFailed = status === 'Failed';
  const label = STATUS_LABELS[status] || status;

  const size = 34;
  const strokeWidth = 3;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped / 100);

  return (
    <div className="w-full space-y-2 animate-fade-in" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0 flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
              <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#EAEAE8" strokeWidth={strokeWidth} />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={isFailed ? '#A8A8AA' : '#D94F78'}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              {isCompleted ? (
                <svg width="14" height="14" viewBox="0 0 28 28" fill="none" className="animate-checkmark-pop" aria-hidden="true">
                  <path
                    d="M6.5 14.5L11.5 19.5L21.5 9"
                    stroke="#D94F78"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-checkmark-draw"
                  />
                </svg>
              ) : (
                <span className={`text-[8.5px] font-semibold tabular-nums leading-none ${isFailed ? 'text-[#86868B]' : 'text-[#3A3A3C]'}`}>
                  {clamped}
                </span>
              )}
            </div>
          </div>

          <p className={`text-[13px] font-medium truncate ${isFailed ? 'text-[#C6426A]' : 'text-[#1D1D1F]'}`}>
            {label}
            {!isCompleted && !isFailed && <span className="ml-1.5 text-[#86868B] font-normal tabular-nums">{clamped}%</span>}
          </p>
        </div>

        {isFailed && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#C6426A] hover:bg-[#D94F78]/[0.06] active:scale-[0.98] transition-all duration-150 cursor-pointer"
          >
            Try again
          </button>
        )}
      </div>

      {isFailed && <ErrorBanner message={error} />}
    </div>
  );
}
