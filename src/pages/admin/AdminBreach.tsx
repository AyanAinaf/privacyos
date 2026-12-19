import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Download,
  FileText,
  Play,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { WorkspaceLayout } from '../../components/Layout';
import {
  EmptyState,
  ReportDraftModal,
  SkeletonTable,
  StatusBadge,
  type IncidentReportResponse,
} from '../../components/DesignSystem';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiRequest, formatDateTime, safeJsonParse } from '../../api';
import type { BreachIncident, SecurityEvent } from '../../types';

export function AdminBreach() {
  const { notify } = useToast();
  const [incidents, setIncidents] = useState<BreachIncident[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<BreachIncident | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<'CONTAINED' | 'INVESTIGATING' | 'RESOLVED'>('CONTAINED');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reportModal, setReportModal] = useState<{
    report: IncidentReportResponse;
    initialTab: 'notice' | 'regulatory';
  } | null>(null);

  const [testEventType, setTestEventType] = useState<
    'BULK_EXPORT' | 'DATABASE_ACCESS' | 'UNAUTHORIZED_FIELD_ACCESS'
  >('DATABASE_ACCESS');
  const [testFields, setTestFields] = useState<string[]>(['name']);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [iRes, eRes] = await Promise.all([
        apiRequest<{ incidents: BreachIncident[] }>('/api/security/incidents'),
        apiRequest<{ events: SecurityEvent[] }>('/api/security/events'),
      ]);
      setIncidents(iRes.incidents);
      setEvents(eRes.events);
      setSelectedIncident((prev) => {
        if (prev) {
          const updated = iRes.incidents.find((x) => x.incidentId === prev.incidentId);
          if (updated) return updated;
        }
        return iRes.incidents[0] ?? null;
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Unable to load security data',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (selectedIncident) {
      setNotesDraft(selectedIncident.notes);
      setStatusDraft(selectedIncident.mitigationStatus);
    }
  }, [selectedIncident]);

  const handleSimulateBreach = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{
        incident: BreachIncident | null;
        affectedUserIds: string[];
        exposedFields: string[];
      }>('/api/security/simulate-breach', { method: 'POST' });

      if (res.incident) {
        setSelectedIncident(res.incident);
        notify({
          tone: 'warning',
          title: `Blocked export · ${res.incident.incidentId}`,
          description: `${res.affectedUserIds.length} subject(s) targeted (${res.exposedFields.join(', ') || 'no PII'}).`,
        });
      }
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Breach simulation failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRunRuleTest = async () => {
    if (testFields.length === 0) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        outcome: 'ALLOWED' | 'BLOCKED';
        affectedUserIds: string[];
        exposedFields: string[];
        reasons: string[];
      }>('/api/security/test-query', {
        method: 'POST',
        body: JSON.stringify({
          eventType: testEventType,
          requestedFields: testFields,
          maxRows: testEventType === 'BULK_EXPORT' ? 4 : 1,
        }),
      });
      notify({
        tone: res.outcome === 'BLOCKED' ? 'warning' : 'success',
        title: `Rule Engine: ${res.outcome}`,
        description:
          res.outcome === 'BLOCKED'
            ? res.reasons.join(' ')
            : `Allowed ${res.affectedUserIds.length} row(s): ${res.exposedFields.join(', ')}`,
      });
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Rule evaluation failed',
        description: err instanceof ApiError ? err.message : 'Unexpected server error.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveIncident = async () => {
    if (!selectedIncident) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ incident: BreachIncident }>(
        `/api/security/incidents/${selectedIncident.incidentId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            mitigationStatus: statusDraft,
            notes: notesDraft,
          }),
        }
      );
      setSelectedIncident(res.incident);
      notify({
        tone: 'success',
        title: `Incident ${res.incident.incidentId} updated`,
        description: `Status changed to ${res.incident.mitigationStatus}.`,
      });
      await loadData();
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Save failed',
        description: err instanceof ApiError ? err.message : 'Unable to save incident update.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openReport = async (initialTab: 'notice' | 'regulatory', directDownload = false) => {
    if (!selectedIncident) return;
    try {
      const report = await apiRequest<IncidentReportResponse>(
        `/api/security/incidents/${selectedIncident.incidentId}/report`
      );
      if (directDownload) {
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${report.incidentId}_incident_report.json`;
        a.click();
        URL.revokeObjectURL(url);
        notify({
          tone: 'success',
          title: 'Incident report downloaded',
          description: `${report.incidentId}_incident_report.json saved.`,
        });
      } else {
        setReportModal({ report, initialTab });
      }
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Report generation failed',
        description: err instanceof ApiError ? err.message : 'Unable to generate report.',
      });
    }
  };

  const toggleTestField = (field: string) => {
    setTestFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const criticalOpen = incidents.filter(
    (i) => i.severity === 'CRITICAL' && i.mitigationStatus !== 'RESOLVED'
  ).length;
  const containedCount = incidents.filter((i) => i.mitigationStatus === 'CONTAINED').length;
  const pendingCount = incidents.filter((i) => i.mitigationStatus === 'INVESTIGATING').length;

  return (
    <WorkspaceLayout
      breadcrumb="Governance Console / Breach Detection"
      title="Security Operations Center"
      action={
        <button
          type="button"
          onClick={handleSimulateBreach}
          disabled={busy}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FE6845] px-3 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#E85C3A] whitespace-nowrap cursor-pointer disabled:opacity-60 sm:min-h-0 sm:px-4"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="sm:hidden">{busy ? 'Running...' : 'Simulate'}</span>
          <span className="hidden sm:inline">{busy ? 'Simulating...' : 'Simulate Security Breach'}</span>
        </button>
      }
    >
      <div className="space-y-5 sm:space-y-6">
        {/* Deep Teal Editorial SOC Monitoring Panel */}
        <section className="rounded-2xl bg-[#17645F] p-4 text-[#FFFCF8] sm:rounded-3xl sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#FE6845]">
                Live Access Monitoring
              </p>
              <h2 className="font-editorial mt-1.5 text-2xl text-[#FFFCF8] sm:mt-2 sm:text-3xl">
                Threat Surveillance Panel
              </h2>
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-[#FFFCF8]/78">
                Rule-based anomaly evaluation protects sensitive identity and contact columns before
                external egress occurs.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-2xl border border-[#FFFCF8]/15 bg-[#0F4642]/75 px-4 py-3.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#FFFCF8]/70">
                  <Activity className="h-3.5 w-3.5" />
                  Incidents
                </div>
                <p className="font-editorial mt-1.5 text-3xl leading-none text-[#FFFCF8] tabular-nums">
                  {incidents.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#FE6845]/40 bg-[#FE6845]/15 px-4 py-3.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#FFD5C9]">
                  <Siren className="h-3.5 w-3.5 text-[#FE6845]" />
                  Critical
                </div>
                <p className="font-editorial mt-1.5 text-3xl leading-none text-[#FFFCF8] tabular-nums">
                  {criticalOpen}
                </p>
              </div>
              <div className="rounded-2xl border border-[#FFFCF8]/15 bg-[#0F4642]/75 px-4 py-3.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#FFFCF8]/70">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Contained
                </div>
                <p className="font-editorial mt-1.5 text-3xl leading-none text-[#FFFCF8] tabular-nums">
                  {containedCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#FFFCF8]/15 bg-[#0F4642]/75 px-4 py-3.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#FFFCF8]/70">
                  <FileText className="h-3.5 w-3.5" />
                  Pending
                </div>
                <p className="font-editorial mt-1.5 text-3xl leading-none text-[#FFFCF8] tabular-nums">
                  {pendingCount}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Anomaly Rule Tester embedded inside Deep Teal Monitoring Panel */}
          <div className="mt-7 border-t border-[#FFFCF8]/15 pt-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#FFFCF8]">
                    Interactive Anomaly Rule Tester
                  </h3>
                  <p className="mt-0.5 text-xs text-[#FFFCF8]/72">
                    Send a synthetic database access or bulk export request through the live rule engine.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <select
                    value={testEventType}
                    onChange={(e) =>
                      setTestEventType(
                        e.target.value as 'BULK_EXPORT' | 'DATABASE_ACCESS' | 'UNAUTHORIZED_FIELD_ACCESS'
                      )
                    }
                    className="min-h-[40px] w-full rounded-xl border border-[#FFFCF8]/20 bg-[#0F4642] px-3.5 py-2 text-xs font-medium text-[#FFFCF8] focus:border-[#FE6845] focus:outline-none sm:min-h-0 sm:w-auto"
                    aria-label="Request type"
                  >
                    <option value="DATABASE_ACCESS">Database Access (1 row)</option>
                    <option value="BULK_EXPORT">Bulk Export (all rows)</option>
                    <option value="UNAUTHORIZED_FIELD_ACCESS">Unauthorized Field Access</option>
                  </select>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['name', 'email', 'phone', 'location', 'passwordHash'].map((field) => {
                      const checked = testFields.includes(field);
                      return (
                        <button
                          key={field}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleTestField(field)}
                          className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer sm:min-h-0 ${
                            checked
                              ? 'border-[#FE6845] bg-[#FE6845] text-[#202B29]'
                              : 'border-[#FFFCF8]/20 bg-[#0F4642]/50 text-[#FFFCF8]/80 hover:bg-[#0F4642]'
                          }`}
                        >
                          {field}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunRuleTest}
                disabled={busy || testFields.length === 0}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FFFCF8] px-4 py-2.5 text-xs font-semibold text-[#17645F] transition-colors hover:bg-[#ECE5DC] whitespace-nowrap cursor-pointer disabled:opacity-50 sm:min-h-0 lg:w-auto"
              >
                <Play className="h-3.5 w-3.5" />
                Evaluate Request
              </button>
            </div>
          </div>
        </section>

        {/* Warm Ivory Incident Feed + Investigation Split */}
        <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-7">
            <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">Incident Feed</h2>
            {loading ? (
              <SkeletonTable rows={4} cols={4} />
            ) : incidents.length === 0 ? (
              <EmptyState
                title="No breach incidents detected"
                description="Trigger Simulate Security Breach above to test rule-based bulk export blocking against live SQLite records."
                icon={ShieldCheck}
                actionLabel="Simulate Security Breach"
                onAction={handleSimulateBreach}
              />
            ) : (
              <div className="space-y-3">
                {incidents.map((inc) => {
                  const active = selectedIncident?.incidentId === inc.incidentId;
                  const exposed = safeJsonParse<string[]>(inc.exposedFieldsJson, []);
                  const isLiveCritical =
                    inc.severity === 'CRITICAL' && inc.mitigationStatus !== 'RESOLVED';
                  return (
                    <motion.button
                      key={inc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedIncident(inc)}
                      whileHover={{ x: 2 }}
                      className={`w-full min-w-0 rounded-2xl border p-3.5 text-left transition-all cursor-pointer sm:p-4 ${
                        active
                          ? 'border-[#17645F] bg-[#E6F0EF]/55'
                          : 'border-[#E4DDD4] bg-[#FFFCF8] hover:border-[#D2C8BC] hover:bg-[#F3EEE8]/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                          <span className="break-all font-mono text-xs font-semibold text-[#202B29]">
                            {inc.incidentId}
                          </span>
                          <StatusBadge state={inc.severity} pulse={isLiveCritical} />
                        </div>
                        <StatusBadge state={inc.mitigationStatus} />
                      </div>
                      <p className="mt-2 break-words text-xs font-semibold text-[#202B29]">
                        {inc.suspiciousActivityType}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#5E645F]">
                        {inc.detectionReason}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DDD4] pt-2.5 text-[11px] text-[#777B75] tabular-nums">
                        <span className="min-w-0 break-words">
                          {inc.affectedUserCount} user(s) ·{' '}
                          <span className="font-mono font-semibold text-[#C43E20]">
                            {exposed.join(', ') || 'none'}
                          </span>
                        </span>
                        <span>{formatDateTime(inc.detectedAt)}</span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Investigation & Reporting Panel */}
          <div className="editorial-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-5">
            <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">Incident Investigation</h2>
            {!selectedIncident ? (
              <EmptyState
                title="Select an incident"
                description="Choose an incident from the feed to inspect affected accounts, exposed fields, and draft reports."
                icon={ShieldAlert}
              />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/65 p-3.5 sm:p-4">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-sm font-semibold text-[#202B29]">
                      {selectedIncident.incidentId}
                    </p>
                    <p className="mt-0.5 break-words text-[#5E645F]">
                      {selectedIncident.suspiciousActivityType}
                    </p>
                  </div>
                  <StatusBadge
                    state={selectedIncident.severity}
                    pulse={
                      selectedIncident.severity === 'CRITICAL' &&
                      selectedIncident.mitigationStatus !== 'RESOLVED'
                    }
                  />
                </div>

                <dl className="space-y-3">
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">Detection Explanation</dt>
                    <dd className="mt-1 leading-relaxed text-[#202B29]">
                      {selectedIncident.detectionReason}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">
                      Affected User Identifiers ({selectedIncident.affectedUserCount})
                    </dt>
                    <dd className="mt-1 break-words font-mono text-[11px] font-medium text-[#202B29]">
                      {safeJsonParse<string[]>(selectedIncident.affectedUserIdsJson, []).join(', ') || 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">
                      Exposed / Targeted Fields (Live DB)
                    </dt>
                    <dd className="mt-1 break-words font-mono text-[11px] font-semibold text-[#C43E20]">
                      {safeJsonParse<string[]>(selectedIncident.exposedFieldsJson, []).join(', ') || 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">Automated Action Taken</dt>
                    <dd className="mt-1 leading-relaxed text-[#5E645F]">
                      {selectedIncident.actionTaken}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-3 border-t border-[#E4DDD4] pt-4">
                  <div>
                    <label htmlFor="mit-status" className="block font-semibold text-[#202B29]">
                      Mitigation Status
                    </label>
                    <select
                      id="mit-status"
                      value={statusDraft}
                      onChange={(e) =>
                        setStatusDraft(
                          e.target.value as 'CONTAINED' | 'INVESTIGATING' | 'RESOLVED'
                        )
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs text-[#202B29] focus:border-[#17645F] focus:outline-none"
                    >
                      <option value="CONTAINED">Contained</option>
                      <option value="INVESTIGATING">Investigating</option>
                      <option value="RESOLVED">Resolved</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="inc-notes" className="block font-semibold text-[#202B29]">
                      Investigation Notes
                    </label>
                    <textarea
                      id="inc-notes"
                      rows={3}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs text-[#202B29] focus:border-[#17645F] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveIncident}
                    disabled={busy}
                    className="w-full rounded-xl bg-[#17645F] px-4 py-2.5 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] cursor-pointer disabled:opacity-50"
                  >
                    Save Investigation Update
                  </button>
                </div>

                <div className="space-y-2 border-t border-[#E4DDD4] pt-4">
                  <p className="text-[11px] font-semibold text-[#202B29]">
                    Communications &amp; Reporting
                  </p>
                  <button
                    type="button"
                    onClick={() => void openReport('notice')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#17645F]" />
                    Plain-Language User Notification
                  </button>
                  <button
                    type="button"
                    onClick={() => void openReport('regulatory')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-3 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] cursor-pointer"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-[#FE6845]" />
                    Regulatory Report Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => void openReport('regulatory', true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FE6845] px-3 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#E85C3A] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Incident Report (JSON)
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Monitored Access Events Table */}
        <section className="editorial-card rounded-2xl p-4 sm:p-6">
          <h2 className="font-editorial mb-4 text-lg text-[#202B29] sm:text-xl">
            Monitored Database Access &amp; Export Events
          </h2>
          {/* Mobile stacked event cards */}
          <div className="space-y-2.5 md:hidden">
            {events.map((ev) => (
              <div key={`m-${ev.id}`} className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="break-all font-mono font-semibold text-[#202B29]">{ev.eventId}</span>
                  <StatusBadge state={ev.outcome} />
                </div>
                <p className="mt-1 text-[11px] text-[#5E645F]">{ev.detectionRule}</p>
                <p className="mt-1 break-words font-mono text-[10px] text-[#777B75]">
                  {safeJsonParse<string[]>(ev.requestedFieldsJson, []).join(', ')}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DDD4] pt-2 text-[10px] text-[#777B75] tabular-nums">
                  <span>
                    <span className="font-mono text-[#202B29]">{ev.actorId}</span> · {ev.recordCount} row(s)
                  </span>
                  <span>{formatDateTime(ev.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#E4DDD4] md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Event ID</th>
                  <th className="px-3 py-3 font-semibold">Actor</th>
                  <th className="px-3 py-3 font-semibold">Rule</th>
                  <th className="px-3 py-3 font-semibold">Fields</th>
                  <th className="px-3 py-3 text-right font-semibold">Rows</th>
                  <th className="px-3 py-3 font-semibold">Outcome</th>
                  <th className="px-4 py-3 font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DDD4]">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#F3EEE8]/45">
                    <td className="px-4 py-3 font-mono font-medium text-[#202B29]">{ev.eventId}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[#777B75]">{ev.actorId}</td>
                    <td className="px-3 py-3 text-[#5E645F]">{ev.detectionRule}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[#777B75]">
                      {safeJsonParse<string[]>(ev.requestedFieldsJson, []).join(', ')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#202B29]">
                      {ev.recordCount}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge state={ev.outcome} />
                    </td>
                    <td className="px-4 py-3 text-[#777B75] tabular-nums whitespace-nowrap">
                      {formatDateTime(ev.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ReportDraftModal
        report={reportModal?.report ?? null}
        initialTab={reportModal?.initialTab ?? 'notice'}
        onClose={() => setReportModal(null)}
      />
    </WorkspaceLayout>
  );
}
