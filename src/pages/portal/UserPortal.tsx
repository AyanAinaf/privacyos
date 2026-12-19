import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Database,
  FileBadge2,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import {
  CertificateModal,
  ConfirmModal,
  EmptyState,
  PrivacyOSLogoMark,
  SkeletonCards,
  StatusBadge,
} from '../../components/DesignSystem';
import { ActivityTimeline } from '../../components/ActivityTimeline';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime } from '../../api';
import type { ConsentRecord, ErasureCertificate, PortalSummaryData } from '../../types';
import portalBannerArt from '../../assets/images/portal_calm_editorial_1797713814339.jpg';

type PortalTab = 'consent' | 'data' | 'erasure' | 'activity';

const FRIENDLY_PURPOSE_TESTS: Record<
  string,
  { endpoint: string; body: Record<string, unknown>; label: string; deniedMessage: string }
> = {
  email_marketing: {
    endpoint: '/api/marketing/send-email',
    body: { campaign: 'Portal Permission Check', subject: 'Sample newsletter email' },
    label: 'Try sending newsletter',
    deniedMessage:
      "You haven't enabled marketing emails. Update your consent settings if you wish to receive them.",
  },
  phone_promotions: {
    endpoint: '/api/promotions/send-sms',
    body: { campaign: 'Portal SMS Check' },
    label: 'Try sending SMS offer',
    deniedMessage:
      "You haven't enabled promotional SMS messages. Turn this permission on anytime if you want to receive offers.",
  },
  location_services: {
    endpoint: '/api/location/query',
    body: {},
    label: 'Try checking location',
    deniedMessage:
      "Location access is turned off. Enable this permission if you'd like location-based features.",
  },
  activity_analytics: {
    endpoint: '/api/analytics/track',
    body: { eventName: 'portal_permission_check' },
    label: 'Try logging usage data',
    deniedMessage:
      "Usage analytics are turned off. Your activity won't be recorded unless you choose to allow it.",
  },
};

