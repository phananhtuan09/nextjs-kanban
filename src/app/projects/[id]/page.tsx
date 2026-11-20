import { notFound } from 'next/navigation';
import { KanbanBoardClient } from '@/components/kanban/KanbanBoardClient';
import { parsePositiveInt } from '@/lib/db';

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = parsePositiveInt(id);
  if (!numericId) {
    notFound();
  }

  return <KanbanBoardClient projectId={numericId} />;
}
