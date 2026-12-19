import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { GroundedAiResponse } from '../../../backend/aiService';
import {
  Check,
  Download,
  Lock,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { mindoraApi } from '../../lib/apiClient';
import {
  computeWeeklyReview,
  queryContextualAI,
} from '../../lib/contextEngine';
import { handleTabListKeyDown } from '../../lib/tabNavigation';
import { clearWorkbenchState } from '../../lib/workbenchStorage';
import {
  CheckInEntry,
  IntentionRecord,
  IntentionStatus,
  MemoryCategory,
  MemoryRecord,
  WorkbenchTab,
} from '../../types/mindora';
import { MemoryGraphCanvas } from './MemoryGraphCanvas';

interface InteractiveWorkbenchProps {
  activeTab: WorkbenchTab;
  onTabChange: (tab: WorkbenchTab) => void;
  memories: MemoryRecord[];
  setMemories: Dispatch<SetStateAction<MemoryRecord[]>>;
  intentions: IntentionRecord[];
  setIntentions: Dispatch<SetStateAction<IntentionRecord[]>>;
  checkIns: CheckInEntry[];
  setCheckIns: Dispatch<SetStateAction<CheckInEntry[]>>;
  isAuthenticated?: boolean;
  authSessionKey?: string;
  onRequireAuth?: () => void;
}

const WORKBENCH_TABS: Array<{ id: WorkbenchTab; label: string }> = [
  { id: 'capture', label: 'Thought Capture' },
  { id: 'graph', label: 'Memory Graph' },
  { id: 'ai', label: 'Contextual AI' },
  { id: 'intentions', label: 'Intention Tracker' },
  { id: 'review', label: 'Weekly Review' },
  { id: 'control', label: 'Memory Control' },
];

const SUGGESTED_QUESTIONS = [
  'Why is my Python app goal behind schedule?',
  'What did I decide about Mindora 0.1 scope?',
  'What happened to my morning deep work block?',
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function InteractiveWorkbench({
  activeTab,
  onTabChange,
  memories,
  setMemories,
  intentions,
  setIntentions,
  checkIns,
  setCheckIns,
  isAuthenticated = false,
  authSessionKey = 'guest',
  onRequireAuth,
}: InteractiveWorkbenchProps) {
  // Capture form state
  const [captureText, setCaptureText] = useState('');
  const [captureCategory, setCaptureCategory] = useState<MemoryCategory>('thought');
  const [captureError, setCaptureError] = useState('');
  const [dictationNotice, setDictationNotice] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [lastCaptured, setLastCaptured] = useState<MemoryRecord | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Contextual AI state
  const [aiQuestion, setAiQuestion] = useState(SUGGESTED_QUESTIONS[0]);
  const [submittedAiQuestion, setSubmittedAiQuestion] = useState(SUGGESTED_QUESTIONS[0]);
  const [aiError, setAiError] = useState('');
  const [remoteAiResult, setRemoteAiResult] = useState<GroundedAiResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const aiRequestSeqRef = useRef(0);

  // Intention check-in & new intention state
  const [selectedIntentionId, setSelectedIntentionId] = useState(
    intentions[0]?.id ?? ''
  );
  const [checkInNote, setCheckInNote] = useState('');
  const [checkInError, setCheckInError] = useState('');
  const [checkInNotice, setCheckInNotice] = useState('');
  const [showNewIntention, setShowNewIntention] = useState(false);
  const [newIntentionTitle, setNewIntentionTitle] = useState('');
  const [newIntentionWindow, setNewIntentionWindow] = useState('Next 30 days');
  const [newIntentionError, setNewIntentionError] = useState('');

  // Memory Control state
  const [searchQuery, setSearchQuery] = useState('');
  const [controlCategory, setControlCategory] = useState<'all' | MemoryCategory>('all');
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editMemoryDraft, setEditMemoryDraft] = useState('');
  const [editMemoryError, setEditMemoryError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [mutating, setMutating] = useState(false);

  const effectiveSelectedIntentionId = useMemo(() => {
    if (intentions.some((i) => i.id === selectedIntentionId)) {
      return selectedIntentionId;
    }
    return intentions[0]?.id ?? '';
  }, [intentions, selectedIntentionId]);

  const baselineAiResult = useMemo(
    () => queryContextualAI(submittedAiQuestion, memories, intentions),
    [submittedAiQuestion, memories, intentions]
  );

  const aiResult =
    remoteAiResult && remoteAiResult.question === submittedAiQuestion
      ? remoteAiResult
      : baselineAiResult;

  const triggerRemoteAiQuery = async (questionText: string) => {
    const seq = ++aiRequestSeqRef.current;
    setAiLoading(true);
    try {
      const res = await mindoraApi.queryAi(questionText, memories, intentions);
      if (res.ok && res.data && seq === aiRequestSeqRef.current) {
        setRemoteAiResult(res.data);
      }
    } finally {
      if (seq === aiRequestSeqRef.current) {
        setAiLoading(false);
      }
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  // After sign-in or session transition, empty all thought/note/intention fill-up boxes cleanly
  useEffect(() => {
    setCaptureText('');
    setCaptureError('');
    setDictationNotice('');
    setLastCaptured(null);
    setCheckInNote('');
    setCheckInError('');
    setCheckInNotice('');
    setNewIntentionTitle('');
    setNewIntentionWindow('');
    setNewIntentionError('');
    setShowNewIntention(false);
    setEditingMemoryId(null);
    setEditMemoryDraft('');
    setEditMemoryError('');
    setSyncError('');
    setSearchQuery('');
    setRemoteAiResult(null);
    if (isAuthenticated) {
      setAiQuestion('');
      setSubmittedAiQuestion('');
      setAiError('');
    }
  }, [authSessionKey, isAuthenticated]);

  const weeklyReview = useMemo(
    () => computeWeeklyReview(memories, intentions, checkIns),
    [memories, intentions, checkIns]
  );

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((mem) => {
      if (controlCategory !== 'all' && mem.category !== controlCategory) return false;
      if (!q) return true;
      return (
        mem.content.toLowerCase().includes(q) ||
        mem.entities.some((e) => e.label.toLowerCase().includes(q))
      );
    });
  }, [memories, searchQuery, controlCategory]);

  const intentionTitleById = useMemo(
    () => new Map(intentions.map((i) => [i.id, i.title])),
    [intentions]
  );

  const handleToggleDictation = () => {
    if (!isAuthenticated) {
      setDictationNotice('Sign in required — please sign in before capturing thoughts.');
      onRequireAuth?.();
      return;
    }
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRec = getSpeechRecognition();
    if (!SpeechRec) {
      setDictationNotice(
        'Voice dictation requires Web Speech API support (try Chrome or Edge), or type your thought directly.'
      );
      return;
    }

    setDictationNotice('');
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setCaptureText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          setCaptureError('');
        }
      };
      rec.onerror = () => {
        setDictationNotice('Could not capture audio; verify microphone permissions or type below.');
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setDictationNotice('Could not start voice dictation in this browser.');
      setIsListening(false);
    }
  };

  const handleCaptureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      setCaptureError('Sign in required — you cannot save thoughts before signing in.');
      onRequireAuth?.();
      return;
    }
    if (captureText.trim().length < 5) {
      setCaptureError('Please enter at least 5 characters so Mindora can extract context.');
      return;
    }
    if (mutating) return;
    const content = captureText.trim();
    const category = captureCategory;
    setCaptureError('');
    setDictationNotice('');
    setSyncError('');
    setMutating(true);
    try {
      const res = await mindoraApi.createMemory(content, category);
      if (!res.ok || !res.data?.memory) {
        setCaptureError(res.error || 'Could not save thought to your database.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      const srvMem = res.data.memory;
      setMemories((prev) => [srvMem, ...prev]);
      setLastCaptured(srvMem);
      setCaptureText('');
    } finally {
      setMutating(false);
    }
  };

  const handlePromoteGoalToIntention = async (mem: MemoryRecord) => {
    if (!isAuthenticated) {
      setCaptureError('Sign in required — please sign in first before saving intentions.');
      onRequireAuth?.();
      return;
    }
    if (mutating) return;
    setSyncError('');
    setMutating(true);
    try {
      const res = await mindoraApi.createIntention(mem.content, 'Next 30 days', mem.id);
      if (!res.ok || !res.data?.intention) {
        setCaptureError(res.error || 'Could not save intention to your database.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      const srvInt = res.data.intention;
      setIntentions((prev) => [srvInt, ...prev]);
      setMemories((prev) =>
        prev.map((m) => (m.id === mem.id ? { ...m, linkedIntentionId: srvInt.id } : m))
      );
      setLastCaptured((prev) =>
        prev?.id === mem.id ? { ...prev, linkedIntentionId: srvInt.id } : prev
      );
      setSelectedIntentionId(srvInt.id);
      onTabChange('intentions');
    } finally {
      setMutating(false);
    }
  };

  const handleAskAI = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedQ = aiQuestion.trim();
    if (trimmedQ.length < 3) {
      setAiError('Enter a question to query your saved memories.');
      return;
    }
    setAiError('');
    setSubmittedAiQuestion(trimmedQ);
    void triggerRemoteAiQuery(trimmedQ);
  };

  const handleAddCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      setCheckInError('Sign in required — please sign in before logging a check-in.');
      onRequireAuth?.();
      return;
    }
    const trimmedNote = checkInNote.trim();
    if (trimmedNote.length < 4) {
      setCheckInError('Write a brief note describing what actually happened.');
      return;
    }
    setCheckInError('');
    setSyncError('');
    const target = intentions.find((i) => i.id === effectiveSelectedIntentionId);
    if (!target) {
      setCheckInError('Create or select an intention before logging a check-in.');
      return;
    }
    if (mutating) return;
    setMutating(true);
    try {
      const res = await mindoraApi.createCheckIn(target.id, trimmedNote);
      if (!res.ok || !res.data) {
        setCheckInError(res.error || 'Could not record check-in in database.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      const { checkIn: srvChk, tensionSummary, updatedIntention: srvInt } = res.data;
      setCheckIns((prev) => [srvChk, ...prev]);
      setIntentions((prev) =>
        prev.map((item) => (item.id === target.id ? srvInt : item))
      );
      setCheckInNotice(tensionSummary);
      setCheckInNote('');
    } finally {
      setMutating(false);
    }
  };

  const handleCreateIntention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      setNewIntentionError('Sign in required — please sign in before saving an intention.');
      onRequireAuth?.();
      return;
    }
    const trimmedTitle = newIntentionTitle.trim();
    if (trimmedTitle.length < 5) {
      setNewIntentionError('Enter at least 5 characters for your intention.');
      return;
    }
    if (mutating) return;
    const targetWindow = newIntentionWindow.trim() || 'Ongoing';
    setNewIntentionError('');
    setSyncError('');
    setMutating(true);
    try {
      const res = await mindoraApi.createIntention(trimmedTitle, targetWindow);
      if (!res.ok || !res.data?.intention) {
        setNewIntentionError(res.error || 'Could not save intention to database.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      const srvInt = res.data.intention;
      setIntentions((prev) => [srvInt, ...prev]);
      setSelectedIntentionId(srvInt.id);
      setNewIntentionTitle('');
      setNewIntentionWindow('Next 30 days');
      setShowNewIntention(false);
    } finally {
      setMutating(false);
    }
  };

  const handleUpdateIntentionStatus = async (id: string, status: IntentionStatus) => {
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setSyncError('');
    const prevSnapshot = intentions;
    setIntentions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
    const res = await mindoraApi.updateIntentionStatus(id, status);
    if (!res.ok) {
      setIntentions(prevSnapshot);
      setSyncError(res.error || 'Could not update intention status.');
      if (res.status === 401) onRequireAuth?.();
    } else if (res.data?.intention) {
      setIntentions((prev) =>
        prev.map((item) => (item.id === id ? res.data!.intention : item))
      );
    }
  };

  const handleDeleteIntention = async (id: string) => {
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setSyncError('');
    const res = await mindoraApi.deleteIntention(id);
    if (!res.ok) {
      setSyncError(res.error || 'Could not delete intention.');
      if (res.status === 401) onRequireAuth?.();
      return;
    }
    setIntentions((prev) => prev.filter((item) => item.id !== id));
    setCheckIns((prev) => prev.filter((c) => c.intentionId !== id));
    setMemories((prev) =>
      prev.map((m) => (m.linkedIntentionId === id ? { ...m, linkedIntentionId: undefined } : m))
    );
  };

  const handleSaveMemoryEdit = async (id: string) => {
    if (!isAuthenticated) {
      setEditMemoryError('Sign in required before saving memory edits.');
      onRequireAuth?.();
      return;
    }
    const trimmed = editMemoryDraft.trim();
    if (trimmed.length < 3) {
      setEditMemoryError('Memory content must be at least 3 characters.');
      return;
    }
    if (mutating) return;
    setEditMemoryError('');
    setSyncError('');
    setMutating(true);
    try {
      const res = await mindoraApi.updateMemory(id, trimmed);
      if (!res.ok || !res.data?.memory) {
        setEditMemoryError(res.error || 'Could not save memory edit.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      const srvMem = res.data.memory;
      setMemories((prev) => prev.map((m) => (m.id === id ? srvMem : m)));
      if (lastCaptured?.id === id) {
        setLastCaptured(srvMem);
      }
      setEditingMemoryId(null);
    } finally {
      setMutating(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    setSyncError('');
    const res = await mindoraApi.deleteMemory(id);
    if (!res.ok) {
      setSyncError(res.error || 'Could not delete memory record.');
      if (res.status === 401) onRequireAuth?.();
      return;
    }
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (lastCaptured?.id === id) setLastCaptured(null);
    if (editingMemoryId === id) {
      setEditingMemoryId(null);
      setEditMemoryError('');
    }
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ memories, intentions, checkIns }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'mindora-context-export.json';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleResetDemo = async () => {
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    if (mutating) return;
    setSyncError('');
    setMutating(true);
    try {
      const res = await mindoraApi.resetWorkspace(true);
      if (!res.ok || !res.data) {
        setSyncError(res.error || 'Could not restore sample records.');
        if (res.status === 401) onRequireAuth?.();
        return;
      }
      setMemories(res.data.memories);
      setIntentions(res.data.intentions);
      setCheckIns(res.data.checkIns);
      setCaptureText('');
      setCaptureError('');
      setDictationNotice('');
      setLastCaptured(null);
      setAiQuestion('');
      setSubmittedAiQuestion('');
      setRemoteAiResult(null);
      setAiError('');
      setSelectedIntentionId(res.data.intentions[0]?.id ?? '');
      setCheckInNote('');
      setCheckInError('');
      setCheckInNotice('');
      setShowNewIntention(false);
      setNewIntentionTitle('');
      setNewIntentionError('');
      setSearchQuery('');
      setControlCategory('all');
      setEditingMemoryId(null);
      setEditMemoryDraft('');
      setEditMemoryError('');
      clearWorkbenchState();
    } finally {
      setMutating(false);
    }
  };

  return (
    <section
      id="workspace"
      className="scroll-mt-20 border-t border-[#5A3418]/18 bg-[#F4E9CF] py-24 text-[#2A1C12]"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
              Interactive Workspace
            </p>
            <h2 className="mt-3 font-archivo-display text-3xl uppercase text-[#5A3418] text-balance sm:text-5xl">
              Try Mindora with your{' '}
              <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                own context.
              </em>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="btn-atelier btn-atelier-cream !min-h-[38px] !px-4 !text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              className="btn-atelier btn-atelier-cream !min-h-[38px] !px-4 !text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Samples
            </button>
          </div>
        </div>

        {/* Workbench Container */}
        <div className="atelier-card mt-10 rounded-2xl overflow-hidden">
          {/* Tab Strip */}
          <div
            role="tablist"
            aria-label="Mindora workspace modules"
            className="flex flex-wrap items-center gap-1.5 border-b border-[#5A3418]/15 bg-[#EFE2C2] px-4 py-3"
          >
            {WORKBENCH_TABS.map((tab, idx) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.id)}
                  onKeyDown={(e) =>
                    handleTabListKeyDown(
                      e,
                      WORKBENCH_TABS.map((t) => t.id),
                      idx,
                      onTabChange
                    )
                  }
                  className={`rounded-full px-4 py-2 font-archivo-label text-xs whitespace-nowrap shrink-0 transition-all duration-150 ${
                    isActive
                      ? 'bg-[#5A3418] text-[#FBF4E2] shadow-sm'
                      : 'text-[#5A3418] hover:bg-[#5A3418]/10'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'control' && (
                    <span className="ml-1.5 font-mono text-[11px] opacity-85 tabular-nums">
                      ({memories.length})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Module Panel */}
          <div
            className="p-6 lg:p-8"
            role="tabpanel"
            aria-label={WORKBENCH_TABS.find((t) => t.id === activeTab)?.label}
          >
            {syncError && (
              <div
                role="alert"
                className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#B85D3B]/45 bg-[#B85D3B]/10 px-4 py-2.5 text-xs text-[#8D381B]"
              >
                <span>{syncError}</span>
                <button
                  type="button"
                  onClick={() => setSyncError('')}
                  className="font-mono text-[11px] underline underline-offset-2"
                >
                  Dismiss
                </button>
              </div>
            )}
            {!isAuthenticated && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B85D3B]/35 bg-[#EFE2C2]/90 px-4 py-3 text-xs text-[#2A1C12]">
                <span className="inline-flex items-center gap-2 font-medium text-[#5A3418]">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#B85D3B]" />
                  <span>
                    Preview Mode — Sign in first before saving your thoughts, goals, intentions, or check-ins. After sign in, thought fill-up boxes open clean for your own entries.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onRequireAuth?.()}
                  className="btn-atelier btn-atelier-cocoa !min-h-[32px] !px-4 !text-[11px]"
                >
                  Sign in to Save
                </button>
              </div>
            )}
            {/* 1. THOUGHT CAPTURE */}
            {activeTab === 'capture' && (
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <form onSubmit={handleCaptureSubmit} className="space-y-4 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label
                      htmlFor="capture-textarea"
                      className="font-serif-editorial text-base font-medium text-[#5A3418]"
                    >
                      Record a thought, goal, experience, or decision
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleDictation}
                        aria-pressed={isListening}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-medium transition-colors ${
                          isListening
                            ? 'border-[#5A3418] bg-[#F3B562] text-[#2A1C12]'
                            : 'border-[#5A3418]/25 bg-[#F4E9CF] text-[#5A3418] hover:border-[#5A3418]'
                        }`}
                      >
                        {isListening ? (
                          <MicOff className="h-3.5 w-3.5" />
                        ) : (
                          <Mic className="h-3.5 w-3.5" />
                        )}
                        {isListening ? 'Stop' : 'Dictate'}
                      </button>

                      <div className="flex items-center gap-1 rounded-full border border-[#5A3418]/20 bg-[#F4E9CF] p-1">
                        {(['thought', 'goal', 'decision', 'experience'] as MemoryCategory[]).map(
                          (cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setCaptureCategory(cat)}
                              className={`rounded-full px-2.5 py-1 font-mono text-xs capitalize transition-colors ${
                                captureCategory === cat
                                  ? 'bg-[#5A3418] text-[#FBF4E2] font-medium'
                                  : 'text-[#5A3418] hover:bg-[#5A3418]/10'
                              }`}
                            >
                              {cat}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  <textarea
                    id="capture-textarea"
                    rows={4}
                    value={captureText}
                    onChange={(e) => {
                      setCaptureText(e.target.value);
                      if (captureError) setCaptureError('');
                    }}
                    placeholder="Example: Met with Alex about Python automation; decided to build a CLI expense tracker by Sunday."
                    className="w-full rounded-2xl border border-[#5A3418]/22 bg-[#F4E9CF]/55 p-4 text-sm text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                  />

                  {captureError && (
                    <p role="alert" className="text-xs text-[#B85D3B]">
                      {captureError}
                    </p>
                  )}

                  {dictationNotice && (
                    <p className="text-xs text-[#5A3418]/75">{dictationNotice}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-xs text-[#2A1C12]/65">
                      {isAuthenticated
                        ? 'Synced privately to your Mindora vault · Edit or delete anytime'
                        : 'Sign in required to save thoughts to your private database'}
                    </p>
                    <button
                      type="submit"
                      className="btn-atelier btn-atelier-cocoa !min-h-[38px] !px-4 !text-xs"
                    >
                      {isAuthenticated ? (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Save &amp; Extract Context
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Sign in to Save Thought
                        </>
                      )}
                    </button>
                  </div>
                </form>

                <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 lg:col-span-5">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#5A3418]/75">
                    Structured Extraction Output
                  </p>
                  {lastCaptured ? (
                    <div className="mt-4 space-y-3" data-testid="captured-preview">
                      <div className="flex items-center justify-between font-mono text-xs text-[#5A3418]/75">
                        <span className="rounded-full bg-[#F1D58A] px-2.5 py-0.5 capitalize font-medium text-[#2A1C12]">
                          {lastCaptured.category}
                        </span>
                        <span className="tabular-nums">{lastCaptured.createdAt}</span>
                      </div>
                      <p className="text-sm leading-relaxed text-[#2A1C12]">
                        {lastCaptured.content}
                      </p>
                      <div className="border-t border-[#5A3418]/14 pt-3 text-xs text-[#2A1C12]/70">
                        Extracted entities:{' '}
                        <span className="font-medium text-[#5A3418]">
                          {lastCaptured.entities.map((e) => e.label).join(' · ')}
                        </span>
                      </div>
                      {lastCaptured.linkedIntentionId ? (
                        <p className="text-xs font-medium text-[#425E3B]">
                          Linked automatically to intention:{' '}
                          <span>
                            {intentionTitleById.get(lastCaptured.linkedIntentionId) ??
                              lastCaptured.linkedIntentionId}
                          </span>
                        </p>
                      ) : (
                        lastCaptured.category === 'goal' && (
                          <button
                            type="button"
                            onClick={() => handlePromoteGoalToIntention(lastCaptured)}
                            className="font-mono text-xs font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                          >
                            Track as active intention in Intention Tracker →
                          </button>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2 text-xs leading-relaxed text-[#2A1C12]/72">
                      <p>
                        Submit an entry on the left to see Mindora extract entities,
                        classify the record type, and link it to matching intentions.
                      </p>
                      <p>
                        Currently holding{' '}
                        <span className="font-mono font-medium text-[#5A3418] tabular-nums">
                          {memories.length}
                        </span>{' '}
                        saved records.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2. MEMORY GRAPH */}
            {activeTab === 'graph' && <MemoryGraphCanvas memories={memories} />}

            {/* 3. CONTEXTUAL AI */}
            {activeTab === 'ai' && (
              <div className="space-y-6">
                <form onSubmit={handleAskAI} className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setAiQuestion(q);
                          setSubmittedAiQuestion(q);
                          setAiError('');
                          void triggerRemoteAiQuery(q);
                        }}
                        className={`rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                          submittedAiQuestion === q
                            ? 'border-[#F3B562] bg-[#F3B562] font-medium text-[#2A1C12]'
                            : 'border-[#5A3418]/20 bg-[#F4E9CF]/70 text-[#5A3418] hover:border-[#5A3418]'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <label htmlFor="ai-query-input" className="sr-only">
                      Ask Contextual AI a question
                    </label>
                    <input
                      id="ai-query-input"
                      type="text"
                      value={aiQuestion}
                      onChange={(e) => {
                        setAiQuestion(e.target.value);
                        if (aiError) setAiError('');
                      }}
                      placeholder="Ask a question grounded in your saved memories..."
                      className="flex-1 rounded-full border border-[#5A3418]/25 bg-[#F4E9CF]/55 px-5 py-2.5 text-sm text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="btn-atelier btn-atelier-cocoa !min-h-[42px] !px-5 !text-xs"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Query Context
                    </button>
                  </div>

                  {aiError && (
                    <p role="alert" className="text-xs text-[#B85D3B]">
                      {aiError}
                    </p>
                  )}
                </form>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 lg:col-span-7 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5A3418]/14 pb-3">
                      <span className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-[#5A3418]">
                        Grounded Response
                      </span>
                      <span className="font-mono text-xs text-[#2A1C12]/65">
                        {aiLoading ? 'Synthesizing grounded response…' : aiResult.confidenceNote}
                      </span>
                    </div>

                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                        Remembered Facts (From Your Records)
                      </p>
                      {aiResult.rememberedFacts.length > 0 ? (
                        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#2A1C12]">
                          {aiResult.rememberedFacts.map((fact, idx) => (
                            <li key={idx}>· {fact}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-[#2A1C12]/65">
                          No stored records are available to cite yet.
                        </p>
                      )}
                    </div>

                    <div className="border-t border-[#5A3418]/14 pt-3">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/75">
                        Inferred Observation (AI Synthesis)
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#2A1C12]">
                        {aiResult.inferredObservation}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#B8893E]/45 bg-[#F1D58A]/35 p-3.5">
                      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]">
                        Suggested Next Step
                      </p>
                      <p className="mt-1 text-xs leading-relaxed font-medium text-[#2A1C12]">
                        {aiResult.suggestedNextStep}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 lg:col-span-5">
                    <div className="flex items-center justify-between border-b border-[#5A3418]/14 pb-3">
                      <span className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-[#5A3418]">
                        Cited Memory Records
                      </span>
                      <button
                        type="button"
                        onClick={() => onTabChange('control')}
                        className="font-mono text-xs text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                      >
                        Inspect &amp; Edit →
                      </button>
                    </div>

                    {aiResult.citations.length > 0 ? (
                      <ul className="mt-4 space-y-3">
                        {aiResult.citations.map((cit) => (
                          <li
                            key={cit.id}
                            className="rounded-xl border border-[#5A3418]/14 bg-[#FBF4E2] p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between font-mono text-[11px] text-[#5A3418]/75">
                              <span>{cit.id}</span>
                              <span className="capitalize">
                                {cit.category} · {cit.createdAt}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-[#2A1C12]">
                              {cit.content}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemoryId(cit.id);
                                setEditMemoryDraft(cit.content);
                                setEditMemoryError('');
                                onTabChange('control');
                              }}
                              className="font-mono text-[11px] font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                            >
                              Correct this record →
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-4 text-xs text-[#2A1C12]/65">
                        Capture a memory or restore sample records to view citations here.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 4. INTENTION TRACKER */}
            {activeTab === 'intentions' && (
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-[#5A3418]/75">
                      Declared Intentions ({intentions.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewIntention((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#5A3418]/25 bg-[#F4E9CF] px-3 py-1 font-mono text-xs font-medium text-[#5A3418] hover:border-[#5A3418]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {showNewIntention ? 'Close' : 'New Intention'}
                    </button>
                  </div>

                  {showNewIntention && (
                    <form
                      onSubmit={handleCreateIntention}
                      className="rounded-2xl border border-[#B8893E] bg-[#F4E9CF]/75 p-4 space-y-3"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label
                            htmlFor="new-intention-title"
                            className="block font-mono text-[11px] uppercase text-[#5A3418]/80"
                          >
                            Intention title
                          </label>
                          <input
                            id="new-intention-title"
                            type="text"
                            value={newIntentionTitle}
                            onChange={(e) => {
                              setNewIntentionTitle(e.target.value);
                              if (newIntentionError) setNewIntentionError('');
                            }}
                            placeholder="e.g., Ship 3 user interviews before Friday"
                            className="mt-1 w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] px-3 py-2 text-xs text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="new-intention-window"
                            className="block font-mono text-[11px] uppercase text-[#5A3418]/80"
                          >
                            Target window
                          </label>
                          <input
                            id="new-intention-window"
                            type="text"
                            value={newIntentionWindow}
                            onChange={(e) => setNewIntentionWindow(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] px-3 py-2 text-xs text-[#2A1C12] focus:border-[#5A3418] focus:outline-none"
                          />
                        </div>
                      </div>
                      {newIntentionError && (
                        <p role="alert" className="text-xs text-[#B85D3B]">
                          {newIntentionError}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="btn-atelier btn-atelier-cocoa !min-h-[34px] !px-4 !text-xs"
                      >
                        Add Intention
                      </button>
                    </form>
                  )}

                  {intentions.length === 0 ? (
                    <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-8 text-center space-y-2">
                      <p className="font-serif-editorial text-base font-medium text-[#5A3418]">
                        No intentions saved yet
                      </p>
                      <p className="text-xs text-[#2A1C12]/70">
                        Click New Intention above to set your first target boundary.
                      </p>
                    </div>
                  ) : (
                    intentions.map((intent) => (
                      <div
                        key={intent.id}
                        className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-serif-editorial text-base font-medium text-[#5A3418]">
                            {intent.title}
                          </h4>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-[#2A1C12]/65">
                              {intent.targetWindow}
                            </span>
                            <label htmlFor={`status-${intent.id}`} className="sr-only">
                              Status for {intent.title}
                            </label>
                            <select
                              id={`status-${intent.id}`}
                              value={intent.status}
                              onChange={(e) =>
                                handleUpdateIntentionStatus(
                                  intent.id,
                                  e.target.value as IntentionStatus
                                )
                              }
                              className={`rounded-full border border-[#5A3418]/25 bg-[#FBF4E2] px-2.5 py-0.5 font-mono text-xs capitalize focus:border-[#5A3418] focus:outline-none ${
                                intent.status === 'stalled' || intent.status === 'shifted'
                                  ? 'text-[#B85D3B]'
                                  : 'text-[#425E3B]'
                              }`}
                            >
                              <option value="active">active</option>
                              <option value="stalled">stalled</option>
                              <option value="shifted">shifted</option>
                              <option value="completed">completed</option>
                            </select>
                            <button
                              type="button"
                              aria-label={`Delete intention ${intent.title}`}
                              onClick={() => handleDeleteIntention(intent.id)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5A3418]/70 hover:bg-[#B85D3B]/15 hover:text-[#B85D3B]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 border-t border-[#5A3418]/14 pt-3 text-xs sm:grid-cols-2">
                          <div>
                            <p className="font-mono text-[10.5px] uppercase text-[#5A3418]/75">
                              What Actually Happened
                            </p>
                            <p className="mt-1 leading-relaxed text-[#2A1C12]">
                              {intent.whatActuallyHappened}
                            </p>
                          </div>
                          <div>
                            <p className="font-mono text-[10.5px] uppercase text-[#5A3418]/75">
                              What Changed / Next
                            </p>
                            <p className="mt-1 leading-relaxed text-[#2A1C12]/80">
                              {intent.whatChanged}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <form
                    onSubmit={handleAddCheckIn}
                    className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-4"
                  >
                    <h4 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                      Log a Progress Check-in
                    </h4>

                    <div>
                      <label
                        htmlFor="checkin-intention-select"
                        className="block font-mono text-[11px] uppercase text-[#5A3418]/80"
                      >
                        Select Intention
                      </label>
                      <select
                        id="checkin-intention-select"
                        value={effectiveSelectedIntentionId}
                        onChange={(e) => setSelectedIntentionId(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] px-3 py-2 text-xs text-[#2A1C12] focus:border-[#5A3418] focus:outline-none"
                      >
                        {intentions.length === 0 ? (
                          <option value="">Create an intention above first</option>
                        ) : (
                          intentions.map((intent) => (
                            <option key={intent.id} value={intent.id}>
                              {intent.title}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="checkin-note-input"
                        className="block font-mono text-[11px] uppercase text-[#5A3418]/80"
                      >
                        What actually happened?
                      </label>
                      <textarea
                        id="checkin-note-input"
                        rows={3}
                        value={checkInNote}
                        onChange={(e) => {
                          setCheckInNote(e.target.value);
                          if (checkInError) setCheckInError('');
                        }}
                        placeholder="Example: Watched another tutorial video instead of writing my CSV script."
                        className="mt-1.5 w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] p-3 text-xs text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                      />
                    </div>

                    {checkInError && (
                      <p role="alert" className="text-xs text-[#B85D3B]">
                        {checkInError}
                      </p>
                    )}

                    {checkInNotice && (
                      <p className="rounded-xl border border-[#B8893E]/40 bg-[#F1D58A]/35 p-2.5 text-xs text-[#2A1C12]">
                        Check-in saved · {checkInNotice}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="btn-atelier btn-atelier-cocoa !min-h-[38px] !w-full !text-xs"
                    >
                      Record Check-in
                    </button>
                  </form>

                  <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-3">
                    <h4 className="font-mono text-xs font-medium uppercase tracking-wide text-[#5A3418]/75">
                      Recent Check-ins ({checkIns.length})
                    </h4>
                    {checkIns.length > 0 ? (
                      <ul className="divide-y divide-[#5A3418]/14 text-xs">
                        {checkIns.slice(0, 4).map((entry) => (
                          <li key={entry.id} className="py-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A3418]/75">
                              <span className="truncate font-medium text-[#2A1C12]">
                                {intentionTitleById.get(entry.intentionId) ?? entry.intentionId}
                              </span>
                              <span className="shrink-0 font-mono capitalize text-[#B85D3B]">
                                {entry.outcomeType} · {entry.date}
                              </span>
                            </div>
                            <p className="text-[#2A1C12]/75">{entry.note}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#2A1C12]/65">No check-ins logged yet.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 5. WEEKLY CONTEXT REVIEW */}
            {activeTab === 'review' && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-4">
                  <h4 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                    Recurring Themes This Week
                  </h4>
                  {weeklyReview.recurringThemes.length > 0 ? (
                    <ul className="divide-y divide-[#5A3418]/14">
                      {weeklyReview.recurringThemes.map((theme) => (
                        <li
                          key={theme.label}
                          className="flex items-center justify-between py-2.5 text-xs"
                        >
                          <span className="font-medium text-[#2A1C12]">{theme.label}</span>
                          <span className="rounded-full bg-[#F1D58A]/65 px-2.5 py-0.5 font-mono text-[#5A3418] tabular-nums">
                            {theme.count} mention{theme.count === 1 ? '' : 's'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2A1C12]/65">
                      Capture thoughts to surface recurring entities and themes.
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-4">
                  <h4 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                    Changing Priorities &amp; Signals
                  </h4>
                  {weeklyReview.changingPriorities.length > 0 ? (
                    <ul className="space-y-2.5 text-xs leading-relaxed text-[#2A1C12]/80">
                      {weeklyReview.changingPriorities.map((item, idx) => (
                        <li key={idx}>· {item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2A1C12]/65">
                      No stalled intentions or priority shifts flagged this week.
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-3">
                  <h4 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                    Unfinished Intentions ({weeklyReview.unfinishedIntentions.length})
                  </h4>
                  {weeklyReview.unfinishedIntentions.length > 0 ? (
                    <ul className="space-y-2 text-xs text-[#2A1C12]">
                      {weeklyReview.unfinishedIntentions.map((intent) => (
                        <li key={intent.id} className="flex items-center justify-between gap-4">
                          <span className="truncate">{intent.title}</span>
                          <span
                            className={`font-mono capitalize shrink-0 ${
                              intent.status === 'active' ? 'text-[#425E3B]' : 'text-[#B85D3B]'
                            }`}
                          >
                            {intent.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2A1C12]/65">
                      All tracked intentions are marked completed.
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-5 space-y-3">
                  <h4 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                    Decisions Worth Reviewing ({weeklyReview.decisionsToReview.length})
                  </h4>
                  {weeklyReview.decisionsToReview.length > 0 ? (
                    <ul className="space-y-2 text-xs leading-relaxed text-[#2A1C12]">
                      {weeklyReview.decisionsToReview.map((dec) => (
                        <li key={dec.id}>
                          <span className="font-mono text-[#5A3418]/75">{dec.createdAt} · </span>
                          {dec.content}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2A1C12]/65">
                      No decision records currently stored for review.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 6. MEMORY CONTROL */}
            {activeTab === 'control' && (
              <div className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1 max-w-md">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5A3418]/70" />
                    <label htmlFor="memory-search-input" className="sr-only">
                      Search stored memories
                    </label>
                    <input
                      id="memory-search-input"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search saved memories or entities..."
                      className="w-full rounded-full border border-[#5A3418]/25 bg-[#F4E9CF]/55 py-2 pl-9 pr-4 text-xs text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#5A3418]/18 bg-[#F4E9CF] p-1">
                    {(['all', 'thought', 'goal', 'decision', 'experience'] as const).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setControlCategory(cat)}
                          className={`rounded-full px-3 py-1 font-mono text-xs capitalize transition-colors ${
                            controlCategory === cat
                              ? 'bg-[#5A3418] text-[#FBF4E2] font-medium'
                              : 'text-[#5A3418] hover:bg-[#5A3418]/10'
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {filteredMemories.length === 0 ? (
                  <div className="rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55 p-10 text-center space-y-3">
                    <p className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                      {memories.length === 0 ? 'Your thought vault is empty' : 'No matching memory records found'}
                    </p>
                    <p className="text-xs text-[#2A1C12]/70">
                      {memories.length === 0
                        ? 'Fill in your first thought in Thought Capture to start lighting rooms in your Mindora house.'
                        : 'Clear your filter or capture a new thought to populate your Memory Control ledger.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setControlCategory('all');
                        if (memories.length === 0) onTabChange('capture');
                      }}
                      className="btn-atelier btn-atelier-cocoa !min-h-[38px] !px-4 !text-xs"
                    >
                      {memories.length === 0 ? 'Go to Thought Capture' : 'Clear Search Filter'}
                    </button>
                  </div>
                ) : (
                  <ul
                    className="divide-y divide-[#5A3418]/14 rounded-2xl border border-[#5A3418]/18 bg-[#F4E9CF]/55"
                    data-testid="memory-control-list"
                  >
                    {filteredMemories.map((mem) => (
                      <li key={mem.id} className="p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-mono text-xs text-[#5A3418]/75">
                            <span>{mem.id}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize font-medium text-[#5A3418]">
                              {mem.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{mem.createdAt}</span>
                            {mem.correctedByUser && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#425E3B]">Edited by you</span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Edit memory ${mem.id}`}
                              onClick={() => {
                                setEditingMemoryId(mem.id);
                                setEditMemoryDraft(mem.content);
                                setEditMemoryError('');
                              }}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs text-[#5A3418] hover:bg-[#5A3418]/10"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete memory ${mem.id}`}
                              onClick={() => handleDeleteMemory(mem.id)}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs text-[#5A3418]/80 hover:bg-[#B85D3B]/15 hover:text-[#B85D3B]"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </div>
                        </div>

                        {editingMemoryId === mem.id ? (
                          <div className="space-y-2 pt-1">
                            <textarea
                              aria-label={`Edit content for ${mem.id}`}
                              value={editMemoryDraft}
                              onChange={(e) => {
                                setEditMemoryDraft(e.target.value);
                                if (editMemoryError) setEditMemoryError('');
                              }}
                              rows={2}
                              className="w-full rounded-xl border border-[#5A3418]/25 bg-[#FBF4E2] p-2.5 text-xs text-[#2A1C12] focus:border-[#5A3418] focus:outline-none"
                            />
                            {editMemoryError && (
                              <p role="alert" className="text-xs text-[#B85D3B]">
                                {editMemoryError}
                              </p>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveMemoryEdit(mem.id)}
                                className="btn-atelier btn-atelier-cocoa !min-h-[30px] !px-3 !text-xs"
                              >
                                <Check className="h-3 w-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMemoryId(null);
                                  setEditMemoryError('');
                                }}
                                className="rounded-full border border-[#5A3418]/25 px-3 py-1 text-xs text-[#5A3418] hover:bg-[#5A3418]/10"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm leading-relaxed text-[#2A1C12]">
                            {mem.content}
                          </p>
                        )}

                        <p className="font-mono text-[11px] text-[#5A3418]/75">
                          Entities: {mem.entities.map((e) => e.label).join(' · ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
