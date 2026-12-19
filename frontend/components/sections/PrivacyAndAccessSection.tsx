import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { PRIVACY_PROMISES } from '../../data/mindoraBlueprint';
import { mindoraApi } from '../../lib/apiClient';
import { validateWaitlistEmail } from '../../lib/contextEngine';

const WAITLIST_KEY = 'mindora_waitlist_submission_v1';

interface WaitlistRecord {
  email: string;
  primaryUse: string;
  submittedAt: string;
}

export function PrivacyAndAccessSection() {
  const [email, setEmail] = useState('');
  const [primaryUse, setPrimaryUse] = useState('Goal & intention tracking');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<WaitlistRecord | null>(() => {
    try {
      const saved = localStorage.getItem(WAITLIST_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as Partial<WaitlistRecord>;
      if (
        typeof parsed.email === 'string' &&
        typeof parsed.primaryUse === 'string' &&
        typeof parsed.submittedAt === 'string'
      ) {
        return {
          email: parsed.email,
          primaryUse: parsed.primaryUse,
          submittedAt: parsed.submittedAt,
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (submitted) {
      try {
        localStorage.setItem(WAITLIST_KEY, JSON.stringify(submitted));
      } catch {
        // Ignore storage error
      }
    }
  }, [submitted]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateWaitlistEmail(email)) {
      setError('Enter a valid email address to request early access.');
      return;
    }
    setError('');
    const trimmedEmail = email.trim();
    setSubmitted({
      email: trimmedEmail,
      primaryUse,
      submittedAt: new Date().toISOString().slice(0, 10),
    });
    setEmail('');
    void mindoraApi.submitWaitlist(trimmedEmail, primaryUse);
  };

  return (
    <section
      id="privacy"
      className="scroll-mt-20 border-t border-[#5A3418]/18 bg-[#F4E9CF] py-24 text-[#2A1C12]"
    >
      <div className="mx-auto max-w-6xl px-6 space-y-24">
        {/* Privacy Guarantee Grid */}
        <div>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
                <ShieldCheck className="h-4 w-4 text-[#5A3418]" />
                Privacy By Default
              </p>
              <h2 className="mt-3 font-archivo-display text-3xl uppercase text-[#5A3418] text-balance sm:text-5xl">
                Your personal context stays{' '}
                <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                  yours.
                </em>
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[#2A1C12]/75">
              Thoughtful personal intelligence requires absolute trust. You inspect, edit, export, and delete everything you save.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRIVACY_PROMISES.map((item) => (
              <div key={item.number} className="atelier-card rounded-2xl p-6 space-y-3">
                <span className="font-mono text-xs font-medium text-[#B8893E] tabular-nums">
                  {item.number}
                </span>
                <h3 className="font-serif-editorial text-lg font-medium text-[#5A3418]">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-[#2A1C12]/75">{item.body}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Early Access Card */}
        <div
          id="waitlist"
          className="scroll-mt-20 atelier-card rounded-2xl p-8 lg:p-12"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-3">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#5A3418]/80">
                Private Access
              </p>
              <h2 className="font-archivo-display text-3xl uppercase text-[#5A3418] sm:text-4xl">
                Start building your{' '}
                <em className="font-serif-italic font-normal lowercase tracking-normal text-[#B8893E]">
                  personal context.
                </em>
              </h2>
              <p className="text-sm leading-relaxed text-[#2A1C12]/75">
                Reserve early access to Mindora on web and installable mobile PWA. No ad tracking and full memory portability from day one.
              </p>
            </div>

            <div className="lg:col-span-6">
              {submitted ? (
                <div
                  className="rounded-2xl border border-[#B8893E] bg-[#F1D58A]/35 p-5 space-y-2"
                  data-testid="waitlist-confirmation"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#5A3418]">
                    <CheckCircle2 className="h-4 w-4 text-[#5A3418]" />
                    <span>Early access invite recorded</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#2A1C12]/80">
                    Reserved for <span className="font-mono font-medium text-[#5A3418]">{submitted.email}</span>{' '}
                    ({submitted.primaryUse}) on {submitted.submittedAt}.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(null);
                      try {
                        localStorage.removeItem(WAITLIST_KEY);
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className="font-mono text-xs font-medium text-[#5A3418] underline underline-offset-4 hover:text-[#2A1C12]"
                  >
                    Use a different email
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="waitlist-email" className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/80">
                        Email address
                      </label>
                      <input
                        id="waitlist-email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="you@domain.com"
                        className="mt-1.5 w-full rounded-xl border border-[#5A3418]/25 bg-[#F4E9CF]/55 px-3.5 py-2.5 text-sm text-[#2A1C12] placeholder:text-[#2A1C12]/45 focus:border-[#5A3418] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="waitlist-use" className="block font-mono text-[11px] uppercase tracking-[0.06em] text-[#5A3418]/80">
                        Primary focus
                      </label>
                      <select
                        id="waitlist-use"
                        value={primaryUse}
                        onChange={(e) => setPrimaryUse(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#5A3418]/25 bg-[#F4E9CF]/55 px-3 py-2.5 text-sm text-[#2A1C12] focus:border-[#5A3418] focus:outline-none"
                      >
                        <option>Goal &amp; intention tracking</option>
                        <option>Personal memory &amp; decision log</option>
                        <option>Weekly context reflection</option>
                      </select>
                    </div>
                  </div>

                  {error && (
                    <p role="alert" className="text-xs text-[#B85D3B]">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="btn-atelier btn-atelier-cocoa w-full sm:w-auto"
                  >
                    Request Early Access
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Two-part editorial closing line */}
        <div className="py-8 text-center">
          <p className="font-archivo-display text-4xl uppercase text-[#5A3418] sm:text-6xl">
            Your mind, connected.
          </p>
          <p className="mt-2 font-serif-italic text-4xl tracking-[-0.02em] text-[#B8893E] sm:text-6xl">
            Shape what comes next.
          </p>
        </div>
      </div>
    </section>
  );
}
