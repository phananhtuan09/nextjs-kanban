import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import {
  getDb,
  hydrateTasks,
  mapProjectRow,
  type ProjectRow,
  type TaskRow,
} from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('tr-TR');
    const db = getDb();

    if (!q) {
      const recentProjects = db
        .prepare('SELECT * FROM projects ORDER BY updated_at DESC, id DESC LIMIT 4')
        .all() as ProjectRow[];
      const recentTasks = db
        .prepare('SELECT * FROM tasks ORDER BY updated_at DESC, id DESC LIMIT 5')
        .all() as TaskRow[];

      return NextResponse.json({
        projects: recentProjects.map(mapProjectRow),
        tasks: hydrateTasks(db, recentTasks),
      });
    }

    const like = `%${q}%`;
    const projectRows = db
      .prepare(
        `SELECT * FROM projects
         WHERE name LIKE ? OR code LIKE ? OR description LIKE ?
         ORDER BY updated_at DESC, id DESC
         LIMIT 6`
      )
      .all(like, like, like) as ProjectRow[];

    const taskRows = db
      .prepare(
        `SELECT * FROM tasks
         WHERE title LIKE ? OR description LIKE ?
         ORDER BY updated_at DESC, id DESC
         LIMIT 8`
      )
      .all(like, like) as TaskRow[];

    return NextResponse.json({
      projects: projectRows.map(mapProjectRow),
      tasks: hydrateTasks(db, taskRows),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
