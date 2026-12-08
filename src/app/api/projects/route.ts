import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  logActivity,
  mapProjectWithStatsRow,
  type ProjectStatsRow,
} from '@/lib/db';
import { createProjectSchema, projectStatusEnum } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') ?? '').trim();
    const statusParam = (searchParams.get('status') ?? '').trim();
    const archivedParam = (searchParams.get('archived') ?? '').trim();

    const conditions: string[] = [];
    const params: Array<string> = [];

    if (archivedParam === '1' || archivedParam === 'true') {
      conditions.push('p.archived_at IS NOT NULL');
    } else if (archivedParam !== 'all') {
      conditions.push('p.archived_at IS NULL');
    }

    if (q) {
      const like = `%${q}%`;
      conditions.push('(p.name LIKE ? OR p.code LIKE ? OR p.description LIKE ?)');
      params.push(like, like, like);
    }

    if (statusParam) {
      const parsedStatus = projectStatusEnum.safeParse(statusParam);
      if (parsedStatus.success) {
        conditions.push('p.status = ?');
        params.push(parsedStatus.data);
      }
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const db = getDb();
    const rows = db
      .prepare(
        `SELECT p.*,
                COUNT(t.id) AS total_tasks,
                SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_tasks,
                SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tasks
         FROM projects p
         LEFT JOIN tasks t ON t.project_id = p.id
         ${whereClause}
         GROUP BY p.id
         ORDER BY p.created_at DESC, p.id DESC`
      )
      .all(...params) as ProjectStatsRow[];

    return NextResponse.json(rows.map(mapProjectWithStatsRow));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = createProjectSchema.parse(body);

    const db = getDb();
    const createdId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO projects (code, name, description, color, status)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          input.code,
          input.name,
          input.description,
          input.color,
          input.status
        );
      const id = Number(info.lastInsertRowid);
      logActivity(db, {
        entityType: 'project',
        entityId: id,
        action: 'created',
        summary: `Tạo dự án mới "${input.name}" (${input.code})`,
      });
      return id;
    })();

    const row = db
      .prepare(
        `SELECT p.*,
                COUNT(t.id) AS total_tasks,
                SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_tasks,
                SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tasks
         FROM projects p
         LEFT JOIN tasks t ON t.project_id = p.id
         WHERE p.id = ?
         GROUP BY p.id`
      )
      .get(createdId) as ProjectStatsRow;

    return NextResponse.json(mapProjectWithStatsRow(row), { status: 201 });
  } catch (error) {
    return handleApiError(error, 'Mã dự án này đã tồn tại', 'code');
  }
}
