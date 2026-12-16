'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckSquare,
  ExternalLink,
  MessageSquare,
  Plus,
  Send,
  Square,
} from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import { TagPill } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  formatDate,
  formatDateTime,
  isOverdue,
  TASK_PRIORITY_LIST,
  TASK_PRIORITY_META,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '@/lib/constants';
import type {
  MemberWithStats,
  TaskDetail,
  TaskPriority,
  TaskStatus,
} from '@/types';

interface TaskDrawerProps {
  taskId: number | null;
  members: MemberWithStats[];
  onClose: () => void;
  onTaskUpdated: () => void;
}

export function TaskDrawer({
  taskId,
  members,
  onClose,
  onTaskUpdated,
}: TaskDrawerProps) {
  return (
    <Drawer
      open={taskId !== null}
      onClose={onClose}
      title={taskId ? `Chi tiết công việc #${taskId}` : 'Chi tiết công việc'}
      subtitle="Chỉnh sửa nhanh trực tiếp từ Kanban Board"
    >
      {taskId !== null && (
        <TaskDrawerBody
          taskId={taskId}
          members={members}
          onTaskUpdated={onTaskUpdated}
        />
      )}
    </Drawer>
  );
}

function TaskDrawerBody({
  taskId,
  members,
  onTaskUpdated,
}: {
  taskId: number;
  members: MemberWithStats[];
  onTaskUpdated: () => void;
}) {
  const toast = useToast();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [commentAuthor, setCommentAuthor] = useState(
    members[0]?.name ?? 'Minh Tuấn'
  );
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const loadDetail = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const data = await apiFetch<TaskDetail>(`/api/tasks/${taskId}`, {
          signal,
        });
        setDetail(data);
        setLoading(false);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải chi tiết task'
        );
        setLoading(false);
      }
    },
    [taskId, toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<TaskDetail>(`/api/tasks/${taskId}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setDetail(data);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải chi tiết task'
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [taskId, toast]);

  const handlePatchTask = async (patch: {
    status?: TaskStatus;
    priority?: TaskPriority;
    assigneeId?: number | null;
  }) => {
    if (!detail) return;
    try {
      const updated = await apiFetch<TaskDetail>(`/api/tasks/${detail.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setDetail(updated);
      onTaskUpdated();
      toast.success('Đã cập nhật công việc');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Cập nhật thất bại'
      );
    }
  };

  const handleToggleSubtask = async (subtaskId: number, completed: boolean) => {
    try {
      await apiFetch(`/api/subtasks/${subtaskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !completed }),
      });
      await loadDetail();
      onTaskUpdated();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể cập nhật subtask'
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
      await loadDetail();
      onTaskUpdated();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể thêm subtask'
      );
    } finally {
      setAddingSubtask(false);
    }
  };

  const handleAddComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      await apiFetch(`/api/tasks/${taskId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          authorName: commentAuthor || 'Minh Tuấn',
          content: commentText.trim(),
        }),
      });
      setCommentText('');
      await loadDetail();
      onTaskUpdated();
      toast.success('Đã thêm bình luận');
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể gửi bình luận'
      );
    } finally {
      setPostingComment(false);
    }
  };

  if (loading || !detail) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-36 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const overdue = isOverdue(detail.dueDate, detail.status);

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span
            className="rounded px-2 py-0.5 font-mono text-xs font-bold text-white"
            style={{ backgroundColor: detail.project.color }}
          >
            {detail.project.code}-{detail.id}
          </span>
          <Link
            href={`/tasks/${detail.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Mở trang chi tiết đầy đủ <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
          {detail.title}
        </h3>
        {detail.description && (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {detail.description}
          </p>
        )}
      </div>

      {/* Quick Selectors */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 uppercase">
            Trạng thái
          </label>
          <select
            value={detail.status}
            onChange={(e) =>
              void handlePatchTask({ status: e.target.value as TaskStatus })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {TASK_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 uppercase">
            Độ ưu tiên
          </label>
          <select
            value={detail.priority}
            onChange={(e) =>
              void handlePatchTask({
                priority: e.target.value as TaskPriority,
              })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {TASK_PRIORITY_LIST.map((pr) => (
              <option key={pr} value={pr}>
                {TASK_PRIORITY_META[pr].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-500 uppercase">
            Phụ trách
          </label>
          <select
            value={detail.assigneeId ?? ''}
            onChange={(e) =>
              void handlePatchTask({
                assigneeId: e.target.value ? Number(e.target.value) : null,
              })
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">Chưa giao</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Meta & Tags */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`rounded-md px-2 py-1 font-medium ${
            overdue
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {overdue ? 'Quá hạn: ' : 'Hạn chót: '}
          {formatDate(detail.dueDate)}
        </span>
        {detail.tags.map((tag) => (
          <TagPill key={tag.id} name={tag.name} color={tag.color} />
        ))}
      </div>

      {/* Subtasks */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Checklist ({detail.subtaskDone}/{detail.subtaskTotal})
          </h4>
        </div>

        <div className="space-y-1.5">
          {detail.subtasks.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => void handleToggleSubtask(sub.id, sub.completed)}
              className="flex w-full items-center gap-2.5 rounded-lg border border-slate-100 px-3 py-2 text-left text-sm transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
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
                    : 'text-slate-700 dark:text-slate-200'
                }
              >
                {sub.title}
              </span>
            </button>
          ))}
        </div>

        <form onSubmit={handleAddSubtask} className="flex gap-2">
          <input
            type="text"
            value={subtaskTitle}
            onChange={(e) => setSubtaskTitle(e.target.value)}
            placeholder="Thêm việc cần làm nhỏ..."
            className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            loading={addingSubtask}
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            Thêm
          </Button>
        </form>
      </div>

      {/* Comments */}
      <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-slate-400" />
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Bình luận ({detail.comments.length})
          </h4>
        </div>

        <form onSubmit={handleAddComment} className="space-y-2">
          <div className="flex gap-2">
            <select
              value={commentAuthor}
              onChange={(e) => setCommentAuthor(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Viết bình luận nhanh..."
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <Button
              type="submit"
              size="sm"
              loading={postingComment}
              icon={<Send className="h-3.5 w-3.5" />}
            >
              Gửi
            </Button>
          </div>
        </form>

        <div className="space-y-2.5">
          {detail.comments.map((comment) => (
            <div
              key={comment.id}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {comment.authorName}
                </span>
                <span className="text-slate-400">
                  {formatDateTime(comment.createdAt)}
                </span>
              </div>
              <p
                className="mt-1 text-sm text-slate-600 dark:text-slate-300"
                dangerouslySetInnerHTML={{
                  __html: comment.content.replace(/\n/g, '<br />'),
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
