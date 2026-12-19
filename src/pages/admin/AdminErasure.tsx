import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  FileBadge2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  CertificateModal,
  ConfirmModal,
  EmptyState,
  SkeletonTable,
  StatusBadge,
} from '../../components/DesignSystem';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime, truncateHash } from '../../api';
import type {
  DiscoveryResult,
  ErasureCertificate,
  ErasureRequest,
} from '../../types';

export function AdminErasure() {
  const { notify } = useToast();
  const [selectedUserId, setSelectedUserId] = useState('user_402');
  const [discovery, setDiscovery] = useState<DiscoveryResult | null>(null);
  const [requests, setRequests] = useState<ErasureRequest[]>([]);
  const [certificates, setCertificates] = useState<ErasureCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmEraseOpen, setConfirmEraseOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [activeCert, setActiveCert] = useState<ErasureCertificate | null>(null);
  const [lastCompletedCert, setLastCompletedCert] = useState<ErasureCertificate | null>(null);
  const [expandedTable, setExpandedTable] = useState<string | null>(null);

  const loadAll = useCallback(async (userId: string) => {
    setLoading(true);
    try {
      const [dRes, rRes, cRes] = await Promise.all([
        apiRequest<DiscoveryResult>(`/api/erasure/discover/${userId}`),
        apiRequest<{ requests: ErasureRequest[] }>('/api/erasure/requests'),
        apiRequest<{ certificates: ErasureCertificate[] }>('/api/erasure/certificates'),
      ]);
      setDiscovery(dRes);
      setRequests(rRes.requests);
      setCertificates(cRes.certificates);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load erasure data',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll(selectedUserId);
  }, [selectedUserId, loadAll]);

  const handleCreateAndExecute = async () => {
    setBusy('erasure');
    try {
      const created = await apiRequest<{ request: ErasureRequest }>('/api/erasure/request', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUserId,
          reason: 'Administrator initiated cross-storage erasure workflow',
        }),
      });
      const executed = await apiRequest<{ certificate: ErasureCertificate }>(
        `/api/erasure/execute/${created.request.requestId}`,
        { method: 'POST' }
      );
      setConfirmEraseOpen(false);
      setLastCompletedCert(executed.certificate);
      setActiveCert(executed.certificate);
      notify({
        tone: 'success',
        title: 'Cross-storage erasure verified',
        description: `Certificate ${executed.certificate.certificateId} generated with SHA-256 integrity hash.`,
      });
      await loadAll(selectedUserId);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Erasure workflow failed',
        description: err instanceof ApiError ? err.message : 'Unable to execute erasure.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleExecuteExisting = async (requestId: string) => {
    setBusy(requestId);
    try {
      const res = await apiRequest<{ certificate: ErasureCertificate }>(
        `/api/erasure/execute/${requestId}`,
        { method: 'POST' }
      );
      setLastCompletedCert(res.certificate);
      setActiveCert(res.certificate);
      notify({
        tone: 'success',
        title: `Request ${requestId} completed`,
        description: `Certificate ${res.certificate.certificateId} ready to download.`,
      });
      await loadAll(selectedUserId);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Execution failed',
        description: err instanceof ApiError ? err.message : 'Unable to execute request.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleResetUser402 = async () => {
    setBusy('reset');
    try {
      await apiRequest('/api/admin/demo/reset-user', { method: 'POST' });
      setConfirmResetOpen(false);
      setLastCompletedCert(null);
      notify({
        tone: 'success',
        title: 'Synthetic user_402 restored',
        description: 'Ready to run erasure demonstrations again.',
      });
      await loadAll(selectedUserId);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Restore failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusy(null);
    }
  };

  const layer1Items = discovery?.locations.filter((l) => l.storageLayer === 'STORAGE_LAYER_1') ?? [];
  const layer2Items = discovery?.locations.filter((l) => l.storageLayer === 'STORAGE_LAYER_2') ?? [];
  const layer1Count = layer1Items.reduce((sum, l) => sum + l.recordCount, 0);
  const layer2Count = layer2Items.reduce((sum, l) => sum + l.recordCount, 0);

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Data Erasure"
      title="Data Erasure & Lineage"
      action={
        <div className="flex items-center gap-2">
          <select
            value={selectedUserId}
            onChange={(e) => {
              setSelectedUserId(e.target.value);
              setLastCompletedCert(null);
            }}
            className="rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2 font-mono text-xs font-medium text-[#202B29]"
            aria-label="Select subject user"
          >
            {['user_402', 'user_403', 'user_404', 'user_405'].map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            disabled={busy !== null}
            title="Restore user_402"
            aria-label="Restore user_402"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restore user_402</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Visual Data Lineage Diagram */}
        <section className="editorial-card rounded-2xl p-4 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-editorial text-xl text-[#202B29] sm:text-2xl">
                Visual Cross-Storage Data Lineage
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5E645F]">
                Live discovery map for{' '}
                <span className="font-mono font-semibold text-[#17645F]">{selectedUserId}</span>{' '}
                across Identity &amp; Contact and Activity &amp; Analytics stores.
              </p>
            </div>
            <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:flex-wrap min-[420px]:items-center">
              <Link
                to="/admin/retention"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap sm:min-h-0"
              >
                <Clock className="h-3.5 w-3.5 text-[#17645F]" />
                Retention Policies
              </Link>
              <button
                type="button"
                onClick={() => setConfirmEraseOpen(true)}
                disabled={busy !== null || discovery?.isAnonymized}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#C83D1F] px-4 py-2 text-xs font-semibold text-[#FFFCF8] transition-colors hover:bg-[#AE3319] whitespace-nowrap cursor-pointer disabled:opacity-50 sm:min-h-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {discovery?.isAnonymized ? 'Already Erased' : `Request Erasure (${selectedUserId})`}
              </button>
            </div>
          </div>

          {loading || !discovery ? (
            <div className="mt-6">
              <SkeletonTable rows={3} cols={4} />
            </div>
          ) : (
            <div className="mt-8 flex flex-col items-center gap-2">
              {/* Step 1: Individual Subject */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex w-full max-w-md items-center gap-3.5 rounded-2xl border border-[#B9D3D0] bg-[#E6F0EF] p-4"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#17645F] text-[#FFFCF8]">
                  <User className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#202B29]">Individual Subject</p>
                  <p className="font-mono text-[11px] text-[#5E645F]">
                    {discovery.userId} · {discovery.totalRecords} total records mapped
                  </p>
                </div>
                <StatusBadge state={discovery.isAnonymized ? 'VERIFIED_ERASED' : 'ALLOWED'} />
              </motion.div>

              <motion.div
                animate={{ y: [0, 3, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="py-1 text-[#17645F]"
                aria-hidden="true"
              >
                <ArrowDown className="h-5 w-5" />
              </motion.div>

              {/* Step 2: Identity & Contact Store */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 }}
                className="w-full max-w-3xl rounded-2xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-3.5 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#17645F] text-[#FFFCF8]">
                      <Database className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#202B29]">
                        Storage Layer 1 — Identity &amp; Contact Store
                      </p>
                      <p className="break-words text-[11px] text-[#777B75]">
                        users, user_profiles · Personal identifiers &amp; contact details
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#17645F] tabular-nums whitespace-nowrap shrink-0">
                    {layer1Count} rows
                  </span>
                </div>
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:mt-4 sm:grid-cols-2 sm:gap-3">
                  {layer1Items.map((loc) => {
                    const isOpen = expandedTable === loc.tableName;
                    return (
                      <div key={loc.tableName} className="min-w-0 rounded-xl border border-[#E4DDD4] bg-[#FFFCF8] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0 break-all font-mono text-xs font-semibold text-[#202B29]">
                            {loc.tableName}
                          </span>
                          <StatusBadge state={loc.erasureStrategy} />
                        </div>
                        {/* Desktop always visible */}
                        <p className="mt-1.5 hidden break-words font-mono text-[10px] text-[#777B75] sm:block">
                          {loc.fields.join(', ')}
                        </p>
                        {/* Mobile expandable field details */}
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedTable(isOpen ? null : loc.tableName)}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#17645F] sm:hidden cursor-pointer"
                        >
                          {isOpen ? 'Hide' : 'Show'} {loc.fields.length} field(s)
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {isOpen ? (
                          <p className="mt-1.5 break-words font-mono text-[10px] leading-relaxed text-[#777B75] sm:hidden">
                            {loc.fields.join(', ')}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </motion.div>

              <motion.div
                animate={{ y: [0, 3, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                className="py-1 text-[#FE6845]"
                aria-hidden="true"
              >
                <ArrowDown className="h-5 w-5" />
              </motion.div>

              {/* Step 3: Activity & Analytics Store */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.16 }}
                className="w-full max-w-3xl rounded-2xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-3.5 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FE6845] text-[#202B29]">
                      <Database className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#202B29]">
                        Storage Layer 2 — Activity &amp; Analytics Store
                      </p>
                      <p className="break-words text-[11px] text-[#777B75]">
                        user_activity_records, login_history, analytics_records
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#C43E20] tabular-nums whitespace-nowrap shrink-0">
                    {layer2Count} rows
                  </span>
                </div>
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:mt-4 sm:grid-cols-3 sm:gap-3">
                  {layer2Items.map((loc) => {
                    const isOpen = expandedTable === loc.tableName;
                    return (
                      <div key={loc.tableName} className="min-w-0 rounded-xl border border-[#E4DDD4] bg-[#FFFCF8] p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-all font-mono text-[11px] font-semibold text-[#202B29]">
                            {loc.tableName}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-[#777B75] tabular-nums">
                            {loc.recordCount}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <StatusBadge state={loc.erasureStrategy} />
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setExpandedTable(isOpen ? null : loc.tableName)}
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#17645F] sm:hidden cursor-pointer"
                          >
                            Fields
                            <ChevronDown className={`h-3 w-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                        </div>
                        {isOpen ? (
                          <p className="mt-2 break-words border-t border-[#E4DDD4] pt-2 font-mono text-[10px] leading-relaxed text-[#777B75] sm:hidden">
                            {loc.fields.join(', ')}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </motion.div>

              <motion.div
                animate={{ y: [0, 3, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
                className="py-1 text-[#17645F]"
                aria-hidden="true"
              >
                <ArrowDown className="h-5 w-5" />
              </motion.div>

              {/* Step 4: Erasure Certificate outcome */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.24 }}
                className="flex w-full max-w-md items-center gap-3.5 rounded-2xl border border-[#17645F]/25 bg-[#17645F] p-4 text-[#FFFCF8]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFFCF8]/12">
                  <ShieldCheck className="h-5 w-5 text-[#FE6845]" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#FFFCF8]">
                    Erasure / Anonymisation &amp; Certificate
                  </p>
                  <p className="text-[11px] text-[#FFFCF8]/78">
                    Transactional wipe · Post-verification · SHA-256 certificate
                  </p>
                </div>
              </motion.div>
            </div>
          )}
        </section>

        {/* Success banner after execution */}
        <AnimatePresence>
          {lastCompletedCert ? (
            <motion.section
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-4 rounded-2xl border border-[#B9D3D0] bg-[#E6F0EF] p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#17645F] text-[#FFFCF8]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#13534F]">
                    Erasure verified across both storage layers
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#17645F]">
                    {lastCompletedCert.certificateId} · hash{' '}
                    {truncateHash(lastCompletedCert.certificateIntegrityHash, 8)} ·{' '}
                    {formatDateTime(lastCompletedCert.completionTimestamp)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCert(lastCompletedCert)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#17645F] px-4 py-2 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer"
              >
                <FileBadge2 className="h-3.5 w-3.5" />
                Open Certificate
              </button>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {/* Requests & Certificates Grid */}
        <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-7">
            <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">Erasure Requests</h2>
            {requests.length === 0 ? (
              <EmptyState
                title="No erasure requests recorded"
                description="Initiate an erasure request above or from the Individual User Privacy Portal."
                icon={Database}
              />
            ) : (
              <>
                {/* Mobile stacked request cards */}
                <div className="space-y-2.5 md:hidden">
                  {requests.map((r) => (
                    <div key={`m-${r.id}`} className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-all font-mono font-semibold text-[#202B29]">{r.requestId}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#777B75]">{r.userId}</p>
                        </div>
                        <StatusBadge state={r.status} />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DDD4] pt-2.5">
                        <span className="text-[11px] text-[#777B75] tabular-nums">
                          {formatDateTime(r.requestedAt)}
                        </span>
                        {r.certificate ? (
                          <button
                            type="button"
                            onClick={() => setActiveCert(r.certificate!)}
                            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#17645F] hover:text-[#12504C] whitespace-nowrap cursor-pointer"
                          >
                            View cert
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleExecuteExisting(r.requestId)}
                            disabled={busy === r.requestId}
                            className="min-h-[36px] rounded-xl bg-[#17645F] px-3.5 py-1.5 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer"
                          >
                            {busy === r.requestId ? 'Running...' : 'Execute'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto rounded-xl border border-[#E4DDD4] md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Request ID</th>
                        <th className="px-3 py-3 font-semibold">Subject</th>
                        <th className="px-3 py-3 font-semibold">Status</th>
                        <th className="px-3 py-3 font-semibold">Requested</th>
                        <th className="px-4 py-3 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4DDD4]">
                      {requests.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F3EEE8]/45">
                          <td className="px-4 py-3 font-mono font-medium text-[#202B29]">
                            {r.requestId}
                          </td>
                          <td className="px-3 py-3 font-mono text-[#777B75]">{r.userId}</td>
                          <td className="px-3 py-3">
                            <StatusBadge state={r.status} />
                          </td>
                          <td className="px-3 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                            {formatDateTime(r.requestedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {r.certificate ? (
                              <button
                                type="button"
                                onClick={() => setActiveCert(r.certificate!)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#17645F] hover:text-[#12504C] whitespace-nowrap cursor-pointer"
                              >
                                View cert
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleExecuteExisting(r.requestId)}
                                disabled={busy === r.requestId}
                                className="rounded-xl bg-[#17645F] px-3 py-1.5 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer"
                              >
                                {busy === r.requestId ? 'Running...' : 'Execute'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-5">
            <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">Issued Certificates</h2>
            {certificates.length === 0 ? (
              <EmptyState
                title="No certificates yet"
                description="Certificates are issued automatically once post-erasure verification passes."
                icon={FileBadge2}
              />
            ) : (
              <ul className="space-y-2.5">
                {certificates.map((cert) => (
                  <li
                    key={cert.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/55 p-3.5 transition-colors hover:border-[#17645F]/40 sm:p-4"
                  >
                    <div className="min-w-0">
                      <p className="break-all font-mono text-xs font-semibold text-[#202B29]">
                        {cert.certificateId}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#777B75] tabular-nums">
                        {cert.userId} · {truncateHash(cert.certificateIntegrityHash, 6)} ·{' '}
                        {formatDateTime(cert.completionTimestamp)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveCert(cert)}
                      className="min-h-[38px] shrink-0 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-1.5 text-xs font-semibold text-[#17645F] hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer sm:min-h-0"
                    >
                      Open
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <ConfirmModal
        open={confirmEraseOpen}
        title={`Execute erasure for ${selectedUserId}?`}
        description="This performs a real transactional erasure across Storage Layer 1 and Storage Layer 2 inside SQLite."
        consequences={[
          'Anonymizes name, email, phone, and location in users & user_profiles.',
          'Unlinks activity and login history records while preserving non-personal aggregates.',
          'Deletes identifiable analytics events linked to this user.',
          'Generates a verifiable SHA-256 technical demonstration certificate.',
        ]}
        confirmLabel="Confirm & Execute Erasure"
        tone="danger"
        loading={busy === 'erasure'}
        onConfirm={handleCreateAndExecute}
        onClose={() => setConfirmEraseOpen(false)}
      />

      <ConfirmModal
        open={confirmResetOpen}
        title="Restore synthetic user_402?"
        description="This resets demonstration data for user_402 back to its seeded baseline so you can re-run erasure workflows."
        confirmLabel="Restore user_402"
        tone="primary"
        loading={busy === 'reset'}
        onConfirm={handleResetUser402}
        onClose={() => setConfirmResetOpen(false)}
      />

      <CertificateModal certificate={activeCert} onClose={() => setActiveCert(null)} />
    </WorkspaceLayout>
  );
}
