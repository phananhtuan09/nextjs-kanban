import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  hydrateTasks,
  logActivity,
  mapProjectWithStatsRow,
  parsePositiveInt,
  type ProjectStatsRow,
  type TaskRow,
} from '@/lib/db';
import { updateProjectSchema } from '@/lib/validation';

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

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const projectId = parsePositiveInt(id);
    if (!projectId) {
      return jsonError(400, 'ID dự án không hợp lệ');
    }

    const projectRow = fetchProjectWithStats(projectId);
    if (!projectRow) {
      return jsonError(404, 'Không tìm thấy dự án');
    }

    const db = getDb();
    const taskRows = db
      .prepare(
        `SELECT * FROM tasks
         WHERE project_id = ?
         ORDER BY position ASC, id DESC`
      )
      .all(projectId) as TaskRow[];

    return NextResponse.json({
      project: mapProjectWithStatsRow(projectRow),
      tasks: hydrateTasks(db, taskRows),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const projectId = parsePositiveInt(id);
    if (!projectId) {
      return jsonError(400, 'ID dự án không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, name, code FROM projects WHERE id = ?')
      .get(projectId) as { id: number; name: string; code: string } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy dự án');
    }

    const body = await parseJsonBody(request);
    const input = updateProjectSchema.parse(body);

    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (input.code !== undefined) {
      updates.push('code = ?');
      values.push(input.code);
    }
    if (input.name !== undefined) {
      updates.push('name = ?');
      values.push(input.name);
    }
    if (input.description !== undefined) {
      updates.push('description = ?');
      values.push(input.description);
    }
    if (input.color !== undefined) {
      updates.push('color = ?');
      values.push(input.color);
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(input.status);
    }

    updates.push("updated_at = datetime('now')");
    values.push(projectId);

    db.transaction(() => {
      db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).run(
        ...values
      );
      logActivity(db, {
        entityType: 'project',
        entityId: projectId,
        action: 'updated',
        summary: `Cập nhật dự án "${input.name ?? existing.name}"`,
      });
    })();

    const updated = fetchProjectWithStats(projectId)!;
    return NextResponse.json(mapProjectWithStatsRow(updated));
  } catch (error) {
    return handleApiError(error, 'Mã dự án này đã tồn tại', 'code');
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const projectId = parsePositiveInt(id);
    if (!projectId) {
      return jsonError(400, 'ID dự án không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, name, code FROM projects WHERE id = ?')
      .get(projectId) as { id: number; name: string; code: string } | undefined;

    if (!existing) {
      return jsonError(404, 'Không tìm thấy dự án');
    }

    db.transaction(() => {
      db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
      logActivity(db, {
        entityType: 'project',
        entityId: projectId,
        action: 'deleted',
        summary: `Xóa dự án "${existing.name}" (${existing.code})`,
      });
    })();

    return NextResponse.json({ deleted: true, id: projectId });
  } catch (error) {
    return handleApiError(error);
  }
}
