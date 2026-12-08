export type ProjectStatus = 'active' | 'paused' | 'completed';

export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'done';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type ActivityEntityType = 'project' | 'task' | 'member' | 'tag';

export interface Project {
  id: number;
  code: string;
  name: string;
  description: string;
  color: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithStats extends Project {
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  progress: number;
}

export interface Member {
  id: number;
  name: string;
  email: string;
  role: string;
  avatarColor: string;
  createdAt: string;
}

export interface MemberWithStats extends Member {
  taskCount: number;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

export interface TagWithStats extends Tag {
  taskCount: number;
}

export interface Subtask {
  id: number;
  taskId: number;
  title: string;
  completed: boolean;
  createdAt: string;
}

export interface Comment {
  id: number;
  taskId: number;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface Activity {
  id: number;
  entityType: ActivityEntityType;
  entityId: number;
  action: string;
  summary: string;
  createdAt: string;
}

export interface TaskProjectRef {
  id: number;
  code: string;
  name: string;
  color: string;
}

export interface TaskLink {
  id: number;
  title: string;
  status: TaskStatus;
  projectCode: string;
}

export interface TaskWithRelations {
  id: number;
  projectId: number;
  assigneeId: number | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  project: TaskProjectRef;
  assignee: Member | null;
  tags: Tag[];
  subtaskTotal: number;
  subtaskDone: number;
  commentCount: number;
  blockedBy: TaskLink[];
  blocksCount: number;
}

export interface TaskDetail extends TaskWithRelations {
  subtasks: Subtask[];
  comments: Comment[];
  activities: Activity[];
  blocks: TaskLink[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TasksListResponse {
  data: TaskWithRelations[];
  pagination: PaginationMeta;
}

export interface DashboardSummary {
  totalProjects: number;
  activeProjects: number;
  totalTasks: number;
  inProgressTasks: number;
  doneTasks: number;
  completionRate: number;
  overdueTasks: number;
  blockedTasks: number;
}

export interface DashboardData {
  summary: DashboardSummary;
  byStatus: Array<{ status: TaskStatus; count: number }>;
  byPriority: Array<{ priority: TaskPriority; count: number }>;
  projectProgress: ProjectWithStats[];
  upcomingTasks: TaskWithRelations[];
  recentActivities: Activity[];
}

export interface SearchResults {
  projects: Project[];
  tasks: TaskWithRelations[];
}
