import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { seedDatabase } from '@/lib/seed';
import type {
  Activity,
  ActivityEntityType,
  Comment,
  Member,
  Project,
  ProjectStatus,
  ProjectWithStats,
  Subtask,
  Tag,
  TaskLink,
  TaskPriority,
  TaskStatus,
  TaskWithRelations,
} from '@/types';

declare global {
  var __pulseboardDb: Database.Database | undefined;
}

export interface ProjectRow {
  id: number;
  code: string;
  name: string;
  description: string;
  color: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

export interface ProjectStatsRow extends ProjectRow {
  total_tasks: number;
  done_tasks: number;
  in_progress_tasks: number;
}

export interface MemberRow {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar_color: string;
  created_at: string;
}

export interface TaskRow {
  id: number;
  project_id: number;
  assignee_id: number | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubtaskRow {
  id: number;
  task_id: number;
  title: string;
  completed: number;
  created_at: string;
}

export interface CommentRow {
  id: number;
  task_id: number;
  author_name: string;
  content: string;
  created_at: string;
}

export interface TagRow {
  id: number;
  name: string;
  color: string;
}

export interface ActivityRow {
  id: number;
  entity_type: ActivityEntityType;
  entity_id: number;
  action: string;
  summary: string;
  created_at: string;
}

function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#6366f1',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#6366f1',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      assignee_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'in_review', 'done')),
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
      position INTEGER NOT NULL DEFAULT 0,
      due_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subtasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#6366f1'
    );

