import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import { TASK_STATUS_META } from '@/lib/constants';
import {
  type ActivityRow,
  type CommentRow,
  getDb,
  hydrateTasks,
  logActivity,
  mapActivityRow,
  mapCommentRow,
  mapSubtaskRow,
  parsePositiveInt,
  type SubtaskRow,
  type TaskRow,
} from '@/lib/db';
import { updateTaskSchema } from '@/lib/validation';
import type { TaskDetail, TaskStatus } from '@/types';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

function buildTaskDetail(taskId: number): TaskDetail | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM tasks WHERE id = ?')
    .get(taskId) as TaskRow | undefined;
  if (!row) return null;

  const hydrated = hydrateTasks(db, [row])[0];
  const subtaskRows = db
    .prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY id ASC')
    .all(taskId) as SubtaskRow[];
  const commentRows = db
    .prepare('SELECT * FROM comments WHERE task_id = ? ORDER BY id DESC')
    .all(taskId) as CommentRow[];
  const activityRows = db
    .prepare(
      `SELECT * FROM activities
       WHERE entity_type = 'task' AND entity_id = ?
       ORDER BY id DESC
       LIMIT 20`
    )
    .all(taskId) as ActivityRow[];

  const blockRows = db
    .prepare(
      `SELECT t.id, t.title, t.status, p.code AS project_code
       FROM task_dependencies td
       INNER JOIN tasks t ON t.id = td.task_id
       INNER JOIN projects p ON p.id = t.project_id
       WHERE td.depends_on_id = ?
       ORDER BY t.id ASC`
    )
    .all(taskId) as Array<{
    id: number;
    title: string;
    status: TaskStatus;
    project_code: string;
  }>;

  return {
    ...hydrated,
    subtasks: subtaskRows.map(mapSubtaskRow),
    comments: commentRows.map(mapCommentRow),
    activities: activityRows.map(mapActivityRow),
    blocks: blockRows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      projectCode: row.project_code,
    })),
  };
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const detail = buildTaskDetail(taskId);
    if (!detail) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    return NextResponse.json(detail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ?')
      .get(taskId) as TaskRow | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    const body = await parseJsonBody(request);
    const input = updateTaskSchema.parse(body);

    if (input.projectId !== undefined) {
      const project = db
        .prepare('SELECT id FROM projects WHERE id = ?')
        .get(input.projectId) as { id: number } | undefined;
      if (!project) {
        return jsonError(404, 'Dự án được chọn không tồn tại');
      }
    }

    if (input.assigneeId !== undefined && input.assigneeId !== null) {
      const member = db
        .prepare('SELECT id FROM members WHERE id = ?')
        .get(input.assigneeId) as { id: number } | undefined;
      if (!member) {
        return jsonError(404, 'Thành viên được chọn không tồn tại');
      }
    }

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    if (input.projectId !== undefined) {
      updates.push('project_id = ?');
      values.push(input.projectId);
    }
    if (input.assigneeId !== undefined) {
      updates.push('assignee_id = ?');
      values.push(input.assigneeId);
    }
    if (input.title !== undefined) {
      updates.push('title = ?');
      values.push(input.title);
    }
    if (input.description !== undefined) {
      updates.push('description = ?');
      values.push(input.description);
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(input.status);
    }
    if (input.priority !== undefined) {
      updates.push('priority = ?');
      values.push(input.priority);
    }
    if (input.position !== undefined) {
      updates.push('position = ?');
      values.push(input.position);
    }
    if (input.dueDate !== undefined) {
      updates.push('due_date = ?');
      values.push(input.dueDate);
    }

    db.transaction(() => {
      if (updates.length > 0 || input.tagIds !== undefined) {
        updates.push("updated_at = datetime('now')");
        db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).run(
          ...values,
          taskId
        );
      }

      if (input.tagIds !== undefined) {
        db.prepare('DELETE FROM task_tags WHERE task_id = ?').run(taskId);
        const uniqueTagIds = Array.from(new Set(input.tagIds));
        const insertTag = db.prepare(
          'INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)'
        );
        const checkTag = db.prepare('SELECT id FROM tags WHERE id = ?');
        for (const tagId of uniqueTagIds) {
          if (checkTag.get(tagId)) {
            insertTag.run(taskId, tagId);
          }
        }
      }

      const taskTitle = input.title ?? existing.title;
      if (input.status !== undefined && input.status !== existing.status) {
        logActivity(db, {
          entityType: 'task',
          entityId: taskId,
          action: 'status_changed',
          summary: `Chuyển "${taskTitle}" sang ${TASK_STATUS_META[input.status].label}`,
        });
      } else {
        logActivity(db, {
          entityType: 'task',
          entityId: taskId,
          action: 'updated',
          summary: `Cập nhật thông tin task "${taskTitle}"`,
        });
      }
    })();

    const updatedDetail = buildTaskDetail(taskId)!;
    return NextResponse.json(updatedDetail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, title FROM tasks WHERE id = ?')
      .get(taskId) as { id: number; title: string } | undefined;

    if (!existing) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    db.transaction(() => {
      db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
      logActivity(db, {
        entityType: 'task',
        entityId: taskId,
        action: 'deleted',
        summary: `Xóa task "${existing.title}"`,
      });
    })();

    return NextResponse.json({ deleted: true, id: taskId });
  } catch (error) {
    return handleApiError(error);
  }
}
