import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  logActivity,
  mapMemberRow,
  type MemberRow,
} from '@/lib/db';
import { createMemberSchema } from '@/lib/validation';
import type { MemberWithStats } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT m.*, COUNT(t.id) AS task_count
         FROM members m
         LEFT JOIN tasks t ON t.assignee_id = m.id
         GROUP BY m.id
         ORDER BY m.name ASC`
      )
      .all() as Array<MemberRow & { task_count: number }>;

    const members: MemberWithStats[] = rows.map((row) => ({
      ...mapMemberRow(row),
      taskCount: Number(row.task_count ?? 0),
    }));

    return NextResponse.json(members);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = createMemberSchema.parse(body);

    const db = getDb();
    const createdId = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO members (name, email, role, avatar_color)
           VALUES (?, ?, ?, ?)`
        )
        .run(
          input.name,
          input.email.toLowerCase(),
          input.role,
          input.avatarColor
        );
      const id = Number(info.lastInsertRowid);
      logActivity(db, {
        entityType: 'member',
        entityId: id,
        action: 'created',
        summary: `Thêm thành viên "${input.name}" (${input.role})`,
      });
      return id;
    })();

    const row = db
      .prepare('SELECT * FROM members WHERE id = ?')
      .get(createdId) as MemberRow;

    return NextResponse.json(
      { ...mapMemberRow(row), taskCount: 0 } satisfies MemberWithStats,
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'Email thành viên này đã tồn tại', 'email');
  }
}
