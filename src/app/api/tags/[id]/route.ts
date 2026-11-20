import { NextResponse } from 'next/server';
import { handleApiError, jsonError } from '@/lib/api-helpers';
import { getDb, logActivity, parsePositiveInt } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const tagId = parsePositiveInt(id);
    if (!tagId) {
      return jsonError(400, 'ID nhãn không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, name FROM tags WHERE id = ?')
      .get(tagId) as { id: number; name: string } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy nhãn');
    }

    db.transaction(() => {
      db.prepare('DELETE FROM tags WHERE id = ?').run(tagId);
      logActivity(db, {
        entityType: 'tag',
        entityId: tagId,
        action: 'deleted',
        summary: `Xóa nhãn "${existing.name}"`,
      });
    })();

    return NextResponse.json({ deleted: true, id: tagId });
  } catch (error) {
    return handleApiError(error);
  }
}
