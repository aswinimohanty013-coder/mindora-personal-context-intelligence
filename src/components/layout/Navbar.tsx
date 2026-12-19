import { useEffect, useMemo, useState } from 'react';
import { Bookmark, KeyRound, Search, X } from 'lucide-react';
import { MemoryFolio } from '../../data/memoryHall';
import type { AuthUser } from '../../lib/apiClient';
import { WorkbenchTab } from '../../types/mindora';

const NAV_LINKS = [
  { href: '#top', label: '3D Hall' },
  { href: '#context-dive', label: 'Context Dive' },
  { href: '#context-loop', label: 'Context Loop' },
  { href: '#features', label: 'Engine' },
  { href: '#workspace', label: 'Workspace' },
  { href: '#privacy', label: 'Privacy' },
];

export function MindoraMark({ className = 'h-[22px] w-[22px]' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <g transform="rotate(-30 12 12)">
        <circle cx="7.3" cy="3.2" r="1.45" />
        <rect x="5.5" y="4.7" width="3.6" height="14.6" rx="1.8" />
        <rect x="14.9" y="4.7" width="3.6" height="14.6" rx="1.8" />
        <circle cx="16.7" cy="20.8" r="1.45" />
      </g>
    </svg>
  );
}

interface NavbarProps {
  folios: MemoryFolio[];
  ledgerCount: number;
  badgePopping: boolean;
  forceLightNav?: boolean;
  currentUser?: AuthUser | null;
  onReturnToHall?: () => void;
  onOpenLedger: () => void;
  onOpenAuth?: () => void;
  onSelectFolio: (folio: MemoryFolio) => void;
  onJumpWorkbench: (tab: WorkbenchTab) => void;
}

