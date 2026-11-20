import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  mapSubtaskRow,
  parsePositiveInt,
  type SubtaskRow,
} from '@/lib/db';
import { updateSubtaskSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const subtaskId = parsePositiveInt(id);
    if (!subtaskId) {
      return jsonError(400, 'ID subtask không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM subtasks WHERE id = ?')
      .get(subtaskId) as SubtaskRow | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy subtask');
    }

    const body = await parseJsonBody(request);
    const input = updateSubtaskSchema.parse(body);

    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (input.title !== undefined) {
      updates.push('title = ?');
      values.push(input.title);
    }
    if (input.completed !== undefined) {
      updates.push('completed = ?');
      values.push(input.completed ? 1 : 0);
    }

    db.transaction(() => {
      db.prepare(`UPDATE subtasks SET ${updates.join(', ')} WHERE id = ?`).run(
        ...values,
        subtaskId
      );
      db.prepare("UPDATE tasks SET updated_at = datetime('now') WHERE id = ?").run(
        existing.task_id
      );
    })();

    const updated = db
      .prepare('SELECT * FROM subtasks WHERE id = ?')
      .get(subtaskId) as SubtaskRow;

    return NextResponse.json(mapSubtaskRow(updated));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const subtaskId = parsePositiveInt(id);
    if (!subtaskId) {
      return jsonError(400, 'ID subtask không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, task_id FROM subtasks WHERE id = ?')
      .get(subtaskId) as { id: number; task_id: number } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy subtask');
    }

    db.transaction(() => {
      db.prepare('DELETE FROM subtasks WHERE id = ?').run(subtaskId);
      db.prepare("UPDATE tasks SET updated_at = datetime('now') WHERE id = ?").run(
        existing.task_id
      );
    })();

    return NextResponse.json({ deleted: true, id: subtaskId });
  } catch (error) {
    return handleApiError(error);
  }
}
