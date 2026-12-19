import { Film, Music, Image as ImageIcon } from 'lucide-react';

export const DOWNLOAD_MODES = [
  { id: 'video', label: 'Video', Icon: Film },
  { id: 'audio', label: 'Audio', Icon: Music },
  { id: 'image', label: 'Image', Icon: ImageIcon },
];

/**
 * Selector mode unduhan terpadu dengan indikator aktif yang bergeser.
 */
export default function ModeSelector({ selectedMode, onChangeMode, disabled }) {
  const activeIndex = Math.max(0, DOWNLOAD_MODES.findIndex((item) => item.id === selectedMode));

  return (
    <div
      className="relative grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#F4F4F2] border border-black/[0.06]"
      role="radiogroup"
      aria-label="Download mode"
    >
      <div
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 rounded-[14px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.06)] border border-black/[0.04] transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          width: 'calc((100% - 0.5rem - 0.5rem) / 3)',
          transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * 0.25}rem))`,
        }}
      />

      {DOWNLOAD_MODES.map(({ id, label, Icon }) => {
        const isSelected = selectedMode === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onChangeMode(id)}
            className={`relative z-10 inline-flex items-center justify-center gap-2 min-h-[44px] px-2 sm:px-3 rounded-[14px] text-[13px] sm:text-[14px] font-medium tracking-[-0.01em] transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isSelected ? 'text-[#1D1D1F]' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            <Icon
              className={`w-[15px] h-[15px] transition-colors duration-200 ${isSelected ? 'text-[#D94F78]' : 'text-[#86868B]'}`}
              strokeWidth={1.8}
            />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
