'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  ExternalLink,
  FolderX,
  MessageSquare,
  Plus,
  Search,
} from 'lucide-react';
import { TaskDrawer } from '@/components/kanban/TaskDrawer';
import { QuickCreateTaskModal } from '@/components/layout/QuickCreateTaskModal';
import { useToast } from '@/components/providers/ToastProvider';
import {
  ProjectStatusBadge,
  TagPill,
  TaskPriorityBadge,
} from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { KanbanSkeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  formatDate,
  getInitials,
  isOverdue,
  TASK_PRIORITY_LIST,
  TASK_PRIORITY_META,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '@/lib/constants';
import type {
  MemberWithStats,
  ProjectWithStats,
  TaskPriority,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

interface ProjectBoardResponse {
  project: ProjectWithStats;
  tasks: TaskWithRelations[];
}

export function KanbanBoardClient({ projectId }: { projectId: number }) {
  const toast = useToast();

  const [project, setProject] = useState<ProjectWithStats | null>(null);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState(false);

  const [priorityFilter, setPriorityFilter] = useState<'' | TaskPriority>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Drag & Drop state
  const [draggingTaskId, setDraggingTaskId] = useState<number | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  // Inline column quick-add state
  const [addingColumn, setAddingColumn] = useState<TaskStatus | null>(null);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlinePriority, setInlinePriority] = useState<TaskPriority>('medium');
  const [inlineDueDate, setInlineDueDate] = useState('');
  const [submittingInline, setSubmittingInline] = useState(false);

  // Drawer & Create Modal
  const [activeTaskId, setActiveTaskId] = useState<number | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const loadBoard = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [boardData, membersData] = await Promise.all([
          apiFetch<ProjectBoardResponse>(`/api/projects/${projectId}`, {
            signal,
          }),
          apiFetch<MemberWithStats[]>('/api/members', { signal }),
        ]);
        setProject(boardData.project);
        setTasks(boardData.tasks);
        setMembers(membersData);
        setNotFoundError(false);
        setLoading(false);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (error instanceof ApiError && error.status === 404) {
          setNotFoundError(true);
        } else {
          toast.error(
            error instanceof ApiError
              ? error.message
              : 'Không thể tải bảng Kanban'
          );
        }
        setLoading(false);
      }
    },
    [projectId, toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiFetch<ProjectBoardResponse>(`/api/projects/${projectId}`, {
        signal: controller.signal,
      }),
      apiFetch<MemberWithStats[]>('/api/members', {
        signal: controller.signal,
      }),
    ])
      .then(([boardData, membersData]) => {
        setProject(boardData.project);
        setTasks(boardData.tasks);
        setMembers(membersData);
        setNotFoundError(false);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (error instanceof ApiError && error.status === 404) {
          setNotFoundError(true);
        } else {
          toast.error(
            error instanceof ApiError
              ? error.message
              : 'Không thể tải bảng Kanban'
          );
        }
        setLoading(false);
      });

    const onChanged = () => {
      void loadBoard();
    };
    window.addEventListener('pulseboard:data-changed', onChanged);

    return () => {
      controller.abort();
      window.removeEventListener('pulseboard:data-changed', onChanged);
    };
  }, [projectId, toast, loadBoard]);

  const filteredTasks = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (
        normalized &&
        !t.title.toLowerCase().includes(normalized) &&
        !t.description.toLowerCase().includes(normalized)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, priorityFilter, searchQuery]);

  const tasksByStatus = useMemo(() => {
    const map: Record<TaskStatus, TaskWithRelations[]> = {
      todo: [],
      in_progress: [],
      in_review: [],
      done: [],
    };
    for (const task of filteredTasks) {
      map[task.status].push(task);
    }
    return map;
  }, [filteredTasks]);

  const liveProgress = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === 'done').length;
    return {
      total,
      done,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [tasks]);

  /**
   * Optimistic UI update + Rollback nếu PATCH thất bại
   */
  const moveTaskToStatus = async (
    taskId: number,
    targetStatus: TaskStatus
  ) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask || targetTask.status === targetStatus) return;

    const snapshot = tasks;
    const targetColumnCount = tasks.filter(
      (t) => t.status === targetStatus
    ).length;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, status: targetStatus, position: targetColumnCount }
          : t
      )
    );

    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: targetStatus,
          position: targetColumnCount,
        }),
      });
      toast.success(
        `Đã chuyển "${targetTask.title}" sang ${TASK_STATUS_META[targetStatus].label}`
      );
    } catch (error) {
      // Rollback UI
      setTasks(snapshot);
      toast.error(
        error instanceof ApiError
          ? `Không thể chuyển trạng thái: ${error.message}`
          : 'Không thể cập nhật trạng thái, đã khôi phục vị trí cũ'
      );
    }
  };

  const handleInlineCreate = async (
    event: React.FormEvent,
    columnStatus: TaskStatus
  ) => {
    event.preventDefault();
    const title = inlineTitle.trim();
    if (title.length < 2) {
      toast.error('Tiêu đề công việc tối thiểu 2 ký tự');
      return;
    }

    setSubmittingInline(true);
    try {
      const created = await apiFetch<TaskWithRelations>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          title,
          status: columnStatus,
          priority: inlinePriority,
          due_date: inlineDueDate || null,
        }),
      });
      // Hiển thị ngay lựa chọn của người dùng trên thẻ vừa tạo.
      const optimisticCard: TaskWithRelations = {
        ...created,
        priority: inlinePriority,
        dueDate: inlineDueDate || null,
      };
      setTasks((prev) => [...prev, optimisticCard]);
      setInlineTitle('');
      setInlinePriority('medium');
      setInlineDueDate('');
      setAddingColumn(null);
      toast.success(`Đã thêm "${created.title}"`);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể tạo công việc'
      );
    } finally {
      setSubmittingInline(false);
    }
  };

  if (loading) {
    return <KanbanSkeleton />;
  }

  if (notFoundError || !project) {
    return (
      <EmptyState
        icon={<FolderX className="h-6 w-6 text-rose-500" />}
        title="Không tìm thấy dự án"
        description="Dự án này không tồn tại trong cơ sở dữ liệu SQLite hoặc đã bị xóa."
        action={
          <Link
            href="/projects"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách dự án
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Project Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Tất cả dự án
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href={`/tasks?projectId=${project.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Xem dạng bảng <ExternalLink className="h-3 w-3" />
            </Link>
            <Button
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setCreateModalOpen(true)}
            >
              Tạo task
            </Button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="rounded-md px-2 py-0.5 font-mono text-xs font-bold text-white"
                style={{ backgroundColor: project.color }}
              >
                {project.code}
              </span>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                {project.name}
              </h1>
              <ProjectStatusBadge status={project.status} />
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
              {project.description || 'Chưa có mô tả cho dự án này.'}
            </p>
          </div>

          <div className="w-full shrink-0 rounded-xl border border-slate-100 bg-slate-50 p-3 lg:w-64 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Tiến độ hoàn thành
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {liveProgress.percent}% ({liveProgress.done}/{liveProgress.total})
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${liveProgress.percent}%`,
                  backgroundColor: project.color,
                }}
              />
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPriorityFilter('')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                priorityFilter === ''
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Tất cả ưu tiên
            </button>
            {TASK_PRIORITY_LIST.map((pr) => (
              <button
                key={pr}
                type="button"
                onClick={() => setPriorityFilter(pr)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  priorityFilter === pr
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {TASK_PRIORITY_META[pr].label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Lọc nhanh trên bảng..."
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* 4 Kanban Columns */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUS_LIST.map((columnStatus) => {
          const meta = TASK_STATUS_META[columnStatus];
          const columnTasks = tasksByStatus[columnStatus];
          const isDropActive = dragOverStatus === columnStatus;

          return (
            <div
              key={columnStatus}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverStatus !== columnStatus) {
                  setDragOverStatus(columnStatus);
                }
              }}
              onDragLeave={() => {
                if (dragOverStatus === columnStatus) {
                  setDragOverStatus(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStatus(null);
                const rawId = e.dataTransfer.getData('text/plain');
                const droppedId = draggingTaskId ?? Number(rawId);
                setDraggingTaskId(null);
                if (droppedId) {
                  void moveTaskToStatus(droppedId, columnStatus);
                }
              }}
              className={`flex min-h-[28rem] flex-col rounded-2xl border p-3 transition-all ${
                meta.columnBgClass
              } ${
                isDropActive
                  ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                  <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {meta.label}
                  </h2>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
                  {columnTasks.length}
                </span>
              </div>

              <div className="flex-1 space-y-2.5">
                {columnTasks.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                    Kéo thẻ vào đây
                  </div>
                ) : (
                  columnTasks.map((task) => {
                    const overdue = isOverdue(task.dueDate, task.status);
                    const isDragging = draggingTaskId === task.id;
                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggingTaskId(task.id);
                          e.dataTransfer.setData('text/plain', String(task.id));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggingTaskId(null);
                          setDragOverStatus(null);
                        }}
                        onClick={() => setActiveTaskId(task.id)}
                        className={`group cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs transition-all hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 ${
                          isDragging ? 'opacity-50 ring-2 ring-indigo-500' : ''
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            {project.code}-{task.id}
                          </span>
                          <TaskPriorityBadge priority={task.priority} />
                        </div>

                        <h3 className="text-sm font-medium leading-snug text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                          {task.title}
                        </h3>

                        {task.tags.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1">
                            {task.tags.slice(0, 3).map((tag) => (
                              <TagPill
                                key={tag.id}
                                name={tag.name}
                                color={tag.color}
                              />
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <div className="flex items-center gap-2.5">
                            {task.dueDate && (
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  overdue
                                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                                    : ''
                                }`}
                              >
                                <Calendar className="h-3 w-3" />
                                {formatDate(task.dueDate)}
                              </span>
                            )}
                            {task.subtaskTotal > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <CheckSquare className="h-3 w-3" />
                                {task.subtaskDone}/{task.subtaskTotal}
                              </span>
                            )}
                            {task.commentCount > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <MessageSquare className="h-3 w-3" />
                                {task.commentCount}
                              </span>
                            )}
                          </div>

                          {task.assignee && (
                            <span
                              title={task.assignee.name}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                              style={{
                                backgroundColor: task.assignee.avatarColor,
                              }}
                            >
                              {getInitials(task.assignee.name)}
                            </span>
                          )}
                        </div>

                        {/* Accessible quick-move status selector */}
                        <div
                          className="mt-2 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Đổi trạng thái cho ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              void moveTaskToStatus(
                                task.id,
                                e.target.value as TaskStatus
                              )
                            }
                            className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                          >
                            {TASK_STATUS_LIST.map((st) => (
                              <option key={st} value={st}>
                                Cột: {TASK_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Inline quick-add form */}
              <div className="mt-3">
                {addingColumn === columnStatus ? (
                  <form
                    onSubmit={(e) => void handleInlineCreate(e, columnStatus)}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={inlineTitle}
                      onChange={(e) => setInlineTitle(e.target.value)}
                      placeholder="Nhập tiêu đề task..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        aria-label="Độ ưu tiên cho task mới"
                        value={inlinePriority}
                        onChange={(e) =>
                          setInlinePriority(e.target.value as TaskPriority)
                        }
                        className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      >
                        {TASK_PRIORITY_LIST.map((pr) => (
                          <option key={pr} value={pr}>
                            {TASK_PRIORITY_META[pr].label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        aria-label="Hạn chót cho task mới"
                        value={inlineDueDate}
                        onChange={(e) => setInlineDueDate(e.target.value)}
                        className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setAddingColumn(null);
                          setInlineTitle('');
                          setInlinePriority('medium');
                          setInlineDueDate('');
                        }}
                      >
                        Hủy
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        loading={submittingInline}
                      >
                        Thêm
                      </Button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingColumn(columnStatus);
                      setInlineTitle('');
                      setInlinePriority('medium');
                      setInlineDueDate('');
                    }}
                    className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-white hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm thẻ nhanh
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <TaskDrawer
        taskId={activeTaskId}
        members={members}
        onClose={() => setActiveTaskId(null)}
        onTaskUpdated={() => void loadBoard()}
      />

      <QuickCreateTaskModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        defaultProjectId={projectId}
      />
    </div>
  );
}
