import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api-helpers';
import { getDb, logActivity } from '@/lib/db';
import { createTagSchema } from '@/lib/validation';
import type { TagWithStats } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT tg.id, tg.name, tg.color, COUNT(tt.task_id) AS task_count
         FROM tags tg
         LEFT JOIN task_tags tt ON tt.tag_id = tg.id
         GROUP BY tg.id
         ORDER BY tg.name ASC`
      )
      .all() as Array<{
      id: number;
      name: string;
      color: string;
      task_count: number;
    }>;

    const tags: TagWithStats[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      taskCount: Number(r.task_count ?? 0),
    }));

    return NextResponse.json(tags);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = createTagSchema.parse(body);

    const db = getDb();
    const createdId = db.transaction(() => {
      const info = db
        .prepare('INSERT INTO tags (name, color) VALUES (?, ?)')
        .run(input.name, input.color);
      const id = Number(info.lastInsertRowid);
      logActivity(db, {
        entityType: 'tag',
        entityId: id,
        action: 'created',
        summary: `Tạo nhãn mới "${input.name}"`,
      });
      return id;
    })();

    return NextResponse.json(
      {
        id: createdId,
        name: input.name,
        color: input.color,
        taskCount: 0,
      } satisfies TagWithStats,
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'Tên nhãn này đã tồn tại', 'name');
  }
}
