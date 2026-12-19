import gsap from 'gsap';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  AuthUser,
  buildApiUrl,
  EnrolledPasskey,
  mindoraApi,
  ServerWorkspacePayload,
} from '../../lib/apiClient';
import { CheckInEntry, IntentionRecord, MemoryRecord } from '../../types/mindora';

const KEYLIGHT_STILL_URL =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/d889cba6-535c-450f-9b74-7270c0e01e9a.webp';
const NEURAL_VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_104303_0c6d60b2-9353-408e-9449-585108a22fb5.mp4';
const NEURAL_POSTER_URL =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/130837c4-0244-4f37-9c61-8d801d93fd29.jpg';

const TESTIMONIALS = [
  {
    quote:
      'Passkeys rolled out in one single afternoon. Every intention stays synced to our private vault.',
    name: 'Nora Lindqv',
    role: 'Co-founder, Tidewater',
    initials: 'NL',
    avatarClass: 'from-[#f6b6a0] to-[#8d6ab8]',
  },
  {
    quote:
      'Exactly the right mix of calm craft and strict memory ownership. Our reflections finally connect.',
    name: 'Soren Patel',
    role: 'Principal Architect, Meridian',
    initials: 'SP',
    avatarClass: 'from-[#9aa3b8] to-[#3c4256]',
  },
  {
    quote:
      'Watching our sky house expand room by room as new notes arrive makes planning feel genuinely human.',
    name: 'Clara Vance',
    role: 'Design Director, Northlight',
    initials: 'CV',
    avatarClass: 'from-[#ffb36b] to-[#5b6cd6]',
  },
];

interface LoginModalPageProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser | null;
  guestWorkspace: {
    memories: MemoryRecord[];
    intentions: IntentionRecord[];
    checkIns: CheckInEntry[];
  };
  litRoomsCount: number;
  stageName: string;
  onAuthSuccess: (user: AuthUser, workspace: ServerWorkspacePayload) => void;
  onUserUpdated: (user: AuthUser) => void;
  onWorkspaceCleared?: (workspace: ServerWorkspacePayload) => void;
  onSignedOut: () => void;
}

