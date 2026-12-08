'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity as ActivityIcon,
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  Layers,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import {
  ProjectStatusBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
} from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { DashboardSkeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  formatDate,
  formatDateTime,
  isOverdue,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
} from '@/lib/constants';
import type { DashboardData, TaskStatus } from '@/types';

export function DashboardClient() {
  const toast = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<number | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<TaskStatus | null>(null);

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    try {
      const payload = await apiFetch<DashboardData>('/api/dashboard', {
        signal,
      });
      setData(payload);
      setErrorMsg(null);
      setLoading(false);
      setRefreshing(false);
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const message =
        error instanceof ApiError
          ? error.message
          : 'Không thể tải dữ liệu Dashboard';
      setErrorMsg(message);
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<DashboardData>('/api/dashboard', {
      signal: controller.signal,
    })
      .then((payload) => {
        setData(payload);
        setErrorMsg(null);
        setLoading(false);
        setRefreshing(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        const message =
          error instanceof ApiError
            ? error.message
            : 'Không thể tải dữ liệu Dashboard';
        setErrorMsg(message);
        setLoading(false);
        setRefreshing(false);
      });

    const handleDataChanged = () => {
      void loadDashboard();
    };
    window.addEventListener('pulseboard:data-changed', handleDataChanged);

    return () => {
      controller.abort();
      window.removeEventListener('pulseboard:data-changed', handleDataChanged);
    };
  }, [loadDashboard]);

  const handleManualRefresh = () => {
    setRefreshing(true);
    void loadDashboard();
  };

  const handleMarkDone = async (taskId: number, title: string) => {
    setCompletingTaskId(taskId);
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'done' }),
      });
      toast.success(`Đã hoàn thành "${title}"`);
      await loadDashboard();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể cập nhật trạng thái'
      );
    } finally {
      setCompletingTaskId(null);
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (errorMsg || !data) {
    return (
      <EmptyState
        icon={<AlertCircle className="h-6 w-6 text-rose-500" />}
        title="Không thể tải tổng quan"
        description={errorMsg ?? 'Đã xảy ra lỗi khi truy vấn SQLite.'}
        action={
          <Button onClick={handleManualRefresh} loading={refreshing}>
            Thử lại
          </Button>
        }
      />
    );
  }

  const { summary, byStatus, byPriority, projectProgress, upcomingTasks, recentActivities } =
    data;

  // Compute SVG Donut segments
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const statusTotal = byStatus.reduce((acc, item) => acc + item.count, 0);
  const donutSegments = byStatus.reduce<
    Array<{
      status: TaskStatus;
      count: number;
      dashLength: number;
      offset: number;
    }>
  >((acc, item) => {
    const prevOffset =
      acc.length > 0
        ? acc[acc.length - 1].offset - acc[acc.length - 1].dashLength
        : 0;
    const ratio = statusTotal > 0 ? item.count / statusTotal : 0;
    const dashLength = ratio * circumference;
    acc.push({
      status: item.status,
      count: item.count,
      dashLength,
      offset: prevOffset,
    });
    return acc;
  }, []);

  const hoveredItem = hoveredStatus
    ? byStatus.find((s) => s.status === hoveredStatus)
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tổng quan Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Theo dõi tiến độ dự án, phân bổ công việc và lịch sử thay đổi trực
            tiếp từ SQLite.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />}
          onClick={handleManualRefresh}
          disabled={refreshing}
        >
          Làm mới
        </Button>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tổng công việc
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {summary.totalTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Trên {summary.totalProjects} dự án ({summary.activeProjects} đang
            chạy)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Đang thực hiện
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {summary.inProgressTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            <Link
              href="/tasks?status=in_progress"
              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Xem danh sách đang làm →
            </Link>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tỉ lệ hoàn thành
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {summary.completionRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.doneTasks}/{summary.totalTasks} công việc đã xong
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quá hạn
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-2 text-3xl font-bold ${
              summary.overdueTasks > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {summary.overdueTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.overdueTasks > 0
              ? 'Cần ưu tiên xử lý ngay'
              : 'Mọi task đều đúng tiến độ'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Đang bị chặn
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Lock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {summary.blockedTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            <Link
              href="/tasks?blocked=1"
              className="font-medium text-amber-600 hover:underline dark:text-amber-400"
            >
              Xem task đang bị chặn →
            </Link>
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Status SVG Donut Chart */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Phân bổ theo trạng thái
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nhấn vào từng trạng thái để lọc danh sách công việc
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
              <svg viewBox="0 0 144 144" className="h-44 w-44 -rotate-90">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="18"
                  className="text-slate-100 dark:text-slate-800"
                />
                {donutSegments.map((seg) => {
                  if (seg.count === 0) return null;
                  const meta = TASK_STATUS_META[seg.status];
                  const isHovered = hoveredStatus === seg.status;
                  return (
                    <circle
                      key={seg.status}
                      cx="72"
                      cy="72"
                      r={radius}
                      fill="none"
                      stroke={meta.chartColor}
                      strokeWidth={isHovered ? 22 : 18}
                      strokeDasharray={`${seg.dashLength} ${circumference}`}
                      strokeDashoffset={seg.offset}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setHoveredStatus(seg.status)}
                      onMouseLeave={() => setHoveredStatus(null)}
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-bold text-slate-900 dark:text-white">
                  {hoveredItem ? hoveredItem.count : statusTotal}
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {hoveredItem
                    ? TASK_STATUS_META[hoveredItem.status].label
                    : 'Tổng task'}
                </span>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2">
              {byStatus.map((item) => {
                const meta = TASK_STATUS_META[item.status];
                const pct =
                  statusTotal > 0
                    ? Math.round((item.count / statusTotal) * 100)
                    : 0;
                return (
                  <Link
                    key={item.status}
                    href={`/tasks?status=${item.status}`}
                    onMouseEnter={() => setHoveredStatus(item.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-sm transition-colors hover:border-slate-200 hover:bg-slate-50 dark:border-slate-800/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/50"
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: meta.chartColor }}
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {meta.label}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {item.count} ({pct}%)
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Priority Breakdown Chart */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Mức độ ưu tiên
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Phân loại khối lượng công việc theo độ khẩn cấp
            </p>
          </div>

          <div className="space-y-4">
            {byPriority.map((item) => {
              const meta = TASK_PRIORITY_META[item.priority];
              const pct =
                summary.totalTasks > 0
                  ? Math.round((item.count / summary.totalTasks) * 100)
                  : 0;

              return (
                <Link
                  key={item.priority}
                  href={`/tasks?priority=${item.priority}`}
                  className="block rounded-xl p-1.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {item.count} task ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* Project Progress */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Tiến độ theo dự án
            </h2>
          </div>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Xem tất cả <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {projectProgress.map((project) => (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              className="group rounded-xl border border-slate-200 p-4 transition-all hover:border-indigo-300 hover:shadow-xs dark:border-slate-800 dark:hover:border-indigo-700"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[11px] font-bold text-white"
                      style={{ backgroundColor: project.color }}
                    >
                      {project.code}
                    </span>
                    <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                      {project.name}
                    </h3>
                  </div>
                </div>
                <ProjectStatusBadge status={project.status} />
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {project.doneTasks}/{project.totalTasks} hoàn thành
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {project.progress}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${project.progress}%`,
                      backgroundColor: project.color,
                    }}
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Bottom Row: Upcoming Tasks & Activity Feed */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Sắp đến hạn &amp; Quá hạn
              </h2>
            </div>
            <Link
              href="/tasks?sort=due_date&order=asc"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Xem tất cả →
            </Link>
          </div>

          {upcomingTasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Không có công việc nào đang chờ hạn chót.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingTasks.map((task) => {
                const overdue = isOverdue(task.dueDate, task.status);
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                          style={{ backgroundColor: task.project.color }}
                        >
                          {task.project.code}
                        </span>
                        <Link
                          href={`/tasks/${task.id}`}
                          className="truncate text-sm font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {task.title}
                        </Link>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <TaskStatusBadge status={task.status} />
                        <TaskPriorityBadge priority={task.priority} />
                        <span
                          className={`font-medium ${
                            overdue
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {overdue ? 'Quá hạn: ' : 'Hạn: '}
                          {formatDate(task.dueDate)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={completingTaskId === task.id}
                      onClick={() => handleMarkDone(task.id, task.title)}
                      title="Đánh dấu hoàn thành"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <ActivityIcon className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Hoạt động gần đây
            </h2>
          </div>

          {recentActivities.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có nhật ký hoạt động nào.
            </p>
          ) : (
            <ol className="space-y-3">
              {recentActivities.map((act) => (
                <li key={act.id} className="flex items-start gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-slate-700 dark:text-slate-200">
                      {act.summary}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {formatDateTime(act.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
