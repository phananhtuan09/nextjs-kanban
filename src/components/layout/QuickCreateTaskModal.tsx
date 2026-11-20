'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ApiError, apiFetch, notifyDataChanged } from '@/lib/api-client';
import {
  TASK_PRIORITY_LIST,
  TASK_PRIORITY_META,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '@/lib/constants';
import { createTaskSchema, formatZodErrors } from '@/lib/validation';
import type {
  MemberWithStats,
  ProjectWithStats,
  TagWithStats,
  TaskPriority,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

interface QuickCreateTaskModalProps {
  open: boolean;
  onClose: () => void;
  defaultProjectId?: number;
}

export function QuickCreateTaskModal({
  open,
  onClose,
  defaultProjectId,
}: QuickCreateTaskModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tạo công việc mới"
      description="Dữ liệu sẽ được lưu trực tiếp vào SQLite qua POST /api/tasks."
      maxWidthClass="max-w-xl"
    >
      {open && (
        <QuickCreateTaskForm
          onClose={onClose}
          defaultProjectId={defaultProjectId}
        />
      )}
    </Modal>
  );
}

function QuickCreateTaskForm({
  onClose,
  defaultProjectId,
}: {
  onClose: () => void;
  defaultProjectId?: number;
}) {
  const toast = useToast();

  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [tags, setTags] = useState<TagWithStats[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState<string>(
    defaultProjectId ? String(defaultProjectId) : ''
  );
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiFetch<ProjectWithStats[]>('/api/projects', {
        signal: controller.signal,
      }),
      apiFetch<MemberWithStats[]>('/api/members', {
        signal: controller.signal,
      }),
      apiFetch<TagWithStats[]>('/api/tags', { signal: controller.signal }),
    ])
      .then(([projData, memData, tagData]) => {
        setProjects(projData);
        setMembers(memData);
        setTags(tagData);
        setProjectId((prev) => {
          if (prev) return prev;
          return projData[0] ? String(projData[0].id) : '';
        });
        setLoadingMeta(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setLoadingMeta(false);
      });

    return () => controller.abort();
  }, []);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldErrors({});

    const parsed = createTaskSchema.safeParse({
      projectId: projectId ? Number(projectId) : 0,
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

    setSubmitting(true);
    try {
      const created = await apiFetch<TaskWithRelations>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      toast.success(`Đã tạo task "${created.title}"`);
      notifyDataChanged();
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) setFieldErrors(error.fieldErrors);
        toast.error(error.message);
      } else {
        toast.error('Không thể tạo công việc');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingMeta) {
    return (
      <div className="space-y-3 py-4">
        <div className="h-9 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-9 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-24 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
          Tiêu đề công việc *
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Hoàn thiện Skeleton cho bảng dữ liệu"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        {fieldErrors.title && (
          <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Dự án *
          </label>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">-- Chọn dự án --</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.code}] {p.name}
              </option>
            ))}
          </select>
          {fieldErrors.projectId && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
              {fieldErrors.projectId}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Người phụ trách
          </label>
          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Trạng thái
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {TASK_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Độ ưu tiên
          </label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {TASK_PRIORITY_LIST.map((pr) => (
              <option key={pr} value={pr}>
                {TASK_PRIORITY_META[pr].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Hạn chót
          </label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </div>

      {tags.length > 0 && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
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

      <div>
        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
          Mô tả chi tiết
        </label>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ghi chú yêu cầu kỹ thuật hoặc acceptance criteria..."
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          Hủy
        </Button>
        <Button type="submit" loading={submitting}>
          Tạo công việc
        </Button>
      </div>
    </form>
  );
}
