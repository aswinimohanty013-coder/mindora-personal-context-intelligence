import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Home,
  Lock,
  Maximize2,
  Pause,
  Play,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { AERIS_CHAPTERS, getAerisImageUrl } from '../../data/aerisDive';
import {
  AERIS_START_T,
  decomposeAerisT,
  getAerisChapterForT,
  getAerisInterpolatedHeight,
  getAerisNextCardIndex,
} from '../../lib/aerisDiveMath';
import { HouseExpansionState } from '../../lib/houseGrowth';
import { MemoryCategory, WorkbenchTab } from '../../types/mindora';
import { AerisDiveCanvas, AerisDiveHandle } from './AerisDiveCanvas';

interface AerisDiveExperienceProps {
  mode: 'embedded' | 'fullscreen';
  houseExpansion: HouseExpansionState;
  isAuthenticated?: boolean;
  authSessionKey?: string;
  onRequireAuth?: () => void;
  onQuickAddMemory: (content: string, category: MemoryCategory) => void;
  onRequestFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onJumpWorkbench?: (tab: WorkbenchTab) => void;
}

const RULER_TICKS = Array.from({ length: 25 }, (_, i) => i * 10);

export function AerisDiveExperience({
  mode,
  houseExpansion,
  isAuthenticated = false,
  authSessionKey = 'guest',
  onRequireAuth,
  onQuickAddMemory,
  onRequestFullscreen,
  onExitFullscreen,
  onJumpWorkbench,
}: AerisDiveExperienceProps) {
  const diveRef = useRef<AerisDiveHandle | null>(null);

  const [reducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
      : false
  );

  const [loadProgress, setLoadProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [hudShown, setHudShown] = useState(mode === 'embedded');
  const [interacted, setInteracted] = useState(false);
  const [wheelLocked, setWheelLocked] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(() => decomposeAerisT(AERIS_START_T).k0);
  const [nextIndex, setNextIndex] = useState(() => getAerisNextCardIndex(AERIS_START_T));
  const [displayHeight, setDisplayHeight] = useState(() =>
    Math.round(getAerisInterpolatedHeight(AERIS_START_T))
  );
  const [rulerPct, setRulerPct] = useState(() =>
    Math.min(1, Math.max(0, getAerisInterpolatedHeight(AERIS_START_T) / 240))
  );
  const [isPaused, setIsPaused] = useState(false);

  // Quick-add memory directly inside the house to watch it grow live
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickCategory, setQuickCategory] = useState<MemoryCategory>('thought');
  const [quickNotice, setQuickNotice] = useState('');

  // Chapter transition choreography
  const [shownChapter, setShownChapter] = useState(() =>
    getAerisChapterForT(AERIS_START_T)
  );
  const [chapterPhase, setChapterPhase] = useState<'idle' | 'exiting' | 'entering'>('idle');
  const targetChapterIdxRef = useRef(shownChapter.index);
  const chapterTimerRef = useRef<number | null>(null);

  const lastUiStateRef = useRef({
    curIdx: currentIndex,
    nextIdx: nextIndex,
    heightRounded: displayHeight,
    rulerPctVal: rulerPct,
    paused: false,
  });

  useEffect(() => {
    if (mode !== 'fullscreen') return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickOpen) setQuickOpen(false);
        else onExitFullscreen?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, quickOpen, onExitFullscreen]);

  useEffect(() => {
    return () => {
      if (chapterTimerRef.current) window.clearTimeout(chapterTimerRef.current);
    };
  }, []);

  const handleReady = useCallback(() => {
    setLoaded(true);
    setHudShown(true);
  }, []);

  const handleFrameState = useCallback((t: number, _speed: number, paused: boolean) => {
    const curIdx = decomposeAerisT(t).k0;
    const nextIdx = getAerisNextCardIndex(t);
    const hFloat = getAerisInterpolatedHeight(t);
    const hRound = Math.round(hFloat);
    const rPct = Math.min(1, Math.max(0, hFloat / 240));

    const prev = lastUiStateRef.current;
    if (prev.curIdx !== curIdx) {
      prev.curIdx = curIdx;
      setCurrentIndex(curIdx);
    }
    if (prev.nextIdx !== nextIdx) {
      prev.nextIdx = nextIdx;
      setNextIndex(nextIdx);
    }
    if (prev.heightRounded !== hRound) {
      prev.heightRounded = hRound;
      setDisplayHeight(hRound);
    }
    if (Math.abs(prev.rulerPctVal - rPct) > 0.002) {
      prev.rulerPctVal = rPct;
      setRulerPct(rPct);
    }
    if (prev.paused !== paused) {
      prev.paused = paused;
      setIsPaused(paused);
    }

    const chap = getAerisChapterForT(t);
    if (chap.index !== targetChapterIdxRef.current) {
      targetChapterIdxRef.current = chap.index;
      if (chapterTimerRef.current) window.clearTimeout(chapterTimerRef.current);
      setChapterPhase('exiting');
      chapterTimerRef.current = window.setTimeout(() => {
        setShownChapter(AERIS_CHAPTERS[chap.index]);
        setChapterPhase('entering');
        chapterTimerRef.current = window.setTimeout(() => {
          setChapterPhase('idle');
        }, 820);
      }, 820);
    }
  }, []);

  const currentRoom = houseExpansion.roomByPictureIndex.get(currentIndex);
  const nextRoom = houseExpansion.roomByPictureIndex.get(nextIndex);
  const nextThumbUrl = getAerisImageUrl(nextIndex, 512);
  const captureWheel = mode === 'fullscreen' || wheelLocked;

  // Empty thought fill-up box cleanly whenever user signs in / changes session
  useEffect(() => {
    setQuickText('');
    setQuickOpen(false);
    setQuickNotice('');
  }, [authSessionKey]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      setQuickNotice('Sign in first — guests cannot save thoughts before signing in.');
      onRequireAuth?.();
      return;
    }
    const trimmed = quickText.trim();
    if (trimmed.length < 4) return;
    onQuickAddMemory(trimmed, quickCategory);
    setQuickText('');
    setQuickOpen(false);
    setQuickNotice('Added — a new room in your house just lit up.');
    window.setTimeout(() => setQuickNotice(''), 2600);
  };

  return (
    <section
      id={mode === 'embedded' ? 'context-dive' : undefined}
      role={mode === 'fullscreen' ? 'dialog' : undefined}
      aria-modal={mode === 'fullscreen' ? true : undefined}
      aria-label="Mindora Context Dive living house"
      className={`${
        mode === 'fullscreen'
          ? 'fixed inset-0 z-50 h-screen w-screen'
          : 'relative h-[100svh] min-h-[700px] w-full border-t border-[#5A3418]/18'
      } overflow-hidden bg-[#4B3C36] text-[#FBF4E2]`}
    >
      {/* WebGL 2 Endless Dive Canvas */}
      <div className="absolute inset-0 z-[1]">
        <AerisDiveCanvas
          ref={diveRef}
          captureWheel={captureWheel}
          reducedMotion={reducedMotion}
          onLoadProgress={setLoadProgress}
          onReady={handleReady}
          onFrameState={handleFrameState}
          onFirstInteract={() => setInteracted(true)}
        />
      </div>

      {/* Warm Mindora readability gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          background:
            'linear-gradient(to bottom, rgba(42,28,18,0.42) 0%, transparent 28%), linear-gradient(to top, rgba(42,28,18,0.68) 0%, transparent 48%)',
        }}
      />

      {/* Fullscreen-only warm loading veil while initial 512px textures stream */}
      {mode === 'fullscreen' && !loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#F4E9CF] text-[#5A3418]"
        >
          <p className="font-archivo-display text-4xl uppercase tracking-[0.06em]">
            Entering Your Mindora House
          </p>
          <div className="mt-5 h-[2px] w-[180px] overflow-hidden rounded-full bg-[#5A3418]/18">
            <div
              className="h-full bg-[#5A3418] transition-all duration-200"
              style={{ width: `${Math.round(Math.min(1, loadProgress) * 100)}%` }}
            />
          </div>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#5A3418]/75">
            Lighting {houseExpansion.litRooms} of 33 Rooms · {Math.round(Math.min(1, loadProgress) * 100)}%
          </p>
        </div>
      )}

      {/* Top Row: House Growth Meter + User Room Plaque + Fullscreen Controls */}
      <div
        className={`pointer-events-none absolute top-0 right-0 left-0 z-[8] flex flex-wrap items-start justify-between gap-3 px-4 sm:px-7 ${
          mode === 'fullscreen' ? 'pt-6' : 'pt-[80px]'
        }`}
      >
        {/* Left: Dynamic House Scale Meter & Quick Add */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="inline-flex flex-wrap items-center gap-2.5 rounded-full border border-[#5A3418]/22 bg-[#FBF4E2]/95 px-3.5 py-1.5 text-[#5A3418] shadow-md backdrop-blur-md">
            <Home className="h-3.5 w-3.5 text-[#B8893E]" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.1em]">
              {houseExpansion.stageName}
            </span>
            <span className="text-[#5A3418]/35">·</span>
            <span className="font-mono text-[11px] text-[#2A1C12] tabular-nums">
              {houseExpansion.litRooms}/33 Rooms Lit
            </span>
            <span className="rounded-full bg-[#F1D58A] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#2A1C12] tabular-nums">
              Wing {houseExpansion.wingLevel}
            </span>
            {houseExpansion.userAddedCount > 0 && (
              <span className="rounded-full bg-[#5A3418] px-2 py-0.5 font-mono text-[10px] text-[#FBF4E2] tabular-nums">
                +{houseExpansion.userAddedCount} yours
              </span>
            )}
          </div>

          {/* House expansion progress hairline */}
          <div className="flex items-center gap-2 px-1">
            <div className="h-1.5 w-44 overflow-hidden rounded-full bg-[#FBF4E2]/30 backdrop-blur-xs">
              <div
                className="h-full rounded-full bg-[#F3B562] transition-all duration-500"
                style={{ width: `${Math.max(8, Math.round(houseExpansion.growthFraction * 100))}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => setQuickOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full bg-[#F3B562] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#2A1C12] shadow-sm transition-transform hover:scale-105"
            >
              <Plus className="h-3 w-3" />
              <span>Grow House</span>
            </button>
          </div>

          {quickNotice && (
            <div className="rounded-xl border border-[#B8893E] bg-[#FBF4E2] px-3 py-1.5 font-mono text-[11px] text-[#5A3418] shadow-md">
              {quickNotice}
            </div>
          )}

          {quickOpen && (
            <form
              onSubmit={handleQuickSubmit}
              className="w-[min(90vw,340px)] rounded-2xl border border-[#5A3418]/25 bg-[#FBF4E2]/98 p-3.5 text-[#2A1C12] shadow-2xl backdrop-blur-md animate-pop-card"
            >
              <div className="flex items-center justify-between pb-2">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#5A3418]">
                  Add Info to Light Another Room
                </span>
                <button
                  type="button"
                  onClick={() => setQuickOpen(false)}
                  aria-label="Close quick add"
                  className="text-[#5A3418]/70 hover:text-[#2A1C12]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {(['thought', 'goal', 'decision', 'experience'] as MemoryCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setQuickCategory(cat)}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] capitalize ${
                      quickCategory === cat
                        ? 'bg-[#5A3418] text-[#FBF4E2]'
                        : 'bg-[#F4E9CF] text-[#5A3418]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              {!isAuthenticated && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#B85D3B]/35 bg-[#B85D3B]/10 px-2.5 py-1.5 text-[11px] text-[#5A3418]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3 w-3 shrink-0" />
                    <span>Sign in to save thoughts</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRequireAuth?.()}
                    className="font-mono font-semibold underline underline-offset-2 cursor-pointer"
                  >
                    Sign in
                  </button>
                </div>
              )}
              <textarea
                rows={2}
                autoFocus
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder={
                  isAuthenticated
                    ? 'Write a thought, goal, or decision...'
                    : 'Sign in first to fill & save a thought...'
                }
                className="w-full rounded-xl border border-[#5A3418]/20 bg-[#F4E9CF]/65 p-2.5 text-xs text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
              />
              <button
                type="submit"
                className="btn-atelier btn-atelier-cocoa mt-2 !min-h-[32px] !w-full !text-[11px]"
              >
                {isAuthenticated ? (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Save &amp; Expand House</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Sign in to Save Thought</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Right: Current Room User Content Card + Fullscreen Toggle */}
        <div className="pointer-events-auto flex flex-col items-end gap-2.5">
          {mode === 'fullscreen' ? (
            <button
              type="button"
              onClick={onExitFullscreen}
              className="btn-atelier btn-atelier-cream !min-h-[36px] !px-4 !text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to 3D Hall</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequestFullscreen}
              className="btn-atelier btn-atelier-cream !min-h-[36px] !px-4 !text-xs"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Enter House Fullscreen</span>
            </button>
          )}

          {/* Live User Data Card for the Room You Are Entering Right Now */}
          {currentRoom && (
            <div className="hidden w-[308px] rounded-2xl border border-[#5A3418]/22 bg-[#FBF4E2]/95 p-4 text-[#2A1C12] shadow-[0_16px_40px_rgba(42,28,18,0.28)] backdrop-blur-md md:block">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] ${
                    currentRoom.isUserCreated
                      ? 'bg-[#5A3418] text-[#FBF4E2]'
                      : currentRoom.isUserPopulated
                        ? 'bg-[#F1D58A] text-[#2A1C12]'
                        : 'bg-[#F4E9CF] text-[#5A3418]/80'
                  }`}
                >
                  {currentRoom.isUserCreated
                    ? `Your ${currentRoom.recordCategory}`
                    : currentRoom.isUserPopulated
                      ? `${currentRoom.recordKind} · ${currentRoom.recordCategory}`
                      : 'Default Room'}
                </span>
                <span className="font-mono text-[10.5px] text-[#5A3418]/75">
                  Room {currentRoom.roomNumber}/33 · {currentRoom.recordDate}
                </span>
              </div>

              <p className="mt-2 font-serif-editorial text-[16px] font-medium text-[#5A3418]">
                {currentRoom.roomTitle}
              </p>

              <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-[#2A1C12]/85">
                {currentRoom.recordText}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#5A3418]/14 pt-2">
                <div className="flex flex-wrap gap-1">
                  {currentRoom.entities.slice(0, 2).map((ent) => (
                    <span
                      key={ent}
                      className="rounded bg-[#EFE2C2] px-1.5 py-0.5 font-mono text-[10px] text-[#5A3418]"
                    >
                      {ent}
                    </span>
                  ))}
                  {currentRoom.extraCount > 0 && (
                    <span className="rounded bg-[#F3B562]/55 px-1.5 py-0.5 font-mono text-[10px] text-[#2A1C12]">
                      +{currentRoom.extraCount} deeper
                    </span>
                  )}
                </div>

                {onJumpWorkbench && (
                  <button
                    type="button"
                    onClick={() => {
                      onExitFullscreen?.();
                      onJumpWorkbench(currentRoom.linkedTab);
                    }}
                    className="font-mono text-[10.5px] font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                  >
                    Edit →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Edge Perspective Scale Ruler (0 to 240 m, hidden < 760px) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[24vh] bottom-[30vh] right-[2.1vw] z-[6] hidden w-16 transition-all duration-700 min-[760px]:block"
        style={{
          transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
          opacity: hudShown ? 1 : 0,
          transform: hudShown ? 'translateY(0)' : 'translateY(16px)',
        }}
      >
        <div className="absolute top-0 right-0 bottom-0 w-px bg-[#FBF4E2]/55" />

        {RULER_TICKS.map((m) => {
          const isMajor = m % 60 === 0;
          const bottomPct = (m / 240) * 100;
          return (
            <div
              key={m}
              className="absolute right-0 flex items-center"
              style={{ bottom: `${bottomPct}%`, transform: 'translateY(50%)' }}
            >
              {isMajor && (
                <span className="mr-2.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#FBF4E2]/80 tabular-nums">
                  {m} m
                </span>
              )}
              <span
                className={`block h-px bg-[#FBF4E2]/70 ${isMajor ? 'w-3.5' : 'w-1.5 opacity-75'}`}
              />
            </div>
          );
        })}

        <div
          className="absolute right-0 h-[11px] w-[11px] rounded-full bg-[#F3B562] shadow-[0_0_14px_rgba(243,181,98,0.95)] ring-2 ring-[#FBF4E2]"
          style={{
            bottom: `${rulerPct * 100}%`,
            transform: 'translate(50%, 50%)',
          }}
        />
      </div>

      {/* Bottom Left: Mindora Chapter Label & Two-Line Condensed Headline */}
      <div
        className="pointer-events-none absolute left-[4.2vw] z-[6] max-w-[90vw] transition-all duration-700 max-[759px]:bottom-[162px] min-[760px]:bottom-[clamp(26px,5.4vh,56px)]"
        style={{
          transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
          opacity: hudShown ? 1 : 0,
          transform: hudShown ? 'translateY(0)' : 'translateY(16px)',
        }}
      >
        <div
          className="flex items-center gap-3 transition-opacity duration-500"
          style={{ opacity: chapterPhase === 'exiting' ? 0 : 1 }}
        >
          <span className="block h-px w-[28px] bg-[#F3B562]" />
          <span className="font-mono text-[12px] font-medium tracking-[0.26em] text-[#F1D58A] uppercase">
            {shownChapter.label}
          </span>
        </div>

        <h2
          className="mt-[12px] font-display text-[11.5vw] font-semibold uppercase leading-[0.94] tracking-[-0.015em] text-[#FBF4E2] min-[760px]:text-[clamp(42px,5.5vw,92px)]"
          style={{ textShadow: '0 2px 30px rgba(42,28,18,0.35)' }}
        >
          <span className="block overflow-hidden">
            <span
              key={`l1-${shownChapter.index}`}
              className={`block transition-transform duration-[800ms] ${
                chapterPhase === 'entering' ? 'aeris-line-enter' : ''
              }`}
              style={{
                transitionTimingFunction: 'cubic-bezier(0.77, 0, 0.18, 1)',
                transform: chapterPhase === 'exiting' ? 'translateY(-108%)' : 'translateY(0%)',
              }}
            >
              {shownChapter.line1}
            </span>
          </span>
          <span className="block overflow-hidden">
            <span
              key={`l2-${shownChapter.index}`}
              className={`block font-serif-italic font-normal lowercase tracking-normal text-[#F3B562] transition-transform duration-[800ms] ${
                chapterPhase === 'entering' ? 'aeris-line-enter-delay' : ''
              }`}
              style={{
                transitionTimingFunction: 'cubic-bezier(0.77, 0, 0.18, 1)',
                transitionDelay: chapterPhase === 'exiting' ? '60ms' : '0ms',
                transform: chapterPhase === 'exiting' ? 'translateY(-108%)' : 'translateY(0%)',
              }}
            >
              {shownChapter.line2}
            </span>
          </span>
        </h2>

        {/* Compact mobile user-info strip inside house */}
        {currentRoom && (
          <div className="pointer-events-auto mt-2.5 max-w-[330px] rounded-xl border border-[#5A3418]/20 bg-[#FBF4E2]/92 px-3 py-2 text-[#2A1C12] backdrop-blur-sm md:hidden">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5A3418]">
              {currentRoom.roomTitle} · {currentRoom.isUserPopulated ? currentRoom.recordCategory : 'Default Room'}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug">
              {currentRoom.recordText}
            </p>
          </div>
        )}

        <div className="pointer-events-auto mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => diveRef.current?.togglePause()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#FBF4E2]/35 bg-[#2A1C12]/55 px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[#FBF4E2] backdrop-blur-sm hover:bg-[#FBF4E2] hover:text-[#2A1C12]"
          >
            {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            <span>{isPaused ? 'Resume Dive' : 'Pause Dive'}</span>
          </button>

          {mode === 'embedded' && (
            <button
              type="button"
              onClick={() => setWheelLocked((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] backdrop-blur-sm transition-colors ${
                wheelLocked
                  ? 'border-[#F3B562] bg-[#F3B562] text-[#2A1C12]'
                  : 'border-[#FBF4E2]/35 bg-[#2A1C12]/55 text-[#FBF4E2] hover:bg-[#FBF4E2] hover:text-[#2A1C12]'
              }`}
            >
              <span>{wheelLocked ? 'Wheel Locked to House' : 'Drag Photo · Scroll Page'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Right: Next Room User Record Card + House Scale Card */}
      <div
        className="pointer-events-auto absolute right-[20px] bottom-[20px] left-[20px] z-[7] flex items-stretch gap-[10px] transition-all duration-700 min-[760px]:right-[4.2vw] min-[760px]:bottom-[clamp(26px,5.4vh,56px)] min-[760px]:left-auto min-[760px]:gap-[16px]"
        style={{
          transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
          opacity: hudShown ? 1 : 0,
          transform: hudShown ? 'translateY(0)' : 'translateY(16px)',
        }}
      >
        {/* Card 1: Next Room & User Content */}
        <button
          type="button"
          onClick={() => diveRef.current?.jumpNextCard()}
          className="group relative flex min-w-0 flex-1 items-center gap-3.5 rounded-[20px] border border-[#5A3418]/18 bg-[#FBF4E2]/96 p-3 text-left text-[#2A1C12] shadow-[0_20px_50px_-18px_rgba(42,28,18,0.45)] backdrop-blur-md transition-transform duration-300 hover:-translate-y-1 min-[760px]:min-w-[292px] min-[760px]:max-w-[330px] min-[760px]:flex-initial min-[760px]:p-3.5"
        >
          <img
            src={nextThumbUrl}
            alt={nextRoom?.roomTitle ?? 'Next room'}
            className="h-[52px] w-[64px] shrink-0 rounded-[13px] border border-[#B8893E]/45 bg-[#4B3C36] object-cover min-[760px]:h-[74px] min-[760px]:w-[96px]"
          />
          <div className="min-w-0 flex-1 pr-2 min-[760px]:pr-7">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-[#5A3418]/70 uppercase">
                Next Room
              </span>
              {nextRoom?.isUserPopulated && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#F3B562]" />
              )}
            </div>
            <p className="mt-0.5 truncate font-serif-editorial text-[16px] font-medium text-[#5A3418]">
              {nextRoom?.roomTitle ?? 'Next Layer'}
            </p>
            <p className="truncate text-[11.5px] text-[#2A1C12]/75">
              {nextRoom?.isUserPopulated
                ? nextRoom.recordText
                : nextRoom?.roomSubtitle ?? 'Default room'}
            </p>
          </div>
          <span
            aria-hidden="true"
            className="absolute top-3 right-3 hidden h-6 w-6 place-items-center rounded-full bg-[#5A3418] text-[#FBF4E2] transition-transform duration-300 group-hover:translate-x-[3px] min-[760px]:grid"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        {/* Card 2: Altitude & Total User Info */}
        <div className="flex shrink-0 flex-col justify-between rounded-[20px] border border-[#5A3418]/18 bg-[#FBF4E2]/96 px-4 py-3 text-[#2A1C12] shadow-[0_20px_50px_-18px_rgba(42,28,18,0.45)] backdrop-blur-md transition-transform duration-300 hover:-translate-y-1 min-[760px]:px-6 min-[760px]:py-3.5">
          <div>
            <div className="flex items-baseline gap-1">
              <span className="font-archivo-label text-[28px] leading-none text-[#5A3418] tabular-nums min-[760px]:text-[34px]">
                {displayHeight}
              </span>
              <span className="font-mono text-sm font-medium text-[#5A3418]/75">m</span>
            </div>
            <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#2A1C12]/65">
              {houseExpansion.totalRecords} entries in house
            </p>
          </div>

          {onJumpWorkbench && (
            <button
              type="button"
              onClick={() => {
                onExitFullscreen?.();
                onJumpWorkbench(currentRoom?.linkedTab ?? 'capture');
              }}
              className="mt-2 hidden items-center gap-1 font-mono text-[10.5px] font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12] min-[760px]:inline-flex text-left"
            >
              <Sparkles className="h-3 w-3" />
              <span>Workbench →</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Center: Scroll Hint */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-[clamp(26px,5.4vh,56px)] left-1/2 z-[6] hidden -translate-x-1/2 flex-col items-center gap-2.5 transition-opacity duration-500 min-[980px]:flex ${
          interacted || !hudShown || !captureWheel ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="relative h-7 w-[18px] rounded-full border border-[#FBF4E2]/70">
          <span className="aeris-mouse-dot absolute top-1.5 left-1/2 h-1.5 w-1 rounded-full bg-[#FBF4E2]" />
        </div>
        <span className="font-mono text-[11px] font-medium tracking-[0.3em] text-[#FBF4E2]/85 uppercase">
          Scroll to dive in
        </span>
      </div>
    </section>
  );
}
