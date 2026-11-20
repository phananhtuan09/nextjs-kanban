import { Suspense } from 'react';
import { TasksClient } from '@/components/tasks/TasksClient';
import { TasksTableSkeleton } from '@/components/ui/Skeleton';

export default function TasksPage() {
  return (
    <Suspense fallback={<TasksTableSkeleton />}>
      <TasksClient />
    </Suspense>
  );
}
