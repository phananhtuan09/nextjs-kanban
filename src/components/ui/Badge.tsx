import {
  PROJECT_STATUS_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@/lib/constants';
import type { ProjectStatus, TaskPriority, TaskStatus } from '@/types';

type BadgeSize = 'sm' | 'md';

const BADGE_SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'gap-1 px-1.5 py-0 text-[10px]',
  md: 'gap-1.5 px-2.5 py-0.5 text-xs',
};

function badgeClass(size: BadgeSize): string {
  return `inline-flex items-center rounded-full border font-medium ${BADGE_SIZE_CLASSES[size]}`;
}

export function TaskStatusBadge({
  status,
  size = 'sm',
}: {
  status: TaskStatus;
  size?: BadgeSize;
}) {
  const meta = TASK_STATUS_META[status];
  return (
    <span className={`${badgeClass(size)} ${meta.badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

export function TaskPriorityBadge({
  priority,
  size = 'sm',
}: {
  priority: TaskPriority;
  size?: BadgeSize;
}) {
  const meta = TASK_PRIORITY_META[priority];
  return (
    <span className={`${badgeClass(size)} ${meta.badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

export function ProjectStatusBadge({
  status,
  size = 'sm',
}: {
  status: ProjectStatus;
  size?: BadgeSize;
}) {
  const meta = PROJECT_STATUS_META[status];
  return (
    <span className={`${badgeClass(size)} ${meta.badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

export function TagPill({
  name,
  color,
}: {
  name: string;
  color: string;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
      style={{
        borderColor: `${color}40`,
        backgroundColor: `${color}15`,
        color,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {name}
    </span>
  );
}
