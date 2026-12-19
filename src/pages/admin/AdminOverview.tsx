import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  FileBadge2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  ConfirmModal,
  MetricCard,
  SkeletonCards,
  SkeletonTable,
  StatusBadge,
} from '../../components/DesignSystem';
import { ActivityTimeline } from '../../components/ActivityTimeline';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime, safeJsonParse } from '../../api';
import type { AdminOverviewData } from '../../types';

// Editorial Teal / Warm Ochre / Coral Orange
const PIE_COLORS = ['#17645F', '#B87314', '#FE6845'];

export function AdminOverview() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      setError(null);
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSimulateBreach = async () => {
    setBusyAction('breach');
    try {
      const res = await apiRequest<{
        incident: { incidentId: string; affectedUserCount: number } | null;
        exposedFields: string[];
      }>('/api/security/simulate-breach', { method: 'POST' });
      notify({
        tone: 'warning',
        title: 'Unauthorized bulk export blocked',
        description: res.incident
          ? `Incident ${res.incident.incidentId} created for ${res.incident.affectedUserCount} subject(s) (${res.exposedFields.join(', ') || 'no active PII'}).`
          : 'Simulated request evaluated without triggering an incident.',
      });
      await loadOverview(true);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Breach simulation failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateRetention = async () => {
    setBusyAction('retention');
    try {
      const res = await apiRequest<{
        totalExpiredProcessed: number;
        notificationsCreated: Array<unknown>;
      }>('/api/retention/simulate-timeline', {
        method: 'POST',
        body: JSON.stringify({ advanceDays: 8, executeExpired: true }),
      });
      notify({
        tone: 'success',
        title: 'Retention timeline simulated (+8 days)',
        description: `${res.notificationsCreated.length} notice(s) emitted and ${res.totalExpiredProcessed} expired record(s) processed.`,
      });
      await loadOverview(true);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Retention simulation failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetUser402 = async () => {
    setBusyAction('reset');
    try {
      await apiRequest('/api/admin/demo/reset-user', { method: 'POST' });
      setConfirmResetOpen(false);
      notify({
        tone: 'success',
        title: 'Synthetic user_402 restored',
        description: 'Identity, profile, consent defaults, and Layer 2 records are ready again.',
      });
      await loadOverview(true);
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Restore failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const criticalCount =
    data?.recentIncidents.filter((i) => i.severity === 'CRITICAL' && i.mitigationStatus !== 'RESOLVED').length ?? 0;
  const containedCount =
    data?.recentIncidents.filter((i) => i.mitigationStatus === 'CONTAINED').length ?? 0;

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Overview"
      title="Privacy Overview"
      action={
        <div className="flex items-center gap-2 sm:gap-2.5">
          <span className="hidden items-center gap-1.5 text-xs font-medium text-[#777B75] sm:inline-flex whitespace-nowrap">
            <Calendar className="h-3.5 w-3.5" />
            {todayFormatted}
          </span>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
            aria-label="Refresh overview"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#ECE5DC] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 sm:min-h-0 sm:px-3.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden min-[390px]:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5 sm:space-y-7">
        {/* Editorial Welcome Strip */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="editorial-card rounded-2xl p-4 sm:rounded-3xl sm:p-8"
        >
          <div className="flex flex-col gap-4 sm:gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0 flex-1 xl:max-w-md">
              <p className="text-xs font-semibold text-[#17645F]">Daily Briefing</p>
              <h2 className="font-editorial mt-1.5 text-2xl leading-[1.12] text-[#202B29] sm:mt-2 sm:text-4xl">
                Good morning, Privacy Officer
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5E645F] sm:mt-2 sm:text-sm">
                Live consent enforcement, cross-storage records, and security monitoring across your
                connected databases.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center xl:shrink-0 xl:flex-nowrap">
              <button
                type="button"
                onClick={handleSimulateBreach}
                disabled={busyAction !== null}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#FE6845] px-3.5 py-2.5 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#E85C3A] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 min-[420px]:col-span-2 sm:col-span-1 sm:min-h-0"
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {busyAction === 'breach' ? 'Simulating...' : 'Simulate Security Breach'}
              </button>
              <button
                type="button"
                onClick={handleSimulateRetention}
                disabled={busyAction !== null}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#17645F] px-3.5 py-2.5 text-xs font-semibold text-[#FFFCF8] transition-colors hover:bg-[#12504C] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 sm:min-h-0"
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {busyAction === 'retention' ? 'Running...' : 'Simulate Retention'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={busyAction !== null}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3.5 py-2.5 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#ECE5DC] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 sm:min-h-0"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                Restore user_402
              </button>
            </div>
          </div>
        </motion.section>

        {error ? (
          <div className="rounded-2xl border border-[#F2BFA9] bg-[#FDECE7] px-5 py-3.5 text-xs font-medium text-[#B8391D]">
            {error}
          </div>
        ) : null}

        {loading || !data ? (
          <>
            <SkeletonCards count={4} />
            <SkeletonTable rows={5} cols={4} />
          </>
        ) : (
          <>
            {/* 4 Editorial KPI Cards — 1 col on <360px, 2 col on mobile/tablet, 4 col on xl */}
            <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
              <MetricCard
                label="Tracked Subjects"
                value={data.metrics.totalUsers}
                description={`${data.metrics.activeUsers} active · ${data.metrics.anonymizedUsers} anonymized`}
                icon={Users}
                accent="teal"
                delay={0}
              />
              <MetricCard
                label="Purpose Consents"
                value={data.metrics.grantedConsents}
                valueSuffix={`/ ${data.metrics.totalConsents}`}
                description={`${data.metrics.deniedConsents} denied/withdrawn · ${data.metrics.blockedMarketingCount} blocked`}
                icon={UserCheck}
                accent="teal"
                delay={0.05}
              />
              <MetricCard
                label="Erasure Certificates"
                value={data.metrics.completedCertificates}
                description={`${data.metrics.openErasureRequests} pending request(s)`}
                icon={FileBadge2}
                accent="sage"
                delay={0.1}
              />
              <MetricCard
                label="Security Incidents"
                value={data.metrics.openIncidents}
                description={`${data.metrics.totalIncidents} total · ${data.metrics.auditLogsCount} audit entries`}
                icon={ShieldAlert}
                accent={data.metrics.openIncidents > 0 ? 'coral' : 'teal'}
                delay={0.15}
                badge={
                  criticalCount > 0 ? (
                    <StatusBadge state="CRITICAL" pulse />
                  ) : undefined
                }
              />
            </section>

            {/* Consent Analytics (Pie + Bar) */}
            <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
              <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-4">
                <div>
                  <h3 className="font-editorial text-lg text-[#202B29] sm:text-xl">Consent Breakdown</h3>
                  <p className="mt-0.5 text-xs text-[#777B75]">
                    Current live state across all subjects
                  </p>
                </div>
                <div className="mt-3 h-48 w-full min-w-0 sm:mt-4 sm:h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.charts.consentStatus}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={74}
                        paddingAngle={3}
                        stroke="none"
                        animationDuration={400}
                      >
                        {data.charts.consentStatus.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          backgroundColor: '#FFFCF8',
                          borderColor: '#E4DDD4',
                          color: '#202B29',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#E4DDD4] pt-3.5 text-center sm:mt-3 sm:pt-4">
                  {data.charts.consentStatus.map((item, idx) => (
                    <div key={item.name} className="min-w-0">
                      <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-[#777B75] sm:gap-1.5 sm:text-[11px]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: PIE_COLORS[idx] }}
                        />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <p className="font-editorial mt-1 text-xl leading-none text-[#202B29] tabular-nums sm:text-2xl">
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                  <div className="min-w-0">
                    <h3 className="font-editorial text-lg text-[#202B29] sm:text-xl">
                      Consent Analytics by Purpose
                    </h3>
                    <p className="mt-0.5 text-xs text-[#777B75]">
                      Aggregated directly from Prisma consent_records
                    </p>
                  </div>
                  <Link
                    to="/admin/consents"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#17645F] hover:text-[#12504C] whitespace-nowrap"
                  >
                    Manage consents
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {/* Mobile horizontal stacked bar chart for zero label overlap */}
                <div className="mt-4 md:hidden">
                  <div className="mb-2.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#5E645F]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#17645F]" />
                      Granted
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#B87314]" />
                      Denied
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#FE6845]" />
                      Withdrawn
                    </span>
                  </div>
                  <div
                    className="w-full min-w-0"
                    style={{ height: Math.max(220, data.charts.consentByPurpose.length * 42) }}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.charts.consentByPurpose}
                        layout="vertical"
                        margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4DDD4" horizontal={false} />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fontSize: 10, fill: '#5E645F' }}
                          axisLine={{ stroke: '#E4DDD4' }}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="purpose"
                          width={108}
                          tick={{ fontSize: 10, fill: '#202B29' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '12px',
                            backgroundColor: '#FFFCF8',
                            borderColor: '#E4DDD4',
                            color: '#202B29',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="granted" name="Granted" stackId="m" fill="#17645F" barSize={18} />
                        <Bar dataKey="denied" name="Denied" stackId="m" fill="#B87314" barSize={18} />
                        <Bar dataKey="withdrawn" name="Withdrawn" stackId="m" fill="#FE6845" radius={[0, 4, 4, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Desktop vertical stacked bar chart (unchanged) */}
                <div className="mt-4 hidden h-64 w-full min-w-0 md:block">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.charts.consentByPurpose}
                      margin={{ top: 8, right: 16, left: 20, bottom: 28 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4DDD4" vertical={false} />
                      <XAxis
                        dataKey="purpose"
                        tick={{ fontSize: 10, fill: '#5E645F' }}
                        interval={0}
                        angle={-16}
                        textAnchor="end"
                        height={58}
                        axisLine={{ stroke: '#E4DDD4' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#5E645F' }}
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          backgroundColor: '#FFFCF8',
                          borderColor: '#E4DDD4',
                          color: '#202B29',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="granted" name="Granted" stackId="a" fill="#17645F" animationDuration={400} />
                      <Bar dataKey="denied" name="Denied" stackId="a" fill="#B87314" animationDuration={400} />
                      <Bar dataKey="withdrawn" name="Withdrawn" stackId="a" fill="#FE6845" radius={[4, 4, 0, 0]} animationDuration={400} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Security Incidents + Storage Monitoring */}
            <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
              <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-6">
                <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                  <div className="min-w-0">
                    <h3 className="font-editorial text-lg text-[#202B29] sm:text-xl">Security Incidents</h3>
                    <p className="mt-0.5 text-xs text-[#777B75]">
                      Rule-based anomaly detections &amp; recent events
                    </p>
                  </div>
                  <Link
                    to="/admin/breach"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#C43E20] hover:text-[#A33017] whitespace-nowrap"
                  >
                    Open SOC
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:mt-5 sm:gap-3">
                  <div className="min-w-0 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-3 sm:p-4">
                    <p className="truncate text-[11px] font-medium text-[#777B75]">Total</p>
                    <p className="font-editorial mt-1.5 text-2xl leading-none text-[#202B29] tabular-nums sm:text-3xl">
                      {data.metrics.totalIncidents}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl border border-[#F2BFA9] bg-[#FDECE7]/80 p-3 sm:p-4">
                    <p className="truncate text-[11px] font-medium text-[#B8391D]">Critical (Open)</p>
                    <p className="font-editorial mt-1.5 text-2xl leading-none text-[#C43E20] tabular-nums sm:text-3xl">
                      {criticalCount}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl border border-[#E9D6B8] bg-[#FAF0DF]/80 p-3 sm:p-4">
                    <p className="truncate text-[11px] font-medium text-[#8C560B]">Contained</p>
                    <p className="font-editorial mt-1.5 text-2xl leading-none text-[#8C560B] tabular-nums sm:text-3xl">
                      {containedCount}
                    </p>
                  </div>
                </div>

                <div className="mt-4 divide-y divide-[#E4DDD4]">
                  {data.recentIncidents.length === 0 ? (
                    <p className="py-7 text-center text-xs text-[#777B75]">
                      No security incidents detected. All monitored access requests passed policy.
                    </p>
                  ) : (
                    data.recentIncidents.slice(0, 4).map((inc) => (
                      <div key={inc.id} className="flex items-center justify-between gap-3 py-3.5">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-semibold text-[#202B29]">
                            {inc.incidentId}
                          </p>
                          <p className="truncate text-[11px] text-[#777B75]">
                            {inc.affectedUserCount} user(s) ·{' '}
                            {safeJsonParse<string[]>(inc.exposedFieldsJson, []).join(', ') || 'no PII'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge
                            state={inc.severity}
                            pulse={inc.severity === 'CRITICAL' && inc.mitigationStatus !== 'RESOLVED'}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-6">
                <div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
                  <div className="min-w-0">
                    <h3 className="font-editorial text-lg text-[#202B29] sm:text-xl">Storage Monitoring</h3>
                    <p className="mt-0.5 text-xs text-[#777B75]">
                      Cross-storage counts &amp; SHA-256 chain status
                    </p>
                  </div>
                  <Link
                    to="/admin/erasure"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#17645F] hover:text-[#12504C] whitespace-nowrap"
                  >
                    Lineage view
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#202B29]">
                      <Database className="h-4 w-4 text-[#17645F]" />
                      Storage Layer 1
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#777B75]">Identity &amp; Contact Store</p>
                    <p className="mt-3 font-editorial text-3xl leading-none text-[#202B29] tabular-nums">
                      {data.storageLayers.layer1Records}{' '}
                      <span className="font-sans text-xs font-normal text-[#777B75]">rows</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#202B29]">
                      <Database className="h-4 w-4 text-[#FE6845]" />
                      Storage Layer 2
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#777B75]">Activity, Logins &amp; Analytics</p>
                    <p className="mt-3 font-editorial text-3xl leading-none text-[#202B29] tabular-nums">
                      {data.storageLayers.layer2Activity +
                        data.storageLayers.layer2Logins +
                        data.storageLayers.layer2Analytics}{' '}
                      <span className="font-sans text-xs font-normal text-[#777B75]">rows</span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 divide-y divide-[#E4DDD4] rounded-xl border border-[#E4DDD4] px-4 text-xs">
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5E645F]">Database Engine</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#202B29]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#17645F]" />
                      {data.systemHealth.database}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5E645F]">Consent Hash Chain</span>
                    <StatusBadge state={data.systemHealth.consentChainValid ? 'VALID' : 'INVALID'} />
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5E645F]">Audit Log Hash Chain</span>
                    <StatusBadge state={data.systemHealth.auditChainValid ? 'VALID' : 'INVALID'} />
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5E645F]">Retention Scheduler</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#202B29]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#17645F]" />
                      {data.systemHealth.retentionScheduler}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Recent Activity Timeline */}
            <section className="editorial-card min-w-0 rounded-2xl p-4 sm:p-7">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2 sm:mb-5 sm:items-center">
                <div className="min-w-0">
                  <h3 className="font-editorial text-lg text-[#202B29] sm:text-xl">Recent Activity</h3>
                  <p className="mt-0.5 text-xs text-[#777B75]">
                    Chronological ledger of consents, erasures, security blocks, and admin actions
                  </p>
                </div>
                <Link
                  to="/admin/audit"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#17645F] hover:text-[#12504C] whitespace-nowrap"
                >
                  Full audit ledger
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <ActivityTimeline items={data.recentAuditLogs} maxItems={8} />
              {data.recentAuditLogs[0] ? (
                <p className="mt-5 border-t border-[#E4DDD4] pt-3.5 text-[11px] text-[#777B75] tabular-nums">
                  Latest event recorded {formatDateTime(data.recentAuditLogs[0].timestamp)}
                </p>
              ) : null}
            </section>
          </>
        )}
      </div>

      <ConfirmModal
        open={confirmResetOpen}
        title="Restore synthetic user_402?"
        description="This resets demonstration data for user_402 back to its original seeded state across Storage Layer 1 and Layer 2."
        consequences={[
          'Restores name, email, phone, and location for user_402.',
          'Removes previous erasure requests and certificates for user_402 only.',
          'Leaves other synthetic users and security incidents intact.',
        ]}
        confirmLabel="Restore user_402"
        tone="primary"
        loading={busyAction === 'reset'}
        onConfirm={handleResetUser402}
        onClose={() => setConfirmResetOpen(false)}
      />
    </WorkspaceLayout>
  );
}
