import logoMonogram from '../assets/images/auravoice_logo_monogram_1794761929911.jpg';

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-900/[0.09] bg-white/75 backdrop-blur-2xl supports-[backdrop-filter]:bg-white/65">
      <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-8 px-6 sm:px-8">
        <div className="flex items-center gap-3.5 whitespace-nowrap shrink-0">
          <img
            src={logoMonogram}
            alt="AuraVoice Ops logo"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-xl border border-slate-900/10 bg-white object-cover shadow-xs"
          />
          <span className="font-display text-[18px] font-semibold tracking-[-0.015em] text-[#0B1120]">
            AuraVoice Ops
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[13px] text-slate-500 truncate">
          <span className="font-semibold text-slate-700">AuraWell Telehealth</span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <span>Concierge Operations</span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="font-mono text-[12px] text-slate-500">Live Workspace</span>
        </div>
      </div>
    </header>
  );
}
