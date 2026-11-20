import { notFound } from 'next/navigation';
import { TaskDetailClient } from '@/components/tasks/TaskDetailClient';
import { parsePositiveInt } from '@/lib/db';

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = parsePositiveInt(id);
  if (!numericId) {
    notFound();
  }

  return <TaskDetailClient taskId={numericId} />;
}
