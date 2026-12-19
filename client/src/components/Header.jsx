/**
 * Header ringkas: brand muncul sekali, dengan satu indikator lokal yang halus.
 */
export default function Header() {
  return (
    <header className="w-full max-w-6xl mx-auto px-6 sm:px-8 pt-7 sm:pt-8">
      <div className="flex items-center justify-between gap-4">
        <a
          href="/"
          className="group inline-flex items-baseline text-[20px] font-semibold tracking-[-0.035em] text-[#1D1D1F]"
          aria-label="local.media home"
        >
          <span>local</span>
          <span className="mx-[1px] text-[#D94F78] transition-transform duration-200 ease-out group-hover:scale-110 inline-block">.</span>
          <span className="text-[#1D1D1F]/75">media</span>
        </a>

        <div className="inline-flex items-center gap-2 text-[11px] text-[#7A7A7E]" aria-label="Runs locally">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/90" aria-hidden="true" />
          <span className="tracking-[0.02em]">Runs locally</span>
        </div>
      </div>
    </header>
  );
}
