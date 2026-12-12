import { NextResponse } from 'next/server';
import {
  getTodayDateString,
  TASK_PRIORITY_LIST,
  TASK_STATUS_LIST,
} from '@/lib/constants';
import { handleApiError } from '@/lib/api-helpers';
import {
  type ActivityRow,
  getDb,
  hydrateTasks,
  mapActivityRow,
  mapProjectWithStatsRow,
  type ProjectStatsRow,
  type TaskRow,
} from '@/lib/db';
import type { DashboardData, TaskPriority, TaskStatus } from '@/types';

export const dynamic = 'force-dynamic';

// Tránh tính lại toàn bộ dashboard trong cùng một ngày chạy (khung 15 giây).
let cachedDashboard: { day: string; at: number; payload: DashboardData } | null =
  null;

export async function GET() {
  try {
    const db = getDb();
    const today = getTodayDateString();

    if (
      cachedDashboard &&
      cachedDashboard.day === today &&
      Date.now() - cachedDashboard.at < 15_000
    ) {
      return NextResponse.json(cachedDashboard.payload);
    }

    const projectSummary = db
      .prepare(
        `SELECT
           COUNT(*) AS total_projects,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_projects
         FROM projects`
      )
      .get() as { total_projects: number; active_projects: number | null };

    const taskSummary = db
      .prepare(
        `SELECT
           COUNT(*) AS total_tasks,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tasks,
           SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_tasks,
           SUM(CASE WHEN due_date IS NOT NULL AND due_date < ? AND status != 'done' THEN 1 ELSE 0 END) AS overdue_tasks
         FROM tasks`
      )
      .get(today) as {
      total_tasks: number;
      in_progress_tasks: number | null;
      done_tasks: number | null;
      overdue_tasks: number | null;
    };

    const totalTasks = Number(taskSummary.total_tasks ?? 0);
    const doneTasks = Number(taskSummary.done_tasks ?? 0);
    const inProgressTasks = Number(taskSummary.in_progress_tasks ?? 0);
    const overdueTasks = Number(taskSummary.overdue_tasks ?? 0);

    const statusRows = db
      .prepare('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status')
      .all() as Array<{ status: TaskStatus; count: number }>;
    const statusMap = new Map(statusRows.map((r) => [r.status, Number(r.count)]));

    const priorityRows = db
      .prepare(
        'SELECT priority, COUNT(*) AS count FROM tasks GROUP BY priority'
      )
      .all() as Array<{ priority: TaskPriority; count: number }>;
    const priorityMap = new Map(
      priorityRows.map((r) => [r.priority, Number(r.count)])
    );

    const projectStatsRows = db
      .prepare(
        `SELECT p.*,
                COUNT(t.id) AS total_tasks,
                SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_tasks,
                SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_tasks
         FROM projects p
         LEFT JOIN tasks t ON t.project_id = p.id
         GROUP BY p.id
         ORDER BY p.id ASC`
      )
      .all() as ProjectStatsRow[];

    const upcomingRaw = db
      .prepare(
        `SELECT * FROM tasks
         WHERE status != 'done' AND due_date IS NOT NULL
         ORDER BY due_date DESC, id ASC
         LIMIT 6`
      )
      .all() as TaskRow[];

    const activityRows = db
      .prepare('SELECT * FROM activities ORDER BY id DESC LIMIT 10')
      .all() as ActivityRow[];

    const payload: DashboardData = {
      summary: {
        totalProjects: Number(projectSummary.total_projects ?? 0),
        activeProjects: Number(projectSummary.active_projects ?? 0),
        totalTasks,
        inProgressTasks,
        doneTasks,
        completionRate:
          totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
        overdueTasks,
      },
      byStatus: TASK_STATUS_LIST.map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      })),
      byPriority: TASK_PRIORITY_LIST.map((priority) => ({
        priority,
        count: priorityMap.get(priority) ?? 0,
      })),
      projectProgress: projectStatsRows.map(mapProjectWithStatsRow),
      upcomingTasks: hydrateTasks(db, upcomingRaw),
      recentActivities: activityRows.map(mapActivityRow),
    };

    cachedDashboard = { day: today, at: Date.now(), payload };
    return NextResponse.json(payload);
  } catch (error) {
    return handleApiError(error);
  }
}
