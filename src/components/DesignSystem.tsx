import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, animate } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileBadge2,
  FileText,
  Printer,
  ShieldAlert,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { formatDateTime, safeJsonParse } from '../api';
import type { ErasureCertificate } from '../types';

export function PrivacyOSLogoMark({
  className = 'h-8 w-8',
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-center rounded-xl shrink-0 ${
        inverted
          ? 'bg-[#FFFCF8]/12 text-[#FFFCF8] border border-[#FFFCF8]/20'
          : 'bg-[#17645F] text-[#FFFCF8]'
      } ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.9">
        <path
          d="M12 3l7.5 3v5.7c0 4.6-3.1 8.4-7.5 9.6-4.4-1.2-7.5-5-7.5-9.6V6L12 3z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="11.4" r="2.2" fill="#FE6845" stroke="none" />
      </svg>
    </div>
  );
}

export function AnimatedCounter({ value, className = '' }: { value: number; className?: string }) {
  const [display, setDisplay] = useState(0);
  const currentRef = useRef(0);

  useEffect(() => {
    const controls = animate(currentRef.current, value, {
      duration: 0.55,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        const rounded = Math.round(latest);
        currentRef.current = rounded;
        setDisplay(rounded);
      },
    });
    return () => controls.stop();
  }, [value]);

  return <span className={`tabular-nums ${className}`}>{display}</span>;
}

export function MetricCard({
  label,
  value,
  valueSuffix,
  description,
  icon: Icon,
  accent = 'teal',
  delay = 0,
  badge,
}: {
  label: string;
  value: number;
  valueSuffix?: string;
  description: string;
  icon: LucideIcon;
  accent?: 'teal' | 'coral' | 'amber' | 'sage' | 'indigo' | 'emerald' | 'violet' | 'red';
  delay?: number;
  badge?: ReactNode;
}) {
  const iconStyles: Record<string, string> = {
    teal: 'bg-[#E6F0EF] text-[#17645F]',
    emerald: 'bg-[#E6F0EF] text-[#17645F]',
    indigo: 'bg-[#E6F0EF] text-[#17645F]',
    coral: 'bg-[#FDECE7] text-[#C43E20]',
    red: 'bg-[#FDECE7] text-[#C43E20]',
    amber: 'bg-[#FAF0DF] text-[#8C560B]',
    sage: 'bg-[#ECE5DC] text-[#202B29]',
    violet: 'bg-[#ECE5DC] text-[#17645F]',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -2 }}
      className="editorial-card editorial-card-hover flex min-w-0 flex-col justify-between rounded-2xl p-4 sm:p-6"
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="min-w-0 text-[11px] font-semibold leading-snug text-[#5E645F] sm:text-xs">{label}</p>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {badge ? <span className="hidden sm:inline-flex">{badge}</span> : null}
          <div className={`flex h-8 w-8 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${iconStyles[accent] ?? iconStyles.teal}`}>
            <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </div>
        </div>
      </div>

      <div className="mt-3.5 sm:mt-5">
        <div className="flex flex-wrap items-baseline gap-1.5">
          <p className="font-editorial text-3xl leading-none text-[#202B29] tabular-nums sm:text-4xl">
            <AnimatedCounter value={value} />
          </p>
          {valueSuffix ? (
            <span className="font-mono text-[11px] font-medium text-[#777B75] tabular-nums sm:text-xs">
              {valueSuffix}
            </span>
          ) : null}
        </div>
        {badge ? <div className="mt-1.5 sm:hidden">{badge}</div> : null}
        <p className="mt-2 text-[11px] leading-relaxed text-[#777B75] sm:mt-2.5 sm:text-xs">{description}</p>
      </div>
    </motion.div>
  );
}

