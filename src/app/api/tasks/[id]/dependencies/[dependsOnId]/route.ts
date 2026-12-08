import { NextResponse } from 'next/server';
import { handleApiError, jsonError } from '@/lib/api-helpers';
import { getDb, logActivity, parsePositiveInt } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string; dependsOnId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id, dependsOnId } = await context.params;
    const taskId = parsePositiveInt(id);
    const blockerId = parsePositiveInt(dependsOnId);
    if (!taskId || !blockerId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const db = getDb();
    const task = db
      .prepare('SELECT id, title FROM tasks WHERE id = ?')
      .get(taskId) as { id: number; title: string } | undefined;
    if (!task) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    const dependency = db
      .prepare(
        'SELECT 1 FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?'
      )
      .get(taskId, blockerId);
    if (!dependency) {
      return jsonError(404, 'Phụ thuộc này không tồn tại');
    }

    db.transaction(() => {
      db.prepare(
        'DELETE FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?'
      ).run(taskId, blockerId);
      logActivity(db, {
        entityType: 'task',
        entityId: taskId,
        action: 'dependency_removed',
        summary: `Gỡ phụ thuộc của task "${task.title}"`,
      });
    })();

    return NextResponse.json({ removed: true, taskId, dependsOnId: blockerId });
  } catch (error) {
    return handleApiError(error);
  }
}
