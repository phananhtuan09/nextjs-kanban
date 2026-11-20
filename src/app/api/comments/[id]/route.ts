import { NextResponse } from 'next/server';
import { handleApiError, jsonError } from '@/lib/api-helpers';
import { getDb, parsePositiveInt } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const commentId = parsePositiveInt(id);
    if (!commentId) {
      return jsonError(400, 'ID bình luận không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, task_id FROM comments WHERE id = ?')
      .get(commentId) as { id: number; task_id: number } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy bình luận');
    }

    db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
    return NextResponse.json({ deleted: true, id: commentId });
  } catch (error) {
    return handleApiError(error);
  }
}
