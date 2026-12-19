import { useCallback, useEffect, useMemo, useState } from 'react';
import { AerisDiveExperience } from './components/aeris/AerisDiveExperience';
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
import { extractStructuredCapture } from './lib/contextEngine';
import { buildDynamicHallFolios, buildHouseExpansionState } from './lib/houseGrowth';
import { loadInitialWorkbenchState, saveWorkbenchState } from './lib/workbenchStorage';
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

  const initialData = useMemo(() => loadInitialWorkbenchState(), []);
  const [memories, setMemories] = useState<MemoryRecord[]>(initialData.memories);
  const [intentions, setIntentions] = useState<IntentionRecord[]>(initialData.intentions);
  const [checkIns, setCheckIns] = useState<CheckInEntry[]>(initialData.checkIns);

  useEffect(() => {
    saveWorkbenchState(memories, intentions, checkIns);
  }, [memories, intentions, checkIns]);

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
      const today = new Date().toISOString().slice(0, 10);
      const created = extractStructuredCapture(content, category, intentions, today);
      setMemories((prev) => [created, ...prev]);
    },
    [intentions]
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
        onReturnToHall={() => {
          setHallModeRequest('hall');
          setInspectedFolio(null);
          setAerisFullscreen(false);
        }}
        onOpenLedger={() => setLedgerOpen(true)}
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
          onQuickAddMemory={handleQuickAddMemory}
          onExitFullscreen={() => setAerisFullscreen(false)}
          onJumpWorkbench={handleJumpWorkbench}
        />
      )}
    </div>
  );
}
