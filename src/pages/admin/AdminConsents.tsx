import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Mail,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  EmptyState,
  SkeletonCards,
  StatusBadge,
} from '../../components/DesignSystem';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime, truncateHash } from '../../api';
import type {
  ChainVerificationResult,
  ConsentHistoryEvent,
  ConsentRecord,
  MarketingDispatchLog,
} from '../../types';

const SYNTHETIC_SUBJECT_IDS = ['user_402', 'user_403', 'user_404', 'user_405'];

const ENFORCEMENT_MAP: Record<string, { label: string; endpoint: string; body: Record<string, unknown> }> = {
  email_marketing: {
    label: 'Test Marketing Email',
    endpoint: '/api/marketing/send-email',
    body: { campaign: 'Autumn Release Notes', subject: 'Explore new capabilities' },
  },
  phone_promotions: {
    label: 'Test Promo SMS',
    endpoint: '/api/promotions/send-sms',
    body: { campaign: 'Weekend Offer' },
  },
  location_services: {
    label: 'Test Location Lookup',
    endpoint: '/api/location/query',
    body: {},
  },
  activity_analytics: {
    label: 'Test Analytics Track',
    endpoint: '/api/analytics/track',
    body: { eventName: 'admin_probe' },
  },
};

export function AdminConsents() {
  const { notify } = useToast();
  const [selectedUserId, setSelectedUserId] = useState('user_402');
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [history, setHistory] = useState<ConsentHistoryEvent[]>([]);
  const [dispatchLogs, setDispatchLogs] = useState<MarketingDispatchLog[]>([]);
  const [chainResult, setChainResult] = useState<ChainVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'GRANTED' | 'DENIED' | 'WITHDRAWN'>('ALL');
  const [testResult, setTestResult] = useState<{
    endpoint: string;
    blocked: boolean;
    statusCode: number;
    message: string;
  } | null>(null);

  const loadData = useCallback(async (userId: string) => {
    setLoading(true);
    try {
      const [cRes, hRes, lRes] = await Promise.all([
        apiRequest<{ records: ConsentRecord[] }>(`/api/consents/${userId}`),
        apiRequest<{ history: ConsentHistoryEvent[] }>(`/api/consents/${userId}/history`),
        apiRequest<{ logs: MarketingDispatchLog[] }>(`/api/marketing/logs?userId=${userId}`),
      ]);
      setRecords(cRes.records);
      setHistory(hRes.history);
      setDispatchLogs(lRes.logs);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load consents',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData(selectedUserId);
  }, [selectedUserId, loadData]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.dataField.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.legalBasis.toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter]);

  const handleToggleConsent = async (record: ConsentRecord) => {
    const nextStatus = record.status === 'GRANTED' ? 'WITHDRAWN' : 'GRANTED';
    setUpdatingKey(record.purposeKey);
    try {
      await apiRequest(`/api/consents/${selectedUserId}/update`, {
        method: 'POST',
        body: JSON.stringify({
          purposeKey: record.purposeKey,
          status: nextStatus,
          reason: `Administrator updated consent state for ${selectedUserId}`,
        }),
      });
      notify({
        tone: nextStatus === 'GRANTED' ? 'success' : 'warning',
        title: `${record.dataField} · ${record.purpose}`,
        description: `Consent ${nextStatus === 'GRANTED' ? 'granted' : 'withdrawn'} and recorded in the SHA-256 chain.`,
      });
      await loadData(selectedUserId);
      setChainResult(null);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Consent update rejected',
        description: err instanceof ApiError ? err.message : 'Unable to update consent.',
      });
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleTestEndpoint = async (endpoint: string, payload: Record<string, unknown>) => {
    try {
      const res = await apiRequest<{ message: string; blocked: boolean }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ userId: selectedUserId, ...payload }),
      });
      setTestResult({
        endpoint,
        blocked: false,
        statusCode: 200,
        message: res.message,
      });
      notify({ tone: 'success', title: `HTTP 200 Allowed`, description: res.message });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Blocked by consent middleware.';
      const code = err instanceof ApiError ? err.status : 403;
      setTestResult({
        endpoint,
        blocked: true,
        statusCode: code,
        message: msg,
      });
      notify({ tone: 'error', title: `HTTP ${code} Blocked`, description: msg });
    } finally {
      await loadData(selectedUserId);
    }
  };

  const handleVerifyChain = async (simulateTamperSequence?: number) => {
    try {
      const query = simulateTamperSequence
        ? `?simulateTamperSequence=${simulateTamperSequence}`
        : '';
      const res = await apiRequest<ChainVerificationResult>(`/api/consents/verify-chain${query}`);
      setChainResult(res);
      notify({
        tone: res.valid ? 'success' : 'error',
        title: res.valid ? 'Hash chain verified' : 'Tampering detected',
        description: res.valid
          ? `${res.checkedRecords} linked consent events verified.`
          : `Mismatch detected at sequence #${res.brokenAtSequence}.`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Verification failed',
        description: err instanceof ApiError ? err.message : 'Unable to verify hash chain.',
      });
    }
  };

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Consent Management"
      title="Consent Management"
      action={
        <div className="flex items-center gap-2">
          <label htmlFor="subject-select" className="hidden text-xs font-medium text-[#777B75] sm:inline">
            Subject
          </label>
          <select
            id="subject-select"
            value={selectedUserId}
            onChange={(e) => {
              setSelectedUserId(e.target.value);
              setTestResult(null);
            }}
            className="rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2 font-mono text-xs font-medium text-[#202B29] focus:border-[#17645F] focus:outline-none"
          >
            {SYNTHETIC_SUBJECT_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </div>
      }
    >
      <div className="space-y-5 sm:space-y-6">
        {/* Live Enforcement Tester (balanced 2x2 grid at 1366px, 4x1 at 1920px) */}
        <section className="editorial-card rounded-2xl p-4 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-5">
            <div className="min-w-0">
              <h2 className="font-editorial text-lg text-[#202B29] sm:text-xl">
                Live Backend Enforcement Test
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5E645F]">
                Invoke protected APIs for{' '}
                <span className="font-mono font-semibold text-[#17645F]">{selectedUserId}</span>.
                Withdrawing consent immediately triggers HTTP 403 at the backend middleware.
              </p>
            </div>
            <div className="grid w-full grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:w-auto lg:shrink-0 2xl:grid-cols-4">
              <button
                type="button"
                aria-label="Test Marketing Email enforcement"
                onClick={() => handleTestEndpoint('/api/marketing/send-email', ENFORCEMENT_MAP.email_marketing.body)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:border-[#17645F] hover:bg-[#E6F0EF] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#17645F]" />
                Marketing Email
              </button>
              <button
                type="button"
                aria-label="Test Promo SMS enforcement"
                onClick={() => handleTestEndpoint('/api/promotions/send-sms', ENFORCEMENT_MAP.phone_promotions.body)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:border-[#17645F] hover:bg-[#E6F0EF] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#FE6845]" />
                Promo SMS
              </button>
              <button
                type="button"
                aria-label="Test Location Lookup enforcement"
                onClick={() => handleTestEndpoint('/api/location/query', {})}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:border-[#17645F] hover:bg-[#E6F0EF] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#B87314]" />
                Location Lookup
              </button>
              <button
                type="button"
                aria-label="Test Analytics Event enforcement"
                onClick={() => handleTestEndpoint('/api/analytics/track', ENFORCEMENT_MAP.activity_analytics.body)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:border-[#17645F] hover:bg-[#E6F0EF] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
              >
                <Activity className="h-3.5 w-3.5 shrink-0 text-[#17645F]" />
                Analytics Event
              </button>
            </div>
          </div>

          <AnimatePresence>
            {testResult ? (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                  testResult.blocked
                    ? 'border-[#F2BFA9] bg-[#FDECE7] text-[#9E2F16]'
                    : 'border-[#B9D3D0] bg-[#E6F0EF] text-[#13534F]'
                }`}
              >
                {testResult.blocked ? (
                  <ShieldX className="mt-0.5 h-4 w-4 shrink-0 text-[#C43E20]" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17645F]" />
                )}
                <div>
                  <span className="font-mono font-semibold">
                    HTTP {testResult.statusCode} · {testResult.endpoint}
                  </span>
                  <p className="mt-0.5">{testResult.message}</p>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </section>

        {/* Search & Status Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#777B75]" />
            <input
              type="search"
              aria-label="Search consent records"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search field, purpose, legal basis..."
              className="min-h-[40px] w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] py-2 pr-3 pl-10 text-xs text-[#202B29] focus:border-[#17645F] focus:ring-2 focus:ring-[#17645F]/15 focus:outline-none sm:min-h-0"
            />
          </div>
          <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-[#ECE5DC] p-1 sm:flex-wrap">
            {(['ALL', 'GRANTED', 'DENIED', 'WITHDRAWN'] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:min-h-0 ${
                  statusFilter === st
                    ? 'bg-[#FFFCF8] text-[#17645F]'
                    : 'text-[#5E645F] hover:text-[#202B29]'
                }`}
              >
                {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Purpose-Based Consent Card Grid */}
        {loading ? (
          <SkeletonCards count={6} />
        ) : filteredRecords.length === 0 ? (
          <EmptyState
            title="No consent records match your filter"
            description="Try clearing the search input or switching the status filter."
            actionLabel="Reset Filters"
            onAction={() => {
              setSearch('');
              setStatusFilter('ALL');
            }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredRecords.map((rec, idx) => {
              const isExpanded = expandedKey === rec.purposeKey;
              const isGranted = rec.status === 'GRANTED';
              const isBusy = updatingKey === rec.purposeKey;
              const testable = ENFORCEMENT_MAP[rec.purposeKey];

              return (
                <motion.article
                  key={rec.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                  className="editorial-card editorial-card-hover flex min-w-0 flex-col rounded-2xl p-4 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#777B75]">{rec.dataField}</p>
                      <h3 className="mt-0.5 text-sm font-semibold text-[#202B29] sm:text-base">{rec.purpose}</h3>
                    </div>
                    <StatusBadge state={rec.status} />
                  </div>

                  <p className="mt-2.5 flex-1 text-xs leading-relaxed text-[#5E645F] sm:mt-3">
                    {rec.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[#E4DDD4] pt-3 text-[11px] text-[#777B75] sm:mt-5 sm:pt-3.5">
                    <span className="min-w-0 truncate font-semibold text-[#202B29]">{rec.legalBasis}</span>
                    <span className="tabular-nums whitespace-nowrap">{formatDateTime(rec.updatedAt)}</span>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 sm:mt-4">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedKey(isExpanded ? null : rec.purposeKey)}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-[#5E645F] transition-colors hover:bg-[#ECE5DC] hover:text-[#202B29] cursor-pointer sm:min-h-0"
                    >
                      Details
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {rec.required ? (
                      <span className="text-[11px] font-semibold text-[#17645F]">
                        Required for account
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleToggleConsent(rec)}
                        disabled={isBusy}
                        className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 sm:min-h-0 ${
                          isGranted
                            ? 'border border-[#F2BFA9] bg-[#FDECE7] text-[#B8391D] hover:bg-[#FADCD3]'
                            : 'bg-[#17645F] text-[#FFFCF8] hover:bg-[#12504C]'
                        }`}
                      >
                        {isBusy ? 'Saving...' : isGranted ? 'Withdraw' : 'Grant'}
                      </button>
                    )}
                  </div>

                  <AnimatePresence initial={false}>
                    {isExpanded ? (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 space-y-2 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-3.5 text-[11px]">
                          <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                            <span className="text-[#777B75]">Purpose Key</span>
                            <span className="break-all font-mono text-[#202B29]">{rec.purposeKey}</span>
                          </div>
                          <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                            <span className="text-[#777B75]">Last Granted</span>
                            <span className="tabular-nums text-[#202B29]">{formatDateTime(rec.grantedAt)}</span>
                          </div>
                          <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                            <span className="text-[#777B75]">Last Withdrawn</span>
                            <span className="tabular-nums text-[#202B29]">{formatDateTime(rec.withdrawnAt)}</span>
                          </div>
                          {testable ? (
                            <button
                              type="button"
                              onClick={() => handleTestEndpoint(testable.endpoint, testable.body)}
                              className="mt-1.5 min-h-[40px] w-full break-words rounded-lg border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-1.5 font-semibold text-[#17645F] hover:bg-[#E6F0EF] cursor-pointer sm:min-h-0"
                            >
                              {testable.label} ({testable.endpoint})
                            </button>
                          ) : null}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </motion.article>
              );
            })}
          </div>
        )}

        {/* Hash-chained Consent History */}
        <section className="editorial-card space-y-4 rounded-2xl p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-editorial text-lg text-[#202B29] sm:text-xl">
                Tamper-Evident Consent History
              </h2>
              <p className="mt-0.5 text-xs text-[#777B75]">
                Every state transition is linked to the prior SHA-256 digest to expose tampering.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleVerifyChain()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#17645F] px-3.5 py-2 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-4"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify Hash Chain
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleVerifyChain(history.length > 0 ? history[0].sequence : 1)
                }
                className="min-h-[40px] rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-4"
              >
                Test Tamper Detection
              </button>
            </div>
          </div>

          {chainResult ? (
            <div
              className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                chainResult.valid
                  ? 'border-[#B9D3D0] bg-[#E6F0EF] text-[#13534F]'
                  : 'border-[#F2BFA9] bg-[#FDECE7] text-[#9E2F16]'
              }`}
            >
              <p className="font-semibold">
                {chainResult.valid
                  ? `Chain verified — ${chainResult.checkedRecords} linked consent event(s) intact.`
                  : `Tampering detected at sequence #${chainResult.brokenAtSequence} (${chainResult.brokenEventId}).`}
              </p>
              {chainResult.reason ? <p className="mt-1">{chainResult.reason}</p> : null}
              <p className="mt-1.5 text-[11px] opacity-85">{chainResult.disclaimer}</p>
            </div>
          ) : null}

          {/* Mobile stacked history cards */}
          <div className="space-y-2.5 md:hidden">
            {history.length === 0 ? (
              <p className="rounded-xl border border-[#E4DDD4] px-4 py-6 text-center text-xs text-[#777B75]">
                No consent history recorded yet for {selectedUserId}.
              </p>
            ) : (
              history.map((ev) => (
                <div key={`m-${ev.id}`} className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 font-semibold text-[#202B29]">
                      <span className="mr-1.5 font-mono text-[#777B75]">#{ev.sequence}</span>
                      {ev.dataField} · {ev.purpose}
                    </p>
                  </div>
                  <p className="mt-1.5 break-all font-mono text-[11px] text-[#5E645F]">
                    {ev.previousState} → {ev.newState}
                  </p>
                  <div className="mt-2 space-y-0.5 break-all font-mono text-[10px] text-[#777B75]">
                    <p>prev {truncateHash(ev.previousHash, 8)}</p>
                    <p className="text-[#202B29]">curr {truncateHash(ev.currentHash, 8)}</p>
                  </div>
                  <p className="mt-2 border-t border-[#E4DDD4] pt-2 text-[10px] text-[#777B75] tabular-nums">
                    {formatDateTime(ev.timestamp)}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#E4DDD4] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Seq</th>
                  <th className="px-4 py-3 font-semibold">Field / Purpose</th>
                  <th className="px-4 py-3 font-semibold">Transition</th>
                  <th className="px-4 py-3 font-semibold">Previous / Current Hash</th>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4]">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#777B75]">
                      No consent history recorded yet for {selectedUserId}.
                    </td>
                  </tr>
                ) : (
                  history.map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#F3EEE8]/45">
                      <td className="px-4 py-3 font-mono tabular-nums text-[#777B75]">
                        #{ev.sequence}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#202B29]">
                        {ev.dataField} · {ev.purpose}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#5E645F]">
                        {ev.previousState} → {ev.newState}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-[#777B75]">
                        <p>prev {truncateHash(ev.previousHash, 7)}</p>
                        <p className="text-[#202B29]">curr {truncateHash(ev.currentHash, 7)}</p>
                      </td>
                      <td className="px-4 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                        {formatDateTime(ev.timestamp)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Middleware Dispatch Log */}
        <section className="editorial-card rounded-2xl p-4 sm:p-6">
          <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">
            Recent Middleware Enforcement Decisions
          </h2>
          {/* Mobile stacked dispatch cards */}
          <div className="space-y-2.5 md:hidden">
            {dispatchLogs.length === 0 ? (
              <p className="rounded-xl border border-[#E4DDD4] px-4 py-6 text-center text-xs text-[#777B75]">
                No enforcement decisions logged yet for {selectedUserId}.
              </p>
            ) : (
              dispatchLogs.map((log) => (
                <div key={`m-${log.id}`} className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono font-semibold text-[#202B29]">{log.channel}</span>
                    <StatusBadge state={log.status} />
                  </div>
                  <p className="mt-1 font-medium text-[#5E645F]">{log.campaign}</p>
                  <p className="mt-1 text-[11px] text-[#777B75]">{log.reason}</p>
                  <p className="mt-2 border-t border-[#E4DDD4] pt-2 text-[10px] text-[#777B75] tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#E4DDD4] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Channel</th>
                  <th className="px-4 py-3 font-semibold">Operation</th>
                  <th className="px-4 py-3 font-semibold">Outcome</th>
                  <th className="px-4 py-3 font-semibold">Reason</th>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4]">
                {dispatchLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#777B75]">
                      No enforcement decisions logged yet for {selectedUserId}.
                    </td>
                  </tr>
                ) : (
                  dispatchLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F3EEE8]/45">
                      <td className="px-4 py-3 font-mono font-medium text-[#202B29]">{log.channel}</td>
                      <td className="px-4 py-3 text-[#5E645F]">{log.campaign}</td>
                      <td className="px-4 py-3">
                        <StatusBadge state={log.status} />
                      </td>
                      <td className="px-4 py-3 text-[#777B75]">{log.reason}</td>
                      <td className="px-4 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}
