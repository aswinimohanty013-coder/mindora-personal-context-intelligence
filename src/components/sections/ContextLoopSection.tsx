import { useRef, useState } from 'react';
import { Check, Pencil, RotateCcw } from 'lucide-react';
import {
  CONTEXT_LOOP_SCENARIOS,
  CONTEXT_LOOP_STAGES,
} from '../../data/mindoraBlueprint';
import { handleTabListKeyDown } from '../../lib/tabNavigation';
import { useScrollDepth } from '../../lib/useScrollDepth';

export function ContextLoopSection() {
  const [selectedId, setSelectedId] = useState(CONTEXT_LOOP_SCENARIOS[0].id);
  const [activeStage, setActiveStage] = useState<string>('Connect');
  const [editingNote, setEditingNote] = useState(false);
  const [customObservations, setCustomObservations] = useState<Record<string, string>>({});
  const [draftText, setDraftText] = useState('');
  const [editError, setEditError] = useState('');

  const cardRef = useRef<HTMLDivElement | null>(null);
  const scrollOffset = useScrollDepth(cardRef);

  const scenario =
    CONTEXT_LOOP_SCENARIOS.find((s) => s.id === selectedId) ?? CONTEXT_LOOP_SCENARIOS[0];
  const hasCustomObservation = Boolean(customObservations[scenario.id]);
  const currentObservation = customObservations[scenario.id] ?? scenario.observation;

  const tiltX = (scrollOffset * 6).toFixed(2);
  const liftY = (Math.abs(scrollOffset) * 16).toFixed(1);
  const scale = (1 - Math.abs(scrollOffset) * 0.025).toFixed(4);

  const startEditing = () => {
    setDraftText(currentObservation);
    setEditError('');
    setEditingNote(true);
  };

  const saveCorrection = () => {
    const trimmed = draftText.trim();
    if (trimmed.length < 5) {
      setEditError('Enter at least 5 characters for your corrected observation.');
      return;
    }
    setEditError('');
    setCustomObservations((prev) => ({
      ...prev,
      [scenario.id]: trimmed,
    }));
    setEditingNote(false);
  };

  const resetObservation = () => {
    setCustomObservations((prev) => {
      const next = { ...prev };
      delete next[scenario.id];
      return next;
    });
    setEditingNote(false);
    setEditError('');
  };

  const handleSelectScenario = (id: string) => {
    setSelectedId(id);
    setEditingNote(false);
    setEditError('');
  };

  return (
    <section
      id="context-loop"
      className="scroll-mt-20 border-t border-[#5A3418]/18 bg-[#F4E9CF] py-24 text-[#2A1C12]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
              The Context Loop
            </p>
            <h2 className="mt-3 font-archivo-display text-3xl uppercase text-[#5A3418] text-balance sm:text-5xl">
              You remember what happened. Mindora remembers how it{' '}
              <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                connects.
              </em>
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Context Loop scenarios"
            className="atelier-pill-bar flex flex-wrap items-center gap-1 rounded-full p-1"
          >
            {CONTEXT_LOOP_SCENARIOS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === scenario.id}
                onClick={() => handleSelectScenario(item.id)}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    CONTEXT_LOOP_SCENARIOS.map((s) => s.id),
                    idx,
                    handleSelectScenario
                  )
                }
                className={`rounded-full px-3.5 py-2 font-archivo-label text-xs whitespace-nowrap transition-all ${
                  item.id === scenario.id
                    ? 'bg-[#5A3418] text-[#FBF4E2] shadow-sm'
                    : 'text-[#5A3418] hover:bg-[#5A3418]/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4-Stage Cycle Selector */}
        <div
          role="tablist"
          aria-label="Context Loop stages"
          className="mt-10 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {CONTEXT_LOOP_STAGES.map((item, idx) => {
            const isActive = activeStage === item.stage;
            return (
              <button
                key={item.stage}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveStage(item.stage)}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    CONTEXT_LOOP_STAGES.map((s) => s.stage),
                    idx,
                    setActiveStage
                  )
                }
                className={`rounded-2xl border p-5 text-left transition-all duration-300 ${
                  isActive
                    ? 'border-[#5A3418] bg-[#FBF4E2] -translate-y-0.5 shadow-[0_14px_34px_rgba(42,28,18,0.12)]'
                    : 'border-[#5A3418]/18 bg-[#FBF4E2]/70 hover:border-[#5A3418]/45 hover:bg-[#FBF4E2]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-[#B8893E] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {isActive && (
                    <span className="rounded-full bg-[#F1D58A] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[#2A1C12]">
                      Active
                    </span>
                  )}
                </div>
                <p className="mt-4 font-serif-editorial text-lg font-medium text-[#5A3418]">
                  {item.stage}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#2A1C12]/72">
                  {item.detail}
                </p>
              </button>
            );
          })}
        </div>

        {/* Floating 3D Perspective Walkthrough Card */}
        <div
          ref={cardRef}
          style={{
            transform: `perspective(1400px) rotateX(${tiltX}deg) translateY(${liftY}px) scale(${scale})`,
            transition: 'transform 120ms ease-out',
          }}
          className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="atelier-card rounded-2xl p-6 sm:p-8 lg:col-span-7 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  activeStage === 'Capture'
                    ? 'border-[#B8893E] bg-[#F1D58A]/35'
                    : 'border-[#5A3418]/16 bg-[#F4E9CF]/55'
                }`}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                  Earlier Intention · {scenario.earlierDate}
                </p>
                <p className="mt-2 font-serif-editorial text-[15.5px] leading-relaxed text-[#2A1C12]">
                  “{scenario.earlierIntention}”
                </p>
              </div>

              <div
                className={`rounded-xl border p-4 transition-colors ${
                  activeStage === 'Capture'
                    ? 'border-[#B8893E] bg-[#F1D58A]/35'
                    : 'border-[#5A3418]/16 bg-[#F4E9CF]/55'
                }`}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                  Later Update · {scenario.laterDate}
                </p>
                <p className="mt-2 font-serif-editorial text-[15.5px] leading-relaxed text-[#2A1C12]">
                  “{scenario.laterUpdate}”
                </p>
              </div>
            </div>

            <div className="space-y-4 border-t border-[#5A3418]/15 pt-5">
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  activeStage === 'Connect'
                    ? 'border-[#B8893E] bg-[#F3B562]/20'
                    : 'border-transparent bg-transparent p-0'
                }`}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                  Connection Detected
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#2A1C12]">
                  {scenario.connection}
                </p>
              </div>

              <div
                className={`rounded-xl border p-4 transition-colors ${
                  activeStage === 'Understand'
                    ? 'border-[#B8893E] bg-[#F3B562]/20'
                    : 'border-[#5A3418]/16 bg-[#F4E9CF]/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                    Mindora Observation ({hasCustomObservation ? 'Edited by You' : 'Editable'})
                  </p>
                  {!editingNote && (
                    <div className="flex items-center gap-3">
                      {hasCustomObservation && (
                        <button
                          type="button"
                          onClick={resetObservation}
                          className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#5A3418]/70 hover:text-[#5A3418]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={startEditing}
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#5A3418] hover:text-[#2A1C12]"
                      >
                        <Pencil className="h-3 w-3" />
                        Correct Context
                      </button>
                    </div>
                  )}
                </div>

                {editingNote ? (
                  <div className="mt-2.5 space-y-2.5">
                    <textarea
                      aria-label="Correct observation text"
                      value={draftText}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        if (editError) setEditError('');
                      }}
                      rows={3}
                      className="w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] p-3 text-sm text-[#2A1C12] focus:border-[#5A3418] focus:outline-none"
                    />
                    {editError && (
                      <p role="alert" className="text-xs text-[#B85D3B]">
                        {editError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={saveCorrection}
                        className="btn-atelier btn-atelier-cocoa !min-h-[34px] !px-4 !text-xs"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save Correction
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(false);
                          setEditError('');
                        }}
                        className="rounded-full border border-[#5A3418]/25 px-3.5 py-1.5 text-xs text-[#5A3418] hover:bg-[#5A3418]/10"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-sm leading-relaxed text-[#2A1C12]">
                    {currentObservation}
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border p-4 transition-colors ${
                  activeStage === 'Act'
                    ? 'border-[#5A3418] bg-[#F1D58A]/45'
                    : 'border-[#5A3418]/18 bg-[#EFE2C2]/65'
                }`}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]">
                  Suggested Next Step
                </p>
                <p className="mt-1 text-sm leading-relaxed font-medium text-[#2A1C12]">
                  {scenario.suggestedNextStep}
                </p>
              </div>
            </div>
          </div>

          {/* Right: Cited Personal Records */}
          <div
            className={`atelier-card flex flex-col justify-between rounded-2xl p-6 sm:p-8 lg:col-span-5 ${
              activeStage === 'Connect' ? 'ring-1 ring-[#B8893E]' : ''
            }`}
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5A3418]">
                Saved Entries Used
              </p>
              <p className="mt-1.5 text-sm text-[#2A1C12]/75">
                Mindora explains every suggestion by pointing directly to the memories that shaped it.
              </p>

              <ul className="mt-6 divide-y divide-[#5A3418]/15 border-t border-b border-[#5A3418]/15">
                {scenario.supportingRecords.map((rec) => (
                  <li key={rec.id} className="py-4">
                    <div className="flex items-center justify-between text-xs text-[#5A3418]/75">
                      <span className="rounded bg-[#EFE2C2] px-2 py-0.5 font-mono text-[11px] text-[#5A3418]">
                        {rec.id}
                      </span>
                      <span className="font-mono text-[11px]">
                        {rec.kind} · {rec.date}
                      </span>
                    </div>
                    <p className="mt-2 font-serif-editorial text-[15px] leading-relaxed text-[#2A1C12]">
                      “{rec.excerpt}”
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex items-center justify-between text-xs text-[#5A3418]/80">
              <span className="font-mono">Stage: {activeStage}</span>
              <a
                href="#workspace"
                className="font-archivo-label text-sm text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
              >
                Try with your own thoughts →
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
