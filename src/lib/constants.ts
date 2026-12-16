import type { ProjectStatus, TaskPriority, TaskStatus } from '@/types';

export const TASK_STATUS_LIST: TaskStatus[] = [
  'todo',
  'in_progress',
  'in_review',
  'done',
];

export const TASK_STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    badgeClass: string;
    dotClass: string;
    chartColor: string;
    columnBgClass: string;
  }
> = {
  todo: {
    label: 'Cần làm',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-400',
    chartColor: '#94a3b8',
    columnBgClass: 'bg-slate-50/80 dark:bg-slate-900/50',
  },
  in_progress: {
    label: 'Đang làm',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
    dotClass: 'bg-blue-500',
    chartColor: '#3b82f6',
    columnBgClass: 'bg-blue-50/40 dark:bg-blue-950/20',
  },
  in_review: {
    label: 'Đang review',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    dotClass: 'bg-amber-500',
    chartColor: '#f59e0b',
    columnBgClass: 'bg-amber-50/40 dark:bg-amber-950/20',
  },
  done: {
    label: 'Hoàn thành',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    dotClass: 'bg-emerald-500',
    chartColor: '#10b981',
    columnBgClass: 'bg-emerald-50/40 dark:bg-emerald-950/20',
  },
};

export const TASK_PRIORITY_LIST: TaskPriority[] = [
  'urgent',
  'high',
  'medium',
  'low',
];

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  {
    label: string;
    badgeClass: string;
    barClass: string;
    dotClass: string;
  }
> = {
  low: {
    label: 'Thấp',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    barClass: 'bg-slate-400',
    dotClass: 'bg-slate-400',
  },
  medium: {
    label: 'Trung bình',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    barClass: 'bg-sky-500',
    dotClass: 'bg-sky-500',
  },
  high: {
    label: 'Cao',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
    barClass: 'bg-orange-500',
    dotClass: 'bg-orange-500',
  },
  urgent: {
    label: 'Khẩn cấp',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
    barClass: 'bg-rose-500',
    dotClass: 'bg-rose-500',
  },
};

export const PROJECT_STATUS_LIST: ProjectStatus[] = [
  'active',
  'paused',
  'completed',
];

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: {
    label: 'Đang chạy',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    dotClass: 'bg-emerald-500',
  },
  paused: {
    label: 'Tạm dừng',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    dotClass: 'bg-amber-500',
  },
  completed: {
    label: 'Hoàn thành',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    dotClass: 'bg-indigo-500',
  },
};

export const COLOR_SWATCHES = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#ef4444',
  '#3b82f6',
] as const;

/**
 * Định dạng YYYY-MM-DD hoặc ISO datetime thành DD/MM/YYYY một cách deterministic (tránh lệch hydration).
 */
export function formatDate(isoOrDate: string | null): string {
  if (!isoOrDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (!match) return isoOrDate;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

/**
 * Định dạng datetime từ SQLite (`YYYY-MM-DD HH:MM:SS` hoặc ISO) thành DD/MM HH:mm.
 */
export function formatDateTime(sqliteUtc: string): string {
  if (!sqliteUtc) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(
    sqliteUtc.trim()
  );
  if (!match) return formatDate(sqliteUtc);
  const [, , month, day, hour, minute] = match;
  return `${day}/${month} ${hour}:${minute}`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isOverdue(dueDate: string | null, status: TaskStatus): boolean {
  if (!dueDate || status === 'done') return false;
  const datePart = dueDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;
  return datePart <= getTodayDateString();
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
