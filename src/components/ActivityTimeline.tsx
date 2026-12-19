import {
  Clock,
  DatabaseZap,
  FileCheck2,
  KeyRound,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { formatDateTime } from '../api';
import type { AuditLog } from '../types';

export function ActivityTimeline({
  items,
  maxItems = 8,
  friendly = false,
}: {
  items: AuditLog[];
  maxItems?: number;
  friendly?: boolean;
}) {
  const iconConfig = (category: string) => {
    switch (category.toUpperCase()) {
      case 'CONSENT':
        return { Icon: UserCheck, bg: 'bg-[#E6F0EF] text-[#17645F]' };
      case 'ERASURE':
        return { Icon: DatabaseZap, bg: 'bg-[#ECE5DC] text-[#202B29]' };
      case 'RETENTION':
        return { Icon: Clock, bg: 'bg-[#FAF0DF] text-[#8C560B]' };
      case 'SECURITY':
        return { Icon: ShieldAlert, bg: 'bg-[#FDECE7] text-[#C43E20]' };
      case 'AUTH':
        return { Icon: KeyRound, bg: 'bg-[#E6F0EF] text-[#17645F]' };
      default:
        return { Icon: FileCheck2, bg: 'bg-[#ECE5DC] text-[#5E645F]' };
    }
  };

  const visible = items.slice(0, maxItems);

  if (visible.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-[#777B75]">
        No activity recorded yet. Actions you take will appear here chronologically.
      </p>
    );
  }

  const formatFriendlySummary = (summary: string): string => {
    const s = summary.toLowerCase();
    if (s.includes('opened individual user privacy portal session')) {
      return 'You opened your Privacy Portal.';
    }
    if (s.includes('blocked email request') || s.includes('blocked promotional email')) {
      return 'A marketing email was blocked because this permission is turned off.';
    }
    if (s.includes('blocked sms') || s.includes('blocked promotional sms')) {
      return 'A promotional SMS was blocked because this permission is turned off.';
    }
    if (s.includes('blocked location')) {
      return 'A location lookup was blocked because this permission is turned off.';
    }
    if (s.includes('blocked analytics')) {
      return 'An analytics event was blocked because this permission is turned off.';
    }
    if (s.includes('recorded baseline purpose-based consent')) {
      return 'Your initial privacy preferences were saved.';
    }
    if (s.includes('updated consent')) {
      return summary.replace(/\s*for\s+user_\w+/gi, '').trim();
    }
    return summary.replace(/\s*for\s+synthetic\s+user_\w+/gi, '').replace(/\s*for\s+user_\w+/gi, '').trim();
  };

  return (
    <ol className="relative space-y-5 pl-1">
      <div
        className="absolute top-2 bottom-2 left-[19px] w-px bg-[#E4DDD4]"
        aria-hidden="true"
      />
      {visible.map((log) => {
        const { Icon, bg } = iconConfig(log.category);
        return (
          <li key={log.id} className="relative flex items-start gap-3.5">
            <div
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#FFFCF8] ${bg}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-xs font-medium leading-snug text-[#202B29]">
                {friendly ? formatFriendlySummary(log.summary) : log.summary}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#777B75] tabular-nums">
                <span className="font-medium capitalize">{log.category.toLowerCase()}</span>
                {!friendly ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[10px]">{log.actorId}</span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(log.timestamp)}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