export function Navbar({
  folios,
  ledgerCount,
  badgePopping,
  forceLightNav = false,
  currentUser = null,
  onReturnToHall,
  onOpenLedger,
  onOpenAuth,
  onSelectFolio,
  onJumpWorkbench,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflowY = menuOpen ? 'hidden' : '';
    return () => {
      document.documentElement.style.overflowY = '';
    };
  }, [menuOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    const mq = window.matchMedia('(min-width: 901px)');
    const onViewportChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMenuOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    mq.addEventListener('change', onViewportChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      mq.removeEventListener('change', onViewportChange);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return folios.slice(0, 6);
    return folios.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.entities.some((e) => e.toLowerCase().includes(q))
    );
  }, [query, folios]);

  const useLightChrome = scrolled || menuOpen || forceLightNav;

  return (
    <>
      <header
        className={`fixed top-0 right-0 left-0 z-30 transition-all duration-300 ${
          scrolled || forceLightNav
            ? 'border-b border-[#5A3418]/16 bg-[#FBF4E2]/94 shadow-[0_6px_24px_rgba(42,28,18,0.08)] backdrop-blur-md'
            : 'bg-gradient-to-b from-[#2A1C12]/35 via-[#2A1C12]/12 to-transparent'
        }`}
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-[1fr_auto_auto] items-center gap-2 px-4 py-3.5 min-[901px]:grid-cols-[1fr_auto_1fr] min-[901px]:px-7 min-[901px]:py-3.5">
          {/* Left: Brand */}
          <a
            href="#top"
            aria-label="Mindora home"
            onClick={() => onReturnToHall?.()}
            className={`relative z-[80] inline-flex items-center gap-2.5 justify-self-start font-serif-editorial text-[20px] font-medium tracking-[-0.015em] transition-colors ${
              useLightChrome ? 'text-[#5A3418]' : 'text-[#FBF4E2] drop-shadow-sm'
            }`}
          >
            <MindoraMark className="h-[20px] w-[20px]" />
            <span>
              Mindora
              <span className={useLightChrome ? 'text-[#5A3418]/60' : 'text-[#FBF4E2]/70'}>
                .ai
              </span>
            </span>
          </a>

          {/* Center: Maison Levain Cream Pill Bar */}
          <nav
            id="site-nav"
            aria-label="Primary"
            className="atelier-pill-bar hidden items-center gap-1 rounded-full p-1 justify-self-center min-[901px]:flex"
          >
            {NAV_LINKS.map((link, idx) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => onReturnToHall?.()}
                className={`rounded-full px-4 py-1.5 font-archivo-label text-[13.5px] whitespace-nowrap transition-colors ${
                  idx === 0 && !scrolled && !forceLightNav
                    ? 'bg-[#5A3418] text-[#FBF4E2]'
                    : 'text-[#5A3418] hover:bg-[#5A3418]/10 hover:text-[#2A1C12]'
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Right: Search Pill + Your Ledger Pill with Butter Badge + Mobile Menu */}
          <div className="relative z-[80] flex items-center gap-2.5 justify-self-end">
            {/* Lanterns Search Pill */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search memories and folios"
              className={`hidden h-[36px] items-center gap-3 rounded-full border px-3.5 text-xs transition-colors min-[1040px]:inline-flex ${
                scrolled
                  ? 'border-[#5A3418]/25 bg-[#F4E9CF] text-[#5A3418] hover:border-[#5A3418]'
                  : 'border-[#FBF4E2]/35 bg-[#FBF4E2]/92 text-[#2A1C12] hover:bg-[#FBF4E2]'
              }`}
            >
              <Search className="h-3.5 w-3.5 text-[#5A3418]/75" />
              <span className="text-[#2A1C12]/65">Search…</span>
              <kbd className="rounded border border-[#5A3418]/20 bg-[#FBF4E2] px-1.5 py-0.5 font-mono text-[10px] text-[#5A3418]/80">
                ⌘K
              </kbd>
            </button>

            {/* Keylight / Mindora Account Sign-In */}
            {onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                aria-label={currentUser ? `Manage account (${currentUser.name})` : 'Sign in to Mindora'}
                className={`inline-flex h-[38px] items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                  scrolled || forceLightNav
                    ? 'border-[#5A3418]/28 bg-[#F4E9CF] text-[#5A3418] hover:border-[#5A3418]'
                    : 'border-[#FBF4E2]/40 bg-[#FBF4E2]/92 text-[#2A1C12] hover:bg-[#FBF4E2]'
                }`}
              >
                {currentUser ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                    <span className="max-w-[96px] truncate">
                      {currentUser.name.split(' ')[0] || 'Vault'}
                    </span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5 text-[#5A3418]" />
                    <span className="hidden sm:inline">Sign in</span>
                  </>
                )}
              </button>
            )}

            {/* Maison Levain Box / Context Ledger Pill */}
            <button
              type="button"
              onClick={onOpenLedger}
              aria-label={`Open Your Ledger (${ledgerCount} items)`}
              className="btn-atelier btn-atelier-cocoa !min-h-[38px] !px-4 !text-[13px]"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Your Ledger</span>
              <span
                className={`grid h-6 min-w-6 place-items-center rounded-full bg-[#F1D58A] px-1.5 font-mono text-[11px] font-bold text-[#2A1C12] tabular-nums ${
                  badgePopping ? 'animate-badge-pop' : ''
                }`}
              >
                {ledgerCount}
              </span>
            </button>

            <button
              type="button"
              aria-controls="mobile-nav-drawer"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="grid h-[38px] w-[38px] place-items-center rounded-full border border-[#5A3418]/25 bg-[#FBF4E2]/92 text-[#5A3418] transition-colors hover:bg-[#FBF4E2] min-[901px]:hidden"
            >
              <span className="flex flex-col gap-[4.5px]">
                <span
                  className={`block h-[1.5px] w-4 rounded-[1px] bg-[#5A3418] transition-transform duration-200 ${
                    menuOpen ? 'translate-y-[6px] rotate-45' : ''
                  }`}
                />
                <span
                  className={`block h-[1.5px] w-4 rounded-[1px] bg-[#5A3418] transition-opacity duration-200 ${
                    menuOpen ? 'opacity-0' : ''
                  }`}
                />
                <span
                  className={`block h-[1.5px] w-4 rounded-[1px] bg-[#5A3418] transition-transform duration-200 ${
                    menuOpen ? '-translate-y-[6px] -rotate-45' : ''
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Warm Cream Menu Drawer */}
      <div
        id="mobile-nav-drawer"
        aria-hidden={!menuOpen}
        className={`fixed inset-0 z-40 transition-all duration-300 min-[901px]:hidden ${
          menuOpen ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'
        }`}
      >
        <div
          className="absolute inset-0 bg-[#F4E9CF]/95 backdrop-blur-xl"
          onClick={() => setMenuOpen(false)}
        />
        <nav
          aria-label="Mobile navigation"
          className="relative z-10 flex h-full flex-col items-center justify-center gap-3 px-6 pt-20 pb-10"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="btn-atelier btn-atelier-cream !h-12 !w-full !max-w-xs !text-[16px]"
            >
              {link.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setSearchOpen(true);
            }}
            className="btn-atelier btn-atelier-cocoa mt-2 !h-12 !w-full !max-w-xs !text-[15px]"
          >
            <Search className="h-4 w-4" />
            <span>Search Context Folios</span>
          </button>
          {onOpenAuth && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenAuth();
              }}
              className="btn-atelier btn-atelier-cream !h-12 !w-full !max-w-xs !text-[15px]"
            >
              <KeyRound className="h-4 w-4" />
              <span>{currentUser ? `Vault · ${currentUser.name}` : 'Sign in / Create Space'}</span>
            </button>
          )}
        </nav>
      </div>

      {/* Quick Search / Command Palette Modal */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search Mindora folios and workspace modules"
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#2A1C12]/40 px-4 pt-24 backdrop-blur-xs"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#5A3418]/25 bg-[#FBF4E2] text-[#2A1C12] shadow-[0_24px_60px_rgba(42,28,18,0.28)] animate-pop-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[#5A3418]/18 px-4 py-3.5">
              <Search className="h-4 w-4 text-[#5A3418]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search memory folios, entities, or modules..."
                className="w-full bg-transparent text-sm text-[#2A1C12] placeholder:text-[#2A1C12]/50 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="rounded-full p-1 text-[#5A3418] hover:bg-[#5A3418]/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[340px] divide-y divide-[#5A3418]/12 overflow-y-auto p-2">
              {searchResults.map((folio) => (
                <button
                  key={folio.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    onSelectFolio(folio);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-[#F4E9CF]"
                >
                  <div>
                    <p className="font-serif-editorial text-[15px] font-medium text-[#2A1C12]">
                      {folio.title}
                    </p>
                    <p className="text-xs text-[#2A1C12]/65">
                      {folio.category} · {folio.entities.join(', ')}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#F1D58A] px-2.5 py-0.5 font-mono text-[10.5px] text-[#2A1C12]">
                    {folio.code}
                  </span>
                </button>
              ))}
              {searchResults.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-[#2A1C12]/65">
                  No matching folios found. Try searching &quot;Python&quot;, &quot;Maya&quot;, or &quot;Privacy&quot;.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#5A3418]/15 bg-[#F4E9CF] px-4 py-2.5 text-[11px]">
              <span className="font-mono text-[#5A3418]/80">Jump to Workbench:</span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'capture', label: 'Capture' },
                    { id: 'graph', label: 'Graph' },
                    { id: 'ai', label: 'Contextual AI' },
                    { id: 'intentions', label: 'Intentions' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      onJumpWorkbench(item.id);
                    }}
                    className="rounded-full border border-[#5A3418]/25 bg-[#FBF4E2] px-2.5 py-0.5 font-mono text-[10.5px] text-[#5A3418] hover:bg-[#5A3418] hover:text-[#FBF4E2]"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
