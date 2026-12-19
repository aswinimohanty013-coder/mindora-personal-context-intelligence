import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookmarkPlus, Check, Compass, Layers, Sparkles } from 'lucide-react';
import { getMemoryFolioImageUrl, MemoryFolio } from '../../data/memoryHall';
import { HouseExpansionState } from '../../lib/houseGrowth';
import { OUTER_COUNT, WALK_OFFSET_DESKTOP } from '../../lib/memoryHallMotion';
import { WorkbenchTab } from '../../types/mindora';
import {
  HallSceneSwitches,
  MemoryHall3DCanvas,
  MemoryHall3DHandle,
  VisiblePinProjection,
} from './MemoryHall3DCanvas';

export type HallViewMode = 'hall' | 'tour' | 'list';

interface HeroSectionProps {
  folios: MemoryFolio[];
  houseExpansion: HouseExpansionState;
  onOpenWorkbench?: (tab: WorkbenchTab) => void;
  onOpenFolio: (folio: MemoryFolio) => void;
  onPinQuickFolio: (folio: MemoryFolio) => void;
  onOpenEndlessDive?: () => void;
  externalLocateFolio?: number | null;
  onLocateHandled?: () => void;
  externalModeRequest?: HallViewMode | null;
  onModeRequestHandled?: () => void;
  onListOpenChange?: (open: boolean) => void;
}

