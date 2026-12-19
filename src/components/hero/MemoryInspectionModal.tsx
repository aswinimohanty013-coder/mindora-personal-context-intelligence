import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, Box, Minus, Plus, Sparkles } from 'lucide-react';
import { getMemoryFolioImageUrl, MemoryFolio } from '../../data/memoryHall';
import { WorkbenchTab } from '../../types/mindora';

interface MemoryInspectionModalProps {
  folio: MemoryFolio | null;
  folios: MemoryFolio[];
  ledgerCount: number;
  onClose: () => void;
  onLocateInHall: (folioIndex: number) => void;
  onPinToLedger: (payload: {
    folio: MemoryFolio;
    lens: string;
    horizon: string;
    frameStyle: string;
    quantity: number;
  }) => void;
  onSelectFolio: (folio: MemoryFolio) => void;
  onJumpWorkbench: (tab: WorkbenchTab) => void;
  onOpenLedgerDrawer: () => void;
}

const LENS_OPTIONS = ['Remembered Facts', 'Connected Links', 'Next Step'] as const;
const HORIZON_OPTIONS = ['7 Days', '30 Days', 'Quarter'] as const;
const FRAME_OPTIONS = [
  { id: 'Archival', ring: 'border-transparent' },
  { id: 'Brass Mat', ring: 'border-[#C99A63] border-[4px]' },
  { id: 'Espresso', ring: 'border-[#2A1C12] border-[5px]' },
] as const;

