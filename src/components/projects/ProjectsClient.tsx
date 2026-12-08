'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FolderKanban,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { useToast } from '@/components/providers/ToastProvider';
import { ProjectStatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProjectsGridSkeleton } from '@/components/ui/Skeleton';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiError, apiFetch } from '@/lib/api-client';
import { formatDate, PROJECT_STATUS_META } from '@/lib/constants';
import type { ProjectStatus, ProjectWithStats } from '@/types';

type FilterStatus = '' | ProjectStatus;

export function ProjectsClient() {
  const toast = useToast();

  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('');
  const [archivedView, setArchivedView] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [archivingId, setArchivingId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWithStats | null>(
    null
  );
  const [deletingProject, setDeletingProject] =
    useState<ProjectWithStats | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadProjects = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const params = new URLSearchParams();
        if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
        if (statusFilter) params.set('status', statusFilter);
        if (archivedView) params.set('archived', '1');

        const data = await apiFetch<ProjectWithStats[]>(
          `/api/projects?${params.toString()}`,
          { signal }
        );
        setProjects(data);
        setLoading(false);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải danh sách dự án'
        );
        setLoading(false);
      }
    },
    [debouncedSearch, statusFilter, archivedView, toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (statusFilter) params.set('status', statusFilter);
    if (archivedView) params.set('archived', '1');

    apiFetch<ProjectWithStats[]>(`/api/projects?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setProjects(data);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải danh sách dự án'
        );
        setLoading(false);
      });

    const onChanged = () => {
      void loadProjects();
    };
    window.addEventListener('pulseboard:data-changed', onChanged);

    return () => {
      controller.abort();
      window.removeEventListener('pulseboard:data-changed', onChanged);
    };
  }, [debouncedSearch, statusFilter, archivedView, toast, loadProjects]);

  const handleArchiveToggle = async (
    project: ProjectWithStats,
    archived: boolean
  ) => {
    setArchivingId(project.id);
    try {
      await apiFetch(`/api/projects/${project.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ archived }),
      });
      toast.success(
        archived
          ? `Đã lưu trữ dự án "${project.name}"`
          : `Đã khôi phục dự án "${project.name}"`
      );
      await loadProjects();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : archived
            ? 'Không thể lưu trữ dự án'
            : 'Không thể khôi phục dự án'
      );
    } finally {
      setArchivingId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingProject) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/projects/${deletingProject.id}`, {
        method: 'DELETE',
      });
      toast.success(`Đã xóa dự án "${deletingProject.name}"`);
      setDeletingProject(null);
      await loadProjects();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa dự án'
      );
    } finally {
      setDeleting(false);
    }
  };

  const openCreateModal = () => {
    setEditingProject(null);
    setModalOpen(true);
  };

  const openEditModal = (project: ProjectWithStats) => {
    setEditingProject(project);
    setModalOpen(true);
  };

  const statusTabs: Array<{ value: FilterStatus; label: string }> = [
    { value: '', label: 'Tất cả' },
    { value: 'active', label: PROJECT_STATUS_META.active.label },
    { value: 'paused', label: PROJECT_STATUS_META.paused.label },
    { value: 'completed', label: PROJECT_STATUS_META.completed.label },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Danh sách Dự án
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Mỗi dự án có bảng Kanban riêng và lưu trực tiếp trong SQLite.
          </p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
          Tạo dự án
        </Button>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusTabs.map((tab) => (
            <button
              key={tab.value || 'all'}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === tab.value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <div className="ml-1 flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setArchivedView(false)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                !archivedView
                  ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              Đang hoạt động
            </button>
            <button
              type="button"
              onClick={() => setArchivedView(true)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                archivedView
                  ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              Lưu trữ
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm tên hoặc mã dự án..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Chế độ lưới"
              className={`rounded-md p-1.5 ${
                viewMode === 'grid'
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Chế độ danh sách"
              className={`rounded-md p-1.5 ${
                viewMode === 'list'
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <ProjectsGridSkeleton />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="Chưa có dự án nào phù hợp"
          description="Thử xóa bộ lọc tìm kiếm hoặc tạo một dự án mới để bắt đầu quản lý Kanban."
          action={
            <Button icon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
              Tạo dự án đầu tiên
            </Button>
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <div
              key={project.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded-md px-2 py-0.5 font-mono text-xs font-bold text-white"
                      style={{ backgroundColor: project.color }}
                    >
                      {project.code}
                    </span>
                    <ProjectStatusBadge status={project.status} />
                    {project.archivedAt && (
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                        Đã lưu trữ
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={archivingId === project.id}
                      onClick={() =>
                        handleArchiveToggle(project, !project.archivedAt)
                      }
                      aria-label={
                        project.archivedAt
                          ? `Khôi phục dự án ${project.name}`
                          : `Lưu trữ dự án ${project.name}`
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50 dark:hover:bg-amber-950/60 dark:hover:text-amber-400"
                    >
                      {project.archivedAt ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(project)}
                      aria-label={`Sửa dự án ${project.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingProject(project)}
                      aria-label={`Xóa dự án ${project.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <Link
                  href={`/projects/${project.id}`}
                  className="mt-3 block text-base font-semibold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                >
                  {project.name}
                </Link>
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
                  {project.description || 'Chưa có mô tả cho dự án này.'}
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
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
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${project.progress}%`,
                      backgroundColor: project.color,
                    }}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    Tạo {formatDate(project.createdAt)}
                  </span>
                  <Link
                    href={`/projects/${project.id}`}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Mở Kanban <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Dự án</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                  <th className="px-4 py-3 font-medium">Tiến độ</th>
                  <th className="px-4 py-3 font-medium">Ngày tạo</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {projects.map((project) => (
                  <tr
                    key={project.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className="rounded px-2 py-0.5 font-mono text-xs font-bold text-white"
                          style={{ backgroundColor: project.color }}
                        >
                          {project.code}
                        </span>
                        <div>
                          <Link
                            href={`/projects/${project.id}`}
                            className="font-semibold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                          >
                            {project.name}
                          </Link>
                          <p className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                            {project.description}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <ProjectStatusBadge status={project.status} />
                        {project.archivedAt && (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                            Đã lưu trữ
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex w-40 items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${project.progress}%`,
                              backgroundColor: project.color,
                            }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {project.progress}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(project.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/projects/${project.id}`}
                          className="rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
                        >
                          Kanban
                        </Link>
                        <button
                          type="button"
                          disabled={archivingId === project.id}
                          onClick={() =>
                            handleArchiveToggle(project, !project.archivedAt)
                          }
                          aria-label={
                            project.archivedAt
                              ? `Khôi phục ${project.name}`
                              : `Lưu trữ ${project.name}`
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50 dark:hover:bg-amber-950/60 dark:hover:text-amber-400"
                        >
                          {project.archivedAt ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(project)}
                          aria-label={`Sửa ${project.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingProject(project)}
                          aria-label={`Xóa ${project.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProjectFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingProject={editingProject}
        onSaved={() => void loadProjects()}
      />

      <ConfirmDialog
        open={Boolean(deletingProject)}
        onClose={() => setDeletingProject(null)}
        onConfirm={handleDeleteConfirm}
        loading={deleting}
        title="Xóa dự án?"
        description={`Bạn sắp xóa dự án "${deletingProject?.name}" (${deletingProject?.code}). Toàn bộ công việc thuộc dự án này trong SQLite cũng sẽ bị xóa vĩnh viễn.`}
        confirmLabel="Xóa dự án"
      />
    </div>
  );
}
