import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import { TASK_STATUS_META } from '@/lib/constants';
import { getDb, logActivity } from '@/lib/db';
import {
  bulkDeleteTasksSchema,
  bulkUpdateTasksSchema,
} from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = bulkUpdateTasksSchema.parse(body);

    const db = getDb();
    const uniqueIds = Array.from(new Set(input.ids));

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

    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(input.status);
    }
    if (input.priority !== undefined) {
      updates.push('priority = ?');
      values.push(input.priority);
    }
    if (input.assigneeId !== undefined) {
      updates.push('assignee_id = ?');
      values.push(input.assigneeId);
    }

    updates.push("updated_at = datetime('now')");
    const placeholders = uniqueIds.map(() => '?').join(', ');

    const updatedCount = db.transaction(() => {
      const info = db
        .prepare(
          `UPDATE tasks SET ${updates.join(', ')} WHERE id IN (${placeholders})`
        )
        .run(...values, ...uniqueIds);

      if (info.changes > 0) {
        const statusDesc = input.status
          ? ` sang "${TASK_STATUS_META[input.status].label}"`
          : '';
        logActivity(db, {
          entityType: 'task',
          entityId: uniqueIds[0],
          action: 'bulk_updated',
          summary: `Cập nhật hàng loạt ${info.changes} công việc${statusDesc}`,
        });
      }

      return uniqueIds.length;
    })();

    return NextResponse.json({ updatedCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = bulkDeleteTasksSchema.parse(body);

    const db = getDb();
    const uniqueIds = Array.from(new Set(input.ids));
    const placeholders = uniqueIds.map(() => '?').join(', ');

    const deletedCount = db.transaction(() => {
      const info = db
        .prepare(`DELETE FROM tasks WHERE id IN (${placeholders})`)
        .run(...uniqueIds);

      if (info.changes > 0) {
        logActivity(db, {
          entityType: 'task',
          entityId: uniqueIds[0],
          action: 'bulk_deleted',
          summary: `Xóa hàng loạt ${info.changes} công việc`,
        });
      }

      return info.changes;
    })();

    return NextResponse.json({ deletedCount });
  } catch (error) {
    return handleApiError(error);
  }
}
