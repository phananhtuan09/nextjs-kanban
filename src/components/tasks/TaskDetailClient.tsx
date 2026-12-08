'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity as ActivityIcon,
  ArrowLeft,
  CheckSquare,
  FileWarning,
  Lock,
  MessageSquare,
  Plus,
  Save,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import {
  TaskPriorityBadge,
  TaskStatusBadge,
} from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  formatDateTime,
  TASK_PRIORITY_LIST,
  TASK_PRIORITY_META,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '@/lib/constants';
import { formatZodErrors, updateTaskSchema } from '@/lib/validation';
import type {
  MemberWithStats,
  ProjectWithStats,
  TagWithStats,
  TaskDetail,
  TaskPriority,
  TasksListResponse,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

export function TaskDetailClient({ taskId }: { taskId: number }) {
  const router = useRouter();
  const toast = useToast();

  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [tags, setTags] = useState<TagWithStats[]>([]);
  const [allTasks, setAllTasks] = useState<TaskWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState(false);

  // Editable form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState<number>(0);
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Subtask form
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  // Dependency form
  const [dependencyId, setDependencyId] = useState('');
  const [addingDependency, setAddingDependency] = useState(false);

  // Comment form
  const [commentAuthor, setCommentAuthor] = useState('Minh Tuấn');
  const [commentContent, setCommentContent] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Delete confirmation
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingTask, setDeletingTask] = useState(false);

  const syncFormFromDetail = useCallback((d: TaskDetail) => {
    setTitle(d.title);
    setDescription(d.description);
    setProjectId(d.projectId);
    setStatus(d.status);
    setPriority(d.priority);
    setAssigneeId(d.assigneeId ? String(d.assigneeId) : '');
    setDueDate(d.dueDate ?? '');
    setSelectedTagIds(d.tags.map((t) => t.id));
  }, []);

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [taskData, projData, memData, tagData, tasksData] =
          await Promise.all([
            apiFetch<TaskDetail>(`/api/tasks/${taskId}`, { signal }),
            apiFetch<ProjectWithStats[]>('/api/projects', { signal }),
            apiFetch<MemberWithStats[]>('/api/members', { signal }),
            apiFetch<TagWithStats[]>('/api/tags', { signal }),
            apiFetch<TasksListResponse>(
              '/api/tasks?limit=50&sort=title&order=asc',
              { signal }
            ),
          ]);

        setDetail(taskData);
        syncFormFromDetail(taskData);
        setProjects(projData);
        setMembers(memData);
        setTags(tagData);
        setAllTasks(tasksData.data);
        if (memData[0]) {
          setCommentAuthor((prev) =>
            memData.some((m) => m.name === prev) ? prev : memData[0].name
          );
        }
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
              : 'Không thể tải chi tiết công việc'
          );
        }
        setLoading(false);
      }
    },
    [taskId, syncFormFromDetail, toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiFetch<TaskDetail>(`/api/tasks/${taskId}`, {
        signal: controller.signal,
      }),
      apiFetch<ProjectWithStats[]>('/api/projects', {
        signal: controller.signal,
      }),
      apiFetch<MemberWithStats[]>('/api/members', {
        signal: controller.signal,
      }),
      apiFetch<TagWithStats[]>('/api/tags', { signal: controller.signal }),
      apiFetch<TasksListResponse>('/api/tasks?limit=50&sort=title&order=asc', {
        signal: controller.signal,
      }),
    ])
      .then(([taskData, projData, memData, tagData, tasksData]) => {
        setDetail(taskData);
        syncFormFromDetail(taskData);
        setProjects(projData);
        setMembers(memData);
        setTags(tagData);
        setAllTasks(tasksData.data);
        if (memData[0]) {
          setCommentAuthor((prev) =>
            memData.some((m) => m.name === prev) ? prev : memData[0].name
          );
        }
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
              : 'Không thể tải chi tiết công việc'
          );
        }
        setLoading(false);
      });

    return () => controller.abort();
  }, [taskId, syncFormFromDetail, toast]);

  const toggleTag = (id: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveTask = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldErrors({});

    const parsed = updateTaskSchema.safeParse({
      projectId,
      assigneeId: assigneeId ? Number(assigneeId) : null,
      title,
      description,
      status,
      priority,
      dueDate: dueDate || null,
      tagIds: selectedTagIds,
    });

    if (!parsed.success) {
      setFieldErrors(formatZodErrors(parsed.error));
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<TaskDetail>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      });
      setDetail(updated);
      syncFormFromDetail(updated);
      toast.success('Đã lưu thay đổi vào SQLite');
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) setFieldErrors(error.fieldErrors);
        toast.error(error.message);
      } else {
        toast.error('Không thể lưu công việc');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddDependency = async (event: React.FormEvent) => {
    event.preventDefault();
    const dependsOnId = Number(dependencyId);
    if (!dependsOnId) return;

    setAddingDependency(true);
    try {
      await apiFetch(`/api/tasks/${taskId}/dependencies`, {
        method: 'POST',
        body: JSON.stringify({ dependsOnId }),
      });
      setDependencyId('');
      await loadAll();
      toast.success('Đã thêm phụ thuộc');
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể thêm phụ thuộc'
      );
    } finally {
      setAddingDependency(false);
    }
  };

  const handleRemoveDependency = async (dependsOnId: number) => {
    try {
      await apiFetch(`/api/tasks/${taskId}/dependencies/${dependsOnId}`, {
        method: 'DELETE',
      });
      await loadAll();
      toast.success('Đã gỡ phụ thuộc');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể gỡ phụ thuộc'
      );
    }
  };

  const handleAddSubtask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!subtaskTitle.trim()) return;
    setAddingSubtask(true);
    try {
      await apiFetch(`/api/tasks/${taskId}/subtasks`, {
        method: 'POST',
        body: JSON.stringify({ title: subtaskTitle.trim() }),
      });
      setSubtaskTitle('');
      await loadAll();
      toast.success('Đã thêm subtask');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể thêm subtask'
      );
    } finally {
      setAddingSubtask(false);
    }
  };

  const handleToggleSubtask = async (subId: number, completed: boolean) => {
    try {
      await apiFetch(`/api/subtasks/${subId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !completed }),
      });
      await loadAll();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể cập nhật subtask'
      );
    }
  };

  const handleDeleteSubtask = async (subId: number) => {
    try {
      await apiFetch(`/api/subtasks/${subId}`, { method: 'DELETE' });
      await loadAll();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa subtask'
      );
    }
  };

  const handleAddComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!commentContent.trim()) return;
    setPostingComment(true);
    try {
      await apiFetch(`/api/tasks/${taskId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          authorName: commentAuthor,
          content: commentContent.trim(),
        }),
      });
      setCommentContent('');
      await loadAll();
      toast.success('Đã đăng bình luận');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể đăng bình luận'
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await apiFetch(`/api/comments/${commentId}`, { method: 'DELETE' });
      await loadAll();
      toast.success('Đã xóa bình luận');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa bình luận'
      );
    }
  };

  const handleDeleteTask = async () => {
    setDeletingTask(true);
    try {
      await apiFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      toast.success('Đã xóa công việc');
      router.push('/tasks');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa công việc'
      );
      setDeletingTask(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Skeleton className="h-96 rounded-2xl lg:col-span-2" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (notFoundError || !detail) {
    return (
      <EmptyState
        icon={<FileWarning className="h-6 w-6 text-rose-500" />}
        title="Không tìm thấy công việc"
        description="Công việc này không tồn tại trong SQLite hoặc đã bị xóa."
        action={
          <Link
            href="/tasks"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Về danh sách công việc
          </Link>
        }
      />
    );
  }

  const subtaskPercent =
    detail.subtaskTotal > 0
      ? Math.round((detail.subtaskDone / detail.subtaskTotal) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1.5 font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Công việc
          </Link>
          <span className="text-slate-300 dark:text-slate-700">/</span>
          <Link
            href={`/projects/${detail.project.id}`}
            className="rounded px-2 py-0.5 font-mono text-xs font-bold text-white"
            style={{ backgroundColor: detail.project.color }}
          >
            {detail.project.code}-{detail.id}
          </Link>
          <TaskStatusBadge status={detail.status} />
          <TaskPriorityBadge priority={detail.priority} />
        </div>

        <Button
          variant="danger"
          size="sm"
          icon={<Trash2 className="h-3.5 w-3.5" />}
          onClick={() => setConfirmDeleteOpen(true)}
        >
          Xóa task
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Column: Edit Form + Subtasks + Comments */}
        <div className="space-y-6 lg:col-span-2">
          <form
            onSubmit={handleSaveTask}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h1 className="text-base font-semibold text-slate-900 dark:text-white">
                Thông tin chi tiết
              </h1>
              <Button
                type="submit"
                size="sm"
                loading={saving}
                icon={<Save className="h-3.5 w-3.5" />}
              >
                Lưu thay đổi
              </Button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tiêu đề *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {fieldErrors.title && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Mô tả
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ghi chú kỹ thuật, điều kiện hoàn thành..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Dự án
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.code}] {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Người phụ trách
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Chưa giao</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Trạng thái
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {TASK_STATUS_LIST.map((st) => (
                    <option key={st} value={st}>
                      {TASK_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Độ ưu tiên
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {TASK_PRIORITY_LIST.map((pr) => (
                    <option key={pr} value={pr}>
                      {TASK_PRIORITY_META[pr].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Hạn chót
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {tags.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Nhãn (Tags)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => {
                    const selected = selectedTagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => toggleTag(tag.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>

          {/* Dependencies */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Phụ thuộc công việc
              </h2>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Đang bị chặn bởi
              </p>
              {detail.blockedBy.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Chưa có công việc nào chặn task này.
                </p>
              ) : (
                detail.blockedBy.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                  >
                    <Link
                      href={`/tasks/${link.id}`}
                      className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-400"
                    >
                      <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {link.projectCode}-{link.id}
                      </span>
                      <span className="truncate">{link.title}</span>
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      <TaskStatusBadge status={link.status} />
                      <button
                        type="button"
                        onClick={() => void handleRemoveDependency(link.id)}
                        aria-label={`Gỡ phụ thuộc ${link.title}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddDependency} className="flex gap-2 pt-1">
              <select
                aria-label="Chọn công việc chặn task này"
                value={dependencyId}
                onChange={(e) => setDependencyId(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">Chọn công việc chặn...</option>
                {allTasks
                  .filter(
                    (task) =>
                      task.id !== detail.id &&
                      !detail.blockedBy.some((link) => link.id === task.id)
                  )
                  .map((task) => (
                    <option key={task.id} value={task.id}>
                      [{task.project.code}-{task.id}] {task.title}
                    </option>
                  ))}
              </select>
              <Button
                type="submit"
                variant="secondary"
                loading={addingDependency}
                disabled={!dependencyId}
                icon={<Plus className="h-4 w-4" />}
              >
                Thêm
              </Button>
            </form>

            {detail.blocks.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Đang chặn {detail.blocks.length} công việc khác
                </p>
                {detail.blocks.map((link) => (
                  <Link
                    key={link.id}
                    href={`/tasks/${link.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-sm text-slate-700 hover:border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/50"
                  >
                    <span className="truncate">{link.title}</span>
                    <TaskStatusBadge status={link.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Subtasks / Checklist */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Checklist công việc ({detail.subtaskDone}/{detail.subtaskTotal})
              </h2>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {subtaskPercent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${subtaskPercent}%` }}
              />
            </div>

            <div className="space-y-2">
              {detail.subtasks.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Chưa có subtask nào. Thêm bước thực hiện nhỏ bên dưới.
                </p>
              ) : (
                detail.subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleSubtask(sub.id, sub.completed)
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-sm"
                    >
                      {sub.completed ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span
                        className={
                          sub.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800 dark:text-slate-200'
                        }
                      >
                        {sub.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSubtask(sub.id)}
                      aria-label={`Xóa subtask ${sub.title}`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddSubtask} className="flex gap-2 pt-1">
              <input
                type="text"
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Thêm bước thực hiện mới..."
                className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <Button
                type="submit"
                variant="secondary"
                loading={addingSubtask}
                icon={<Plus className="h-4 w-4" />}
              >
                Thêm
              </Button>
            </form>
          </section>

          {/* Comments */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Trao đổi &amp; Bình luận ({detail.comments.length})
              </h2>
            </div>

            <form onSubmit={handleAddComment} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Bình luận với tên:
                </label>
                <select
                  value={commentAuthor}
                  onChange={(e) => setCommentAuthor(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                  {members.length === 0 && (
                    <option value="Minh Tuấn">Minh Tuấn</option>
                  )}
                </select>
              </div>
              <textarea
                rows={2}
                value={commentContent}
                onChange={(e) => setCommentContent(e.target.value)}
                placeholder="Nhập ghi chú, review code hoặc phản hồi..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  loading={postingComment}
                  icon={<Send className="h-3.5 w-3.5" />}
                >
                  Gửi bình luận
                </Button>
              </div>
            </form>

            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              {detail.comments.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Chưa có bình luận nào cho công việc này.
                </p>
              ) : (
                detail.comments.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {comment.authorName}
                        </span>
                        <span className="text-slate-400">
                          {formatDateTime(comment.createdAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteComment(comment.id)}
                        aria-label="Xóa bình luận"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">
                      {comment.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Sidebar: Metadata & Task Activity */}
        <aside className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Metadata
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">ID SQLite</dt>
                <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  #{detail.id}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Ngày tạo</dt>
                <dd className="text-slate-700 dark:text-slate-300">
                  {formatDateTime(detail.createdAt)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">
                  Cập nhật cuối
                </dt>
                <dd className="text-slate-700 dark:text-slate-300">
                  {formatDateTime(detail.updatedAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2">
              <ActivityIcon className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Lịch sử thay đổi
              </h2>
            </div>

            {detail.activities.length === 0 ? (
              <p className="text-xs text-slate-400">
                Chưa có hoạt động được ghi nhận cho task này.
              </p>
            ) : (
              <ol className="space-y-3">
                {detail.activities.map((act) => (
                  <li key={act.id} className="flex items-start gap-2.5 text-xs">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <div>
                      <p className="text-slate-700 dark:text-slate-200">
                        {act.summary}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatDateTime(act.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteTask}
        loading={deletingTask}
        title="Xóa công việc này?"
        description={`Bạn chắc chắn muốn xóa "${detail.title}"? Mọi subtask và bình luận liên quan sẽ bị xóa vĩnh viễn.`}
        confirmLabel="Xóa công việc"
      />
    </div>
  );
}