export function StatusBadge({
  state,
  pulse = false,
}: {
  state: string;
  pulse?: boolean;
}) {
  const upper = state.toUpperCase();
  let textTone = 'text-[#5E645F]';
  let dot = 'bg-[#777B75]';
  const label = upper
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

  if (
    ['GRANTED', 'ALLOWED', 'SENT', 'COMPLETED', 'VERIFIED_ERASED', 'RESOLVED', 'VALID', 'EXECUTED'].includes(upper)
  ) {
    textTone = 'text-[#13534F]';
    dot = 'bg-[#17645F]';
  } else if (
    ['WITHDRAWN', 'BLOCKED', 'BLOCKED_BY_CONSENT', 'CRITICAL', 'INVALID', 'FAILED'].includes(upper)
  ) {
    textTone = 'text-[#B8391D]';
    dot = 'bg-[#FE6845]';
  } else if (
    ['DENIED', 'HIGH', 'PENDING', 'DISCOVERED', 'INVESTIGATING', 'MEDIUM', 'CONTAINED', 'PARTIAL'].includes(upper)
  ) {
    textTone = 'text-[#8C560B]';
    dot = 'bg-[#B87314]';
  } else if (['LOW', 'ANONYMIZE', 'DELETE'].includes(upper)) {
    textTone = 'text-[#17645F]';
    dot = 'bg-[#17645F]/75';
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${textTone}`}>
      <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
        {pulse ? (
          <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dot}`} />
        ) : null}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${dot}`} />
      </span>
      {label}
    </span>
  );
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="editorial-card rounded-2xl p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="h-3 w-20 animate-pulse rounded bg-[#ECE5DC] sm:w-24" />
            <div className="h-8 w-8 animate-pulse rounded-xl bg-[#ECE5DC] sm:h-9 sm:w-9" />
          </div>
          <div className="mt-4 h-8 w-14 animate-pulse rounded bg-[#E4DDD4] sm:mt-5 sm:h-9 sm:w-16" />
          <div className="mt-2.5 h-3 w-28 animate-pulse rounded bg-[#ECE5DC] sm:mt-3 sm:w-36" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="editorial-card divide-y divide-[#E4DDD4] overflow-hidden rounded-2xl">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 px-5 py-4">
          {Array.from({ length: cols }).map((__, cIdx) => (
            <div
              key={cIdx}
              className="h-3.5 animate-pulse rounded bg-[#ECE5DC]"
              style={{ width: cIdx === 0 ? '20%' : cIdx === cols - 1 ? '14%' : '22%' }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = ShieldCheck,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#D2C8BC] bg-[#FFFCF8] px-6 py-12 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECE5DC] text-[#17645F]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-3.5 text-sm font-semibold text-[#202B29]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#777B75]">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-[#17645F] px-5 py-2.5 text-xs font-semibold text-[#FFFCF8] transition-colors hover:bg-[#12504C] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openModalCount = 0;
let previousBodyOverflow = '';

function useModalAccessibility(
  open: boolean,
  dialogRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
  canClose = true
) {
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);
  onCloseRef.current = onClose;
  canCloseRef.current = canClose;

  useEffect(() => {
    if (!open) return;

    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rootEl = document.getElementById('root');

    openModalCount += 1;
    if (openModalCount === 1) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (rootEl) {
        rootEl.setAttribute('inert', '');
        rootEl.setAttribute('aria-hidden', 'true');
      }
    }

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (canCloseRef.current) {
          e.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !container.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
        if (rootEl) {
          rootEl.removeAttribute('inert');
          rootEl.removeAttribute('aria-hidden');
        }
      }
      if (trigger && trigger.isConnected) {
        trigger.focus();
      }
    };
  }, [open, dialogRef]);
}

function ModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

export function ConfirmModal({
  open,
  title,
  description,
  consequences,
  confirmLabel,
  tone = 'danger',
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalAccessibility(open, dialogRef, onClose, !loading);

  return (
    <ModalPortal>
      <AnimatePresence>
        {open ? (
          <motion.div
            key="confirm-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F4642]/45 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            onClick={() => !loading && onClose()}
          >
            <motion.div
              ref={dialogRef}
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] shadow-2xl focus:outline-none"
            >
              <div className="p-5 sm:p-6">
                <div className="flex items-start gap-3 sm:gap-3.5">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      tone === 'danger' ? 'bg-[#FDECE7] text-[#C43E20]' : 'bg-[#E6F0EF] text-[#17645F]'
                    }`}
                  >
                    {tone === 'danger' ? <AlertTriangle className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 id={titleId} className="font-editorial text-lg leading-snug text-[#202B29] sm:text-xl">{title}</h3>
                    <p id={descId} className="mt-1.5 text-xs leading-relaxed text-[#5E645F]">{description}</p>
                  </div>
                </div>

                {consequences && consequences.length > 0 ? (
                  <ul className="mt-4 space-y-2 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/60 p-3.5 text-xs text-[#202B29] sm:mt-5 sm:p-4">
                    {consequences.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FE6845]" />
                        <span className="min-w-0 break-words">{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#E4DDD4] bg-[#F3EEE8]/55 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="min-h-[42px] w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-4 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#ECE5DC] cursor-pointer disabled:opacity-50 sm:min-h-0 sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={loading}
                  className={`min-h-[42px] w-full rounded-xl px-4 py-2 text-xs font-semibold text-[#FFFCF8] transition-colors cursor-pointer disabled:opacity-60 sm:min-h-0 sm:w-auto ${
                    tone === 'danger'
                      ? 'bg-[#C83D1F] hover:bg-[#AE3319]'
                      : 'bg-[#17645F] hover:bg-[#12504C]'
                  }`}
                >
                  {loading ? 'Processing...' : confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </ModalPortal>
  );
}

export function CertificateModal({
  certificate,
  onClose,
}: {
  certificate: ErasureCertificate | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = Boolean(certificate);
  useModalAccessibility(open, dialogRef, onClose);

  const locations = certificate
    ? safeJsonParse<
        Array<{
          storageLayer: string;
          layerLabel: string;
          tableName: string;
          fieldsProcessed: string[];
          action: string;
          recordsAffected: number;
          status: string;
        }>
      >(certificate.storageLocationsProcessedJson, [])
    : [];

  const verification = certificate
    ? safeJsonParse<Record<string, boolean | string>>(certificate.verificationResultsJson, {})
    : {};

  const handleDownloadJson = () => {
    if (!certificate) return;
    const payload = {
      certificateId: certificate.certificateId,
      notice: certificate.notice,
      userId: certificate.userId,
      requestId: certificate.requestId,
      requestTimestamp: certificate.requestTimestamp,
      completionTimestamp: certificate.completionTimestamp,
      status: certificate.status,
      storageLocationsProcessed: locations,
      verificationResults: verification,
      certificateIntegrityHash: certificate.certificateIntegrityHash,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${certificate.certificateId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ModalPortal>
      <AnimatePresence>
        {certificate ? (
          <motion.div
            key="certificate-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F4642]/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={onClose}
          >
            <motion.div
              ref={dialogRef}
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] shadow-2xl focus:outline-none"
            >
              <div className="flex items-start justify-between gap-2 bg-[#17645F] px-4 py-4 text-[#FFFCF8] sm:px-6 sm:py-5">
                <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FFFCF8]/20 bg-[#FFFCF8]/12 sm:h-10 sm:w-10">
                    <FileBadge2 className="h-5 w-5 text-[#FE6845]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#FFFCF8]/75">
                      Technical Demonstration Record
                    </p>
                    <h2 id={titleId} className="font-editorial text-xl tracking-tight text-[#FFFCF8] sm:text-2xl">
                      Data Erasure Certificate
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#FFFCF8]/75 transition-colors hover:bg-[#FFFCF8]/10 hover:text-[#FFFCF8] cursor-pointer"
                  aria-label="Close certificate"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-5 px-4 py-5 text-sm sm:space-y-6 sm:px-6 sm:py-6">
                <div className="rounded-xl border border-[#E9D6B8] bg-[#FAF0DF] px-3.5 py-3 text-xs leading-relaxed text-[#7A4B0A] sm:px-4">
                  {certificate.notice}
                </div>

                <dl className="grid grid-cols-1 gap-3.5 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/55 p-3.5 sm:grid-cols-2 sm:gap-4 sm:p-4">
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-[#777B75]">Certificate ID</dt>
                    <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-[#202B29]">
                      {certificate.certificateId}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-[#777B75]">Request ID</dt>
                    <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-[#202B29]">
                      {certificate.requestId}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-[#777B75]">Subject User ID</dt>
                    <dd className="mt-0.5 break-all font-mono text-xs font-semibold text-[#202B29]">
                      {certificate.userId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">Verification Status</dt>
                    <dd className="mt-1">
                      <StatusBadge state={certificate.status} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">Requested At</dt>
                    <dd className="mt-0.5 text-xs text-[#202B29] tabular-nums">
                      {formatDateTime(certificate.requestTimestamp)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium text-[#777B75]">Completed At</dt>
                    <dd className="mt-0.5 text-xs text-[#202B29] tabular-nums">
                      {formatDateTime(certificate.completionTimestamp)}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-xs font-semibold text-[#202B29]">Storage Locations Processed</h3>
                  {/* Mobile cards */}
                  <div className="mt-2 space-y-2 sm:hidden">
                    {locations.map((loc) => (
                      <div
                        key={`m-${loc.storageLayer}-${loc.tableName}`}
                        className="rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/45 p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-all font-mono font-semibold text-[#202B29]">
                            {loc.tableName}
                          </span>
                          <span className="shrink-0 font-mono font-semibold text-[#17645F] tabular-nums">
                            {loc.recordsAffected}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#5E645F]">{loc.layerLabel}</p>
                        <div className="mt-2">
                          <StatusBadge state={loc.action} />
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop table */}
                  <div className="mt-2 hidden overflow-x-auto rounded-xl border border-[#E4DDD4] sm:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4DDD4] bg-[#F3EEE8]/70 text-[#5E645F]">
                        <tr>
                          <th className="px-3.5 py-2.5 font-medium">Storage Layer</th>
                          <th className="px-3.5 py-2.5 font-medium">Table</th>
                          <th className="px-3.5 py-2.5 font-medium">Action</th>
                          <th className="px-3.5 py-2.5 text-right font-medium">Records</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4DDD4]">
                        {locations.map((loc) => (
                          <tr key={`${loc.storageLayer}-${loc.tableName}`}>
                            <td className="px-3.5 py-2.5 text-[#202B29]">{loc.layerLabel}</td>
                            <td className="px-3.5 py-2.5 font-mono text-[#202B29]">{loc.tableName}</td>
                            <td className="px-3.5 py-2.5">
                              <StatusBadge state={loc.action} />
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#202B29]">
                              {loc.recordsAffected}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#202B29]">Post-Erasure Verification Checks</h3>
                  <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(verification)
                      .filter(([key]) => key !== 'verifiedAt')
                      .map(([key, val]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E4DDD4] px-3.5 py-2.5 text-xs"
                        >
                          <span className="min-w-0 capitalize text-[#5E645F]">
                            {key.replace(/([A-Z])/g, ' $1').trim()}
                          </span>
                          <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${val ? 'text-[#17645F]' : 'text-[#C43E20]'}`}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {val ? 'Passed' : 'Failed'}
                          </span>
                        </div>
                      ))}
                  </dl>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#202B29]">
                    SHA-256 Certificate Integrity Hash
                  </h3>
                  <p className="mt-1.5 break-all rounded-xl bg-[#0F4642] px-3.5 py-3 font-mono text-[11px] leading-relaxed text-[#E6F0EF] sm:px-4">
                    {certificate.certificateIntegrityHash}
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#E4DDD4] bg-[#F3EEE8]/55 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-4 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#ECE5DC] cursor-pointer sm:min-h-0 sm:w-auto"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FE6845] px-4 py-2 text-xs font-semibold text-[#202B29] transition-colors hover:bg-[#E85C3A] cursor-pointer sm:min-h-0 sm:w-auto"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Certificate
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </ModalPortal>
  );
}

export interface IncidentReportResponse {
  incidentId: string;
  generatedAt: string;
  plainLanguageNotification: {
    subject: string;
    audience: string;
    summary: string;
    dataInvolved: string;
    whatWeDid: string;
    recommendedActions: string[];
  };
  regulatoryReportDraft: {
    documentType: string;
    disclaimer: string;
    incidentId: string;
    detectedAt: string;
    severity: string;
    mitigationStatus: string;
    suspiciousActivityType: string;
    detectionRule: string;
    endpointTargeted: string;
    targetTable: string;
    affectedUserCount: number;
    affectedUserIds: string[];
    exposedOrTargetedFields: string[];
    egressStatus: string;
    detectionReason: string;
    actionTaken: string;
    investigationNotes: string;
    integrityHash: string;
  };
}

export function ReportDraftModal({
  report,
  initialTab = 'notice',
  onClose,
}: {
  report: IncidentReportResponse | null;
  initialTab?: 'notice' | 'regulatory';
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'notice' | 'regulatory'>(initialTab);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = Boolean(report);
  useModalAccessibility(open, dialogRef, onClose);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, report]);

  const handleDownload = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.incidentId}_incident_report.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ModalPortal>
      <AnimatePresence>
        {report ? (
          <motion.div
            key="report-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F4642]/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={onClose}
          >
            <motion.div
              ref={dialogRef}
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4DDD4] bg-[#FFFCF8] shadow-2xl focus:outline-none"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#E4DDD4] px-4 py-4 sm:px-6 sm:py-5">
                <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDECE7] text-[#C43E20] sm:h-10 sm:w-10">
                    {tab === 'notice' ? <FileText className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-medium text-[#777B75]">{report.incidentId}</p>
                    <h2 id={titleId} className="font-editorial text-lg leading-snug text-[#202B29] sm:text-xl">
                      Incident Notification &amp; Regulatory Draft
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#777B75] transition-colors hover:bg-[#ECE5DC] hover:text-[#202B29] cursor-pointer"
                  aria-label="Close report modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="px-4 pt-4 sm:px-6">
                <div role="tablist" aria-label="Incident report views" className="grid w-full grid-cols-2 rounded-xl bg-[#ECE5DC] p-1 sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'notice'}
                    onClick={() => setTab('notice')}
                    className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold transition-colors cursor-pointer sm:px-3.5 sm:py-1.5 sm:text-xs ${
                      tab === 'notice' ? 'bg-[#FFFCF8] text-[#202B29]' : 'text-[#5E645F] hover:text-[#202B29]'
                    }`}
                  >
                    Plain-Language Notice
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'regulatory'}
                    onClick={() => setTab('regulatory')}
                    className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold transition-colors cursor-pointer sm:px-3.5 sm:py-1.5 sm:text-xs ${
                      tab === 'regulatory' ? 'bg-[#FFFCF8] text-[#202B29]' : 'text-[#5E645F] hover:text-[#202B29]'
                    }`}
                  >
                    Regulatory Report Draft
                  </button>
                </div>
              </div>

              <div className="px-4 py-4 text-xs sm:px-6 sm:py-5">
                {tab === 'notice' ? (
                  <div className="space-y-4 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 p-4 leading-relaxed text-[#202B29] sm:p-5">
                    <div>
                      <p className="text-[11px] font-medium text-[#777B75]">Subject</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#202B29]">
                        {report.plainLanguageNotification.subject}
                      </p>
                    </div>
                    <p className="text-[11px] text-[#5E645F]">
                      Audience: {report.plainLanguageNotification.audience}
                    </p>
                    <p>{report.plainLanguageNotification.summary}</p>
                    <p className="font-semibold text-[#202B29]">
                      {report.plainLanguageNotification.dataInvolved}
                    </p>
                    <p>{report.plainLanguageNotification.whatWeDid}</p>
                    <div>
                      <p className="font-semibold text-[#202B29]">Recommended Actions</p>
                      <ul className="mt-1.5 space-y-1.5">
                        {report.plainLanguageNotification.recommendedActions.map((rec) => (
                          <li key={rec} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#17645F]" />
                            <span>{rec}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[#E9D6B8] bg-[#FAF0DF] px-4 py-3 text-[#7A4B0A]">
                      {report.regulatoryReportDraft.disclaimer}
                    </div>
                    <dl className="grid grid-cols-1 gap-3 rounded-xl border border-[#E4DDD4] bg-[#F3EEE8]/50 p-4 sm:grid-cols-2">
                      <div>
                        <dt className="text-[#777B75]">Severity</dt>
                        <dd className="mt-1">
                          <StatusBadge state={report.regulatoryReportDraft.severity} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#777B75]">Mitigation Status</dt>
                        <dd className="mt-1">
                          <StatusBadge state={report.regulatoryReportDraft.mitigationStatus} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#777B75]">Egress Status</dt>
                        <dd className="mt-0.5 font-mono text-[11px] font-medium text-[#202B29]">
                          {report.regulatoryReportDraft.egressStatus}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[#777B75]">Target Endpoint / Table</dt>
                        <dd className="mt-0.5 break-all font-mono text-[11px] text-[#202B29]">
                          {report.regulatoryReportDraft.endpointTargeted} ({report.regulatoryReportDraft.targetTable})
                        </dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-[#777B75]">
                          Affected User IDs ({report.regulatoryReportDraft.affectedUserCount})
                        </dt>
                        <dd className="mt-0.5 break-words font-mono text-[11px] text-[#202B29]">
                          {report.regulatoryReportDraft.affectedUserIds.join(', ') || 'None'}
                        </dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-[#777B75]">Exposed / Targeted Fields</dt>
                        <dd className="mt-0.5 break-words font-mono text-[11px] font-semibold text-[#C43E20]">
                          {report.regulatoryReportDraft.exposedOrTargetedFields.join(', ') || 'None'}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-[#777B75]">Detection Reason</dt>
                        <dd className="mt-0.5 text-[#202B29]">{report.regulatoryReportDraft.detectionReason}</dd>
                      </div>
                    </dl>
                    <div>
                      <p className="mb-1.5 font-semibold text-[#202B29]">SHA-256 Report Integrity Hash</p>
                      <p className="break-all rounded-xl bg-[#0F4642] px-3.5 py-3 font-mono text-[11px] text-[#E6F0EF] sm:px-4">
                        {report.regulatoryReportDraft.integrityHash}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#E4DDD4] bg-[#F3EEE8]/55 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] w-full rounded-xl border border-[#D2C8BC] bg-[#FFFCF8] px-4 py-2 text-xs font-semibold text-[#202B29] hover:bg-[#ECE5DC] cursor-pointer sm:min-h-0 sm:w-auto"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#17645F] px-4 py-2 text-xs font-semibold text-[#FFFCF8] hover:bg-[#12504C] cursor-pointer sm:min-h-0 sm:w-auto"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Incident Report
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </ModalPortal>
  );
}
