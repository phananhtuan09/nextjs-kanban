'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Database,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Tag as TagIcon,
  Trash2,
  Users,
} from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { useToast } from '@/components/providers/ToastProvider';
import { TagPill } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch, notifyDataChanged } from '@/lib/api-client';
import { COLOR_SWATCHES, getInitials } from '@/lib/constants';
import {
  createMemberSchema,
  createTagSchema,
  formatZodErrors,
} from '@/lib/validation';
import type { MemberWithStats, TagWithStats } from '@/types';

type SettingsTab = 'members' | 'tags' | 'system';

const FE_REVIEW_MAP = [
  {
    concept: 'App Router, Server/Client Split & Dynamic Routes',
    location: 'src/app/layout.tsx, src/app/projects/[id]/page.tsx, src/app/tasks/[id]/page.tsx',
    detail:
      'Tách Server Component nhận async params (Next.js 16) với Client Islands tương tác, kèm loading.tsx, error.tsx, not-found.tsx.',
  },
  {
    concept: 'Next.js Route Handlers + SQLite CRUD',
    location: 'src/lib/db.ts, src/app/api/**/route.ts',
    detail:
      'Kết nối SQLite trực tiếp bằng better-sqlite3, transaction khi tạo/xóa, batch hydrate tránh N+1, trả HTTP 400/404/409/500 chuẩn REST.',
  },
  {
    concept: 'Optimistic UI & Rollback',
    location: 'src/components/kanban/KanbanBoardClient.tsx, src/components/tasks/TasksClient.tsx',
    detail:
      'Cập nhật UI ngay lập tức khi kéo thả card Kanban hoặc sửa inline trong bảng, tự động khôi phục snapshot nếu API thất bại.',
  },
  {
    concept: 'Debounce + AbortController (Chống Race Condition)',
    location: 'src/hooks/useDebounce.ts, src/components/layout/CommandPalette.tsx, src/components/projects/ProjectsClient.tsx',
    detail:
      'Trì hoãn gọi API khi người dùng đang gõ và hủy request cũ bằng AbortController để response cũ không ghi đè dữ liệu mới.',
  },
  {
    concept: 'URL SearchParams Sync + Suspense Boundary',
    location: 'src/app/tasks/page.tsx, src/components/tasks/TasksClient.tsx',
    detail:
      'Lưu toàn bộ filter, sort, pagination lên URL (?status=...&sort=...&page=...) giúp share link và bấm Back/Reload không mất bộ lọc.',
  },
  {
    concept: 'HTML5 Drag & Drop + Accessible Fallback',
    location: 'src/components/kanban/KanbanBoardClient.tsx',
    detail:
      'Kéo thả thẻ giữa 4 cột Kanban kết hợp select chuyển cột bằng bàn phím cho thiết bị di động và accessibility.',
  },
  {
    concept: 'Zod Schema Validation (Client + Server)',
    location: 'src/lib/validation.ts, src/components/projects/ProjectFormModal.tsx',
    detail:
      'Dùng chung schema Zod để validate ngay ở form lẫn API Route Handler, map lỗi từng field (kể cả lỗi 409 trùng dữ liệu).',
  },
  {
    concept: 'Context API, Custom Hooks & Global Event Sync',
    location: 'src/components/providers/ToastProvider.tsx, src/hooks/useKeyboardShortcut.ts',
    detail:
      'Quản lý hệ thống Toast thông báo, phím tắt Ctrl+K mở Command Palette, và đồng bộ dữ liệu khi tạo nhanh task từ header.',
  },
  {
    concept: 'Dark Mode không FOUC (No Flash) + useSyncExternalStore',
    location: 'src/app/layout.tsx, src/components/providers/ThemeProvider.tsx, src/app/globals.css',
    detail:
      'Script inline áp dụng class .dark trước khi paint kết hợp useSyncExternalStore đọc trạng thái theme đồng bộ với localStorage.',
  },
];