export function HeroSection({
  folios,
  houseExpansion,
  onOpenWorkbench,
  onOpenFolio,
  onPinQuickFolio,
  onOpenEndlessDive,
  externalLocateFolio,
  onLocateHandled,
  externalModeRequest,
  onModeRequestHandled,
  onListOpenChange,
}: HeroSectionProps) {
  const hallRef = useRef<MemoryHall3DHandle | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollProgressRef = useRef(0);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const updateScroll = () => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const stickyH = sectionRef.current?.offsetHeight || window.innerHeight || 900;
      const maxScroll = Math.max(1, track.offsetHeight - stickyH);
      const scrolled = Math.max(0, -rect.top);
      const progress = Math.min(1, scrolled / maxScroll);
      scrollProgressRef.current = progress;
      const pct = Math.round(progress * 100);
      setScrollPct((prev) => (prev === pct ? prev : pct));
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, []);

  const [reducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
      : false
  );

  const [loaderDone, setLoaderDone] = useState(reducedMotion);
  const [loaderHidden, setLoaderHidden] = useState(reducedMotion);

  const [viewMode, setViewMode] = useState<HallViewMode>('hall');
  const [switches, setSwitches] = useState<HallSceneSwitches>({
    daylight: false,
    lanterns: true,
    pins: true,
    graphLinks: true,
  });

  const [focusedFolio, setFocusedFolio] = useState<{
    frameId: string;
    folio: MemoryFolio;
  } | null>(null);

  const [minimap, setMinimap] = useState({
    cx: 110 + Math.cos(WALK_OFFSET_DESKTOP) * 15.6 * 4.65,
    cy: 110 + Math.sin(WALK_OFFSET_DESKTOP) * 15.6 * 4.65,
    coneDeg: 0,
    activeFolioIndex: 0,
  });

  const [projectedPins, setProjectedPins] = useState<VisiblePinProjection[]>([]);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [pinnedPopupId, setPinnedPopupId] = useState<string | null>(null);
  const [walkInteractionCount, setWalkInteractionCount] = useState(0);
  const [listFilter, setListFilter] = useState<string>('All');

  // Loader wipe choreography
  useEffect(() => {
    if (reducedMotion) return undefined;
    const t1 = window.setTimeout(() => setLoaderDone(true), 520);
    const t2 = window.setTimeout(() => setLoaderHidden(true), 1250);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [reducedMotion]);

  const handleSceneReady = useCallback(() => {
    if (reducedMotion) {
      setLoaderDone(true);
      setLoaderHidden(true);
    }
  }, [reducedMotion]);

  // Tour mode gentle auto-walk
  useEffect(() => {
    if (viewMode !== 'tour' || focusedFolio) return undefined;
    const timer = window.setInterval(() => {
      hallRef.current?.stepSlot(1);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [viewMode, focusedFolio]);

  // Handle external locate request (e.g., from Inspection modal or Search palette)
  useEffect(() => {
    if (typeof externalLocateFolio === 'number') {
      setViewMode('hall');
      hallRef.current?.focusFolio(externalLocateFolio);
      onLocateHandled?.();
    }
  }, [externalLocateFolio, onLocateHandled]);

  useEffect(() => {
    onListOpenChange?.(viewMode === 'list');
  }, [viewMode, onListOpenChange]);

  useEffect(() => {
    if (externalModeRequest) {
      setViewMode(externalModeRequest);
      onModeRequestHandled?.();
    }
  }, [externalModeRequest, onModeRequestHandled]);

  const handleToggleSwitch = (key: keyof HallSceneSwitches) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }));
    if (key === 'pins') setActivePinId(null);
  };

  const handleUserWalkInteract = useCallback(() => {
    setActivePinId(null);
    setWalkInteractionCount((c) => Math.min(10, c + 1));
  }, []);

  const activePin = useMemo(
    () => projectedPins.find((p) => p.frameId === activePinId) ?? null,
    [projectedPins, activePinId]
  );

  const minimapStations = useMemo(() => {
    const visible = folios.slice(0, 9);
    return visible.map((folio, idx) => {
      const slot = idx * 4;
      const angle = slot * ((Math.PI * 2) / OUTER_COUNT);
      const r = 15.6;
      return {
        folio,
        angle,
        cx: 110 + Math.cos(angle) * r * 4.65,
        cy: 110 + Math.sin(angle) * r * 4.65,
      };
    });
  }, [folios]);

  const listCategories = useMemo(() => {
    const cats = new Set<string>(['All']);
    for (const f of folios) cats.add(f.category);
    return Array.from(cats);
  }, [folios]);

  const filteredListFolios = useMemo(() => {
    if (listFilter === 'All') return folios;
    return folios.filter((f) => f.category === listFilter);
  }, [folios, listFilter]);

  const isLightOverlay = switches.daylight;
  const activeStation = folios[minimap.activeFolioIndex % folios.length] ?? folios[0];
  const showHintPill = walkInteractionCount < 3 || Boolean(focusedFolio);

  return (
    <div id="top" ref={trackRef} className="relative h-[340svh]">
      <section
        ref={sectionRef}
        className="sticky top-0 h-[100svh] min-h-[680px] w-full overflow-hidden bg-[#4B3C36]"
      >
      {/* Opening Wipe Curtain Loader (Maison Levain style, fast & non-blocking) */}
      {!loaderHidden && (
        <div
          aria-hidden="true"
          className={`wipe-loader fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#F4E9CF] px-6 ${
            loaderDone ? 'wipe-loader--done' : ''
          }`}
        >
          <div className="relative select-none">
            <span className="font-archivo-display text-[clamp(44px,9vw,126px)] uppercase text-[#5A3418]/16">
              Mindora
            </span>
            <span
              className="font-archivo-display absolute inset-0 text-[clamp(44px,9vw,126px)] uppercase text-[#5A3418]"
              style={{
                animation: 'fill-wordmark 0.55s cubic-bezier(.2,.7,.2,1) forwards',
              }}
            >
              Mindora
            </span>
          </div>
          <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-[#5A3418]/75">
            Entering the Memory Hall
          </p>
        </div>
      )}

      {/* Layer 1: Three.js 3D Curved Memory Hall */}
      <div className="absolute inset-0 z-[1]">
        <MemoryHall3DCanvas
          ref={hallRef}
          folios={folios}
          switches={switches}
          reducedMotion={reducedMotion}
          scrollProgressRef={scrollProgressRef}
          onSceneReady={handleSceneReady}
          onFocusChange={(f) => {
            setFocusedFolio(f);
            setActivePinId(null);
          }}
          onOpenFolio={onOpenFolio}
          onMinimapUpdate={setMinimap}
          onPinsProject={setProjectedPins}
          onUserWalkInteract={handleUserWalkInteract}
        />
      </div>

      {/* Layer 2: Soft warm readability gradient (never harsh pure black!) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] transition-opacity duration-500"
        style={{
          background: isLightOverlay
            ? 'radial-gradient(64% 80% at 15% 80%, rgba(244,233,207,0.88) 0%, rgba(244,233,207,0.38) 55%, rgba(244,233,207,0.12) 100%), linear-gradient(180deg, rgba(244,233,207,0.52) 0%, transparent 24%, rgba(244,233,207,0.72) 100%)'
            : 'radial-gradient(60% 82% at 10% 80%, rgba(42,28,18,0.62) 0%, rgba(42,28,18,0.28) 52%, transparent 100%), linear-gradient(180deg, rgba(42,28,18,0.38) 0%, transparent 24%, rgba(42,28,18,0.52) 100%)',
        }}
      />

      {/* Layer 3: Maison Levain 3D-Projected Hotspot Dots & Pop Card */}
      {viewMode !== 'list' && switches.pins && !focusedFolio && (
        <div className="pointer-events-none absolute inset-0 z-[4]">
          {projectedPins.map((pin) => {
            const isOpen = activePinId === pin.frameId;
            return (
              <button
                key={pin.frameId}
                type="button"
                aria-label={`Preview ${pin.folio.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePinId((prev) => (prev === pin.frameId ? null : pin.frameId));
                }}
                style={{
                  left: `${pin.x}px`,
                  top: `${pin.y}px`,
                  transform: `translate(-50%, -50%) scale(${isOpen ? 1.22 : 1})`,
                }}
                className="pointer-events-auto absolute grid h-11 w-11 place-items-center transition-transform duration-200 hover:scale-120"
              >
                <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#FBF4E2] shadow-[0_3px_14px_rgba(42,28,18,0.45)] ring-1 ring-[#5A3418]/20">
                  <span className="h-[9px] w-[9px] rounded-full bg-[#5A3418]" />
                </span>
              </button>
            );
          })}

          {activePin && (
            <div
              className="pointer-events-auto absolute z-20 w-[274px] rounded-2xl border border-[#5A3418]/20 bg-[#FBF4E2]/96 p-4 text-[#2A1C12] shadow-[0_14px_38px_rgba(42,28,18,0.28)] backdrop-blur-md animate-pop-card"
              style={{
                left: `${Math.min(
                  typeof window !== 'undefined' ? window.innerWidth - 294 : activePin.x,
                  Math.max(16, activePin.x > (typeof window !== 'undefined' ? window.innerWidth * 0.62 : 700) ? activePin.x - 284 : activePin.x + 18)
                )}px`,
                top: `${Math.min(
                  typeof window !== 'undefined' ? window.innerHeight - 230 : activePin.y,
                  Math.max(80, activePin.y < (typeof window !== 'undefined' ? window.innerHeight * 0.36 : 300) ? activePin.y + 16 : activePin.y - 165)
                )}px`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[#F1D58A] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#2A1C12]">
                  {activePin.folio.pinHint.badge}
                </span>
                <span className="font-mono text-[10px] text-[#5A3418]/75">
                  {activePin.folio.date}
                </span>
              </div>

              <h3 className="mt-2 font-archivo-display text-[26px] uppercase text-[#5A3418]">
                {activePin.folio.pinHint.title}
              </h3>

              <p className="mt-1.5 text-[13.5px] leading-[1.38] text-[#2A1C12]/80">
                {activePin.folio.pinHint.text}
              </p>

              <div className="mt-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPinQuickFolio(activePin.folio);
                    setPinnedPopupId(activePin.frameId);
                    window.setTimeout(() => setPinnedPopupId(null), 900);
                  }}
                  className="btn-atelier btn-atelier-cocoa !min-h-[34px] !px-3.5 !text-[11.5px]"
                >
                  {pinnedPopupId === activePin.frameId ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Pinned</span>
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>Pin to Ledger</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePinId(null);
                    onOpenFolio(activePin.folio);
                  }}
                  className="font-mono text-[11px] font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                >
                  Open Folio →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Layer 4: HUD Overlay (Arrows, Switches, Minimap, Caption Block, Mode Toggle) */}
      <div className="pointer-events-none relative z-[5] mx-auto flex h-full w-full max-w-[1440px] flex-col justify-between px-4 pt-[76px] pb-5 sm:px-7 sm:pt-[84px] sm:pb-7">
        {/* TOP HUD ROW: Left Switches & Arrows | Right Spatial Ring Minimap */}
        <div className="flex items-start justify-between gap-3">
          {/* Left: Lanterns Circular Arrows + Maison Levain Live Scene Switches */}
          <div className="pointer-events-auto flex flex-col gap-3">
            {/* Circular Arrow Navigation */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                aria-label="Walk backward along memory hall"
                onClick={() => hallRef.current?.stepSlot(-1)}
                className={`hall-arrow-btn h-11 w-11 border sm:h-12 sm:w-12 ${
                  isLightOverlay
                    ? 'border-[#5A3418] bg-[#FBF4E2]/90 text-[#5A3418] hover:bg-[#5A3418] hover:text-[#FBF4E2]'
                    : 'border-[#FBF4E2]/80 bg-[#2A1C12]/35 text-[#FBF4E2] hover:bg-[#FBF4E2] hover:text-[#2A1C12]'
                }`}
              >
                <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>

              <button
                type="button"
                aria-label="Walk forward along memory hall"
                onClick={() => hallRef.current?.stepSlot(1)}
                className={`hall-arrow-btn h-11 w-11 border sm:h-12 sm:w-12 ${
                  isLightOverlay
                    ? 'border-[#5A3418] bg-[#FBF4E2]/90 text-[#5A3418] hover:bg-[#5A3418] hover:text-[#FBF4E2]'
                    : 'border-[#FBF4E2]/80 bg-[#2A1C12]/35 text-[#FBF4E2] hover:bg-[#FBF4E2] hover:text-[#2A1C12]'
                }`}
              >
                <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>

              {focusedFolio && (
                <button
                  type="button"
                  onClick={() => hallRef.current?.stepBack()}
                  className="btn-atelier btn-atelier-cream !min-h-[38px] !px-4 !text-xs"
                >
                  ← Step Back (Esc)
                </button>
              )}
            </div>

            {/* Maison Levain Live Scene Switches Card (Desktop) */}
            <div className="atelier-card hidden w-[232px] rounded-2xl px-4 py-2 text-[#2A1C12] sm:block">
              <div className="flex items-center justify-between border-b border-[#5A3418]/15 pb-1.5">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5A3418]/80">
                  Hall Atmosphere
                </span>
                <span className="h-2 w-2 rounded-full bg-[#F3B562]" />
              </div>

              {(
                [
                  { key: 'daylight', label: 'Daylight Atrium' },
                  { key: 'lanterns', label: 'Lantern Halos' },
                  { key: 'pins', label: 'Context Pins' },
                  { key: 'graphLinks', label: 'Graph Links' },
                ] as const
              ).map((sw, idx) => {
                const checked = switches[sw.key];
                return (
                  <button
                    key={sw.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => handleToggleSwitch(sw.key)}
                    className={`flex h-[32px] w-full items-center justify-between text-left text-[13px] font-semibold text-[#2A1C12] transition-colors hover:text-[#5A3418] ${
                      idx > 0 ? 'border-t border-[#5A3418]/14' : ''
                    }`}
                  >
                    <span>{sw.label}</span>
                    <span
                      aria-hidden="true"
                      className={`relative h-[22px] w-[39px] rounded-full transition-colors duration-300 ${
                        checked ? 'bg-[#5A3418]' : 'bg-[#5A3418]/22'
                      }`}
                    >
                      <span
                        className="absolute top-[2.5px] left-[2.5px] h-[17px] w-[17px] rounded-full bg-[#FBF4E2] shadow-sm transition-transform duration-300"
                        style={{
                          transitionTimingFunction: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
                          transform: checked ? 'translateX(17px)' : 'translateX(0)',
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Maison Levain Spatial Ring Minimap */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div
              className="atelier-card w-[132px] rounded-2xl p-2.5 text-[#2A1C12] sm:w-[216px] sm:p-3"
              aria-label="Ring hall spatial minimap"
            >
              <div className="flex items-center justify-between px-1 pb-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5A3418]/80">
                  Ring Walk · {scrollPct}%
                </span>
                <span className="hidden font-mono text-[10px] text-[#5A3418] sm:inline">
                  {activeStation.code}
                </span>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-[#5A3418]/18 bg-[#F4E9CF]">
                <svg viewBox="0 0 220 220" className="h-[100px] w-full sm:h-[146px]">
                  {/* Outer & Inner architectural ring walls */}
                  <circle
                    cx={110}
                    cy={110}
                    r={83.7}
                    fill="none"
                    stroke="rgba(90,52,24,0.28)"
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={110}
                    cy={110}
                    r={56.7}
                    fill="rgba(251,244,226,0.45)"
                    stroke="rgba(90,52,24,0.22)"
                    strokeWidth={1.25}
                  />
                  {/* Center corridor track */}
                  <circle
                    cx={110}
                    cy={110}
                    r={72.5}
                    fill="none"
                    stroke="rgba(184,137,62,0.32)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />

                  {/* Clickable Folio Stations */}
                  {minimapStations.map((st) => {
                    const isActive = st.folio.index === minimap.activeFolioIndex;
                    return (
                      <g
                        key={st.folio.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Walk to ${st.folio.title}`}
                        className="cursor-pointer"
                        onClick={() => hallRef.current?.jumpToAngle(st.angle + WALK_OFFSET_DESKTOP)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            hallRef.current?.jumpToAngle(st.angle + WALK_OFFSET_DESKTOP);
                          }
                        }}
                      >
                        <title>{st.folio.title}</title>
                        <circle
                          cx={st.cx}
                          cy={st.cy}
                          r={isActive ? 5.5 : 4}
                          fill={isActive ? '#F3B562' : '#FBF4E2'}
                          stroke="#5A3418"
                          strokeWidth={1.4}
                        />
                      </g>
                    );
                  })}

                  {/* Live Camera View Cone + Cocoa Position Dot */}
                  <g
                    transform={`translate(${minimap.cx.toFixed(1)}, ${minimap.cy.toFixed(
                      1
                    )}) rotate(${minimap.coneDeg.toFixed(1)})`}
                  >
                    <path
                      d="M0 0 L-18 -34 A38 38 0 0 1 18 -34 Z"
                      fill="rgba(251, 244, 226, 0.78)"
                      stroke="rgba(90, 52, 24, 0.16)"
                      strokeWidth={0.8}
                    />
                  </g>
                  <circle
                    cx={minimap.cx}
                    cy={minimap.cy}
                    r={6.5}
                    fill="#5A3418"
                    stroke="#FBF4E2"
                    strokeWidth={2.5}
                  />
                </svg>
              </div>

              <p className="mt-1.5 hidden truncate px-1 font-serif-italic text-[12.5px] text-[#5A3418] sm:block">
                Passing: {activeStation.title}
              </p>
            </div>
          </div>
        </div>

        {/* Mobile horizontal switch pills */}
        <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto py-1 sm:hidden">
          {(
            [
              { key: 'daylight', label: 'Daylight' },
              { key: 'lanterns', label: 'Lanterns' },
              { key: 'pins', label: 'Pins' },
              { key: 'graphLinks', label: 'Links' },
            ] as const
          ).map((sw) => {
            const active = switches[sw.key];
            return (
              <button
                key={sw.key}
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => handleToggleSwitch(sw.key)}
                className={`shrink-0 rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors ${
                  active
                    ? 'border-[#5A3418] bg-[#5A3418] text-[#FBF4E2]'
                    : 'border-[#5A3418]/25 bg-[#FBF4E2]/90 text-[#2A1C12]'
                }`}
              >
                {sw.label}: {active ? 'On' : 'Off'}
              </button>
            );
          })}
        </div>

        {/* BOTTOM HUD ROW: Left Monumental Caption Block | Right Mode Toggle & Hint */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          {/* Monumental Masked Caption Block (Lanterns typography + Mindora copy) */}
          <div className="pointer-events-auto max-w-[780px]">
            <div className="mask-line">
              <p
                className={`animate-rise-line inline-flex items-center gap-2 font-mono text-[11.5px] uppercase tracking-[0.14em] ${
                  isLightOverlay ? 'text-[#5A3418]' : 'text-[#F1D58A]'
                }`}
                style={{ '--delay': '180ms' } as React.CSSProperties}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Personal Context Intelligence · {houseExpansion.stageName} ({houseExpansion.totalRecords} Entries)</span>
              </p>
            </div>

            <div className="mask-line mt-1.5">
              <h1
                className={`animate-rise-line font-display text-[clamp(44px,7.4vw,104px)] font-semibold uppercase leading-[0.88] tracking-[0.005em] ${
                  isLightOverlay
                    ? 'text-[#2A1C12]'
                    : 'text-[#FBF4E2] drop-shadow-[0_4px_24px_rgba(42,28,18,0.45)]'
                }`}
                style={{ '--delay': '250ms' } as React.CSSProperties}
              >
                <span className="inline-block origin-bottom-left scale-x-[0.92]">
                  Understand your life.
                </span>
              </h1>
            </div>

            <div className="mask-line mt-2">
              <p
                className={`animate-rise-line font-serif-editorial text-[clamp(20px,2.4vw,32px)] leading-[1.15] ${
                  isLightOverlay ? 'text-[#5A3418]' : 'text-[#FBF4E2]/92'
                }`}
                style={{ '--delay': '320ms' } as React.CSSProperties}
              >
                Think ahead. Make{' '}
                <em className="font-serif-italic text-[#F3B562]">better decisions.</em>
              </p>
            </div>

            <div className="mask-line mt-2.5">
              <p
                className={`animate-rise-line max-w-[520px] text-[14.5px] leading-[1.5] sm:text-[15.5px] ${
                  isLightOverlay ? 'text-[#2A1C12]/80' : 'text-[#FBF4E2]/80'
                }`}
                style={{ '--delay': '380ms' } as React.CSSProperties}
              >
                Mindora links your intentions, memories, and outcomes inside one living hall—grounded strictly in your saved records.
              </p>
            </div>

            <div
              className="animate-soft-emerge mt-5 flex flex-wrap items-center gap-3"
              style={{ '--delay': '440ms' } as React.CSSProperties}
            >
              <a
                href="#workspace"
                onClick={() => onOpenWorkbench?.('capture')}
                className="btn-atelier btn-atelier-amber !min-h-[44px] !px-5"
              >
                <span>Open Live Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </a>

              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 border-b pb-0.5 font-mono text-[11.5px] uppercase tracking-[0.12em] transition-colors ${
                  isLightOverlay
                    ? 'border-[#5A3418] text-[#5A3418] hover:text-[#2A1C12]'
                    : 'border-[#FBF4E2] text-[#FBF4E2] hover:text-[#F3B562]'
                }`}
              >
                <span>Enter the Collection ({folios.length} Folios) →</span>
              </button>
            </div>
          </div>

          {/* Bottom-Right: Hint Pill + Mode Toggle (3D HALL | TOUR | LIST VIEW) */}
          <div className="pointer-events-auto flex flex-col items-start gap-2.5 lg:items-end">
            {showHintPill && (
              <div className="hidden items-center gap-2 rounded-full bg-[#2A1C12]/78 px-3.5 py-1.5 text-[12px] text-[#FBF4E2] shadow-md backdrop-blur-sm sm:inline-flex">
                {focusedFolio ? (
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em]">
                    Click {focusedFolio.folio.title} to open · Esc to step back
                  </span>
                ) : (
                  <>
                    <kbd className="rounded bg-[#FBF4E2] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#2A1C12]">
                      SCROLL / DRAG
                    </kbd>
                    <span>to rotate hall · Click a folio to look closer</span>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Lanterns / Maison Levain Mode Pill */}
              <div
                role="tablist"
                aria-label="Gallery view mode"
                className="atelier-pill-bar inline-flex items-center gap-1 rounded-full p-1"
              >
                {(
                  [
                    { id: 'hall', label: '3D Hall', icon: Compass },
                    { id: 'tour', label: 'Guided Tour', icon: Sparkles },
                    { id: 'list', label: 'List View', icon: Layers },
                  ] as const
                ).map((mode) => {
                  const active = viewMode === mode.id;
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setViewMode(mode.id);
                        if (mode.id === 'tour' && focusedFolio) {
                          hallRef.current?.stepBack();
                        }
                      }}
                      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${
                        active
                          ? 'bg-[#5A3418] text-[#FBF4E2]'
                          : 'text-[#5A3418] hover:bg-[#5A3418]/10'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onOpenEndlessDive?.()}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#F3B562]/90 px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#2A1C12] transition-colors hover:bg-[#F3B562]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Context Dive</span>
                </button>
              </div>

              <a
                href="#context-dive"
                className={`hidden min-h-[38px] items-center rounded-full border px-3.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors sm:inline-flex ${
                  isLightOverlay
                    ? 'border-[#5A3418]/30 bg-[#FBF4E2]/80 text-[#5A3418] hover:bg-[#FBF4E2]'
                    : 'border-[#FBF4E2]/35 bg-[#2A1C12]/45 text-[#FBF4E2] hover:bg-[#2A1C12]/70'
                }`}
              >
                Skip Ring ↓
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Layer 5: Lanterns List View Overlay (All 9 Memory Folios as Cream Museum Grid) */}
      {viewMode === 'list' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Context Hall All Mindora Folios"
          className="fixed inset-0 z-25 overflow-y-auto bg-[#F4E9CF] px-5 pt-24 pb-20 text-[#2A1C12] sm:px-10 lg:px-14 animate-soft-emerge"
        >
          <div className="mx-auto max-w-[1340px]">
            <div className="flex flex-col justify-between gap-5 border-b border-[#5A3418]/20 pb-6 md:flex-row md:items-end">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5A3418]/75">
                  Complete Context Exhibition
                </p>
                <h2 className="mt-1 font-display text-[36px] font-semibold uppercase leading-[1] text-[#5A3418] sm:text-[46px]">
                  Context Hall — All Folios
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {listCategories.map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setListFilter(cat)}
                      className={`min-h-[30px] rounded-full border px-3 font-mono text-[11px] transition-colors ${
                        listFilter === cat
                          ? 'border-[#5A3418] bg-[#5A3418] text-[#FBF4E2]'
                          : 'border-[#5A3418]/25 bg-[#FBF4E2] text-[#2A1C12] hover:border-[#5A3418]'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setViewMode('hall')}
                  className="btn-atelier btn-atelier-amber !min-h-[34px] !px-4 !text-[11.5px]"
                >
                  Return to 3D Hall →
                </button>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 lg:gap-10">
              {filteredListFolios.map((folio) => {
                const thumb = getMemoryFolioImageUrl(folio);
                return (
                  <button
                    key={folio.id}
                    type="button"
                    onClick={() => onOpenFolio(folio)}
                    className="group text-left"
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden rounded-[2px] bg-[#FBF4E2] folio-mat transition-transform duration-300 group-hover:-translate-y-1.5">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={folio.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <p className="mt-4 font-serif-editorial text-[15.5px] font-medium text-[#2A1C12] group-hover:text-[#5A3418]">
                      {folio.title}
                    </p>
                    <p className="font-serif-italic text-[13.5px] text-[#5A3418]/80">
                      {folio.category} · {folio.date}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#2A1C12]/70">
                      {folio.status}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      </section>
    </div>
  );
}
