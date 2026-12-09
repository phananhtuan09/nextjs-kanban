'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { QuickCreateTaskModal } from '@/components/layout/QuickCreateTaskModal';
import { useToast } from '@/components/providers/ToastProvider';
import { TagPill } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { TasksTableSkeleton } from '@/components/ui/Skeleton';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  buildSavedViewQuery,
  savedViewToParams,
} from '@/lib/saved-views';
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
  PaginationMeta,
  ProjectWithStats,
  SavedView,
  TagWithStats,
  TaskPriority,
  TasksListResponse,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

type SortField = 'created_at' | 'due_date' | 'priority' | 'title' | 'status';

export function TasksClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  // Sync URL params -> parsed state
  const urlQ = searchParams.get('q') ?? '';
  const urlStatus = searchParams.get('status') ?? '';
  const urlPriority = searchParams.get('priority') ?? '';
  const urlProjectId = searchParams.get('projectId') ?? '';
  const urlAssigneeId = searchParams.get('assigneeId') ?? '';
  const urlTagId = searchParams.get('tagId') ?? '';
  const urlSort = (searchParams.get('sort') ?? 'created_at') as SortField;
  const urlOrder = (searchParams.get('order') ?? 'desc') as 'asc' | 'desc';
  const urlPage = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [searchInput, setSearchInput] = useState(urlQ);
  const debouncedSearch = useDebounce(searchInput, 250);

  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [tags, setTags] = useState<TagWithStats[]>([]);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkStatus, setBulkStatus] = useState<TaskStatus>('in_progress');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [savedViewName, setSavedViewName] = useState('');
  const [savingView, setSavingView] = useState(false);
  const [deletingViewId, setDeletingViewId] = useState<number | null>(null);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      if (resetPage) {
        next.delete('page');
      }
      const qs = next.toString();
      router.replace(qs ? `/tasks?${qs}` : '/tasks', { scroll: false });
    },
    [router, searchParams]
  );

  // Sync debounced search input to URL
  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed !== urlQ) {
      updateUrlParams({ q: trimmed || null }, true);
    }
  }, [debouncedSearch, urlQ, updateUrlParams]);

  // Load filter metadata once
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
      })
      .catch(() => {
        // Ignore abort / silent metadata failure
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<SavedView[]>('/api/saved-views', { signal: controller.signal })
      .then((data) => setSavedViews(data))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        // The filter menu still works when the saved-view list cannot load.
      });

    return () => controller.abort();
  }, []);

  const currentQueryString = useMemo(() => {
    const params = new URLSearchParams();
    if (urlQ) params.set('q', urlQ);
    if (urlStatus) params.set('status', urlStatus);
    if (urlPriority) params.set('priority', urlPriority);
    if (urlProjectId) params.set('projectId', urlProjectId);
    if (urlAssigneeId) params.set('assigneeId', urlAssigneeId);
    if (urlTagId) params.set('tagId', urlTagId);
    params.set('sort', urlSort);
    params.set('order', urlOrder);
    params.set('page', String(urlPage));
    params.set('limit', '8');
    return params.toString();
  }, [
    urlQ,
    urlStatus,
    urlPriority,
    urlProjectId,
    urlAssigneeId,
    urlTagId,
    urlSort,
    urlOrder,
    urlPage,
  ]);

  const fetchTasks = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await apiFetch<TasksListResponse>(
          `/api/tasks?${currentQueryString}`,
          { signal }
        );
        setTasks(res.data);
        setPagination(res.pagination);
        setSelectedIds([]);
        setLoadedKey(currentQueryString);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải danh sách công việc'
        );
        setLoadedKey(currentQueryString);
      }
    },
    [currentQueryString, toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<TasksListResponse>(`/api/tasks?${currentQueryString}`, {
      signal: controller.signal,
    })
      .then((res) => {
        setTasks(res.data);
        setPagination(res.pagination);
        setSelectedIds([]);
        setLoadedKey(currentQueryString);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải danh sách công việc'
        );
        setLoadedKey(currentQueryString);
      });

    const onChanged = () => {
      void fetchTasks();
    };
    window.addEventListener('pulseboard:data-changed', onChanged);

    return () => {
      controller.abort();
      window.removeEventListener('pulseboard:data-changed', onChanged);
    };
  }, [currentQueryString, toast, fetchTasks]);

  const isInitialLoading = loadedKey === null;
  const isRefetching = loadedKey !== null && loadedKey !== currentQueryString;

  const handleSort = (field: SortField) => {
    if (urlSort === field) {
      updateUrlParams(
        { order: urlOrder === 'asc' ? 'desc' : 'asc' },
        false
      );
    } else {
      updateUrlParams({ sort: field, order: 'asc' }, false);
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (urlSort !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
    }
    return urlOrder === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
    );
  };

  const handleInlinePatch = async (
    taskId: number,
    patch: { status?: TaskStatus; priority?: TaskPriority }
  ) => {
    const snapshot = tasks;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t))
    );
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      toast.success('Đã cập nhật');
    } catch (error) {
      setTasks(snapshot);
      toast.error(
        error instanceof ApiError ? error.message : 'Cập nhật thất bại'
      );
    }
  };

  const allSelectedOnPage =
    tasks.length > 0 && tasks.every((t) => selectedIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allSelectedOnPage) {
      setSelectedIds([]);
    } else {
      setSelectedIds(tasks.map((t) => t.id));
    }
  };

  const toggleSelectRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkStatusApply = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/tasks/bulk', {
        method: 'PATCH',
        body: JSON.stringify({ ids: selectedIds, status: bulkStatus }),
      });
      toast.success(
        `Đã chuyển ${res.updatedCount} công việc sang "${TASK_STATUS_META[bulkStatus].label}"`
      );
      await fetchTasks();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể cập nhật hàng loạt'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/tasks/bulk', {
        method: 'DELETE',
        body: JSON.stringify({ ids: selectedIds }),
      });
      toast.success(`Đã xóa ${res.deletedCount} công việc`);
      setConfirmBulkDelete(false);
      await fetchTasks();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa hàng loạt'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const resetAllFilters = () => {
    setSearchInput('');
    router.replace('/tasks', { scroll: false });
  };

  const handleSaveView = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = savedViewName.trim();
    if (!name || savingView) return;

    setSavingView(true);
    try {
      const created = await apiFetch<SavedView>('/api/saved-views', {
        method: 'POST',
        body: JSON.stringify({
          name,
          query: buildSavedViewQuery(searchParams),
        }),
      });
      setSavedViews((prev) => [created, ...prev]);
      setSavedViewName('');
      toast.success(`Đã lưu khung nhìn "${created.name}"`);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể lưu khung nhìn'
      );
    } finally {
      setSavingView(false);
    }
  };

  const handleApplyView = (view: SavedView) => {
    updateUrlParams(savedViewToParams(view.query), false);
    setSavedViewsOpen(false);
  };

  const handleDeleteView = async (view: SavedView) => {
    setDeletingViewId(view.id);
    try {
      await apiFetch(`/api/saved-views/${view.id}`, { method: 'DELETE' });
      setSavedViews((prev) => prev.filter((item) => item.id !== view.id));
      toast.success(`Đã xóa khung nhìn "${view.name}"`);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Không thể xóa khung nhìn'
      );
    } finally {
      setDeletingViewId(null);
    }
  };

  const activeChips: Array<{ key: string; label: string; clear: () => void }> =
    [];
  if (urlQ) {
    activeChips.push({
      key: 'q',
      label: `Từ khóa: "${urlQ}"`,
      clear: () => {
        setSearchInput('');
        updateUrlParams({ q: null });
      },
    });
  }
  if (urlStatus && TASK_STATUS_META[urlStatus as TaskStatus]) {
    activeChips.push({
      key: 'status',
      label: `Trạng thái: ${TASK_STATUS_META[urlStatus as TaskStatus].label}`,
      clear: () => updateUrlParams({ status: null }),
    });
  }
  if (urlPriority && TASK_PRIORITY_META[urlPriority as TaskPriority]) {
    activeChips.push({
      key: 'priority',
      label: `Ưu tiên: ${TASK_PRIORITY_META[urlPriority as TaskPriority].label}`,
      clear: () => updateUrlParams({ priority: null }),
    });
  }
  if (urlProjectId) {
    const proj = projects.find((p) => String(p.id) === urlProjectId);
    activeChips.push({
      key: 'projectId',
      label: `Dự án: ${proj ? proj.code : `#${urlProjectId}`}`,
      clear: () => updateUrlParams({ projectId: null }),
    });
  }
  if (urlAssigneeId) {
    const mem = members.find((m) => String(m.id) === urlAssigneeId);
    activeChips.push({
      key: 'assigneeId',
      label:
        urlAssigneeId === 'unassigned'
          ? 'Phụ trách: Chưa giao'
          : `Phụ trách: ${mem ? mem.name : `#${urlAssigneeId}`}`,
      clear: () => updateUrlParams({ assigneeId: null }),
    });
  }
  if (urlTagId) {
    const tg = tags.find((t) => String(t.id) === urlTagId);
    activeChips.push({
      key: 'tagId',
      label: `Nhãn: ${tg ? tg.name : `#${urlTagId}`}`,
      clear: () => updateUrlParams({ tagId: null }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Danh sách Công việc
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Tìm kiếm, lọc đa tiêu chí đồng bộ URL Query, sửa inline và thao tác
            hàng loạt.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Button
              variant="secondary"
              icon={<Bookmark className="h-4 w-4" />}
              onClick={() => setSavedViewsOpen((open) => !open)}
              aria-expanded={savedViewsOpen}
              aria-haspopup="menu"
            >
              Khung nhìn
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>

            {savedViewsOpen && (
              <>
                <button
                  type="button"
                  aria-label="Đóng menu khung nhìn"
                  className="fixed inset-0 z-10 cursor-default"
                  onClick={() => setSavedViewsOpen(false)}
                />
                <div className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Khung nhìn đã lưu
                    </p>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {savedViews.length}
                    </span>
                  </div>

                  <form onSubmit={handleSaveView} className="mt-3 flex gap-1.5">
                    <input
                      value={savedViewName}
                      onChange={(e) => setSavedViewName(e.target.value)}
                      placeholder="Tên khung nhìn..."
                      maxLength={60}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      loading={savingView}
                      disabled={!savedViewName.trim()}
                    >
                      Lưu bộ lọc
                    </Button>
                  </form>

                  <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                    {savedViews.length === 0 ? (
                      <p className="rounded-lg bg-slate-50 px-2.5 py-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                        Chưa có khung nhìn nào. Đặt bộ lọc rồi lưu lại.
                      </p>
                    ) : (
                      savedViews.map((view) => (
                        <div
                          key={view.id}
                          className="flex items-center gap-1 rounded-lg border border-slate-100 px-1.5 py-1 dark:border-slate-800"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyView(view)}
                            aria-label={`Áp dụng khung nhìn ${view.name}`}
                            className="min-w-0 flex-1 rounded-md px-1.5 py-1 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <span className="block overflow-hidden text-ellipsis whitespace-nowrap">
                              {view.name}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa khung nhìn ${view.name}`}
                            disabled={deletingViewId === view.id}
                            onClick={() => void handleDeleteView(view)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateModalOpen(true)}
          >
            Tạo task
          </Button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm tiêu đề hoặc mô tả..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Lọc trạng thái"
            value={urlStatus}
            onChange={(e) =>
              updateUrlParams({ status: e.target.value || null })
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Tất cả trạng thái</option>
            {TASK_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc độ ưu tiên"
            value={urlPriority}
            onChange={(e) =>
              updateUrlParams({ priority: e.target.value || null })
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Tất cả ưu tiên</option>
            {TASK_PRIORITY_LIST.map((pr) => (
              <option key={pr} value={pr}>
                {TASK_PRIORITY_META[pr].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo dự án"
            value={urlProjectId}
            onChange={(e) =>
              updateUrlParams({ projectId: e.target.value || null })
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Tất cả dự án</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.code}] {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo người phụ trách"
            value={urlAssigneeId}
            onChange={(e) =>
              updateUrlParams({ assigneeId: e.target.value || null })
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Mọi thành viên</option>
            <option value="unassigned">Chưa giao</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        {/* Tag Filter & Active Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Lọc theo nhãn"
              value={urlTagId}
              onChange={(e) =>
                updateUrlParams({ tagId: e.target.value || null })
              }
              className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              <option value="">Lọc theo Tag...</option>
              {tags.map((tg) => (
                <option key={tg.id} value={tg.id}>
                  #{tg.name} ({tg.taskCount})
                </option>
              ))}
            </select>

            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                {chip.label}
                <X className="h-3 w-3" />
              </button>
            ))}

            {activeChips.length > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                Đặt lại bộ lọc
              </button>
            )}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isRefetching
              ? 'Đang cập nhật...'
              : `Tìm thấy ${pagination.total} công việc`}
          </span>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/90 px-4 py-3 dark:border-indigo-800 dark:bg-indigo-950/60">
          <span className="text-sm font-semibold text-indigo-950 dark:text-indigo-100">
            Đã chọn {selectedIds.length} công việc
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Trạng thái áp dụng hàng loạt"
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as TaskStatus)}
              className="h-8 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-indigo-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {TASK_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {TASK_STATUS_META[st].label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              loading={bulkBusy}
              onClick={handleBulkStatusApply}
            >
              Đổi trạng thái
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              disabled={bulkBusy}
              onClick={() => setConfirmBulkDelete(true)}
            >
              Xóa đã chọn
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {isInitialLoading ? (
        <TasksTableSkeleton />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<ListTodo className="h-6 w-6" />}
          title="Không có công việc nào khớp bộ lọc"
          description="Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc để xem toàn bộ công việc."
          action={
            activeChips.length > 0 ? (
              <Button variant="secondary" onClick={resetAllFilters}>
                Đặt lại bộ lọc
              </Button>
            ) : (
              <Button
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateModalOpen(true)}
              >
                Tạo công việc mới
              </Button>
            )
          }
        />
      ) : (
        <div
          className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-opacity dark:border-slate-800 dark:bg-slate-900 ${
            isRefetching ? 'opacity-70' : 'opacity-100'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả công việc trong trang"
                      checked={allSelectedOnPage}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      Công việc {renderSortIcon('title')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      Trạng thái {renderSortIcon('status')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('priority')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      Ưu tiên {renderSortIcon('priority')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Phụ trách</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('due_date')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      Hạn chót {renderSortIcon('due_date')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort('created_at')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      Ngày tạo {renderSortIcon('created_at')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((task) => {
                  const checked = selectedIds.includes(task.id);
                  const overdue = isOverdue(task.dueDate, task.status);

                  return (
                    <tr
                      key={task.id}
                      className={`transition-colors ${
                        checked
                          ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${task.title}`}
                          checked={checked}
                          onChange={() => toggleSelectRow(task.id)}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </td>

                      <td className="min-w-[16rem] px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/projects/${task.project.id}`}
                            className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                            style={{ backgroundColor: task.project.color }}
                          >
                            {task.project.code}-{task.id}
                          </Link>
                          <Link
                            href={`/tasks/${task.id}`}
                            className="font-semibold text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                          >
                            {task.title}
                          </Link>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {task.tags.map((tag) => (
                            <TagPill
                              key={tag.id}
                              name={tag.name}
                              color={tag.color}
                            />
                          ))}
                          {task.subtaskTotal > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <CheckSquare className="h-3 w-3" />
                              {task.subtaskDone}/{task.subtaskTotal}
                            </span>
                          )}
                          {task.commentCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <MessageSquare className="h-3 w-3" />
                              {task.commentCount}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Trạng thái ${task.title}`}
                          value={task.status}
                          onChange={(e) =>
                            void handleInlinePatch(task.id, {
                              status: e.target.value as TaskStatus,
                            })
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          {TASK_STATUS_LIST.map((st) => (
                            <option key={st} value={st}>
                              {TASK_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Ưu tiên ${task.title}`}
                          value={task.priority}
                          onChange={(e) =>
                            void handleInlinePatch(task.id, {
                              priority: e.target.value as TaskPriority,
                            })
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          {TASK_PRIORITY_LIST.map((pr) => (
                            <option key={pr} value={pr}>
                              {TASK_PRIORITY_META[pr].label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-4 py-3.5">
                        {task.assignee ? (
                          <div className="flex items-center gap-2">
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                              style={{
                                backgroundColor: task.assignee.avatarColor,
                              }}
                            >
                              {getInitials(task.assignee.name)}
                            </span>
                            <span className="truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                              {task.assignee.name}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa giao
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {task.dueDate ? (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              overdue
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            {formatDate(task.dueDate)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {formatDate(task.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">
              Trang{' '}
              <strong className="text-slate-900 dark:text-white">
                {pagination.page}
              </strong>{' '}
              / {pagination.totalPages} ({pagination.total} bản ghi)
            </span>

            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={pagination.page <= 1}
                onClick={() =>
                  updateUrlParams(
                    { page: String(pagination.page - 1) },
                    false
                  )
                }
                icon={<ChevronLeft className="h-3.5 w-3.5" />}
              >
                Trước
              </Button>

              {Array.from({ length: pagination.totalPages }).map((_, idx) => {
                const pageNum = idx + 1;
                const active = pageNum === pagination.page;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() =>
                      updateUrlParams({ page: String(pageNum) }, false)
                    }
                    className={`h-8 min-w-8 rounded-lg px-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}

              <Button
                size="sm"
                variant="secondary"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() =>
                  updateUrlParams(
                    { page: String(pagination.page + 1) },
                    false
                  )
                }
              >
                Sau <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        onConfirm={handleBulkDelete}
        loading={bulkBusy}
        title="Xóa các công việc đã chọn?"
        description={`Bạn sắp xóa vĩnh viễn ${selectedIds.length} công việc cùng toàn bộ subtasks và bình luận liên quan khỏi SQLite.`}
        confirmLabel={`Xóa ${selectedIds.length} công việc`}
      />

      <QuickCreateTaskModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />
    </div>
  );
}
