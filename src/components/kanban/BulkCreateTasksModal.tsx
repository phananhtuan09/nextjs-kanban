'use client';

import { useState } from 'react';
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
import type {
  TaskPriority,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

interface BulkCreateTasksModalProps {
  open: boolean;
  onClose: () => void;
  projectId: number;
}

export function BulkCreateTasksModal({
  open,
  onClose,
  projectId,
}: BulkCreateTasksModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Thêm nhanh nhiều công việc"
      description="Mỗi dòng là một công việc mới trong dự án hiện tại."
      maxWidthClass="max-w-lg"
    >
      {open && <BulkCreateTasksForm onClose={onClose} projectId={projectId} />}
    </Modal>
  );
}

function BulkCreateTasksForm({
  onClose,
  projectId,
}: {
  onClose: () => void;
  projectId: number;
}) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() || submitting) return;

    setSubmitting(true);
    try {
      const created = await apiFetch<TaskWithRelations[]>(
        '/api/tasks/bulk-create',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId,
            status,
            priority,
            titles: text.split('\n'),
          }),
        }
      );
      toast.success(`Đã tạo ${created.length} công việc`);
      notifyDataChanged();
      onClose();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể tạo danh sách công việc'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
          Danh sách công việc
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder={'VD:\nKiểm tra responsive bảng công việc\nBổ sung empty state cho Dashboard'}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          Hủy
        </Button>
        <Button type="submit" loading={submitting} disabled={!text.trim()}>
          Tạo công việc
        </Button>
      </div>
    </form>
  );
}
