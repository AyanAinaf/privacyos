import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  EmptyState,
  SkeletonTable,
  StatusBadge,
} from '../../components/DesignSystem';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime, safeJsonParse, truncateHash } from '../../api';
import type { AuditLog, ChainVerificationResult } from '../../types';

const CATEGORIES = ['ALL', 'CONSENT', 'ERASURE', 'RETENTION', 'SECURITY', 'AUTH', 'SYSTEM'];

export function AdminAuditLogs() {
  const { notify } = useToast();
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [verification, setVerification] = useState<ChainVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async (cat: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ logs: AuditLog[] }>(`/api/audit-logs?category=${cat}`);
      setLogs(res.logs);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load audit logs',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadLogs(category);
  }, [category, loadLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.summary.toLowerCase().includes(q) ||
        l.eventId.toLowerCase().includes(q) ||
        l.actorId.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
    );
  }, [logs, search]);

  const handleVerify = async (simulateTamperSequence?: number) => {
    try {
      const query = simulateTamperSequence
        ? `?simulateTamperSequence=${simulateTamperSequence}`
        : '';
      const res = await apiRequest<ChainVerificationResult>(`/api/audit-logs/verify${query}`);
      setVerification(res);
      notify({
        tone: res.valid ? 'success' : 'error',
        title: res.valid ? 'Audit chain verified' : 'Tamper detected',
        description: res.valid
          ? `Verified ${res.checkedRecords} linked entries.`
          : `Broken digest at sequence #${res.brokenAtSequence}.`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Verification failed',
        description: err instanceof ApiError ? err.message : 'Unable to verify audit chain.',
      });
    }
  };

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Audit Logs"
      title="Tamper-Evident Audit Ledger"
      action={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleVerify()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#17645F] px-3 py-2 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer sm:min-h-0 sm:px-3.5"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Verify</span>
            <span className="hidden sm:inline">Verify Chain</span>
          </button>
          <button
            type="button"
            onClick={() => void handleVerify(logs.length > 0 ? logs[0].sequence : 1)}
            title="Simulate Tamper Check"
            aria-label="Simulate Tamper Check"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-2.5 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap shrink-0 cursor-pointer sm:min-h-0 sm:min-w-0 sm:px-3"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#FE6845] sm:hidden" />
            <span className="hidden sm:inline">Simulate Tamper Check</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4 sm:space-y-5">
        {/* Filters & Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl bg-[#ECE5DC] p-1 lg:flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
                className={`min-h-[36px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer lg:min-h-0 ${
                  category === cat
                    ? 'bg-[#FFFCF8] text-[#17645F]'
                    : 'text-[#5E645F] hover:text-[#202B29]'
                }`}
              >
                {cat === 'ALL' ? 'All' : cat.charAt(0) + cat.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#777B75]" />
            <input
              type="search"
              aria-label="Search audit logs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search summary, actor, event ID..."
              className="min-h-[40px] w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] py-2 pr-3 pl-10 text-xs text-[#202B29] focus:border-[#17645F] focus:outline-none lg:min-h-0"
            />
          </div>
        </div>

        {/* Chain Verification Banner */}
        {verification ? (
          <div
            className={`rounded-2xl border p-4 text-xs leading-relaxed ${
              verification.valid
                ? 'border-[#B9D3D0] bg-[#E6F0EF] text-[#13534F]'
                : 'border-[#F2BFA9] bg-[#FDECE7] text-[#9E2F16]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {verification.valid ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#17645F]" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#C43E20]" />
              )}
              <span>
                {verification.valid
                  ? `Global SHA-256 audit hash chain verified across ${verification.checkedRecords} linked entries.`
                  : `Tampering detected at sequence #${verification.brokenAtSequence} (${verification.brokenEventId}).`}
              </span>
            </div>
            {verification.reason ? <p className="mt-1">{verification.reason}</p> : null}
            <p className="mt-1.5 text-[11px] opacity-85">{verification.disclaimer}</p>
          </div>
        ) : null}

        {/* Ledger Table */}
        {loading ? (
          <SkeletonTable rows={8} cols={6} />
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            title="No audit entries found"
            description="Adjust your search term or category filter to inspect logged events."
          />
        ) : (
          <>
            {/* Mobile Vertical Audit Timeline */}
            <div className="editorial-card rounded-2xl p-4 md:hidden">
              <ol className="relative space-y-4">
                <div
                  className="absolute top-2 bottom-2 left-[11px] w-px bg-[#E4DDD4]"
                  aria-hidden="true"
                />
                {filteredLogs.map((log) => {
                  const isOpen = expandedId === log.id;
                  return (
                    <li key={`m-${log.id}`} className="relative pl-7">
                      <span
                        className="absolute top-1.5 left-[7px] h-2.5 w-2.5 rounded-full border-2 border-[#FFFCF8] bg-[#17645F]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[#777B75] tabular-nums">
                              #{log.sequence}
                            </span>
                            <StatusBadge state={log.category} />
                          </div>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? 'Collapse' : 'Expand'} details for audit event ${log.eventId}`}
                            onClick={() => setExpandedId(isOpen ? null : log.id)}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5E645F] hover:bg-[#ECE5DC] cursor-pointer"
                          >
                            <ChevronDown
                              className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            />
                          </button>
                        </div>
                        <p className="mt-1.5 break-words font-medium leading-snug text-[#202B29]">
                          {log.summary}
                        </p>
                        <p className="mt-1 break-all font-mono text-[10px] text-[#777B75]">
                          {log.eventId} · {log.action}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[#E4DDD4] pt-2 text-[10px] text-[#777B75] tabular-nums">
                          <span className="break-all font-mono">{log.actorId}</span>
                          <span>{formatDateTime(log.timestamp)}</span>
                        </div>
                        {isOpen ? (
                          <div className="mt-3 space-y-2.5 border-t border-[#E4DDD4] pt-3">
                            <div>
                              <p className="text-[10px] font-semibold text-[#202B29]">Full SHA-256 Digest</p>
                              <p className="mt-1 break-all rounded-lg bg-[#0F4642] px-2.5 py-2 font-mono text-[10px] text-[#E6F0EF]">
                                {log.currentHash}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold text-[#202B29]">Previous Digest</p>
                              <p className="mt-1 break-all rounded-lg border border-[#E4DDD4] bg-[#FFFCF8] px-2.5 py-2 font-mono text-[10px] text-[#5E645F]">
                                {log.previousHash}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold text-[#202B29]">Structured Metadata</p>
                              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-[#E4DDD4] bg-[#FFFCF8] p-2.5 font-mono text-[10px] text-[#202B29]">
                                {JSON.stringify(
                                  safeJsonParse<Record<string, unknown>>(log.metadataJson, {}),
                                  null,
                                  2
                                )}
                              </pre>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Desktop Ledger Table (unchanged) */}
            <div className="editorial-card hidden overflow-hidden rounded-2xl md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Seq</th>
                      <th className="px-3 py-3 font-semibold">Category</th>
                      <th className="px-3 py-3 font-semibold">Event Summary</th>
                      <th className="px-3 py-3 font-semibold">Actor</th>
                      <th className="px-3 py-3 font-semibold">Hash Link</th>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                      <th className="px-3 py-3 text-right font-semibold" aria-label="Details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4DDD4]">
                    {filteredLogs.map((log) => {
                      const isOpen = expandedId === log.id;
                      return (
                        <Fragment key={log.id}>
                          <tr
                            onClick={() => setExpandedId(isOpen ? null : log.id)}
                            className="cursor-pointer transition-colors hover:bg-[#F3EEE8]/45"
                          >
                            <td className="px-4 py-3 font-mono tabular-nums text-[#777B75]">
                              #{log.sequence}
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge state={log.category} />
                            </td>
                            <td className="px-3 py-3 text-[#202B29]">
                              <p className="font-medium">{log.summary}</p>
                              <p className="mt-0.5 font-mono text-[10px] text-[#777B75]">
                                {log.eventId} · {log.action}
                              </p>
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-[#777B75]">
                              {log.actorId}
                            </td>
                            <td className="px-3 py-3 font-mono text-[10px] text-[#777B75] whitespace-nowrap">
                              <p>prev {truncateHash(log.previousHash, 6)}</p>
                              <p className="text-[#202B29]">curr {truncateHash(log.currentHash, 6)}</p>
                            </td>
                            <td className="px-4 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                              {formatDateTime(log.timestamp)}
                            </td>
                            <td className="px-3 py-3 text-right text-[#777B75]">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={`${isOpen ? 'Collapse' : 'Expand'} details for audit event ${log.eventId}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedId(isOpen ? null : log.id);
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#5E645F] transition-colors hover:bg-[#ECE5DC] hover:text-[#202B29] cursor-pointer"
                              >
                                <ChevronDown
                                  className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                                />
                              </button>
                            </td>
                          </tr>
                          {isOpen ? (
                            <tr className="bg-[#F3EEE8]/50">
                              <td colSpan={7} className="px-6 py-4">
                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                  <div>
                                    <p className="text-[11px] font-semibold text-[#202B29]">
                                      Full SHA-256 Digest
                                    </p>
                                    <p className="mt-1 break-all rounded-xl bg-[#0F4642] px-3.5 py-2.5 font-mono text-[10px] text-[#E6F0EF]">
                                      {log.currentHash}
                                    </p>
                                    <p className="mt-2.5 text-[11px] font-semibold text-[#202B29]">
                                      Previous Digest
                                    </p>
                                    <p className="mt-1 break-all rounded-xl border border-[#E4DDD4] bg-[#FFFCF8] px-3.5 py-2.5 font-mono text-[10px] text-[#5E645F]">
                                      {log.previousHash}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-[#202B29]">
                                      Structured Metadata
                                    </p>
                                    <pre className="mt-1 max-h-36 overflow-auto rounded-xl border border-[#E4DDD4] bg-[#FFFCF8] p-3 font-mono text-[10px] text-[#202B29]">
                                      {JSON.stringify(
                                        safeJsonParse<Record<string, unknown>>(log.metadataJson, {}),
                                        null,
                                        2
                                      )}
                                    </pre>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
