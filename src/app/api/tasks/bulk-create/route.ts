import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  hydrateTasks,
  logActivity,
  type TaskRow,
} from '@/lib/db';
import { bulkCreateTasksSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = bulkCreateTasksSchema.parse(body);

    const db = getDb();
    const createdIds = db.transaction(() => {
      const maxPosition = db.prepare(
        `SELECT COALESCE(MAX(position), -1) AS max_pos
         FROM tasks
         WHERE project_id = ? AND status = ?`
      );
      const insertTask = db.prepare(
        `INSERT INTO tasks (project_id, title, status, priority, position)
         VALUES (?, ?, ?, ?, ?)`
      );

      const ids: number[] = [];
      for (const title of input.titles) {
        const positionRow = maxPosition.get(input.projectId, input.status) as {
          max_pos: number;
        };
        const position = Number(positionRow.max_pos) + 1;
        const info = insertTask.run(
          input.projectId,
          title,
          input.status,
          input.priority,
          position
        );
        const taskId = Number(info.lastInsertRowid);
        ids.push(taskId);
        logActivity(db, {
          entityType: 'task',
          entityId: taskId,
          action: 'created',
          summary: `Tạo task "${title}" từ thêm nhanh nhiều task`,
        });
      }
      return ids;
    })();

    const placeholders = createdIds.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT * FROM tasks
         WHERE id IN (${placeholders})
         ORDER BY id ASC`
      )
      .all(...createdIds) as TaskRow[];

    return NextResponse.json(hydrateTasks(db, rows), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
