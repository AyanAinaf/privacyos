import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  Play,
  TimerReset,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  EmptyState,
  SkeletonCards,
  StatusBadge,
} from '../../components/DesignSystem';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime } from '../../api';
import type { RetentionNotification, RetentionPolicy } from '../../types';

export function AdminRetention() {
  const { notify } = useToast();
  const [policies, setPolicies] = useState<RetentionPolicy[]>([]);
  const [notifications, setNotifications] = useState<RetentionNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [advanceDays, setAdvanceDays] = useState(8);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        policies: RetentionPolicy[];
        notifications: RetentionNotification[];
      }>('/api/retention/policies');
      setPolicies(res.policies);
      setNotifications(res.notifications);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load retention policies',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUpdatePolicy = async (
    policy: RetentionPolicy,
    patch: Partial<Pick<RetentionPolicy, 'retentionDays' | 'action' | 'enabled'>>
  ) => {
    setBusy(policy.id);
    try {
      await apiRequest(`/api/retention/policies/${policy.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify({
        tone: 'success',
        title: 'Retention policy updated',
        description: `${policy.dataCategory} saved to database.`,
      });
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof ApiError ? err.message : 'Unable to update policy.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSimulateTimeline = async (executeExpired: boolean) => {
    setBusy(executeExpired ? 'simulate' : 'preview');
    try {
      const res = await apiRequest<{
        notificationsCreated: Array<unknown>;
        totalExpiredProcessed: number;
      }>('/api/retention/simulate-timeline', {
        method: 'POST',
        body: JSON.stringify({ advanceDays, executeExpired }),
      });
      notify({
        tone: 'success',
        title: `Timeline simulated (+${advanceDays} days)`,
        description: `${res.notificationsCreated.length} notice(s) emitted · ${res.totalExpiredProcessed} record(s) processed.`,
      });
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Simulation failed',
        description: err instanceof ApiError ? err.message : 'Unable to simulate timeline.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRunNow = async () => {
    setBusy('runnow');
    try {
      const res = await apiRequest<{ totalExpiredProcessed: number }>(
        '/api/retention/run-now',
        { method: 'POST' }
      );
      notify({
        tone: 'success',
        title: 'Manual retention sweep completed',
        description: `${res.totalExpiredProcessed} expired record(s) processed.`,
      });
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Sweep failed',
        description: err instanceof ApiError ? err.message : 'Unable to run retention sweep.',
      });
    } finally {
      setBusy(null);
    }
  };

  const pendingNotices = notifications.filter((n) => n.status === 'PENDING');
  const executedNotices = notifications.filter((n) => n.status === 'EXECUTED');

  const timelineStages = [
    {
      label: 'Active Policies',
      detail: `${policies.filter((p) => p.enabled).length} of ${policies.length} enabled`,
      icon: Clock,
      color: 'bg-[#E6F0EF] text-[#17645F]',
    },
    {
      label: 'Advance Notification',
      detail: `${pendingNotices.length} pending notice(s)`,
      icon: Bell,
      color: 'bg-[#FAF0DF] text-[#8C560B]',
    },
    {
      label: 'Expired Records',
      detail: `Simulated window: +${advanceDays}d`,
      icon: TimerReset,
      color: 'bg-[#FDECE7] text-[#C43E20]',
    },
    {
      label: 'Completed Operations',
      detail: `${executedNotices.length} executed batch(es)`,
      icon: CheckCircle2,
      color: 'bg-[#E6F0EF] text-[#17645F]',
    },
  ];

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Retention Policies"
      title="Retention Policies"
      action={
        <button
          type="button"
          onClick={handleRunNow}
          disabled={busy !== null}
          aria-label="Run Sweep Now"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer disabled:opacity-60 sm:min-h-0 sm:px-3.5"
        >
          <Play className="h-3.5 w-3.5 text-[#17645F]" />
          <span className="hidden min-[390px]:inline">{busy === 'runnow' ? 'Running...' : 'Run Sweep Now'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Visual Retention Lifecycle */}
        <section className="editorial-card rounded-2xl p-4 sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h2 className="font-editorial text-xl text-[#202B29] sm:text-2xl">
                Automated Retention Lifecycle
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5E645F]">
                Background scheduler sweeps every 60 seconds. Advance the clock to preview notices or process eligible expiries.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-2">
                <label htmlFor="ret-days" className="text-xs font-medium whitespace-nowrap text-[#777B75]">
                  Advance days
                </label>
                <input
                  id="ret-days"
                  type="number"
                  min={1}
                  max={365}
                  value={advanceDays}
                  onChange={(e) => setAdvanceDays(Math.max(1, Number(e.target.value) || 8))}
                  className="min-h-[40px] w-20 rounded-xl border border-[#D2C8BC] bg-[#F3EEE8]/50 px-3 py-2 font-mono text-xs tabular-nums focus:border-[#17645F] focus:bg-[#FFFCF8] focus:outline-none sm:min-h-0"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSimulateTimeline(false)}
                  disabled={busy !== null}
                  className="min-h-[40px] flex-1 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer disabled:opacity-60 sm:min-h-0 sm:flex-none"
                >
                  {busy === 'preview' ? 'Checking...' : 'Preview Notices'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateTimeline(true)}
                  disabled={busy !== null}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#17645F] px-3.5 py-2 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] whitespace-nowrap cursor-pointer disabled:opacity-60 sm:min-h-0 sm:flex-none sm:px-4"
                >
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  {busy === 'simulate' ? 'Simulating...' : 'Simulate Retention Timeline'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:mt-6 sm:gap-3 lg:grid-cols-4">
            {timelineStages.map((stage, idx) => {
              const Icon = stage.icon;
              return (
                <div
                  key={stage.label}
                  className="min-w-0 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/60 p-3 sm:p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${stage.color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-mono text-[10px] font-medium text-[#777B75]">
                        0{idx + 1}.
                      </p>
                      <p className="text-xs font-semibold text-[#202B29]">{stage.label}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-[#5E645F] tabular-nums">{stage.detail}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Policy Cards */}
        <section className="space-y-3">
          <h2 className="font-editorial text-xl text-[#202B29]">Configured Retention Policies</h2>
          {loading ? (
            <SkeletonCards count={3} />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {policies.map((p, idx) => (
                <motion.article
                  key={p.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                  className="editorial-card editorial-card-hover flex min-w-0 flex-col rounded-2xl p-4 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6F0EF] text-[#17645F]">
                        <Database className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#202B29]">{p.dataCategory}</h3>
                        <p className="break-all font-mono text-[11px] text-[#777B75]">{p.tableName}</p>
                      </div>
                    </div>
                    <StatusBadge state={p.action} />
                  </div>

                  <div className="mt-auto pt-4 sm:pt-5">
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/60 p-3 text-xs min-[360px]:grid-cols-2 sm:p-3.5">
                      <div>
                        <p className="text-[11px] text-[#777B75]">Retention Window</p>
                        <select
                          value={p.retentionDays}
                          disabled={busy === p.id}
                          onChange={(e) =>
                            void handleUpdatePolicy(p, { retentionDays: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-lg border border-[#D2C8BC] bg-[#FFFCF8] px-2.5 py-1.5 font-mono text-xs font-medium text-[#202B29] tabular-nums focus:border-[#17645F] focus:outline-none"
                          aria-label={`Retention days for ${p.dataCategory}`}
                        >
                          {[7, 14, 30, 60, 90, 180, 365].map((d) => (
                            <option key={d} value={d}>
                              {d} days
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#777B75]">Expiry Action</p>
                        <select
                          value={p.action}
                          disabled={busy === p.id}
                          onChange={(e) =>
                            void handleUpdatePolicy(p, {
                              action: e.target.value as 'DELETE' | 'ANONYMIZE',
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-[#D2C8BC] bg-[#FFFCF8] px-2.5 py-1.5 text-xs font-medium text-[#202B29] focus:border-[#17645F] focus:outline-none"
                          aria-label={`Expiry action for ${p.dataCategory}`}
                        >
                          <option value="ANONYMIZE">Anonymize</option>
                          <option value="DELETE">Delete</option>
                        </select>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#E4DDD4] pt-3 text-[11px] text-[#777B75]">
                      <span>Notice {p.advanceNoticeDays}d before expiry</span>
                      <span className="tabular-nums">Last run: {formatDateTime(p.lastRunAt)}</span>
                    </div>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </section>

        {/* Notifications History */}
        <section className="editorial-card rounded-2xl p-4 sm:p-6">
          <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">
            Advance Notifications &amp; Execution Log
          </h2>
          {notifications.length === 0 ? (
            <EmptyState
              title="No retention notifications yet"
              description="Run Preview Notices or Simulate Retention Timeline above to inspect upcoming expiry notifications."
              icon={Bell}
            />
          ) : (
            <>
              {/* Mobile notification cards */}
              <div className="space-y-2.5 md:hidden">
                {notifications.map((n) => (
                  <div key={`m-${n.id}`} className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 font-semibold text-[#202B29]">{n.dataCategory}</p>
                      <StatusBadge state={n.status} />
                    </div>
                    <p className="mt-1.5 leading-relaxed text-[#5E645F]">
                      {n.message}{' '}
                      <span className="text-[10px] text-[#777B75]">
                        ({n.isSimulated ? 'Simulated' : 'Scheduled'})
                      </span>
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E4DDD4] pt-2 text-[10px] text-[#777B75] tabular-nums">
                      <span>
                        <span className="font-mono font-semibold text-[#202B29]">{n.recordCount}</span> record(s)
                      </span>
                      <span>{formatDateTime(n.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-xl border border-[#E4DDD4] md:block">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Category</th>
                      <th className="px-4 py-3 font-semibold">Message</th>
                      <th className="px-3 py-3 text-right font-semibold">Records</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4DDD4]">
                    {notifications.map((n) => (
                      <tr key={n.id} className="hover:bg-[#F3EEE8]/45">
                        <td className="px-4 py-3 font-semibold text-[#202B29] whitespace-nowrap">
                          {n.dataCategory}
                        </td>
                        <td className="px-4 py-3 text-[#5E645F]">
                          {n.message}
                          <span className="ml-2 text-[10px] text-[#777B75]">
                            ({n.isSimulated ? 'Simulated' : 'Scheduled'})
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#202B29]">
                          {n.recordCount}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge state={n.status} />
                        </td>
                        <td className="px-4 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                          {formatDateTime(n.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </WorkspaceLayout>
  );
}
