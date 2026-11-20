import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  logActivity,
  mapSubtaskRow,
  parsePositiveInt,
  type SubtaskRow,
} from '@/lib/db';
import { createSubtaskSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const db = getDb();
    const task = db
      .prepare('SELECT id, title FROM tasks WHERE id = ?')
      .get(taskId) as { id: number; title: string } | undefined;
    if (!task) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    const body = await parseJsonBody(request);
    const input = createSubtaskSchema.parse(body);

    const createdId = db.transaction(() => {
      const info = db
        .prepare('INSERT INTO subtasks (task_id, title) VALUES (?, ?)')
        .run(taskId, input.title);
      db.prepare("UPDATE tasks SET updated_at = datetime('now') WHERE id = ?").run(
        taskId
      );
      logActivity(db, {
        entityType: 'task',
        entityId: taskId,
        action: 'subtask_added',
        summary: `Thêm subtask "${input.title}" vào "${task.title}"`,
      });
      return Number(info.lastInsertRowid);
    })();

    const row = db
      .prepare('SELECT * FROM subtasks WHERE id = ?')
      .get(createdId) as SubtaskRow;

    return NextResponse.json(mapSubtaskRow(row), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
