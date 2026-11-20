'use client';

import { useState } from 'react';
import { useToast } from '@/components/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  COLOR_SWATCHES,
  PROJECT_STATUS_LIST,
  PROJECT_STATUS_META,
} from '@/lib/constants';
import { createProjectSchema, formatZodErrors } from '@/lib/validation';
import type { ProjectStatus, ProjectWithStats } from '@/types';

interface ProjectFormModalProps {
  open: boolean;
  onClose: () => void;
  editingProject: ProjectWithStats | null;
  onSaved: () => void;
}

export function ProjectFormModal({
  open,
  onClose,
  editingProject,
  onSaved,
}: ProjectFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingProject ? 'Chỉnh sửa dự án' : 'Tạo dự án mới'}
      description={
        editingProject
          ? `Cập nhật thông tin cho mã dự án ${editingProject.code}.`
          : 'Khởi tạo không gian làm việc mới trong SQLite.'
      }
    >
      {open && (
        <ProjectFormContent
          onClose={onClose}
          editingProject={editingProject}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

function ProjectFormContent({
  onClose,
  editingProject,
  onSaved,
}: {
  onClose: () => void;
  editingProject: ProjectWithStats | null;
  onSaved: () => void;
}) {
  const toast = useToast();

  const [code, setCode] = useState(editingProject?.code ?? '');
  const [name, setName] = useState(editingProject?.name ?? '');
  const [description, setDescription] = useState(
    editingProject?.description ?? ''
  );
  const [color, setColor] = useState(
    editingProject?.color ?? COLOR_SWATCHES[0]
  );
  const [status, setStatus] = useState<ProjectStatus>(
    editingProject?.status ?? 'active'
  );
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldErrors({});

    const parsed = createProjectSchema.safeParse({
      code,
      name,
      description,
      color,
      status,
    });

    if (!parsed.success) {
      setFieldErrors(formatZodErrors(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      if (editingProject) {
        await apiFetch<ProjectWithStats>(`/api/projects/${editingProject.id}`, {
          method: 'PATCH',
          body: JSON.stringify(parsed.data),
        });
        toast.success(`Đã cập nhật dự án "${parsed.data.name}"`);
      } else {
        await apiFetch<ProjectWithStats>('/api/projects', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        toast.success(`Đã tạo dự án "${parsed.data.name}"`);
      }
      onSaved();
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) setFieldErrors(error.fieldErrors);
        toast.error(error.message);
      } else {
        toast.error('Không thể lưu dự án');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Mã dự án *
          </label>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VD: FE26"
            maxLength={10}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {fieldErrors.code && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
              {fieldErrors.code}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Tên dự án *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Nâng cấp UI Checkout"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
              {fieldErrors.name}
            </p>
          )}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
          Mô tả
        </label>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Mục tiêu, phạm vi kỹ thuật của dự án..."
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        {fieldErrors.description && (
          <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
            {fieldErrors.description}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Trạng thái
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ProjectStatus)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {PROJECT_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {PROJECT_STATUS_META[st].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Màu nhận diện
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColor(swatch)}
                aria-label={`Chọn màu ${swatch}`}
                className={`h-7 w-7 rounded-full transition-transform ${
                  color === swatch
                    ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                    : 'hover:scale-105'
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          Hủy
        </Button>
        <Button type="submit" loading={submitting}>
          {editingProject ? 'Lưu thay đổi' : 'Tạo dự án'}
        </Button>
      </div>
    </form>
  );
}
