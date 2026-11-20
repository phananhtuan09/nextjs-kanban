'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  FolderKanban,
  ListTodo,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { TaskStatusBadge } from '@/components/ui/Badge';
import { useDebounce } from '@/hooks/useDebounce';
import { apiFetch } from '@/lib/api-client';
import type { Project, SearchResults, TaskWithRelations } from '@/types';

type PaletteItem =
  | { kind: 'project'; data: Project; href: string }
  | { kind: 'task'; data: TaskWithRelations; href: string };

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  if (!open) return null;
  return <CommandPaletteDialog onClose={onClose} />;
}

function CommandPaletteDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [results, setResults] = useState<SearchResults>({
    projects: [],
    tasks: [],
  });
  const [fetching, setFetching] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    inputRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedQuery.trim()) {
      params.set('q', debouncedQuery.trim());
    }

    apiFetch<SearchResults>(`/api/search?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setResults(data);
        setActiveIndex(0);
        setFetching(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setFetching(false);
      });

    return () => controller.abort();
  }, [debouncedQuery]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    for (const project of results.projects) {
      list.push({
        kind: 'project',
        data: project,
        href: `/projects/${project.id}`,
      });
    }
    for (const task of results.tasks) {
      list.push({
        kind: 'task',
        data: task,
        href: `/tasks/${task.id}`,
      });
    }
    return list;
  }, [results]);

  const navigateTo = (href: string) => {
    onClose();
    router.push(href);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (items.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = items[activeIndex];
      if (chosen) {
        navigateTo(chosen.href);
      }
    }
  };

  const isTyping = query !== debouncedQuery || fetching;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh"
      onKeyDown={handleKeyDown}
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          {isTyping ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-500" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setFetching(true);
            }}
            placeholder="Tìm dự án, mã dự án hoặc tiêu đề công việc..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFetching(true);
              }}
              aria-label="Xóa từ khóa"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 && !isTyping ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Không tìm thấy dự án hoặc công việc khớp với &ldquo;{query}&rdquo;
            </div>
          ) : (
            <div className="space-y-3">
              {results.projects.length > 0 && (
                <div>
                  <p className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    {debouncedQuery.trim() ? 'Dự án' : 'Dự án gần đây'}
                  </p>
                  <div className="space-y-0.5">
                    {results.projects.map((project, idx) => {
                      const itemIndex = idx;
                      const isActive = itemIndex === activeIndex;
                      return (
                        <button
                          key={`project-${project.id}`}
                          type="button"
                          onMouseEnter={() => setActiveIndex(itemIndex)}
                          onClick={() => navigateTo(`/projects/${project.id}`)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                            isActive
                              ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white"
                              style={{ backgroundColor: project.color }}
                            >
                              <FolderKanban className="h-3.5 w-3.5" />
                            </span>
                            <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {project.code}
                            </span>
                            <span className="truncate font-medium">
                              {project.name}
                            </span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.tasks.length > 0 && (
                <div>
                  <p className="px-2.5 py-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    {debouncedQuery.trim() ? 'Công việc' : 'Công việc gần đây'}
                  </p>
                  <div className="space-y-0.5">
                    {results.tasks.map((task, idx) => {
                      const itemIndex = results.projects.length + idx;
                      const isActive = itemIndex === activeIndex;
                      return (
                        <button
                          key={`task-${task.id}`}
                          type="button"
                          onMouseEnter={() => setActiveIndex(itemIndex)}
                          onClick={() => navigateTo(`/tasks/${task.id}`)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                            isActive
                              ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <ListTodo className="h-4 w-4 shrink-0 text-slate-400" />
                            <span
                              className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white"
                              style={{ backgroundColor: task.project.color }}
                            >
                              {task.project.code}
                            </span>
                            <span className="truncate font-medium">
                              {task.title}
                            </span>
                          </span>
                          <TaskStatusBadge status={task.status} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
          <span>↑↓ Di chuyển • Enter Mở trang • Esc Đóng</span>
          <span>API: /api/search</span>
        </div>
      </div>
    </div>
  );
}