export const LoginModalPage: React.FC<LoginModalPageProps> = ({
  isOpen,
  onClose,
  currentUser,
  guestWorkspace,
  litRoomsCount,
  stageName,
  onAuthSuccess,
  onUserUpdated,
  onWorkspaceCleared,
  onSignedOut,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('Mac / Windows Hello Key');
  const [enrolledPasskeys, setEnrolledPasskeys] = useState<EnrolledPasskey[]>([]);

  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [activeLegalNote, setActiveLegalNote] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const parallaxBgRef = useRef<HTMLDivElement>(null);
  const parallaxCardRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(currentUser?.id ?? null);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (!isOpen) return;

    const nextUserId = currentUser?.id ?? null;
    const switchedAccount = nextUserId !== null && nextUserId !== prevUserIdRef.current;
    prevUserIdRef.current = nextUserId;

    if (justOpened || switchedAccount) {
      setErrorMsg(null);
      setInfoMsg(null);
      setPassword('');
    }

    if (nextUserId) {
      void mindoraApi.getPasskeys().then((res) => {
        if (res.ok && res.data) {
          setEnrolledPasskeys(res.data.passkeys);
        }
      });
    } else {
      setEnrolledPasskeys([]);
    }
  }, [isOpen, currentUser?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // GSAP 3D mouse parallax + WAAPI staggered entrance when opened
  useEffect(() => {
    if (!isOpen) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const panel = rightPanelRef.current;
    if (panel && 'animate' in panel) {
      const targets = panel.querySelectorAll<HTMLElement>('[data-enter-stagger]');
      targets.forEach((el, idx) => {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(14px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: 520,
            delay: 40 + idx * 45,
            easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
            fill: 'backwards',
          }
        );
      });
    }

    const stage = stageRef.current;
    if (!stage) return;

    const onMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;

      if (parallaxBgRef.current) {
        gsap.to(parallaxBgRef.current, {
          x: nx * -22,
          y: ny * -18,
          scale: 1.07,
          duration: 0.75,
          ease: 'power2.out',
        });
      }
      if (parallaxCardRef.current) {
        gsap.to(parallaxCardRef.current, {
          rotateY: nx * 5,
          rotateX: ny * -4,
          duration: 0.65,
          ease: 'power2.out',
        });
      }
    };

    const onLeave = () => {
      if (parallaxBgRef.current) {
        gsap.to(parallaxBgRef.current, { x: 0, y: 0, scale: 1.05, duration: 0.9, ease: 'power3.out' });
      }
      if (parallaxCardRef.current) {
        gsap.to(parallaxCardRef.current, { rotateY: 0, rotateX: 0, duration: 0.9, ease: 'power3.out' });
      }
    };

    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    return () => {
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, [isOpen, mode, currentUser]);

  if (!isOpen) return null;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (password.length < (mode === 'signup' ? 8 : 1)) {
      setErrorMsg(
        mode === 'signup'
          ? 'Please choose a password of at least 8 characters.'
          : 'Please enter your password.'
      );
      return;
    }

    setBusy('auth');
    try {
      const res =
        mode === 'signup'
          ? await mindoraApi.register({
              email: email.trim(),
              password,
              name: name.trim() || undefined,
              remember,
            })
          : await mindoraApi.login({
              identity: email.trim(),
              password,
              remember,
            });

      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not sign in. Please verify your credentials.');
        return;
      }

      setPassword('');
      onAuthSuccess(res.data.user, res.data.workspace);
      onClose();
    } finally {
      setBusy(null);
    }
  };

  const handlePasskeyLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('passkey');
    try {
      const res = await mindoraApi.loginWithPasskey(email.trim() || undefined, remember);
      if (!res.ok || !res.data) {
        setErrorMsg(
          res.error ||
            'Passkey verification was not completed. Register a passkey inside your account or use email + password below.'
        );
        return;
      }
      setPassword('');
      onAuthSuccess(res.data.user, res.data.workspace);
      onClose();
    } finally {
      setBusy(null);
    }
  };

  const handleRegisterPasskey = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('reg-passkey');
    try {
      const res = await mindoraApi.registerPasskey(passkeyLabel.trim() || 'Mindora Passkey');
      if (!res.ok) {
        setErrorMsg(res.error || 'Passkey enrollment did not finish.');
        return;
      }
      const [meRes, pkRes] = await Promise.all([
        mindoraApi.getSessionMe(),
        mindoraApi.getPasskeys(),
      ]);
      if (meRes.ok && meRes.data?.user) {
        onUserUpdated(meRes.data.user);
      }
      if (pkRes.ok && pkRes.data) {
        setEnrolledPasskeys(pkRes.data.passkeys);
      }
      setInfoMsg(`Passkey "${res.data?.label || passkeyLabel}" verified and bound to this device.`);
    } finally {
      setBusy(null);
    }
  };

  const handleRevokePasskey = async (id: string) => {
    setErrorMsg(null);
    setBusy(`del-pk-${id}`);
    try {
      const res = await mindoraApi.deletePasskey(id);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not remove passkey.');
        return;
      }
      setEnrolledPasskeys((prev) => prev.filter((p) => p.id !== id));
      const meRes = await mindoraApi.getSessionMe();
      if (meRes.ok && meRes.data?.user) {
        onUserUpdated(meRes.data.user);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleClearVault = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy('clear-vault');
    try {
      const res = await mindoraApi.resetWorkspace(false);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not clear vault.');
        return;
      }
      onWorkspaceCleared?.(res.data);
      setInfoMsg('Vault cleared. All thought boxes are now empty.');
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    setBusy('logout');
    try {
      await mindoraApi.logout();
      onSignedOut();
      setInfoMsg('Signed out securely. Your local browser preview remains active.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="font-sora fixed inset-0 z-[95] flex items-center justify-center bg-[#060914]/75 backdrop-blur-md p-0 sm:p-4 lg:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Mindora Sign In and Keylight Vault"
      onClick={onClose}
    >
      <div
        ref={stageRef}
        onClick={(e) => e.stopPropagation()}
        style={{ perspective: '1200px' }}
        className="relative flex flex-col lg:flex-row w-full max-w-[1360px] min-h-screen sm:min-h-[680px] sm:max-h-[92vh] sm:rounded-[22px] overflow-hidden bg-white shadow-[0_40px_110px_-20px_rgba(3,7,18,0.85)] border border-white/15"
      >
        {/* Close / Return button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#e5e5e5] bg-white/95 text-[#030712] shadow-sm transition hover:bg-[#f3f4f6] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* ========================= LEFT: 3D KEYLIGHT + NEURAL STAGE ========================= */}
        <aside
          aria-label="About Mindora Keylight Vault"
          className="relative flex-none lg:w-[44%] bg-[#0b0a1f] text-white flex flex-col justify-between overflow-hidden isolate px-6 py-7 sm:px-9 sm:py-8"
        >
          {/* Parallax 3D keyhole & fibre-optic motion background */}
          <div
            ref={parallaxBgRef}
            className="pointer-events-none absolute -inset-4 -z-20 will-change-transform"
            style={{ transform: 'scale(1.05)' }}
          >
            <img
              src={KEYLIGHT_STILL_URL}
              alt=""
              className="h-full w-full object-cover object-center opacity-95"
            />
            <video
              autoPlay
              loop
              muted
              playsInline
              poster={NEURAL_POSTER_URL}
              className="hidden sm:block absolute inset-0 h-full w-full object-cover mix-blend-screen opacity-30"
            >
              <source src={NEURAL_VIDEO_URL} type="video/mp4" />
            </video>
          </div>

          {/* Pure CSS breathing keyhole bloom + drifting cool haze (from Keylight spec) */}
          <div
            aria-hidden="true"
            className="keylight-bloom pointer-events-none absolute left-[54%] top-[4%] -z-10 h-[44%] w-[64%] blur-[10px] mix-blend-screen"
            style={{
              background:
                'radial-gradient(closest-side, rgba(255,170,72,0.58), rgba(255,120,40,0.2) 55%, transparent)',
            }}
          />
          <div
            aria-hidden="true"
            className="keylight-drift pointer-events-none absolute -left-[10%] top-[42%] -z-10 h-[52%] w-[120%] mix-blend-screen"
            style={{
              background:
                'radial-gradient(closest-side, rgba(70,120,255,0.34), transparent)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#070a1c]/35 via-transparent to-[#070a1c]/75"
          />

          {/* Top Bar: Wanderful .liquid-glass badge + Logo */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-sm">
                <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                  <circle cx="12" cy="9.5" r="4.8" stroke="#030712" strokeWidth="2.6" />
                  <rect x="10.7" y="13" width="2.6" height="8" rx="1.3" fill="#030712" />
                </svg>
              </span>
              <div className="leading-tight">
                <span className="block text-[20px] font-semibold tracking-[-0.025em] text-white">
                  keylight.
                </span>
                <span className="block font-mono text-[10px] uppercase tracking-[0.22em] text-white/65">
                  for Mindora
                </span>
              </div>
            </div>

            <div className="liquid-glass rounded-full px-3.5 py-1.5 text-[11px] font-medium text-white/95 inline-flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#F3B562]" />
              <span>
                {litRoomsCount} rooms lit · {stageName}
              </span>
            </div>
          </div>

          {/* Middle Copy + 3D perspective Frosted Testimonial Reel */}
          <div ref={parallaxCardRef} className="relative z-10 my-7 lg:my-6 will-change-transform">
            <div className="max-w-[360px]">
              <h2 className="text-[28px] sm:text-[32px] font-semibold leading-[1.16] tracking-[-0.03em] text-[#e5e6ee]">
                Unlock calmly. Grow without worry.
              </h2>
              <p className="mt-3 text-[15px] leading-[1.6] text-white/65">
                Sign in with a glance, not a guess. Your memories, intentions, and sky house stay sealed to you.
              </p>
            </div>

            {/* 42s infinite frosted glass marquee (pauses on hover) */}
            <div className="keylight-reel relative mt-7 overflow-hidden -mx-6 sm:-mx-9">
              <div className="keylight-reel-track gap-4 px-6 sm:px-9">
                {[...TESTIMONIALS, ...TESTIMONIALS].map((item, idx) => (
                  <figure
                    key={`${item.initials}-${idx}`}
                    className="w-[248px] flex-none rounded-[14px] border border-white/15 bg-[#0b0813]/50 p-5 backdrop-blur-xl flex flex-col justify-between min-h-[186px]"
                  >
                    <blockquote className="text-[13.5px] leading-[1.52] text-white/90">
                      “{item.quote}”
                    </blockquote>
                    <figcaption className="mt-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold tracking-[-0.03em] text-white/95 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11.5px] text-white/50 truncate">{item.role}</p>
                      </div>
                      <span
                        className={`h-8 w-8 flex-none rounded-full bg-gradient-to-br ${item.avatarClass} grid place-items-center text-[11px] font-semibold text-white ring-1 ring-white/20`}
                      >
                        {item.initials}
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Trusted Marks + Wanderful Security Row */}
          <div className="relative z-10 space-y-3.5 pt-2">
            <div className="flex items-center gap-3 text-[12px] text-white/80">
              <span className="h-px flex-1 bg-white/20" />
              <span className="whitespace-nowrap">Relied on by teams that build</span>
              <span className="h-px flex-1 bg-white/20" />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[14px] font-medium tracking-[-0.02em] text-[#c7d2fe]/60">
              <span className="font-bold">Meridian</span>
              <span>·</span>
              <span>Tidewater</span>
              <span>·</span>
              <span>Northlight</span>
              <span>·</span>
              <span>Kestrel</span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[12px] text-white/55 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-white/70" />
                <span>SQLite WAL · Scrypt + WebAuthn</span>
              </span>
              <span>© 2026 Mindora</span>
            </div>
          </div>
        </aside>

        {/* ========================= RIGHT: AUTH PANEL ========================= */}
        <div
          ref={rightPanelRef}
          className="flex-1 flex flex-col justify-between bg-white text-[#030712] px-6 py-8 sm:px-10 lg:px-14 overflow-y-auto"
        >
          <div className="my-auto mx-auto w-full max-w-[404px] py-2">
            {currentUser ? (
              /* ----------------- ALREADY SIGNED IN VAULT VIEW ----------------- */
              <div className="space-y-5">
                <div data-enter-stagger>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf5] px-3 py-1 text-[11.5px] font-medium text-[#065f46] border border-[#a7f3d0]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Active Encrypted Session</span>
                  </span>
                  <h2 className="mt-3 text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#030712] leading-tight">
                    Welcome, {currentUser.name}
                  </h2>
                  <p className="mt-1 text-[15px] text-[#4a4d54]">{currentUser.email}</p>
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">
                    {infoMsg}
                  </div>
                )}

                <div
                  data-enter-stagger
                  className="grid grid-cols-3 gap-2.5 rounded-xl border border-[#e5e5e5] bg-[#f9fafb] p-3.5 text-center"
                >
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.1em] text-[#6b7280]">Memories</p>
                    <p className="mt-0.5 text-[20px] font-semibold text-[#030712]">
                      {guestWorkspace.memories.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.1em] text-[#6b7280]">Sky Rooms</p>
                    <p className="mt-0.5 text-[20px] font-semibold text-[#030712]">{litRoomsCount}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.1em] text-[#6b7280]">Passkeys</p>
                    <p className="mt-0.5 text-[20px] font-semibold text-[#030712]">
                      {currentUser.passkeyCount}
                    </p>
                  </div>
                </div>

                {/* Register new WebAuthn Passkey */}
                <div
                  data-enter-stagger
                  className="rounded-xl border border-[#e5e5e5] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#030712] inline-flex items-center gap-2">
                      <Fingerprint className="h-4 w-4 text-[#3b4fd8]" />
                      <span>Bind Device Passkey</span>
                    </span>
                    <span className="rounded-md bg-[#3b4fd8] px-2 py-0.5 text-[11px] font-medium text-white">
                      WebAuthn P-256
                    </span>
                  </div>
                  <input
                    type="text"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    placeholder="Key label (e.g. Laptop Touch ID)"
                    className="h-9 w-full rounded-lg border border-[#e5e5e5] px-3 text-[13.5px] text-[#030712] focus:border-[#030712] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleRegisterPasskey}
                    className="neural-cta h-10 w-full px-4 text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Fingerprint className="h-4 w-4" />
                    <span>
                      {busy === 'reg-passkey' ? 'Waiting for authenticator…' : 'Register passkey for instant unlock'}
                    </span>
                  </button>
                </div>

                {enrolledPasskeys.length > 0 && (
                  <div data-enter-stagger className="rounded-xl border border-[#e5e5e5] p-3.5 space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#6b7280]">
                      Enrolled Device Passkeys ({enrolledPasskeys.length})
                    </p>
                    <ul className="divide-y divide-[#f3f4f6]">
                      {enrolledPasskeys.map((pk) => (
                        <li key={pk.id} className="flex items-center justify-between gap-2 py-2 text-[12.5px]">
                          <div className="min-w-0">
                            <p className="font-medium text-[#030712] truncate">{pk.label}</p>
                            <p className="text-[11px] text-[#6b7280]">Added {pk.createdAt.slice(0, 10)}</p>
                          </div>
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => handleRevokePasskey(pk.id)}
                            aria-label={`Remove passkey ${pk.label}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#6b7280] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div data-enter-stagger className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={buildApiUrl('/api/workspace/export')}
                    download="mindora-context-export.json"
                    className="flex-1 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] font-medium text-[#030712] shadow-xs hover:bg-[#f9fafb]"
                  >
                    <Download className="h-4 w-4" />
                    <span>Export JSON</span>
                  </a>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleClearVault}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] font-medium text-[#030712] hover:bg-[#f9fafb] cursor-pointer"
                  >
                    <span>Empty Vault</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleLogout}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{busy === 'logout' ? 'Signing out…' : 'Sign out'}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* ----------------- SIGN IN / CREATE SPACE FORM ----------------- */
              <div>
                <div data-enter-stagger>
                  <h2 className="text-[30px] sm:text-[32px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#030712]">
                    {mode === 'signin' ? 'Hello again!' : 'Create your space.'}
                  </h2>
                  <p className="mt-1 text-[16px] text-[#4a4d54]">
                    {mode === 'signin'
                      ? 'Sign in to carry on with your memories and house.'
                      : 'Every thought expands your 3D hall and private SQLite vault.'}
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700"
                  >
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] text-blue-900">
                    {infoMsg}
                  </div>
                )}

                {mode === 'signin' && (
                  <div data-enter-stagger className="mt-6">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={handlePasskeyLogin}
                      className="flex h-11 w-full items-center gap-3 rounded-lg bg-[#030712] px-4 text-left text-[14.5px] font-medium text-[#f9fafb] transition hover:bg-[#111827] cursor-pointer disabled:opacity-60"
                    >
                      <Fingerprint className="h-5 w-5 flex-none text-white" />
                      <span className="flex-1">
                        {busy === 'passkey' ? 'Verifying passkey…' : 'Unlock using a passkey'}
                      </span>
                      <span className="rounded-md bg-[#3b4fd8] px-2 py-0.5 text-[11.5px] font-medium text-[#eef0ff]">
                        Most secure
                      </span>
                    </button>

                    <div className="my-5 flex items-center gap-4 text-[13.5px] text-[#4a4d54]">
                      <span className="h-px flex-1 bg-[#e5e5e5]" />
                      <span>Or use your password</span>
                      <span className="h-px flex-1 bg-[#e5e5e5]" />
                    </div>
                  </div>
                )}

                <form onSubmit={handlePasswordSubmit} className="space-y-4 mt-5">
                  {mode === 'signup' && (
                    <div data-enter-stagger>
                      <label htmlFor="mindora-auth-name" className="block text-[13.5px] text-[#4a4d54]">
                        Your name
                      </label>
                      <div className="relative mt-1.5">
                        <UserIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4e5157]" />
                        <input
                          id="mindora-auth-name"
                          type="text"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Clara Vance"
                          className="h-9 w-full rounded-lg border border-[#e5e5e5] bg-white pl-9 pr-3 text-[14px] text-[#030712] shadow-xs outline-none transition focus:border-[#a3a3a3] focus:ring-2 focus:ring-[#a3a3a3]/25"
                        />
                      </div>
                    </div>
                  )}

                  <div data-enter-stagger>
                    <label htmlFor="mindora-auth-email" className="block text-[13.5px] text-[#4a4d54]">
                      Email address
                    </label>
                    <div className="relative mt-1.5">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4e5157]" />
                      <input
                        id="mindora-auth-email"
                        type="email"
                        required
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="h-9 w-full rounded-lg border border-[#e5e5e5] bg-white pl-9 pr-3 text-[14px] text-[#030712] shadow-xs outline-none transition focus:border-[#a3a3a3] focus:ring-2 focus:ring-[#a3a3a3]/25"
                      />
                    </div>
                  </div>

                  <div data-enter-stagger>
                    <label htmlFor="mindora-auth-password" className="block text-[13.5px] text-[#4a4d54]">
                      Password {mode === 'signup' && <span className="text-[12px] text-[#6b7280]">(min 8 characters)</span>}
                    </label>
                    <div className="relative mt-1.5">
                      <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4e5157]" />
                      <input
                        id="mindora-auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'Create a strong key' : '••••••••'}
                        className="h-9 w-full rounded-lg border border-[#e5e5e5] bg-white pl-9 pr-10 text-[14px] text-[#030712] shadow-xs outline-none transition focus:border-[#a3a3a3] focus:ring-2 focus:ring-[#a3a3a3]/25"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-md text-[#4e5157] hover:bg-[#f3f4f6] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div data-enter-stagger className="flex items-center justify-between gap-3 pt-0.5 text-[13.5px]">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-[#030712]">
                      <span className="relative inline-flex h-4 w-4 items-center justify-center">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                          className="peer sr-only"
                        />
                        <span className="h-4 w-4 rounded border border-[#d4d4d8] bg-white peer-checked:border-[#030712] peer-checked:bg-[#030712] transition" />
                        <Check className="pointer-events-none absolute h-2.5 w-2.5 text-white opacity-0 peer-checked:opacity-100" />
                      </span>
                      <span>Remember me (30d)</span>
                    </label>

                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() =>
                          setInfoMsg(
                            'If you added memories locally before registering, switch to "Create your space" below to start a persisted SQLite vault.'
                          )
                        }
                        className="font-medium text-[#030712] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Forgot your key?
                      </button>
                    )}
                  </div>

                  {mode === 'signup' && (
                    <p
                      data-enter-stagger
                      className="rounded-lg border border-[#e5e5e5] bg-[#f9fafb] px-3 py-2.5 text-[12.5px] text-[#4a4d54]"
                    >
                      Your personal Mindora vault opens clean with empty thought boxes — fill in your thoughts once signed in.
                    </p>
                  )}

                  <div data-enter-stagger className="pt-1">
                    <button
                      type="submit"
                      disabled={busy !== null}
                      className="neural-cta h-10 w-full px-4 text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <span>
                        {busy === 'auth'
                          ? mode === 'signup'
                            ? 'Sealing your vault…'
                            : 'Unlocking hall…'
                          : mode === 'signup'
                            ? 'Create private space'
                            : 'Sign in'}
                      </span>
                    </button>
                  </div>
                </form>

                <p data-enter-stagger className="mt-6 text-center text-[13.5px] text-[#4a4d54]">
                  {mode === 'signin' ? (
                    <>
                      No Mindora space yet?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setInfoMsg(null);
                          setMode('signup');
                        }}
                        className="font-semibold text-[#030712] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Open a free space
                      </button>
                    </>
                  ) : (
                    <>
                      Already have a vault?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setInfoMsg(null);
                          setMode('signin');
                        }}
                        className="font-semibold text-[#030712] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Sign in instead
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Footer links (Keylight spec) */}
          <footer className="pt-6 text-center space-y-2">
            {activeLegalNote && (
              <p className="text-[12px] text-[#4a4d54] max-w-[360px] mx-auto bg-[#f9fafb] border border-[#e5e5e5] rounded-lg px-3 py-2">
                {activeLegalNote}
              </p>
            )}
            <div className="flex items-center justify-center gap-3 text-[13px] text-[#4a4d54]">
              <button
                type="button"
                onClick={() =>
                  setActiveLegalNote('Terms: You retain complete ownership of all memories, intentions, and exports.')
                }
                className="hover:text-[#030712] cursor-pointer"
              >
                Terms
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() =>
                  setActiveLegalNote(
                    'Privacy: Passwords use Scrypt (N=16384), sessions use SHA-256 HttpOnly cookies, and no external training ever runs.'
                  )
                }
                className="hover:text-[#030712] cursor-pointer"
              >
                Privacy
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() =>
                  setActiveLegalNote(
                    'Support: Export your complete SQLite context ledger anytime from Account Vault or Workbench.'
                  )
                }
                className="hover:text-[#030712] cursor-pointer"
              >
                Support
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};