    CREATE TABLE IF NOT EXISTS task_tags (
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (task_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('project', 'task', 'member', 'tag')),
      entity_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_dependencies (
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      depends_on_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (task_id, depends_on_id),
      CHECK (task_id != depends_on_id)
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_assignee_id ON tasks(assignee_id);
    CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);
    CREATE INDEX IF NOT EXISTS idx_comments_task_id ON comments(task_id);
    CREATE INDEX IF NOT EXISTS idx_activities_created_at ON activities(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_task_dependencies_depends_on ON task_dependencies(depends_on_id);
  `);
}

export function getDb(): Database.Database {
  if (globalThis.__pulseboardDb) {
    return globalThis.__pulseboardDb;
  }

  const dbPath =
    process.env.DATABASE_PATH ||
    path.join(process.cwd(), 'data', 'pulseboard.db');

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initializeSchema(db);

  const countRow = db
    .prepare('SELECT COUNT(*) AS count FROM projects')
    .get() as { count: number };

  if (countRow.count === 0) {
    seedDatabase(db);
  }

  globalThis.__pulseboardDb = db;
  return db;
}

export function parsePositiveInt(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function mapProjectRow(row: ProjectRow): Project {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    color: row.color,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapProjectWithStatsRow(row: ProjectStatsRow): ProjectWithStats {
  const totalTasks = Number(row.total_tasks ?? 0);
  const doneTasks = Number(row.done_tasks ?? 0);
  const inProgressTasks = Number(row.in_progress_tasks ?? 0);
  const progress =
    totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return {
    ...mapProjectRow(row),
    totalTasks,
    doneTasks,
    inProgressTasks,
    progress,
  };
}

export function mapMemberRow(row: MemberRow): Member {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    avatarColor: row.avatar_color,
    createdAt: row.created_at,
  };
}

export function mapSubtaskRow(row: SubtaskRow): Subtask {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    completed: Boolean(row.completed),
    createdAt: row.created_at,
  };
}

export function mapCommentRow(row: CommentRow): Comment {
  return {
    id: row.id,
    taskId: row.task_id,
    authorName: row.author_name,
    content: row.content,
    createdAt: row.created_at,
  };
}

export function mapActivityRow(row: ActivityRow): Activity {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    summary: row.summary,
    createdAt: row.created_at,
  };
}

export function logActivity(
  db: Database.Database,
  entry: {
    entityType: ActivityEntityType;
    entityId: number;
    action: string;
    summary: string;
  }
): void {
  db.prepare(
    `INSERT INTO activities (entity_type, entity_id, action, summary)
     VALUES (?, ?, ?, ?)`
  ).run(entry.entityType, entry.entityId, entry.action, entry.summary);
}

/**
 * Hydrate danh sách task theo batch IN (...) để tránh N+1 queries.
 */
export function hydrateTasks(
  db: Database.Database,
  rawTasks: TaskRow[]
): TaskWithRelations[] {
  if (rawTasks.length === 0) return [];

  const taskIds = rawTasks.map((t) => t.id);
  const projectIds = Array.from(new Set(rawTasks.map((t) => t.project_id)));
  const assigneeIds = Array.from(
    new Set(
      rawTasks
        .map((t) => t.assignee_id)
        .filter((id): id is number => id !== null)
    )
  );

  const projectPlaceholders = projectIds.map(() => '?').join(', ');
  const projectRows = db
    .prepare(
      `SELECT id, code, name, color FROM projects WHERE id IN (${projectPlaceholders})`
    )
    .all(...projectIds) as Array<{
    id: number;
    code: string;
    name: string;
    color: string;
  }>;
  const projectMap = new Map(projectRows.map((p) => [p.id, p]));

  const memberMap = new Map<number, Member>();
  if (assigneeIds.length > 0) {
    const memberPlaceholders = assigneeIds.map(() => '?').join(', ');
    const memberRows = db
      .prepare(
        `SELECT * FROM members WHERE id IN (${memberPlaceholders})`
      )
      .all(...assigneeIds) as MemberRow[];
    for (const row of memberRows) {
      memberMap.set(row.id, mapMemberRow(row));
    }
  }

  const taskPlaceholders = taskIds.map(() => '?').join(', ');

  const taskTagRows = db
    .prepare(
      `SELECT tt.task_id, tg.id, tg.name, tg.color
       FROM task_tags tt
       INNER JOIN tags tg ON tg.id = tt.tag_id
       WHERE tt.task_id IN (${taskPlaceholders})
       ORDER BY tg.name ASC`
    )
    .all(...taskIds) as Array<TagRow & { task_id: number }>;

  const tagsByTask = new Map<number, Tag[]>();
  for (const row of taskTagRows) {
    const existing = tagsByTask.get(row.task_id) ?? [];
    existing.push({ id: row.id, name: row.name, color: row.color });
    tagsByTask.set(row.task_id, existing);
  }

  const subtaskCountRows = db
    .prepare(
      `SELECT task_id,
              COUNT(*) AS total,
              COALESCE(SUM(completed), 0) AS done
       FROM subtasks
       WHERE task_id IN (${taskPlaceholders})
       GROUP BY task_id`
    )
    .all(...taskIds) as Array<{ task_id: number; total: number; done: number }>;
  const subtaskMap = new Map(
    subtaskCountRows.map((r) => [
      r.task_id,
      { total: Number(r.total), done: Number(r.done) },
    ])
  );

  const commentCountRows = db
    .prepare(
      `SELECT task_id, COUNT(*) AS total
       FROM comments
       WHERE task_id IN (${taskPlaceholders})
       GROUP BY task_id`
    )
    .all(...taskIds) as Array<{ task_id: number; total: number }>;
  const commentMap = new Map(
    commentCountRows.map((r) => [r.task_id, Number(r.total)])
  );

  const dependencyRows = db
    .prepare(
      `SELECT td.task_id,
              t.id,
              t.title,
              t.status,
              p.code AS project_code
       FROM task_dependencies td
       INNER JOIN tasks t ON t.id = td.depends_on_id
       INNER JOIN projects p ON p.id = t.project_id
       WHERE td.task_id IN (${taskPlaceholders})
       ORDER BY t.id ASC`
    )
    .all(...taskIds) as Array<{
    task_id: number;
    id: number;
    title: string;
    status: TaskStatus;
    project_code: string;
  }>;

  const blockedByMap = new Map<number, TaskLink[]>();
  for (const row of dependencyRows) {
    const existing = blockedByMap.get(row.task_id) ?? [];
    existing.push({
      id: row.id,
      title: row.title,
      status: row.status,
      projectCode: row.project_code,
    });
    blockedByMap.set(row.task_id, existing);
  }

  const blockCountRows = db
    .prepare(
      `SELECT depends_on_id, COUNT(*) AS total
       FROM task_dependencies
       WHERE depends_on_id IN (${taskPlaceholders})
       GROUP BY depends_on_id`
    )
    .all(...taskIds) as Array<{ depends_on_id: number; total: number }>;
  const blocksCountMap = new Map(
    blockCountRows.map((row) => [row.depends_on_id, Number(row.total)])
  );

  return rawTasks.map((task) => {
    const project = projectMap.get(task.project_id) ?? {
      id: task.project_id,
      code: 'N/A',
      name: 'Không xác định',
      color: '#6366f1',
    };
    const subtaskStats = subtaskMap.get(task.id) ?? { total: 0, done: 0 };

    return {
      id: task.id,
      projectId: task.project_id,
      assigneeId: task.assignee_id,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      position: task.position,
      dueDate: task.due_date,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      project,
      assignee: task.assignee_id ? (memberMap.get(task.assignee_id) ?? null) : null,
      tags: tagsByTask.get(task.id) ?? [],
      subtaskTotal: subtaskStats.total,
      subtaskDone: subtaskStats.done,
      commentCount: commentMap.get(task.id) ?? 0,
      blockedBy: blockedByMap.get(task.id) ?? [],
      blocksCount: blocksCountMap.get(task.id) ?? 0,
    };
  });
}
