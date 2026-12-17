export function Brand() {
  return (
    <span className="inline-flex items-center gap-3 text-white">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <path fill="#b1ed58" d="M8 2h12l-8 25H0z" />
        <path fill="#80b5ff" d="M22 7h12l-8 25H14z" />
      </svg>
      <span className="grid gap-1">
        <span className="brand-word">Billie</span>
        <span className="sr-only"> - </span>
        <span className="text-[11px] leading-none font-semibold tracking-[.1em] text-[#c3d8f3] uppercase">
          Event Chat Bot
        </span>
      </span>
    </span>
  );
}
