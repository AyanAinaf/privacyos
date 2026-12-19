import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../api';
import { PrivacyOSLogoMark } from '../components/DesignSystem';
import authEditorialArt from '../assets/images/auth_privacy_editorial_1797713811696.jpg';

const HIGHLIGHTS = [
  {
    index: '01',
    title: 'Purpose-Based Consent',
    detail: 'API-level HTTP 403 enforcement paired with a tamper-evident SHA-256 history chain.',
  },
  {
    index: '02',
    title: 'Cross-Storage Erasure',
    detail: 'Transactional anonymization across Layer 1 and Layer 2 with verifiable certificates.',
  },
  {
    index: '03',
    title: 'Intelligent Breach Detection',
    detail: 'Rule-based anomaly blocking, investigation logs, and regulatory report drafts.',
  },
];

export function AuthGate() {
  const { adminConfigured, adminSource, login, claimAdmin, enterDemoUser } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'admin' | 'portal'>('admin');
  const [email, setEmail] = useState('admin@privacyos.local');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artFailed, setArtFailed] = useState(false);

  const handleOpenPortal = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await enterDemoUser();
      navigate('/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open user portal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!adminConfigured && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (!adminConfigured) {
        await claimAdmin(password);
      } else {
        await login(email, password);
      }
      navigate('/admin');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3EEE8] text-[#202B29]">
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
        {/* Editorial Deep Teal Brand & Illustration Panel */}
        <motion.section
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex min-w-0 flex-col justify-between overflow-hidden bg-[#17645F] px-4 py-7 text-[#FFFCF8] sm:px-12 sm:py-10 lg:col-span-7 lg:px-14 lg:py-12"
        >
          {/* Top Brand Bar */}
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <PrivacyOSLogoMark className="h-8 w-8 sm:h-9 sm:w-9" inverted />
              <span className="font-editorial truncate text-lg tracking-tight text-[#FFFCF8] sm:text-xl">
                PrivacyOS
              </span>
            </div>
            <p className="hidden text-xs font-medium text-[#FFFCF8]/70 min-[390px]:block sm:text-xs">
              Consent · Control · Transparency
            </p>
          </div>

          {/* Editorial Headline + Bespoke Abstract Artwork */}
          <div className="my-6 grid min-w-0 grid-cols-1 items-center gap-6 sm:my-10 sm:gap-10 xl:grid-cols-12">
            <div className="min-w-0 max-w-lg xl:col-span-7">
              <p className="text-xs font-semibold text-[#FE6845]">
                Privacy Governance Platform
              </p>
              <h1 className="font-editorial mt-2.5 text-[2.2rem] leading-[1.06] text-[#FFFCF8] sm:mt-3 sm:text-5xl lg:text-6xl">
                Your Data.
                <br />
                Your <span className="italic text-[#FFFCF8]/95">Choice</span>
                <span className="text-[#FE6845]">.</span>
              </h1>
              <p className="mt-3.5 max-w-md text-sm leading-relaxed text-[#FFFCF8]/80 sm:mt-5 sm:text-base">
                Real privacy governance backed by live database enforcement. Manage purpose-based
                consent, coordinate cross-storage erasure, and investigate access anomalies with
                clarity.
              </p>
            </div>

            <div className="min-w-0 xl:col-span-5">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#FFFCF8]/18 bg-[#0F4642] sm:aspect-[4/3]">
                {!artFailed ? (
                  <img
                    src={authEditorialArt}
                    alt="Abstract editorial illustration of layered privacy protection arches and shields"
                    referrerPolicy="no-referrer"
                    onError={() => setArtFailed(true)}
                    className="h-full w-full max-w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#0F4642] p-6">
                    <ShieldCheck className="h-14 w-14 text-[#FE6845]" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Three Feature Highlights */}
          <div className="space-y-4 sm:space-y-6">
            <div className="grid grid-cols-1 gap-4 border-t border-[#FFFCF8]/15 pt-5 sm:grid-cols-3 sm:gap-6 sm:pt-7">
              {HIGHLIGHTS.map((item) => (
                <div key={item.index} className="min-w-0">
                  <p className="font-mono text-[11px] font-medium text-[#FE6845]">{item.index}.</p>
                  <p className="mt-1 text-sm font-semibold text-[#FFFCF8] sm:mt-1.5">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#FFFCF8]/72 sm:mt-1.5">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#FFFCF8]/12 pt-4 text-[11px] text-[#FFFCF8]/65 sm:pt-5 sm:text-xs">
              <span>
                Synthetic subject: <span className="font-mono text-[#FFFCF8]">user_402</span>
              </span>
              <span>SQLite · Prisma ORM · SHA-256 Hash Chains</span>
            </div>
          </div>
        </motion.section>

        {/* Warm Ivory Minimal Authentication Card */}
        <section className="flex min-w-0 items-center justify-center bg-[#F3EEE8] px-4 py-7 sm:px-10 sm:py-12 lg:col-span-5 lg:px-12">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] p-5 sm:rounded-3xl sm:p-9"
          >
            <div className="mb-5 sm:mb-7">
              <h2 className="font-editorial text-[1.75rem] leading-tight text-[#202B29] sm:text-3xl">
                Welcome back
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#777B75]">
                Select a workspace below to enter PrivacyOS.
              </p>
            </div>

            {/* Mode switcher */}
            <div role="tablist" aria-label="Workspace selector" className="grid grid-cols-2 rounded-xl bg-[#ECE5DC] p-1">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'admin'}
                onClick={() => {
                  setTab('admin');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3 ${
                  tab === 'admin'
                    ? 'bg-[#FFFCF8] text-[#17645F]'
                    : 'text-[#5E645F] hover:text-[#202B29]'
                }`}
              >
                Admin Console
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'portal'}
                onClick={() => {
                  setTab('portal');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3 ${
                  tab === 'portal'
                    ? 'bg-[#FFFCF8] text-[#17645F]'
                    : 'text-[#5E645F] hover:text-[#202B29]'
                }`}
              >
                Privacy Portal
              </button>
            </div>

            {tab === 'admin' ? (
              <form onSubmit={handleAdminSubmit} className="mt-7 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#202B29]">
                    {adminConfigured ? 'Sign in as Privacy Officer' : 'Set Administrator Password'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#777B75]">
                    {adminConfigured
                      ? adminSource === 'ENV'
                        ? 'Validated on the server against your configured environment passcode.'
                        : 'Protected console backed by scrypt hashing and role-based access control.'
                      : 'First-run setup: choose an administrator password (hashed with scrypt and persisted in SQLite).'}
                  </p>
                </div>

                <div>
                  <label htmlFor="admin-email" className="block text-xs font-semibold text-[#202B29]">
                    Administrator Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={!adminConfigured}
                    required
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 px-3.5 py-2.5 text-base text-[#202B29] transition-colors focus:border-[#17645F] focus:bg-[#FFFCF8] focus:ring-2 focus:ring-[#17645F]/15 focus:outline-none disabled:text-[#777B75] sm:min-h-0 sm:px-4 sm:text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="admin-password" className="block text-xs font-semibold text-[#202B29]">
                    {adminConfigured ? 'Administrator Passcode' : 'New Password (min. 8 characters)'}
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={adminConfigured ? 1 : 8}
                    placeholder={adminConfigured ? 'Enter passcode' : 'Create a strong password'}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 px-3.5 py-2.5 text-base text-[#202B29] transition-colors focus:border-[#17645F] focus:bg-[#FFFCF8] focus:ring-2 focus:ring-[#17645F]/15 focus:outline-none sm:min-h-0 sm:px-4 sm:text-sm"
                  />
                </div>

                {!adminConfigured ? (
                  <div>
                    <label htmlFor="admin-confirm" className="block text-xs font-semibold text-[#202B29]">
                      Confirm Password
                    </label>
                    <input
                      id="admin-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder="Re-enter password"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 px-3.5 py-2.5 text-base text-[#202B29] transition-colors focus:border-[#17645F] focus:bg-[#FFFCF8] focus:ring-2 focus:ring-[#17645F]/15 focus:outline-none sm:min-h-0 sm:px-4 sm:text-sm"
                    />
                  </div>
                ) : null}

                {error ? (
                  <div className="rounded-xl border border-[#F2BFA9] bg-[#FDECE7] px-3.5 py-2.5 text-xs font-medium text-[#B8391D]">
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#17645F] px-5 py-3 text-sm font-semibold text-[#FFFCF8] transition-colors hover:bg-[#12504C] cursor-pointer disabled:opacity-60 sm:min-h-0"
                >
                  {adminConfigured ? <Lock className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  <span>
                    {submitting
                      ? 'Verifying...'
                      : adminConfigured
                        ? 'Enter Governance Console'
                        : 'Save Password & Continue'}
                  </span>
                </button>
              </form>
            ) : (
              <div className="mt-7 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#202B29]">
                    Individual User Privacy Portal
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#777B75]">
                    Experience the friendly, plain-English portal as synthetic user{' '}
                    <span className="font-mono font-medium text-[#202B29]">user_402</span> (Ananya
                    Mehta). Toggle permissions, see live blocking, and manage your data.
                  </p>
                </div>

                <dl className="divide-y divide-[#E4DDD4] rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 px-4 text-xs">
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-[#777B75]">Synthetic Subject</dt>
                    <dd className="font-mono font-medium text-[#202B29]">user_402</dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-[#777B75]">Access Scope</dt>
                    <dd className="font-medium text-[#202B29]">Personal records only</dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-[#777B75]">Connected Stores</dt>
                    <dd className="font-medium text-[#202B29]">Layer 1 &amp; Layer 2</dd>
                  </div>
                </dl>

                {error ? (
                  <div className="rounded-xl border border-[#F2BFA9] bg-[#FDECE7] px-3.5 py-2.5 text-xs font-medium text-[#B8391D]">
                    {error}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={handleOpenPortal}
                  disabled={submitting}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#FE6845] px-5 py-3 text-sm font-semibold text-[#202B29] transition-colors hover:bg-[#E85C3A] cursor-pointer disabled:opacity-60 sm:min-h-0"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{submitting ? 'Opening Portal...' : 'Open Privacy Portal'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <p className="mt-7 border-t border-[#E4DDD4] pt-5 text-center text-[11px] leading-relaxed text-[#777B75]">
              Signed session tokens remain strictly in browser memory and never persist to local
              storage.
            </p>
          </motion.div>
        </section>
      </div>
    </div>
  );
}