export function SettingsClient() {
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>('members');
  const [members, setMembers] = useState<MemberWithStats[]>([]);
  const [tags, setTags] = useState<TagWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  // Create member form
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState('');
  const [memberColor, setMemberColor] = useState<string>(COLOR_SWATCHES[0]);
  const [memberErrors, setMemberErrors] = useState<Record<string, string>>({});
  const [creatingMember, setCreatingMember] = useState(false);

  // Create tag form
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState<string>(COLOR_SWATCHES[1]);
  const [tagErrors, setTagErrors] = useState<Record<string, string>>({});
  const [creatingTag, setCreatingTag] = useState(false);

  // Confirmations
  const [deletingMember, setDeletingMember] = useState<MemberWithStats | null>(
    null
  );
  const [deletingTag, setDeletingTag] = useState<TagWithStats | null>(null);
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [memData, tagData] = await Promise.all([
          apiFetch<MemberWithStats[]>('/api/members', { signal }),
          apiFetch<TagWithStats[]>('/api/tags', { signal }),
        ]);
        setMembers(memData);
        setTags(tagData);
        setLoading(false);
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải dữ liệu cài đặt'
        );
        setLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiFetch<MemberWithStats[]>('/api/members', {
        signal: controller.signal,
      }),
      apiFetch<TagWithStats[]>('/api/tags', { signal: controller.signal }),
    ])
      .then(([memData, tagData]) => {
        setMembers(memData);
        setTags(tagData);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        toast.error(
          error instanceof ApiError
            ? error.message
            : 'Không thể tải dữ liệu cài đặt'
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [toast]);

  const handleCreateMember = async (event: React.FormEvent) => {
    event.preventDefault();
    setMemberErrors({});

    const parsed = createMemberSchema.safeParse({
      name: memberName,
      email: memberEmail,
      role: memberRole,
      avatarColor: memberColor,
    });

    if (!parsed.success) {
      setMemberErrors(formatZodErrors(parsed.error));
      return;
    }

    setCreatingMember(true);
    try {
      await apiFetch<MemberWithStats>('/api/members', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setMemberName('');
      setMemberEmail('');
      setMemberRole('');
      toast.success(`Đã thêm thành viên "${parsed.data.name}"`);
      await loadData();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) setMemberErrors(error.fieldErrors);
        toast.error(error.message);
      } else {
        toast.error('Không thể thêm thành viên');
      }
    } finally {
      setCreatingMember(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!deletingMember) return;
    setBusyAction(true);
    try {
      await apiFetch(`/api/members/${deletingMember.id}`, {
        method: 'DELETE',
      });
      toast.success(`Đã xóa thành viên "${deletingMember.name}"`);
      setDeletingMember(null);
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa thành viên'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateTag = async (event: React.FormEvent) => {
    event.preventDefault();
    setTagErrors({});

    const parsed = createTagSchema.safeParse({
      name: tagName,
      color: tagColor,
    });

    if (!parsed.success) {
      setTagErrors(formatZodErrors(parsed.error));
      return;
    }

    setCreatingTag(true);
    try {
      await apiFetch<TagWithStats>('/api/tags', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setTagName('');
      toast.success(`Đã tạo nhãn "${parsed.data.name}"`);
      await loadData();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors) setTagErrors(error.fieldErrors);
        toast.error(error.message);
      } else {
        toast.error('Không thể tạo nhãn');
      }
    } finally {
      setCreatingTag(false);
    }
  };

  const handleDeleteTag = async () => {
    if (!deletingTag) return;
    setBusyAction(true);
    try {
      await apiFetch(`/api/tags/${deletingTag.id}`, {
        method: 'DELETE',
      });
      toast.success(`Đã xóa nhãn "${deletingTag.name}"`);
      setDeletingTag(null);
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể xóa nhãn'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetSeed = async () => {
    setBusyAction(true);
    try {
      await apiFetch('/api/seed', { method: 'POST' });
      toast.success('Đã khôi phục dữ liệu mẫu SQLite về trạng thái ban đầu');
      setConfirmSeedOpen(false);
      notifyDataChanged();
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Không thể reset database'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Users }> = [
    { id: 'members', label: 'Thành viên', icon: Users },
    { id: 'tags', label: 'Nhãn (Tags)', icon: TagIcon },
    { id: 'system', label: 'Hệ thống & Ôn tập FE', icon: BookOpen },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Cài đặt Workspace &amp; Bản đồ ôn tập FE
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Quản lý thành viên, nhãn công việc, giao diện và reset dữ liệu SQLite.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Members */}
      {activeTab === 'members' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
              Thành viên nhóm ({members.length})
            </h2>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-14 rounded-xl" />
                <Skeleton className="h-14 rounded-xl" />
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: member.avatarColor }}
                      >
                        {getInitials(member.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {member.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {member.role} • {member.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {member.taskCount} task
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeletingMember(member)}
                        aria-label={`Xóa ${member.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleCreateMember}
            className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Thêm thành viên
            </h2>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Họ và tên *
              </label>
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="VD: Hoàng Nam"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {memberErrors.name && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {memberErrors.name}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Email *
              </label>
              <input
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="nam@pulseboard.dev"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {memberErrors.email && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {memberErrors.email}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Vai trò *
              </label>
              <input
                type="text"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                placeholder="VD: Frontend Engineer"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {memberErrors.role && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {memberErrors.role}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Màu Avatar
              </label>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setMemberColor(swatch)}
                    aria-label={`Chọn màu avatar ${swatch}`}
                    className={`h-6 w-6 rounded-full transition-transform ${
                      memberColor === swatch
                        ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                        : ''
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              loading={creatingMember}
              icon={<Plus className="h-4 w-4" />}
            >
              Thêm thành viên
            </Button>
          </form>
        </div>
      )}

      {/* Tab 2: Tags */}
      {activeTab === 'tags' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
              Danh sách Nhãn ({tags.length})
            </h2>

            {loading ? (
              <Skeleton className="h-28 rounded-xl" />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2.5">
                      <TagPill name={tag.name} color={tag.color} />
                      <span className="text-xs text-slate-400">
                        {tag.taskCount} task
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeletingTag(tag)}
                      aria-label={`Xóa nhãn ${tag.name}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleCreateTag}
            className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Tạo nhãn mới
            </h2>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tên nhãn *
              </label>
              <input
                type="text"
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="VD: Refactor"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {tagErrors.name && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {tagErrors.name}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Màu nhãn
              </label>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setTagColor(swatch)}
                    aria-label={`Chọn màu nhãn ${swatch}`}
                    className={`h-6 w-6 rounded-full transition-transform ${
                      tagColor === swatch
                        ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                        : ''
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              loading={creatingTag}
              icon={<Plus className="h-4 w-4" />}
            >
              Tạo nhãn
            </Button>
          </form>
        </div>
      )}

      {/* Tab 3: System & FE Review Map */}
      {activeTab === 'system' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Theme Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Giao diện (Theme)
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Lưu trong <code>localStorage</code> và áp dụng trước khi paint
                để tránh FOUC.
              </p>

              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                    theme === 'light'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Sun className="h-4 w-4" />
                  Sáng (Light)
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                    theme === 'dark'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  Tối (Dark)
                </button>
              </div>
            </section>

            {/* SQLite Reset Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-emerald-500" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Dữ liệu SQLite cục bộ
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                File cơ sở dữ liệu nằm tại <code>data/pulseboard.db</code>. Bạn
                có thể reset và seed lại toàn bộ dữ liệu mẫu bất cứ lúc nào qua{' '}
                <code>POST /api/seed</code>.
              </p>

              <div className="mt-4">
                <Button
                  variant="secondary"
                  icon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => setConfirmSeedOpen(true)}
                >
                  Reset &amp; Seed lại dữ liệu mẫu
                </Button>
              </div>
            </section>
          </div>

          {/* FE Review Map */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 p-5 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Bản đồ kiến thức Frontend trong dự án
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Mỗi kỹ thuật FE trọng tâm được gắn trực tiếp với các file code
                thực tế để bạn dễ đọc và ôn tập.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Khái niệm FE</th>
                    <th className="px-5 py-3 font-medium">File tiêu biểu</th>
                    <th className="px-5 py-3 font-medium">Cách áp dụng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {FE_REVIEW_MAP.map((row) => (
                    <tr
                      key={row.concept}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {row.concept}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-indigo-600 dark:text-indigo-400">
                        {row.location}
                      </td>
                      <td className="px-5 py-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {row.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingMember)}
        onClose={() => setDeletingMember(null)}
        onConfirm={handleDeleteMember}
        loading={busyAction}
        title="Xóa thành viên?"
        description={`Xóa "${deletingMember?.name}" khỏi danh sách? Các công việc đang giao cho thành viên này sẽ chuyển về trạng thái "Chưa giao".`}
        confirmLabel="Xóa thành viên"
      />

      <ConfirmDialog
        open={Boolean(deletingTag)}
        onClose={() => setDeletingTag(null)}
        onConfirm={handleDeleteTag}
        loading={busyAction}
        title="Xóa nhãn?"
        description={`Bạn có chắc muốn xóa nhãn "${deletingTag?.name}"? Nhãn này sẽ bị gỡ khỏi tất cả công việc đang gắn.`}
        confirmLabel="Xóa nhãn"
      />

      <ConfirmDialog
        open={confirmSeedOpen}
        onClose={() => setConfirmSeedOpen(false)}
        onConfirm={handleResetSeed}
        loading={busyAction}
        variant="primary"
        title="Reset & Seed lại dữ liệu mẫu?"
        description="Thao tác này sẽ xóa toàn bộ dữ liệu hiện tại trong data/pulseboard.db và tạo lại 4 dự án, 4 thành viên, 6 nhãn và 14 công việc mẫu."
        confirmLabel="Reset Database"
      />
    </div>
  );
}
