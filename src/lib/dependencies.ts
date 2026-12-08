import type Database from 'better-sqlite3';

/**
 * Ngăn task phụ thuộc chính nó hoặc tạo vòng lặp với cạnh ngược trực tiếp.
 */
export function wouldCreateDependencyCycle(
  db: Database.Database,
  taskId: number,
  dependsOnId: number
): boolean {
  if (taskId === dependsOnId) return true;

  const reverseEdge = db
    .prepare(
      'SELECT 1 FROM task_dependencies WHERE task_id = ? AND depends_on_id = ?'
    )
    .get(dependsOnId, taskId);

  return Boolean(reverseEdge);
}
