import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AerisDiveExperience } from './components/aeris/AerisDiveExperience';
import { LoginModalPage } from './components/auth/LoginModalPage';
import { ContextLedgerDrawer, LedgerPinItem } from './components/hero/ContextLedgerDrawer';
import { HallViewMode, HeroSection } from './components/hero/HeroSection';
import { MemoryInspectionModal } from './components/hero/MemoryInspectionModal';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { InteractiveWorkbench } from './components/preview/InteractiveWorkbench';
import { ContextLoopSection } from './components/sections/ContextLoopSection';
import { FeaturesFanSection } from './components/sections/FeaturesFanSection';
import { PrivacyAndAccessSection } from './components/sections/PrivacyAndAccessSection';
import { MemoryFolio } from './data/memoryHall';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from './data/mindoraBlueprint';
import {
  AuthUser,
  mindoraApi,
  SerializedLedgerPin,
  ServerWorkspacePayload,
} from './lib/apiClient';
import { extractStructuredCapture } from './lib/contextEngine';
import { buildDynamicHallFolios, buildHouseExpansionState } from './lib/houseGrowth';
import { clearWorkbenchState } from './lib/workbenchStorage';
import {
  CheckInEntry,
  IntentionRecord,
  MemoryCategory,
  MemoryRecord,
  WorkbenchTab,
} from './types/mindora';