export function MemoryInspectionModal({
  folio,
  folios,
  ledgerCount,
  onClose,
  onLocateInHall,
  onPinToLedger,
  onSelectFolio,
  onJumpWorkbench,
  onOpenLedgerDrawer,
}: MemoryInspectionModalProps) {
  const [lens, setLens] = useState<string>(LENS_OPTIONS[0]);
  const [horizon, setHorizon] = useState<string>(HORIZON_OPTIONS[1]);
  const [frameStyle, setFrameStyle] = useState<string>('Brass Mat');
  const [quantity, setQuantity] = useState(1);
  const [openAccordion, setOpenAccordion] = useState<string | null>('entities');
  const [pinnedFeedback, setPinnedFeedback] = useState(false);

  useEffect(() => {
    if (!folio) return undefined;
    setLens(LENS_OPTIONS[0]);
    setHorizon(HORIZON_OPTIONS[1]);
    setFrameStyle('Brass Mat');
    setQuantity(1);
    setPinnedFeedback(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [folio, onClose]);

  const relatedFolios = useMemo(() => {
    if (!folio || folios.length === 0) return [];
    return [0, 1, 2, 3].map(
      (offset) => folios[(folio.index + offset) % folios.length]
    );
  }, [folio, folios]);

  if (!folio) return null;

  const folioImg = getMemoryFolioImageUrl(folio);

  const lensSummary =
    lens === 'Remembered Facts'
      ? folio.summary
      : lens === 'Connected Links'
        ? `Linked entities: ${folio.entities.join(' ↔ ')}. ${folio.fullStory}`
        : `Recommended ${horizon.toLowerCase()} milestone: ${folio.linkedIntention}.`;

  const handlePin = () => {
    onPinToLedger({ folio, lens, horizon, frameStyle, quantity });
    setPinnedFeedback(true);
    window.setTimeout(() => setPinnedFeedback(false), 1200);
  };

  const accordions = [
    {
      id: 'entities',
      title: 'Extracted Entities & Signals',
      body: `Connected nodes: ${folio.entities.join(' · ')}. Status: ${folio.status}. Highlight: ${folio.highlightMetric}.`,
    },
    {
      id: 'intention',
      title: 'Linked Intention & Reality Check',
      body: `Aligned objective: ${folio.linkedIntention}. Horizon configured to ${horizon}. Mindora continuously checks incoming entries for drift or blockers.`,
    },
    {
      id: 'privacy',
      title: 'Privacy & Ownership Guarantee',
      body: `${folio.privacyRule}. You can inspect, edit wording, export clean JSON, or permanently delete this folio from Memory Control anytime.`,
    },
  ];

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label={`Inspecting ${folio.title}`}
      className="fixed inset-0 z-40 overflow-y-auto bg-[#F4E9CF] text-[#2A1C12] animate-soft-emerge"
    >
      {/* Top sticky folio bar */}
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-[#5A3418]/18 bg-[#FBF4E2]/95 px-5 backdrop-blur-md lg:px-10">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[36px] items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[#5A3418] hover:text-[#2A1C12]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to 3D Hall</span>
        </button>

        <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-[#2A1C12]/65 sm:inline">
          {folio.code} · {folio.category} · {folio.date}
        </span>

        <button
          type="button"
          onClick={onOpenLedgerDrawer}
          className="btn-atelier btn-atelier-cocoa !min-h-[36px] !px-4 !text-xs"
        >
          <span>Your Ledger</span>
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#F1D58A] px-1.5 font-mono text-[11px] font-bold text-[#2A1C12] tabular-nums">
            {ledgerCount}
          </span>
        </button>
      </div>

      {/* Main 2-column Lanterns editorial grid */}
      <div className="mx-auto max-w-[1340px] px-5 pt-10 pb-16 lg:grid lg:grid-cols-12 lg:gap-14 lg:px-12 lg:pt-14">
        {/* Left Sticky Folio Column */}
        <div className="lg:col-span-5">
          <div className="mx-auto max-w-[380px] lg:sticky lg:top-24">
            <div
              className={`aspect-[3/4.08] w-full overflow-hidden rounded-[2px] bg-[#FBF4E2] transition-all duration-300 ${
                frameStyle === 'Archival'
                  ? 'border border-[#5A3418]/25 shadow-xl'
                  : frameStyle === 'Espresso'
                    ? 'shadow-[0_0_0_10px_#2A1C12,0_24px_56px_rgba(42,28,18,0.24)]'
                    : 'folio-mat-lg'
              }`}
            >
              {folioImg && (
                <img
                  src={folioImg}
                  alt={folio.title}
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            <div className="mt-7 flex items-center justify-between border-t border-[#5A3418]/18 pt-3.5 font-mono text-[11px] text-[#5A3418]">
              <span>1 / 1 ARCHIVE</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLocateInHall(folio.index);
                }}
                className="inline-flex items-center gap-1.5 hover:text-[#2A1C12]"
              >
                <Box className="h-4 w-4" />
                <span>Locate in 3D Hall</span>
              </button>
              <button
                type="button"
                onClick={handlePin}
                aria-label="Bookmark folio to ledger"
                className="inline-flex items-center gap-1 hover:text-[#2A1C12]"
              >
                <Bookmark className="h-4 w-4" />
                <span>Pin</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Detail Column */}
        <div className="mt-10 lg:col-span-7 lg:mt-0">
          <h1 className="font-display text-[38px] font-semibold uppercase leading-[1] tracking-[0.01em] text-[#5A3418] sm:text-[48px]">
            {folio.title}
          </h1>

          <p className="mt-2 font-serif-italic text-[20px] text-[#2A1C12]/80">
            {folio.category} · {folio.date} · {folio.status}
          </p>

          <p className="mt-5 max-w-[560px] text-[15.5px] leading-[1.6] text-[#2A1C12]/80">
            {folio.fullStory}
          </p>

          <div className="mt-6 flex flex-wrap items-baseline gap-4">
            <span className="font-mono text-[16px] font-medium text-[#5A3418]">
              {folio.highlightMetric}
            </span>
            <span className="font-mono text-[11px] text-[#2A1C12]/60">
              Grounded strictly in saved local context · Editable anytime
            </span>
          </div>

          {/* Live lens readout card */}
          <div className="mt-5 rounded-2xl border border-[#5A3418]/18 bg-[#FBF4E2] p-4 shadow-sm">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#B8893E]">
              Active Lens · {lens}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#2A1C12]">
              {lensSummary}
            </p>
          </div>

          {/* Option Chip Groups */}
          <div className="mt-7 space-y-5">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#5A3418]">
                Context Lens:{' '}
                <span className="text-[#2A1C12]/70">{lens}</span>
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {LENS_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setLens(opt)}
                    className={`min-h-[34px] rounded-[6px] border px-3.5 font-mono text-[11px] transition-colors ${
                      lens === opt
                        ? 'border-[#F3B562] bg-[#F3B562] font-medium text-[#2A1C12]'
                        : 'border-[#5A3418]/28 bg-[#FBF4E2]/70 text-[#2A1C12] hover:border-[#5A3418]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#5A3418]">
                Review Horizon:{' '}
                <span className="text-[#2A1C12]/70">{horizon}</span>
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {HORIZON_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setHorizon(opt)}
                    className={`min-h-[34px] rounded-[6px] border px-3.5 font-mono text-[11px] transition-colors ${
                      horizon === opt
                        ? 'border-[#F3B562] bg-[#F3B562] font-medium text-[#2A1C12]'
                        : 'border-[#5A3418]/28 bg-[#FBF4E2]/70 text-[#2A1C12] hover:border-[#5A3418]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#5A3418]">
                Presentation Frame:{' '}
                <span className="text-[#2A1C12]/70">{frameStyle}</span>
              </p>
              <div className="mt-2.5 grid max-w-[390px] grid-cols-3 gap-3">
                {FRAME_OPTIONS.map((opt) => {
                  const selected = frameStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFrameStyle(opt.id)}
                      className={`flex h-[116px] flex-col items-center justify-center gap-2 rounded-xl border p-2 transition-all ${
                        selected
                          ? 'border-[#5A3418] bg-[#FBF4E2] shadow-md'
                          : 'border-[#5A3418]/18 bg-[#FBF4E2]/55 hover:border-[#5A3418]/45'
                      }`}
                    >
                      <div
                        className={`h-[52px] w-[38px] overflow-hidden bg-[#F4E9CF] ${opt.ring}`}
                      >
                        {folioImg && (
                          <img
                            src={folioImg}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-[#2A1C12]">
                        {opt.id}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Buy / Action Row */}
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <div className="inline-flex h-[50px] w-[108px] items-center justify-between rounded-full border border-[#5A3418]/30 bg-[#FBF4E2] px-3 font-mono text-sm">
              <button
                type="button"
                aria-label="Decrease priority count"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="grid h-7 w-7 place-items-center text-[#5A3418] hover:text-[#2A1C12]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="tabular-nums">{quantity}</span>
              <button
                type="button"
                aria-label="Increase priority count"
                onClick={() => setQuantity((q) => Math.min(9, q + 1))}
                className="grid h-7 w-7 place-items-center text-[#5A3418] hover:text-[#2A1C12]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePin}
              className="btn-atelier btn-atelier-cocoa min-w-[210px] flex-1 !h-[50px] !text-[15px] uppercase tracking-[0.1em]"
            >
              {pinnedFeedback ? 'Pinned to Your Ledger ✓' : 'Pin to Context Ledger'}
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpWorkbench(folio.linkedTab);
              }}
              className="btn-atelier btn-atelier-amber !h-[50px] !px-5 !text-[13px]"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open in Workbench</span>
            </button>
          </div>

          {/* Accordions */}
          <div className="mt-9 border-t border-[#5A3418]/25">
            {accordions.map((acc) => {
              const isOpen = openAccordion === acc.id;
              return (
                <div key={acc.id} className="border-b border-[#5A3418]/25">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenAccordion(isOpen ? null : acc.id)}
                    className="flex min-h-[46px] w-full items-center justify-between py-3 text-left font-serif-editorial text-[16px] text-[#2A1C12] hover:text-[#5A3418]"
                  >
                    <span>{acc.title}</span>
                    <span
                      className="font-mono text-lg transition-transform duration-300"
                      style={{ transform: isOpen ? 'rotate(45deg)' : 'rotate(0deg)' }}
                    >
                      +
                    </span>
                  </button>
                  <div className="accordion-body" data-open={isOpen}>
                    <div>
                      <p className="pb-4 text-sm leading-relaxed text-[#2A1C12]/75">
                        {acc.body}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Collection Strip Band ("Explore Connected Folios") */}
      <div className="border-t border-[#5A3418]/18 bg-[#EFE2C2] px-5 py-12 lg:px-12 lg:py-16">
        <div className="mx-auto max-w-[1340px]">
          <h2 className="font-display text-[32px] font-semibold uppercase tracking-[0.01em] text-[#5A3418] sm:text-[38px]">
            Get the Full Context
          </h2>

          <div className="mt-8 flex gap-6 overflow-x-auto pb-4 sm:grid sm:grid-cols-2 md:grid-cols-4 lg:gap-10">
            {relatedFolios.map((item) => {
              const thumb = getMemoryFolioImageUrl(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectFolio(item);
                    const el = document.querySelector('[role="dialog"]');
                    el?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="group w-[170px] shrink-0 text-left sm:w-auto"
                >
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-[2px] bg-[#FBF4E2] folio-mat transition-transform duration-300 group-hover:-translate-y-1.5">
                    {thumb && (
                      <img
                        src={thumb}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <p className="mt-4 font-serif-editorial text-[15px] font-medium text-[#2A1C12]">
                    {item.title}
                  </p>
                  <p className="font-serif-italic text-[13.5px] text-[#5A3418]/80">
                    {item.category} · {item.date}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#2A1C12]/70">
                    {item.status}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
