import { useEffect } from 'react';
import { ArrowRight, Download, Minus, Plus, Trash2, X } from 'lucide-react';
import { getMemoryFolioImageUrl, MemoryFolio } from '../../data/memoryHall';
import { WorkbenchTab } from '../../types/mindora';

export interface LedgerPinItem {
  folio: MemoryFolio;
  lens: string;
  horizon: string;
  frameStyle: string;
  quantity: number;
}

interface ContextLedgerDrawerProps {
  open: boolean;
  items: LedgerPinItem[];
  onClose: () => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onExportJson: () => void;
  onOpenCollection: () => void;
  onJumpWorkbench: (tab: WorkbenchTab) => void;
}

export function ContextLedgerDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onExportJson,
  onOpenCollection,
  onJumpWorkbench,
}: ContextLedgerDrawerProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const totalCount = items.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 transition-opacity duration-300 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      {/* Warm espresso scrim */}
      <div
        className="absolute inset-0 bg-[#2A1C12]/40 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Slide-in Drawer (387px desktop, 88vw mobile) */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your Context Ledger"
        className="fixed top-0 right-0 flex h-full w-[min(88vw,387px)] flex-col border-l border-[#5A3418]/20 bg-[#FBF4E2] p-6 text-[#2A1C12] shadow-[-20px_0_54px_rgba(42,28,18,0.22)] transition-transform duration-[450ms]"
        style={{
          transitionTimingFunction: 'cubic-bezier(0.1, 0.85, 0.2, 1)',
          transform: open ? 'translateX(0)' : 'translateX(101%)',
        }}
      >
        <div className="flex items-center justify-between border-b border-[#5A3418]/18 pb-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5A3418]/75">
              Curated Context
            </p>
            <h2 className="font-display text-[26px] font-semibold uppercase tracking-[0.02em] text-[#5A3418]">
              Your Ledger
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger drawer"
            className="grid h-9 w-9 place-items-center rounded-full border border-[#5A3418]/20 text-[#5A3418] transition-colors hover:bg-[#5A3418] hover:text-[#FBF4E2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-5">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 pt-20 text-center">
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-[#5A3418]/70">
                Your ledger is empty
              </p>
              <p className="mt-3 max-w-[260px] text-sm leading-relaxed text-[#2A1C12]/75">
                Walk the 3D Memory Hall or tap a hotspot pin to collect folios for your weekly context synthesis.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCollection();
                }}
                className="btn-atelier btn-atelier-cocoa mt-6"
              >
                Browse All 9 Folios
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#5A3418]/15">
              {items.map((item, idx) => {
                const thumb = getMemoryFolioImageUrl(item.folio);
                return (
                  <li
                    key={`${item.folio.id}-${item.lens}-${item.horizon}`}
                    className="flex gap-4 py-4 animate-soft-emerge"
                    style={{ '--delay': `${idx * 70}ms` } as React.CSSProperties}
                  >
                    <div className="h-[88px] w-[66px] shrink-0 overflow-hidden rounded border-2 border-[#B8893E] bg-[#F4E9CF] shadow-sm">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={item.folio.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate font-serif-editorial text-[15px] font-medium text-[#2A1C12]">
                            {item.folio.title}
                          </p>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(idx)}
                            aria-label={`Remove ${item.folio.title}`}
                            className="shrink-0 p-1 text-[#5A3418]/60 hover:text-[#B85D3B]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="font-serif-italic text-[13px] text-[#5A3418]/80">
                          {item.folio.category} · {item.folio.date}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[#2A1C12]/65">
                          {item.lens} · {item.horizon}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-full border border-[#5A3418]/25 bg-[#F4E9CF]">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(idx, -1)}
                            aria-label="Decrease priority weight"
                            className="grid h-6 w-6 place-items-center text-[#5A3418] hover:text-[#2A1C12]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2 font-mono text-[11px] tabular-nums">
                            {item.quantity}×
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(idx, 1)}
                            aria-label="Increase priority weight"
                            className="grid h-6 w-6 place-items-center text-[#5A3418] hover:text-[#2A1C12]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onJumpWorkbench(item.folio.linkedTab);
                          }}
                          className="font-mono text-[11px] font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                        >
                          Inspect →
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-[#5A3418]/20 pt-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-mono text-xs uppercase tracking-[0.1em] text-[#5A3418]/80">
              Pinned Signals
            </span>
            <span className="font-archivo-label text-lg text-[#5A3418] tabular-nums">
              {totalCount} folio{totalCount === 1 ? '' : 's'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onJumpWorkbench('ai');
            }}
            className="btn-atelier btn-atelier-cocoa w-full !h-[48px] !text-[14px] uppercase tracking-[0.08em]"
          >
            <span>Query Context in AI</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={onExportJson}
              className="btn-atelier btn-atelier-cream w-full !h-[40px] !text-[12px]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Curated JSON</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
