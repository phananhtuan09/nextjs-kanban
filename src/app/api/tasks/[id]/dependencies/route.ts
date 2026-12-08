import { NextResponse } from 'next/server';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api-helpers';
import { getDb, logActivity, parsePositiveInt } from '@/lib/db';
import { wouldCreateDependencyCycle } from '@/lib/dependencies';
import { createTaskDependencySchema } from '@/lib/validation';
import type { TaskLink, TaskStatus } from '@/types';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

type DependencyLinkRow = {
  id: number;
  title: string;
  status: TaskStatus;
  project_code: string;
};

function fetchBlockedBy(taskId: number): TaskLink[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT t.id, t.title, t.status, p.code AS project_code
       FROM task_dependencies td
       INNER JOIN tasks t ON t.id = td.depends_on_id
       INNER JOIN projects p ON p.id = t.project_id
       WHERE td.task_id = ?
       ORDER BY t.id ASC`
    )
    .all(taskId) as DependencyLinkRow[];
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    projectCode: row.project_code,
  }));
}

function fetchBlocks(taskId: number): TaskLink[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT t.id, t.title, t.status, p.code AS project_code
       FROM task_dependencies td
       INNER JOIN tasks t ON t.id = td.task_id
       INNER JOIN projects p ON p.id = t.project_id
       WHERE td.depends_on_id = ?
       ORDER BY t.id ASC`
    )
    .all(taskId) as DependencyLinkRow[];
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    projectCode: row.project_code,
  }));
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const db = getDb();
    const exists = db
      .prepare('SELECT id FROM tasks WHERE id = ?')
      .get(taskId) as { id: number } | undefined;
    if (!exists) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    return NextResponse.json({
      blockedBy: fetchBlockedBy(taskId),
      blocks: fetchBlocks(taskId),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const taskId = parsePositiveInt(id);
    if (!taskId) {
      return jsonError(400, 'ID công việc không hợp lệ');
    }

    const body = await parseJsonBody(request);
    const input = createTaskDependencySchema.parse(body);

    const db = getDb();
    const task = db
      .prepare('SELECT id, title FROM tasks WHERE id = ?')
      .get(taskId) as { id: number; title: string } | undefined;
    if (!task) {
      return jsonError(404, 'Không tìm thấy công việc');
    }

    if (input.dependsOnId === taskId) {
      return jsonError(400, 'Công việc không thể phụ thuộc chính nó');
    }

    const blocker = db
      .prepare('SELECT id, title FROM tasks WHERE id = ?')
      .get(input.dependsOnId) as { id: number; title: string } | undefined;
    if (!blocker) {
      return jsonError(404, 'Công việc phụ thuộc không tồn tại');
    }

    const duplicate = db
      .prepare(
        'SELECT 1 FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?'
      )
      .get(taskId, input.dependsOnId);
    if (duplicate) {
      return jsonError(409, 'Công việc này đã nằm trong danh sách phụ thuộc');
    }

    if (wouldCreateDependencyCycle(db, taskId, input.dependsOnId)) {
      return jsonError(
        400,
        'Không thể thêm phụ thuộc vì sẽ tạo vòng lặp giữa các công việc'
      );
    }

    db.transaction(() => {
      db.prepare(
        'INSERT INTO task_dependencies (task_id, depends_on_id) VALUES (?, ?)'
      ).run(taskId, input.dependsOnId);
      logActivity(db, {
        entityType: 'task',
        entityId: taskId,
        action: 'dependency_added',
        summary: `Thêm phụ thuộc: "${task.title}" bị chặn bởi "${blocker.title}"`,
      });
    })();

    return NextResponse.json(
      { taskId, dependsOnId: input.dependsOnId },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
