import { useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  CORE_CAPABILITIES,
  MINDORA_COMPARISON,
} from '../../data/mindoraBlueprint';
import { useScrollDepth } from '../../lib/useScrollDepth';
import { WorkbenchTab } from '../../types/mindora';

interface FeaturesFanSectionProps {
  onSelectFeature: (tab: WorkbenchTab) => void;
}

export function FeaturesFanSection({ onSelectFeature }: FeaturesFanSectionProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const deckRef = useRef<HTMLDivElement | null>(null);
  const depth = useScrollDepth(deckRef);

  return (
    <section
      id="features"
      className="scroll-mt-20 border-t border-[#5A3418]/18 bg-[#EFE2C2] py-24 text-[#2A1C12]"
    >
      <div className="mx-auto max-w-6xl px-6 space-y-24">
        {/* Part 1: 3D Perspective Capability Cards */}
        <div>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
                Personal Context Engine
              </p>
              <h2 className="mt-3 font-archivo-display text-3xl uppercase text-[#5A3418] text-balance sm:text-5xl">
                Built to get smarter the{' '}
                <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                  longer you use it.
                </em>
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[#2A1C12]/75">
              Not another chat window you open for five minutes and forget. Six focused tools working together over your own context.
            </p>
          </div>

          <div
            ref={deckRef}
            className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            {CORE_CAPABILITIES.map((feature, idx) => {
              const isHovered = hoveredIdx === idx;
              const colTilt = (idx % 3 - 1) * -4.5;
              const scrollTilt = depth * 4;
              return (
                <a
                  key={feature.number}
                  href="#workspace"
                  onClick={() => onSelectFeature(feature.tabId)}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  style={{
                    transform: isHovered
                      ? 'perspective(1200px) rotateY(0deg) rotateX(0deg) translateY(-10px) scale(1.02)'
                      : `perspective(1200px) rotateY(${colTilt}deg) rotateX(${scrollTilt.toFixed(2)}deg)`,
                    transition: 'transform 450ms cubic-bezier(.2,.7,.2,1), border-color 300ms ease',
                  }}
                  className="atelier-card group flex flex-col justify-between rounded-2xl p-6 hover:border-[#B8893E]"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-medium text-[#B8893E] tabular-nums">
                        {feature.number}
                      </span>
                      <span className="rounded-full bg-[#F1D58A]/65 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#5A3418]">
                        {feature.kicker}
                      </span>
                    </div>

                    <h3 className="mt-4 font-serif-editorial text-xl font-medium text-[#5A3418]">
                      {feature.title}
                    </h3>

                    <p className="mt-2 text-sm leading-relaxed text-[#2A1C12]/75">
                      {feature.description}
                    </p>
                  </div>

                  <div className="mt-6 space-y-4">
                    <div className="rounded-xl border border-[#5A3418]/15 bg-[#F4E9CF]/75 px-3 py-2.5 font-mono text-[11.5px] text-[#2A1C12]/85">
                      {feature.sample}
                    </div>

                    <div className="flex items-center justify-between font-archivo-label text-xs uppercase tracking-[0.06em] text-[#5A3418]">
                      <span>Open in Workspace</span>
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </div>

        {/* Part 2: Why Mindora vs Ordinary AI Journals */}
        <div className="atelier-card rounded-2xl p-6 sm:p-10">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
              Why It Matters
            </p>
            <h3 className="mt-2 font-archivo-display text-2xl uppercase text-[#5A3418] sm:text-4xl">
              Ordinary AI answers prompts. Mindora connects{' '}
              <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                your history.
              </em>
            </h3>
          </div>

          <div className="mt-8 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#5A3418]/20 font-mono text-xs uppercase tracking-[0.1em] text-[#5A3418]/70">
                  <th className="py-3 pr-6 font-medium">Typical AI Journal</th>
                  <th className="py-3 font-medium text-[#5A3418]">Mindora</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#5A3418]/12">
                {MINDORA_COMPARISON.map((row) => (
                  <tr key={row.typical}>
                    <td className="py-4 pr-6 text-[#2A1C12]/65">{row.typical}</td>
                    <td className="py-4 font-serif-editorial text-[16px] font-medium text-[#5A3418]">
                      {row.mindora}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
