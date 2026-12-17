import { AlertCircle } from 'lucide-react';

/**
 * Banner alert error bernuansa rose lembut agar menyatu dengan estetika minimalis aplikasi.
 */
export default function ErrorBanner({ message }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-2xl bg-[#D94F78]/[0.07] border border-[#D94F78]/20 px-3.5 py-2.5 text-[13px] leading-snug text-[#B83B60]"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D94F78]" />
      <span>{message}</span>
    </div>
  );
}
