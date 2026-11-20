import { NextResponse } from 'next/server';
import { handleApiError, jsonError } from '@/lib/api-helpers';
import { getDb, logActivity, parsePositiveInt } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const memberId = parsePositiveInt(id);
    if (!memberId) {
      return jsonError(400, 'ID thành viên không hợp lệ');
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, name FROM members WHERE id = ?')
      .get(memberId) as { id: number; name: string } | undefined;
    if (!existing) {
      return jsonError(404, 'Không tìm thấy thành viên');
    }

    db.transaction(() => {
      db.prepare('DELETE FROM members WHERE id = ?').run(memberId);
      logActivity(db, {
        entityType: 'member',
        entityId: memberId,
        action: 'deleted',
        summary: `Xóa thành viên "${existing.name}" khỏi workspace`,
      });
    })();

    return NextResponse.json({ deleted: true, id: memberId });
  } catch (error) {
    return handleApiError(error);
  }
}
