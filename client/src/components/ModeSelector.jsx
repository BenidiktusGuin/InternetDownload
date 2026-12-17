import { Film, Music, Image as ImageIcon } from 'lucide-react';

export const DOWNLOAD_MODES = [
  {
    id: 'video',
    label: 'Video',
    qualityLabel: 'Best Quality',
    Icon: Film,
  },
  {
    id: 'audio',
    label: 'Audio',
    qualityLabel: 'Best Quality',
    Icon: Music,
  },
  {
    id: 'image',
    label: 'Image',
    qualityLabel: 'Original Quality',
    Icon: ImageIcon,
  },
];

/**
 * Pemilih 3 mode unduhan dengan aksen Rose Pink pada opsi aktif.
 */
export default function ModeSelector({ selectedMode, onChangeMode, disabled }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Download mode">
      {DOWNLOAD_MODES.map(({ id, label, qualityLabel, Icon }) => {
        const isSelected = selectedMode === id;

        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onChangeMode(id)}
            className={`group flex items-center sm:flex-col sm:items-start gap-3 sm:gap-2 p-3.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isSelected
                ? 'border-[#D94F78]/70 bg-[#D94F78]/[0.05] shadow-[0_0_0_3px_rgba(217,79,120,0.08)]'
                : 'border-[#E5E5EA] bg-[#FAFAFA]/70 hover:bg-white hover:border-[#D1D1D6]'
            }`}
          >
            <div
              className={`flex items-center justify-center w-8 h-8 rounded-xl transition-colors ${
                isSelected
                  ? 'bg-[#D94F78] text-white'
                  : 'bg-white border border-black/5 text-[#86868B] group-hover:text-[#1D1D1F]'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.8} />
            </div>

            <div className="leading-tight">
              <div
                className={`text-[14px] font-medium ${
                  isSelected ? 'text-[#1D1D1F]' : 'text-[#1D1D1F]/90'
                }`}
              >
                {label}
              </div>
              <div className="text-[12px] text-[#86868B] mt-0.5">
                {qualityLabel}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
