import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  hydrateTasks,
  logActivity,
  parsePositiveInt,
  type TaskRow,
} from '@/lib/db';
import { getTodayDateString } from '@/lib/constants';
import {
  createTaskSchema,
  taskPriorityEnum,
  taskStatusEnum,
} from '@/lib/validation';

export const dynamic = 'force-dynamic';

const SORT_EXPRESSION_MAP: Record<string, string> = {
  created_at: 't.created_at',
  updated_at: 't.updated_at',
  title: 'LOWER(t.title)',
  priority:
    "CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END",
  status:
    "CASE t.status WHEN 'todo' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'in_review' THEN 3 WHEN 'done' THEN 4 ELSE 5 END",
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') ?? '').trim();
    const statusParam = (searchParams.get('status') ?? '').trim();
    const priorityParam = (searchParams.get('priority') ?? '').trim();
    const projectIdParam = (searchParams.get('projectId') ?? '').trim();
    const assigneeIdParam = (searchParams.get('assigneeId') ?? '').trim();
    const tagIdParam = (searchParams.get('tagId') ?? '').trim();
    const overdueParam = (searchParams.get('overdue') ?? '').trim();
    const sortParam = (searchParams.get('sort') ?? 'created_at').trim();
    const orderParam = (searchParams.get('order') ?? 'desc')
      .trim()
      .toLowerCase();

    const page = Math.max(
      1,
      parsePositiveInt(searchParams.get('page') ?? '1') ?? 1
    );
    const rawLimit = parsePositiveInt(searchParams.get('limit') ?? '8') ?? 8;
    const limit = Math.min(50, Math.max(1, rawLimit));

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (q) {
      const like = `%${q}%`;
      conditions.push('(t.title LIKE ? OR t.description LIKE ?)');
      params.push(like, like);
    }

    if (statusParam) {
      const parsed = taskStatusEnum.safeParse(statusParam);
      if (parsed.success) {
        conditions.push('t.status = ?');
        params.push(parsed.data);
      }
    }

    if (priorityParam) {
      const parsed = taskPriorityEnum.safeParse(priorityParam);
      if (parsed.success) {
        conditions.push('t.priority = ?');
        params.push(parsed.data);
      }
    }

    if (projectIdParam) {
      const projectId = parsePositiveInt(projectIdParam);
      if (projectId) {
        conditions.push('t.project_id = ?');
        params.push(projectId);
      }
    }

    if (assigneeIdParam === 'unassigned') {
      conditions.push('t.assignee_id IS NULL');
    } else if (assigneeIdParam) {
      const assigneeId = parsePositiveInt(assigneeIdParam);
      if (assigneeId) {
        conditions.push('t.assignee_id = ?');
        params.push(assigneeId);
      }
    }

    if (tagIdParam) {
      const tagId = parsePositiveInt(tagIdParam);
      if (tagId) {
        conditions.push(
          'EXISTS (SELECT 1 FROM task_tags tt WHERE tt.task_id = t.id AND tt.tag_id = ?)'
        );
        params.push(tagId);
      }
    }

    // Only overdue=1 activates the filter (K7); any other value is ignored.
    // Boundaries mirror isOverdue() and the dashboard count: due today is
    // not overdue, done tasks and tasks without a due date never match (K1/K6).
    if (overdueParam === '1') {
      conditions.push(
        't.due_date IS NOT NULL AND t.due_date < ? AND t.status != ?'
      );
      params.push(getTodayDateString(), 'done');
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderDir = orderParam === 'asc' ? 'ASC' : 'DESC';

    let orderByClause = `t.created_at ${orderDir}, t.id DESC`;
    if (sortParam === 'due_date') {
      orderByClause = `CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END ASC, t.due_date ${orderDir}, t.id DESC`;
    } else if (SORT_EXPRESSION_MAP[sortParam]) {
      orderByClause = `${SORT_EXPRESSION_MAP[sortParam]} ${orderDir}, t.id DESC`;
    }

    const db = getDb();
    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM tasks t ${whereClause}`)
      .get(...params) as { total: number };
    const total = Number(countRow.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    const rows = db
      .prepare(
        `SELECT t.* FROM tasks t
         ${whereClause}
         ORDER BY ${orderByClause}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as TaskRow[];

    return NextResponse.json({
      data: hydrateTasks(db, rows),
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = createTaskSchema.parse(body);

    const db = getDb();

    const project = db
      .prepare('SELECT id, code, name FROM projects WHERE id = ?')
      .get(input.projectId) as
      | { id: number; code: string; name: string }
      | undefined;

    if (!project) {
      return jsonError(404, 'Dự án được chọn không tồn tại', {
        projectId: 'Dự án không tồn tại',
      });
    }

    const assigneeId = input.assigneeId ?? null;
    if (assigneeId !== null) {
      const member = db
        .prepare('SELECT id FROM members WHERE id = ?')
        .get(assigneeId) as { id: number } | undefined;
      if (!member) {
        return jsonError(404, 'Thành viên được chọn không tồn tại', {
          assigneeId: 'Thành viên không tồn tại',
        });
      }
    }

    const createdId = db.transaction(() => {
      const maxPosRow = db
        .prepare(
          'SELECT COALESCE(MAX(position), -1) AS max_pos FROM tasks WHERE project_id = ? AND status = ?'
        )
        .get(input.projectId, input.status) as { max_pos: number };
      const nextPosition = input.position ?? Number(maxPosRow.max_pos) + 1;

      const info = db
        .prepare(
          `INSERT INTO tasks (
             project_id,
             assignee_id,
             title,
             description,
             status,
             priority,
             position,
             due_date
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.projectId,
          assigneeId,
          input.title,
          input.description,
          input.status,
          input.priority,
          nextPosition,
          input.dueDate ?? null
        );

      const taskId = Number(info.lastInsertRowid);

      if (input.tagIds.length > 0) {
        const uniqueTagIds = Array.from(new Set(input.tagIds));
        const insertTaskTag = db.prepare(
          'INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)'
        );
        const tagCheck = db.prepare('SELECT id FROM tags WHERE id = ?');
        for (const tagId of uniqueTagIds) {
          if (tagCheck.get(tagId)) {
            insertTaskTag.run(taskId, tagId);
          }
        }
      }

      logActivity(db, {
        entityType: 'task',
        entityId: taskId,
        action: 'created',
        summary: `Tạo task "${input.title}" trong dự án ${project.code}`,
      });

      return taskId;
    })();

    const createdRow = db
      .prepare('SELECT * FROM tasks WHERE id = ?')
      .get(createdId) as TaskRow;

    return NextResponse.json(hydrateTasks(db, [createdRow])[0], {
      status: 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