export function UserPortal() {
  const { user: authUser, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<PortalSummaryData | null>(null);
  const [tab, setTab] = useState<PortalTab>('consent');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmEraseOpen, setConfirmEraseOpen] = useState(false);
  const [activeCert, setActiveCert] = useState<ErasureCertificate | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<PortalSummaryData>('/api/portal/summary?userId=user_402');
      setData(res);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load your privacy settings',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleToggleConsent = async (record: ConsentRecord) => {
    const nextStatus = record.status === 'GRANTED' ? 'WITHDRAWN' : 'GRANTED';
    setBusyKey(record.purposeKey);
    try {
      await apiRequest(`/api/consents/${data!.user.id}/update`, {
        method: 'POST',
        body: JSON.stringify({
          purposeKey: record.purposeKey,
          status: nextStatus,
          reason: `Updated by account owner in Privacy Portal`,
        }),
      });
      notify({
        tone: nextStatus === 'GRANTED' ? 'success' : 'warning',
        title: nextStatus === 'GRANTED' ? 'Permission turned on' : 'Permission turned off',
        description: `${record.purpose} has been updated and recorded in your history.`,
      });
      await loadPortal();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Could not update setting',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestPurpose = async (purposeKey: string) => {
    const target = FRIENDLY_PURPOSE_TESTS[purposeKey];
    if (!target) return;
    setBusyKey(`test_${purposeKey}`);
    try {
      const res = await apiRequest<{ message: string }>(target.endpoint, {
        method: 'POST',
        body: JSON.stringify(target.body),
      });
      notify({
        tone: 'success',
        title: 'Allowed by your settings',
        description: res.message,
      });
    } catch (err) {
      const isConsentBlock = err instanceof ApiError && err.status === 403;
      notify({
        tone: isConsentBlock ? 'info' : 'error',
        title: isConsentBlock ? 'Blocked because this setting is off' : 'Could not complete check',
        description: isConsentBlock
          ? target.deniedMessage
          : err instanceof ApiError
            ? err.message
            : 'Please try again.',
      });
    } finally {
      await loadPortal();
      setBusyKey(null);
    }
  };

  const handleRequestAndErase = async () => {
    if (!data) return;
    setBusyKey('erase');
    try {
      const reqRes = await apiRequest<{ request: { requestId: string } }>(
        '/api/erasure/request',
        {
          method: 'POST',
          body: JSON.stringify({
            userId: data.user.id,
            reason: 'Self-service deletion request from Privacy Portal',
          }),
        }
      );
      const execRes = await apiRequest<{ certificate: ErasureCertificate }>(
        `/api/erasure/execute/${reqRes.request.requestId}`,
        { method: 'POST' }
      );
      setConfirmEraseOpen(false);
      setActiveCert(execRes.certificate);
      notify({
        tone: 'success',
        title: 'Your personal data has been removed',
        description: 'Your confirmation certificate is ready to save.',
      });
      await loadPortal();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Could not complete deletion',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const grantedCount = data?.consents.filter((c) => c.status === 'GRANTED').length ?? 0;
  const offCount = (data?.consents.length ?? 0) - grantedCount;

  const iconForPurpose = (key: string) => {
    if (key === 'email_marketing') return Mail;
    if (key === 'phone_promotions') return MessageSquare;
    if (key === 'location_services') return MapPin;
    if (key === 'activity_analytics') return Activity;
    return ShieldCheck;
  };

  return (
    <div className="min-h-screen bg-[#F3EEE8] text-[#202B29]">
      {/* Warm Ivory Header */}
      <header className="safe-area-header sticky top-0 z-20 border-b border-[#E4DDD4] bg-[#F3EEE8]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <PrivacyOSLogoMark className="h-8 w-8" />
            <span className="font-editorial truncate text-lg tracking-tight text-[#17645F] whitespace-nowrap sm:text-xl">
              PrivacyOS
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {authUser?.role === 'ADMIN' ? (
              <Link
                to="/admin"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-2.5 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap sm:min-h-0 sm:px-3.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden min-[420px]:inline">Back to </span>Admin
              </Link>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-2.5 py-2 text-xs font-semibold text-[#5E645F] hover:bg-[#ECE5DC] hover:text-[#202B29] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden min-[360px]:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="safe-area-main mx-auto max-w-5xl px-3.5 py-5 sm:px-6 sm:py-10">
        {/* Human-Centered Editorial Hero */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] p-5 sm:rounded-3xl sm:p-10"
        >
          {!bannerFailed ? (
            <img
              src={portalBannerArt}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-3/5 object-cover object-right opacity-55 sm:block"
            />
          ) : null}
          <div
            className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#FFFCF8] via-[#FFFCF8]/92 to-transparent sm:block"
            aria-hidden="true"
          />

          <div className="relative z-10 flex min-w-0 flex-col gap-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
            <div className="min-w-0 max-w-lg">
              <p className="text-xs font-semibold text-[#17645F]">
                {data ? `Signed in as ${data.user.name}` : 'Personal Account'}
              </p>
              <h1 className="font-editorial mt-2 text-[2.1rem] leading-[1.08] text-[#202B29] sm:mt-2.5 sm:text-5xl">
                Your Privacy.
                <br />
                Your <span className="italic text-[#17645F]">Choice</span>
                <span className="text-[#FE6845]">.</span>
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-[#5E645F] sm:mt-3 sm:text-base">
                Understand, manage and control how your personal information is used.
              </p>
            </div>

            {data ? (
              <div className="grid grid-cols-3 divide-x divide-[#E4DDD4] rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8]/95 px-1 py-3 text-center backdrop-blur-xs sm:min-w-[270px] sm:px-2 sm:py-4">
                <div className="px-2 sm:px-3">
                  <p className="font-editorial text-2xl leading-none text-[#17645F] tabular-nums sm:text-3xl">
                    {grantedCount}
                  </p>
                  <p className="mt-1.5 text-[10px] font-medium whitespace-nowrap text-[#777B75] sm:text-[11px]">Allowed</p>
                </div>
                <div className="px-2 sm:px-3">
                  <p className="font-editorial text-2xl leading-none text-[#C43E20] tabular-nums sm:text-3xl">
                    {offCount}
                  </p>
                  <p className="mt-1.5 text-[10px] font-medium whitespace-nowrap text-[#777B75] sm:text-[11px]">Turned Off</p>
                </div>
                <div className="px-2 sm:px-3">
                  <p className="font-editorial text-2xl leading-none text-[#202B29] tabular-nums sm:text-3xl">
                    {data.discovery.totalRecords}
                  </p>
                  <p className="mt-1.5 text-[10px] font-medium whitespace-nowrap text-[#777B75] sm:text-[11px]">Records</p>
                </div>
              </div>
            ) : null}
          </div>
        </motion.section>

        {/* Scrollable single-row tabs on mobile */}
        <div className="mt-7 -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div
            role="tablist"
            aria-label="Privacy Portal sections"
            className="inline-flex min-w-full flex-nowrap items-center gap-1 rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] p-1.5 sm:min-w-0"
          >
            {(
              [
                { key: 'consent', label: 'My Consent Controls' },
                { key: 'data', label: 'My Personal Data' },
                { key: 'erasure', label: 'Erasure & Certificates' },
                { key: 'activity', label: 'Privacy Activity' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                onClick={(e) => {
                  setTab(item.key);
                  e.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    inline: 'center',
                    block: 'nearest',
                  });
                }}
                className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:py-2 ${
                  tab === item.key
                    ? 'bg-[#17645F] text-[#FFFCF8]'
                    : 'text-[#5E645F] hover:bg-[#ECE5DC] hover:text-[#202B29]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="mt-7">
          {loading || !data ? (
            <SkeletonCards count={4} />
          ) : tab === 'consent' ? (
            <section className="space-y-4">
              <p className="text-xs leading-relaxed text-[#5E645F]">
                Every permission below controls a real feature. If you turn something off, our
                system immediately stops using your data for that purpose.
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.consents.map((rec, idx) => {
                  const Icon = iconForPurpose(rec.purposeKey);
                  const isGranted = rec.status === 'GRANTED';
                  const tester = FRIENDLY_PURPOSE_TESTS[rec.purposeKey];

                  return (
                    <motion.article
                      key={rec.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                      className="editorial-card editorial-card-hover flex min-w-0 flex-col rounded-2xl p-4 sm:p-6"
                    >
                      <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
                              isGranted
                                ? 'bg-[#E6F0EF] text-[#17645F]'
                                : 'bg-[#ECE5DC] text-[#5E645F]'
                            }`}
                          >
                            <Icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-sm font-semibold text-[#202B29]">{rec.purpose}</h2>
                            <p className="text-[11px] text-[#777B75]">
                              Uses your <span className="font-medium text-[#202B29]">{rec.dataField}</span>
                            </p>
                          </div>
                        </div>
                        <StatusBadge state={rec.status} />
                      </div>

                      <p className="mt-3 flex-1 text-xs leading-relaxed text-[#5E645F] sm:mt-3.5">
                        {rec.description}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DDD4] pt-3.5 sm:mt-5 sm:gap-2.5 sm:pt-4">
                        {tester ? (
                          <button
                            type="button"
                            onClick={() => void handleTestPurpose(rec.purposeKey)}
                            disabled={busyKey === `test_${rec.purposeKey}`}
                            className="min-h-[40px] rounded-xl border border-[#D2C8BC] bg-[#F3EEE8]/60 px-3.5 py-2 text-[11px] font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer sm:min-h-[36px]"
                          >
                            {busyKey === `test_${rec.purposeKey}` ? 'Checking...' : tester.label}
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#777B75]">Needed for your account</span>
                        )}

                        {rec.required ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#17645F]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Always on
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleConsent(rec)}
                            disabled={busyKey === rec.purposeKey}
                            className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 sm:min-h-[36px] ${
                              isGranted
                                ? 'border border-[#F2BFA9] bg-[#FDECE7] text-[#B8391D] hover:bg-[#FADCD3]'
                                : 'bg-[#17645F] text-[#FFFCF8] hover:bg-[#12504C]'
                            }`}
                          >
                            {busyKey === rec.purposeKey
                              ? 'Saving...'
                              : isGranted
                                ? 'Turn off'
                                : 'Allow'}
                          </button>
                        )}
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            </section>
          ) : tab === 'data' ? (
            <section className="space-y-5">
              <div className="editorial-card rounded-2xl p-4 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4DDD4] pb-4 sm:pb-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F0EF] text-[#17645F]">
                      <User className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-[#202B29]">
                        Your Profile Information
                      </h2>
                      <p className="text-[11px] text-[#777B75]">
                        Basic details we keep to run your account
                      </p>
                    </div>
                  </div>
                  <StatusBadge state={data.user.isAnonymized ? 'VERIFIED_ERASED' : 'ALLOWED'} />
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:mt-5 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
                  <div className="min-w-0 rounded-xl bg-[#F3EEE8]/70 p-3.5 sm:p-4">
                    <dt className="text-[#777B75]">Name</dt>
                    <dd className="mt-1.5 break-words font-semibold text-[#202B29]">{data.user.name}</dd>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[#F3EEE8]/70 p-3.5 sm:p-4">
                    <dt className="text-[#777B75]">Email address</dt>
                    <dd className="mt-1.5 break-all font-medium text-[#202B29]">{data.user.email}</dd>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[#F3EEE8]/70 p-3.5 sm:p-4">
                    <dt className="text-[#777B75]">Phone number</dt>
                    <dd className="mt-1.5 font-medium text-[#202B29]">
                      {data.user.phone ?? 'Removed'}
                    </dd>
                  </div>
                  <div className="min-w-0 rounded-xl bg-[#F3EEE8]/70 p-3.5 sm:p-4">
                    <dt className="text-[#777B75]">Location</dt>
                    <dd className="mt-1.5 font-medium text-[#202B29]">
                      {data.user.location ?? 'Removed'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="editorial-card rounded-2xl p-4 sm:p-7">
                <div className="mb-4 flex items-center gap-3 sm:mb-5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECE5DC] text-[#17645F]">
                    <Database className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#202B29]">
                      Where Your Information Lives
                    </h2>
                    <p className="text-[11px] text-[#777B75]">
                      A clear summary of the {data.discovery.totalRecords} record(s) linked to you
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.discovery.locations.map((loc) => {
                    const friendlyTableLabel: Record<string, string> = {
                      users: 'Account Identity',
                      user_profiles: 'Contact Profile',
                      user_activity_records: 'Activity Records',
                      login_history: 'Login History',
                      analytics_records: 'Usage Analytics',
                    };
                    return (
                      <div
                        key={`${loc.storageLayer}-${loc.tableName}`}
                        className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#202B29]">
                            {friendlyTableLabel[loc.tableName] ?? loc.layerLabel}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#17645F] tabular-nums">
                            {loc.recordCount}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#777B75]">
                          {loc.layerLabel}
                        </p>
                        <p className="mt-2 text-[11px] text-[#5E645F]">
                          Includes: {loc.fields.join(', ')}
                        </p>
                        <p className="mt-2.5 border-t border-[#E4DDD4] pt-2 text-[11px] text-[#5E645F]">
                          If deleted:{' '}
                          <span className="font-medium text-[#202B29]">
                            {loc.erasureStrategy === 'DELETE'
                              ? 'Removed permanently'
                              : 'Personal details scrubbed'}
                          </span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : tab === 'erasure' ? (
            <section className="space-y-5">
              <div className="editorial-card flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-7">
                <div className="min-w-0 max-w-xl">
                  <h2 className="font-editorial text-xl text-[#202B29] sm:text-2xl">
                    Delete Your Personal Data
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5E645F]">
                    You can ask us to erase or anonymize your personal information across our
                    account and activity records. When it finishes, you will receive a downloadable
                    confirmation certificate.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmEraseOpen(true)}
                  disabled={busyKey === 'erase' || data.user.isAnonymized}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#C83D1F] px-5 py-2.5 text-xs font-semibold text-[#FFFCF8] transition-colors hover:bg-[#AE3319] whitespace-nowrap cursor-pointer disabled:opacity-50 sm:min-h-0 sm:w-auto"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {data.user.isAnonymized ? 'Data Already Removed' : 'Request Data Deletion'}
                </button>
              </div>

              {data.certificates.length === 0 ? (
                <EmptyState
                  title="No deletion certificates yet"
                  description="If you ever ask to delete your data, your confirmation receipt will be stored here."
                  icon={FileBadge2}
                />
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {data.certificates.map((cert) => (
                    <div
                      key={cert.id}
                      className="editorial-card flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-6"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#202B29]">
                            Deletion Confirmation
                          </p>
                          <p className="mt-0.5 break-all font-mono text-[11px] text-[#777B75]">
                            {cert.certificateId}
                          </p>
                        </div>
                        <StatusBadge state={cert.status} />
                      </div>
                      <p className="mt-3 text-xs text-[#777B75] tabular-nums">
                        Completed {formatDateTime(cert.completionTimestamp)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveCert(cert)}
                        className="mt-4 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#F3EEE8]/60 px-3.5 py-2.5 text-xs font-semibold text-[#17645F] hover:bg-[#ECE5DC] cursor-pointer sm:min-h-0"
                      >
                        <FileBadge2 className="h-3.5 w-3.5" />
                        View &amp; Download Certificate
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="space-y-4 sm:space-y-5">
              <div className="editorial-card rounded-2xl p-4 sm:p-7">
                <h2 className="mb-4 text-sm font-semibold text-[#202B29] sm:mb-5">
                  Your Privacy Activity Timeline
                </h2>
                <ActivityTimeline items={data.auditLogs} maxItems={12} friendly />
              </div>

              <div className="editorial-card rounded-2xl p-4 sm:p-7">
                <h2 className="mb-3.5 text-sm font-semibold text-[#202B29] sm:mb-4">
                  Permission Checks &amp; Decisions
                </h2>
                {data.marketingLogs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#777B75]">
                    No permission checks have occurred yet. Try one of the buttons in My Consent Controls.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E4DDD4]">
                    {data.marketingLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3.5 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#202B29]">{log.reason}</p>
                          <p className="mt-0.5 text-[11px] text-[#777B75] tabular-nums">
                            {log.channel} · {formatDateTime(log.createdAt)}
                          </p>
                        </div>
                        <StatusBadge state={log.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      <ConfirmModal
        open={confirmEraseOpen}
        title="Are you sure you want to delete your data?"
        description="We will remove or anonymize your personal details across all connected storage locations right away."
        consequences={[
          'Your name, email, phone number, and city will be removed or replaced with an anonymous label.',
          'Your past activity and login logs will be unlinked from your identity.',
          'Optional permissions will be turned off automatically.',
          'You will receive a confirmation certificate when complete.',
        ]}
        confirmLabel="Yes, Delete My Data"
        tone="danger"
        loading={busyKey === 'erase'}
        onConfirm={handleRequestAndErase}
        onClose={() => setConfirmEraseOpen(false)}
      />

      <CertificateModal certificate={activeCert} onClose={() => setActiveCert(null)} />
    </div>
  );
}
