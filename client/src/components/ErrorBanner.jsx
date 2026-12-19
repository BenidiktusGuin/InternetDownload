import { AlertCircle } from 'lucide-react';

/**
 * Banner error bernuansa rose lembut dengan kemunculan halus.
 */
export default function ErrorBanner({ message }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl bg-[#D94F78]/[0.06] border border-[#D94F78]/15 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#B24A66] animate-fade-in"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D94F78]" />
      <span>{message}</span>
    </div>
  );
}