export default function App() {
  const [activeWorkbenchTab, setActiveWorkbenchTab] =
    useState<WorkbenchTab>('capture');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Guests see read-only sample preview and cannot save thoughts before sign-in
  const [memories, setMemories] = useState<MemoryRecord[]>(INITIAL_MEMORIES);
  const [intentions, setIntentions] = useState<IntentionRecord[]>(INITIAL_INTENTIONS);
  const [checkIns, setCheckIns] = useState<CheckInEntry[]>(INITIAL_CHECKINS);

  useEffect(() => {
    clearWorkbenchState();
  }, []);

  const houseExpansion = useMemo(
    () => buildHouseExpansionState(memories, intentions, checkIns),
    [memories, intentions, checkIns]
  );

  const dynamicFolios = useMemo(
    () => buildDynamicHallFolios(memories, intentions, checkIns),
    [memories, intentions, checkIns]
  );

  const handleQuickAddMemory = useCallback(
    (content: string, category: MemoryCategory) => {
      if (!currentUser) {
        setAuthModalOpen(true);
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const created = extractStructuredCapture(content, category, intentions, today);
      setMemories((prev) => [created, ...prev]);

      void mindoraApi.createMemory(content, category).then((res) => {
        if (res.ok && res.data?.memory) {
          const srvMem = res.data.memory;
          setMemories((prev) => prev.map((m) => (m.id === created.id ? srvMem : m)));
        } else {
          setMemories((prev) => prev.filter((m) => m.id !== created.id));
          if (res.status === 401) {
            setCurrentUser(null);
            setAuthModalOpen(true);
          }
        }
      });
    },
    [intentions, currentUser]
  );

  const [inspectedFolio, setInspectedFolio] = useState<MemoryFolio | null>(null);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [badgePopping, setBadgePopping] = useState(false);
  const [locateFolioIndex, setLocateFolioIndex] = useState<number | null>(null);
  const [hallModeRequest, setHallModeRequest] = useState<HallViewMode | null>(null);
  const [listViewOpen, setListViewOpen] = useState(false);
  const [aerisFullscreen, setAerisFullscreen] = useState(false);

  const [ledgerItems, setLedgerItems] = useState<LedgerPinItem[]>(() => [
    {
      folio: dynamicFolios[0],
      lens: 'Remembered Facts',
      horizon: '30 Days',
      frameStyle: 'Brass Mat',
      quantity: 1,
    },
  ]);

  const serializeLedger = useCallback(
    (items: LedgerPinItem[]): SerializedLedgerPin[] =>
      items.map((item, idx) => ({
        id: `pin-${idx + 1}-${item.folio.id}`,
        folioId: item.folio.id,
        lens: item.lens,
        horizon: item.horizon,
        frameStyle: item.frameStyle,
        quantity: item.quantity,
      })),
    []
  );

  const lastSyncedLedgerRef = useRef<string>(
    JSON.stringify([
      {
        folioId: dynamicFolios[0]?.id,
        lens: 'Remembered Facts',
        horizon: '30 Days',
        frameStyle: 'Brass Mat',
        quantity: 1,
      },
    ])
  );

  const applyWorkspacePayload = useCallback(
    (ws: ServerWorkspacePayload) => {
      setMemories(ws.memories);
      setIntentions(ws.intentions);
      setCheckIns(ws.checkIns);

      if (ws.ledgerPins && ws.ledgerPins.length > 0) {
        const rebuiltFolios = buildDynamicHallFolios(
          ws.memories,
          ws.intentions,
          ws.checkIns
        );
        const mappedPins: LedgerPinItem[] = ws.ledgerPins
          .map((pin) => {
            const foundFolio =
              rebuiltFolios.find((f) => f.id === pin.folioId) ?? rebuiltFolios[0];
            if (!foundFolio) return null;
            return {
              folio: foundFolio,
              lens: pin.lens,
              horizon: pin.horizon,
              frameStyle: pin.frameStyle,
              quantity: pin.quantity,
            };
          })
          .filter((item): item is LedgerPinItem => item !== null);

        if (mappedPins.length > 0) {
          lastSyncedLedgerRef.current = JSON.stringify(
            mappedPins.map((p) => ({
              folioId: p.folio.id,
              lens: p.lens,
              horizon: p.horizon,
              frameStyle: p.frameStyle,
              quantity: p.quantity,
            }))
          );
          setLedgerItems(mappedPins);
        }
      } else {
        lastSyncedLedgerRef.current = JSON.stringify([]);
        setLedgerItems([]);
      }
    },
    []
  );

  // Restore active backend session cookie on boot (gracefully skips in static mode)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const me = await mindoraApi.getSessionMe();
      if (cancelled || !me.ok || !me.data?.authenticated || !me.data.user) {
        return;
      }
      setCurrentUser(me.data.user);
      const ws = await mindoraApi.getWorkspace();
      if (!cancelled && ws.ok && ws.data) {
        applyWorkspacePayload(ws.data);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyWorkspacePayload]);

  // Persist curated ledger pin changes to SQLite when authenticated
  useEffect(() => {
    if (!currentUser) return;
    const comparable = ledgerItems.map((p) => ({
      folioId: p.folio.id,
      lens: p.lens,
      horizon: p.horizon,
      frameStyle: p.frameStyle,
      quantity: p.quantity,
    }));
    const serialized = JSON.stringify(comparable);
    if (serialized === lastSyncedLedgerRef.current) return;
    lastSyncedLedgerRef.current = serialized;
    void mindoraApi.saveLedger(serializeLedger(ledgerItems));
  }, [currentUser, ledgerItems, serializeLedger]);

  const triggerBadgePop = useCallback(() => {
    setBadgePopping(true);
    window.setTimeout(() => setBadgePopping(false), 480);
  }, []);

  const handlePinToLedger = useCallback(
    ({
      folio,
      lens,
      horizon,
      frameStyle,
      quantity,
    }: {
      folio: MemoryFolio;
      lens: string;
      horizon: string;
      frameStyle: string;
      quantity: number;
    }) => {
      setLedgerItems((prev) => {
        const existingIdx = prev.findIndex(
          (item) =>
            item.folio.id === folio.id &&
            item.lens === lens &&
            item.horizon === horizon
        );
        if (existingIdx >= 0) {
          return prev.map((item, idx) =>
            idx === existingIdx
              ? { ...item, quantity: Math.min(9, item.quantity + quantity) }
              : item
          );
        }
        return [{ folio, lens, horizon, frameStyle, quantity }, ...prev];
      });
      triggerBadgePop();
    },
    [triggerBadgePop]
  );

  const handlePinQuickFolio = useCallback(
    (folio: MemoryFolio) => {
      handlePinToLedger({
        folio,
        lens: 'Remembered Facts',
        horizon: '30 Days',
        frameStyle: 'Brass Mat',
        quantity: 1,
      });
    },
    [handlePinToLedger]
  );

  const handleUpdateLedgerQty = useCallback((index: number, delta: number) => {
    setLedgerItems((prev) =>
      prev
        .map((item, idx) =>
          idx === index ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const handleRemoveLedgerItem = useCallback((index: number) => {
    setLedgerItems((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleExportLedgerJson = useCallback(() => {
    const payload = JSON.stringify(
      ledgerItems.map((item) => ({
        code: item.folio.code,
        title: item.folio.title,
        category: item.folio.category,
        date: item.folio.date,
        lens: item.lens,
        horizon: item.horizon,
        weight: item.quantity,
        summary: item.folio.summary,
        entities: item.folio.entities,
      })),
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mindora-curated-ledger.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [ledgerItems]);

  const handleJumpWorkbench = useCallback((tab: WorkbenchTab) => {
    setHallModeRequest('hall');
    setInspectedFolio(null);
    setActiveWorkbenchTab(tab);
    const el = document.getElementById('workspace');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const totalLedgerCount = ledgerItems.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <div className="min-h-screen bg-[#F4E9CF] text-[#2A1C12]">
      <div className="grain-paper" aria-hidden="true" />

      <Navbar
        folios={dynamicFolios}
        ledgerCount={totalLedgerCount}
        badgePopping={badgePopping}
        forceLightNav={listViewOpen}
        currentUser={currentUser}
        onReturnToHall={() => {
          setHallModeRequest('hall');
          setInspectedFolio(null);
          setAerisFullscreen(false);
        }}
        onOpenLedger={() => setLedgerOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSelectFolio={(f) => setInspectedFolio(f)}
        onJumpWorkbench={handleJumpWorkbench}
      />

      <main>
        <HeroSection
          folios={dynamicFolios}
          houseExpansion={houseExpansion}
          onOpenWorkbench={setActiveWorkbenchTab}
          onOpenFolio={(f) => setInspectedFolio(f)}
          onPinQuickFolio={handlePinQuickFolio}
          onOpenEndlessDive={() => setAerisFullscreen(true)}
          externalLocateFolio={locateFolioIndex}
          onLocateHandled={() => setLocateFolioIndex(null)}
          externalModeRequest={hallModeRequest}
          onModeRequestHandled={() => setHallModeRequest(null)}
          onListOpenChange={setListViewOpen}
        />
        {!aerisFullscreen && (
          <AerisDiveExperience
            mode="embedded"
            houseExpansion={houseExpansion}
            isAuthenticated={Boolean(currentUser)}
            authSessionKey={currentUser?.id ?? 'guest'}
            onRequireAuth={() => setAuthModalOpen(true)}
            onQuickAddMemory={handleQuickAddMemory}
            onRequestFullscreen={() => setAerisFullscreen(true)}
            onJumpWorkbench={handleJumpWorkbench}
          />
        )}
        <ContextLoopSection />
        <FeaturesFanSection onSelectFeature={setActiveWorkbenchTab} />
        <InteractiveWorkbench
          activeTab={activeWorkbenchTab}
          onTabChange={setActiveWorkbenchTab}
          memories={memories}
          setMemories={setMemories}
          intentions={intentions}
          setIntentions={setIntentions}
          checkIns={checkIns}
          setCheckIns={setCheckIns}
          isAuthenticated={Boolean(currentUser)}
          authSessionKey={currentUser?.id ?? 'guest'}
          onRequireAuth={() => setAuthModalOpen(true)}
        />
        <PrivacyAndAccessSection />
      </main>

      <Footer />

      <MemoryInspectionModal
        folio={inspectedFolio}
        folios={dynamicFolios}
        ledgerCount={totalLedgerCount}
        onClose={() => setInspectedFolio(null)}
        onLocateInHall={(idx) => {
          setLocateFolioIndex(idx);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPinToLedger={(payload) => {
          handlePinToLedger(payload);
          setLedgerOpen(true);
        }}
        onSelectFolio={(f) => setInspectedFolio(f)}
        onJumpWorkbench={handleJumpWorkbench}
        onOpenLedgerDrawer={() => setLedgerOpen(true)}
      />

      <ContextLedgerDrawer
        open={ledgerOpen}
        items={ledgerItems}
        onClose={() => setLedgerOpen(false)}
        onUpdateQty={handleUpdateLedgerQty}
        onRemoveItem={handleRemoveLedgerItem}
        onExportJson={handleExportLedgerJson}
        onOpenCollection={() => {
          setHallModeRequest('list');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onJumpWorkbench={handleJumpWorkbench}
      />

      {aerisFullscreen && (
        <AerisDiveExperience
          mode="fullscreen"
          houseExpansion={houseExpansion}
          isAuthenticated={Boolean(currentUser)}
          authSessionKey={currentUser?.id ?? 'guest'}
          onRequireAuth={() => setAuthModalOpen(true)}
          onQuickAddMemory={handleQuickAddMemory}
          onExitFullscreen={() => setAerisFullscreen(false)}
          onJumpWorkbench={handleJumpWorkbench}
        />
      )}

      <LoginModalPage
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        currentUser={currentUser}
        guestWorkspace={{ memories, intentions, checkIns }}
        litRoomsCount={houseExpansion.litRooms}
        stageName={houseExpansion.stageName}
        onAuthSuccess={(user, workspace) => {
          setCurrentUser(user);
          applyWorkspacePayload(workspace);
        }}
        onUserUpdated={(user) => setCurrentUser(user)}
        onWorkspaceCleared={(workspace) => applyWorkspacePayload(workspace)}
        onSignedOut={() => {
          setCurrentUser(null);
          setMemories(INITIAL_MEMORIES);
          setIntentions(INITIAL_INTENTIONS);
          setCheckIns(INITIAL_CHECKINS);
          const fallbackFolios = buildDynamicHallFolios(
            INITIAL_MEMORIES,
            INITIAL_INTENTIONS,
            INITIAL_CHECKINS
          );
          setLedgerItems(
            fallbackFolios[0]
              ? [
                  {
                    folio: fallbackFolios[0],
                    lens: 'Remembered Facts',
                    horizon: '30 Days',
                    frameStyle: 'Brass Mat',
                    quantity: 1,
                  },
                ]
              : []
          );
        }}
      />
    </div>
  );
}
