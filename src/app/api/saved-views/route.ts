import { NextResponse } from 'next/server';
import { handleApiError, parseJsonBody } from '@/lib/api-helpers';
import {
  getDb,
  mapSavedViewRow,
  type SavedViewRow,
} from '@/lib/db';
import { createSavedViewSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM saved_views
         WHERE deleted_at IS NULL
         ORDER BY created_at DESC, id DESC`
      )
      .all() as SavedViewRow[];

    return NextResponse.json(rows.map(mapSavedViewRow));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request);
    const input = createSavedViewSchema.parse(body);

    const db = getDb();
    const info = db
      .prepare('INSERT INTO saved_views (name, query) VALUES (?, ?)')
      .run(input.name, input.query);
    const row = db
      .prepare('SELECT * FROM saved_views WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as SavedViewRow;

    return NextResponse.json(mapSavedViewRow(row), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
