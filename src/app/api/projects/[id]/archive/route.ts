import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  logActivity,
  mapProjectWithStatsRow,
  parsePositiveInt,
  type ProjectStatsRow,
} from '@/lib/db';
import { archiveProjectSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

function fetchProjectWithStats(id: number): ProjectStatsRow | undefined {
  const db = getDb();
  return db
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
    .get(id) as ProjectStatsRow | undefined;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const projectId = parsePositiveInt(id);
    if (!projectId) {
      return jsonError(400, 'ID dự án không hợp lệ');
    }

    const body = await parseJsonBody(request);
    const input = archiveProjectSchema.parse(body);

    const db = getDb();
    const existing = db
      .prepare('SELECT id, name, code FROM projects WHERE id = ?')
      .get(projectId) as { id: number; name: string; code: string } | undefined;

    if (!existing) {
      return jsonError(404, 'Không tìm thấy dự án');
    }

    db.transaction(() => {
      if (input.archived) {
        db.prepare(
          `UPDATE projects
           SET archived_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`
        ).run(projectId);
      } else {
        db.prepare(
          `UPDATE projects
           SET archived_at = NULL, updated_at = datetime('now')
           WHERE id = ?`
        ).run(projectId);
      }

      logActivity(db, {
        entityType: 'project',
        entityId: projectId,
        action: input.archived ? 'archived' : 'restored',
        summary: input.archived
          ? `Lưu trữ dự án "${existing.name}" (${existing.code})`
          : `Khôi phục dự án "${existing.name}" (${existing.code})`,
      });
    })();

    const updated = fetchProjectWithStats(projectId)!;
    return NextResponse.json(mapProjectWithStatsRow(updated));
  } catch (error) {
    return handleApiError(error);
  }
}
