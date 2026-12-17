/**
 * Header minimalis dengan brand wordmark di kiri dan indikator status lokal di kanan.
 */
export default function Header() {
  return (
    <header className="w-full max-w-2xl mx-auto px-6 pt-8 pb-4 flex items-center justify-between">
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
        local<span className="text-[#D94F78]">.</span>media
      </span>

      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-black/5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#86868B]">
          LOCAL INSTANCE
        </span>
      </div>
    </header>
  );
}
