import { MindoraMark } from './Navbar';

export function Footer() {
  return (
    <footer className="border-t border-[#5A3418]/18 bg-[#EFE2C2] py-12 text-[#2A1C12]">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5 font-serif-editorial text-lg font-medium tracking-[-0.015em] text-[#5A3418]">
          <MindoraMark className="h-[18px] w-[18px]" />
          <span>
            Mindora<span className="font-normal text-[#5A3418]/65">.ai</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3 font-mono text-xs uppercase tracking-[0.08em] text-[#5A3418]/80">
          <a href="#top" className="hover:text-[#2A1C12] transition-colors">
            3D Hall
          </a>
          <a href="#context-dive" className="hover:text-[#2A1C12] transition-colors">
            Context Dive
          </a>
          <a href="#context-loop" className="hover:text-[#2A1C12] transition-colors">
            Context Loop
          </a>
          <a href="#features" className="hover:text-[#2A1C12] transition-colors">
            Engine
          </a>
          <a href="#workspace" className="hover:text-[#2A1C12] transition-colors">
            Workspace
          </a>
          <a href="#privacy" className="hover:text-[#2A1C12] transition-colors">
            Privacy
          </a>
          <a href="#waitlist" className="hover:text-[#2A1C12] transition-colors">
            Early Access
          </a>
        </div>
      </div>

      <div className="mx-auto mt-8 flex max-w-6xl flex-col gap-2 border-t border-[#5A3418]/15 px-6 pt-6 text-xs text-[#2A1C12]/70 sm:flex-row sm:items-center sm:justify-between">
        <span>Understand your life. Think ahead. Make better decisions.</span>
        <span className="font-mono">Private by default · Full JSON export &amp; deletion</span>
      </div>
    </footer>
  );
}
