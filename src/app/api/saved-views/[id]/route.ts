import { NextResponse } from 'next/server';
import { handleApiError, jsonError } from '@/lib/api-helpers';
import { getDb, parsePositiveInt } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const viewId = parsePositiveInt(id);
    if (!viewId) {
      return jsonError(400, 'ID khung nhìn không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare(
        'SELECT id FROM saved_views WHERE id = ? AND deleted_at IS NULL'
      )
      .get(viewId) as { id: number } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy khung nhìn');
    }

    db.prepare(
      `UPDATE saved_views
       SET deleted_at = datetime('now')
       WHERE id = ?`
    ).run(viewId);

    return NextResponse.json({ deleted: true, id: viewId });
  } catch (error) {
    return handleApiError(error);
  }
}
