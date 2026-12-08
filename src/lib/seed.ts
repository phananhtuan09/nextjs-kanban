import type Database from 'better-sqlite3';

function offsetDate(daysFromToday: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface SeedResult {
  projects: number;
  members: number;
  tags: number;
  tasks: number;
  subtasks: number;
  comments: number;
  activities: number;
}

export function seedDatabase(
  db: Database.Database,
  options?: { reset?: boolean }
): SeedResult {
  const reset = options?.reset ?? false;

  const runSeed = db.transaction((): SeedResult => {
    if (reset) {
      db.exec(`
        DELETE FROM activities;
        DELETE FROM task_dependencies;
        DELETE FROM task_tags;
        DELETE FROM comments;
        DELETE FROM subtasks;
        DELETE FROM tasks;
        DELETE FROM tags;
        DELETE FROM members;
        DELETE FROM projects;
        DELETE FROM sqlite_sequence;
      `);
    }

    const insertMember = db.prepare(`
      INSERT INTO members (name, email, role, avatar_color)
      VALUES (?, ?, ?, ?)
    `);

    const memberSeeds = [
      ['Minh Tuấn', 'minhtuan@pulseboard.dev', 'Frontend Lead', '#6366f1'],
      ['Lan Anh', 'lananh@pulseboard.dev', 'UI/UX Engineer', '#ec4899'],
      ['Quốc Bảo', 'quocbao@pulseboard.dev', 'Fullstack Next.js', '#10b981'],
      ['Hà My', 'hamy@pulseboard.dev', 'QA & Accessibility', '#f59e0b'],
    ] as const;

    const memberIds: number[] = [];
    for (const [name, email, role, avatarColor] of memberSeeds) {
      const info = insertMember.run(name, email, role, avatarColor);
      memberIds.push(Number(info.lastInsertRowid));
    }

    const insertTag = db.prepare(`
      INSERT INTO tags (name, color) VALUES (?, ?)
    `);

    const tagSeeds = [
      ['UI/UX', '#6366f1'],
      ['Performance', '#10b981'],
      ['Bug', '#ef4444'],
      ['API', '#3b82f6'],
      ['Accessibility', '#8b5cf6'],
      ['Testing', '#f59e0b'],
    ] as const;

    const tagMap = new Map<string, number>();
    for (const [name, color] of tagSeeds) {
      const info = insertTag.run(name, color);
      tagMap.set(name, Number(info.lastInsertRowid));
    }

    const insertProject = db.prepare(`
      INSERT INTO projects (code, name, description, color, status)
      VALUES (?, ?, ?, ?, ?)
    `);

    const projectSeeds = [
      [
        'DS',
        'Design System v2',
        'Chuẩn hóa component library, design tokens, dark mode và keyboard accessibility theo chuẩn WAI-ARIA.',
        '#6366f1',
        'active',
      ],
      [
        'PERF',
        'Tối ưu Core Web Vitals',
        'Cải thiện LCP, INP, CLS cho trang chủ và tối ưu bundle size Next.js App Router.',
        '#10b981',
        'active',
      ],
      [
        'AUTH',
        'Luồng Auth & Security',
        'Nâng cấp session rotation, CSRF protection, form validation với Zod và xử lý error boundary.',
        '#f59e0b',
        'active',
      ],
      [
        'DOCS',
        'Tài liệu & Testing',
        'Thiết lập unit tests, Playwright E2E smoke suite và interactive Storybook cho đội Frontend.',
        '#8b5cf6',
        'paused',
      ],
    ] as const;

    const projectMap = new Map<string, number>();
    for (const [code, name, description, color, status] of projectSeeds) {
      const info = insertProject.run(code, name, description, color, status);
      projectMap.set(code, Number(info.lastInsertRowid));
    }

    const insertTask = db.prepare(`
      INSERT INTO tasks (
        project_id,
        assignee_id,
        title,
        description,
        status,
        priority,
        position,
        due_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const taskSeeds: Array<{
      projectCode: string;
      assigneeIdx: number | null;
      title: string;
      description: string;
      status: 'todo' | 'in_progress' | 'in_review' | 'done';
      priority: 'low' | 'medium' | 'high' | 'urgent';
      position: number;
      dueDate: string | null;
      tags: string[];
    }> = [
      {
        projectCode: 'DS',
        assigneeIdx: 0,
        title: 'Thiết kế Token màu & Dark Mode không FOUC',
        description:
          'Xây dựng CSS variables cho light/dark mode bằng Tailwind v4 @custom-variant và inline script đọc localStorage trước khi React hydrate.',
        status: 'done',
        priority: 'high',
        position: 0,
        dueDate: offsetDate(-3),
        tags: ['UI/UX', 'Accessibility'],
      },
      {
        projectCode: 'DS',
        assigneeIdx: 1,
        title: 'Xây dựng Modal & Drawer hỗ trợ Focus Trap và Escape',
        description:
          'Hoàn thiện reusable Modal và Slide-over Drawer cho Kanban board, hỗ trợ đóng bằng phím Escape và click backdrop.',
        status: 'in_review',
        priority: 'high',
        position: 0,
        dueDate: offsetDate(1),
        tags: ['UI/UX', 'Accessibility'],
      },
      {
        projectCode: 'DS',
        assigneeIdx: 1,
        title: 'Bổ sung Command Palette (Ctrl + K) tìm kiếm nhanh',
        description:
          'Kết hợp useDebounce, AbortController và keyboard navigation (ArrowUp/ArrowDown/Enter) gọi API /api/search.',
        status: 'in_progress',
        priority: 'medium',
        position: 0,
        dueDate: offsetDate(3),
        tags: ['UI/UX', 'API'],
      },
      {
        projectCode: 'DS',
        assigneeIdx: 0,
        title: 'Chuẩn hóa Badge, Button & Skeleton loading states',
        description:
          'Thống nhất kích thước, focus-visible ring và loading spinner cho toàn bộ UI primitives.',
        status: 'todo',
        priority: 'low',
        position: 0,
        dueDate: offsetDate(7),
        tags: ['UI/UX'],
      },
      {
        projectCode: 'PERF',
        assigneeIdx: 2,
        title: 'Sửa lỗi CLS nhảy layout khi load bảng công việc',
        description:
          'Thay thế spinner toàn trang bằng Table Skeleton giữ nguyên chiều cao cột để đạt CLS < 0.05.',
        status: 'in_progress',
        priority: 'urgent',
        position: 1,
        dueDate: offsetDate(-1),
        tags: ['Performance', 'Bug'],
      },
      {
        projectCode: 'PERF',
        assigneeIdx: 0,
        title: 'Tối ưu Query SQLite tránh N+1 khi hydrate tasks',
        description:
          'Gộp truy vấn tags, subtasks count và comment count theo batch IN (...) trong src/lib/db.ts.',
        status: 'done',
        priority: 'high',
        position: 1,
        dueDate: offsetDate(-2),
        tags: ['Performance', 'API'],
      },
      {
        projectCode: 'PERF',
        assigneeIdx: 2,
        title: 'Tách Client Islands để giữ Server Components nhẹ',
        description:
          'Rà soát ranh giới Server/Client Components trong App Router, chỉ đặt "use client" ở các component tương tác.',
        status: 'in_review',
        priority: 'medium',
        position: 1,
        dueDate: offsetDate(2),
        tags: ['Performance'],
      },
      {
        projectCode: 'PERF',
        assigneeIdx: null,
        title: 'Đo lường INP khi kéo thả Kanban 100+ cards',
        description:
          'Sử dụng React Profiler và Chrome DevTools Performance tab để giảm re-render không cần thiết khi drag-over.',
        status: 'todo',
        priority: 'medium',
        position: 1,
        dueDate: offsetDate(9),
        tags: ['Performance', 'Testing'],
      },
      {
        projectCode: 'AUTH',
        assigneeIdx: 2,
        title: 'Validate payload API bằng Zod & map lỗi từng field',
        description:
          'Trả về HTTP 400 kèm fieldErrors và HTTP 409 khi trùng mã dự án hoặc email để form hiển thị lỗi chính xác.',
        status: 'done',
        priority: 'urgent',
        position: 2,
        dueDate: offsetDate(-4),
        tags: ['API'],
      },
      {
        projectCode: 'AUTH',
        assigneeIdx: 3,
        title: 'Khắc phục lỗi race condition khi gõ search nhanh',
        description:
          'Hủy request fetch cũ bằng AbortController trong useEffect mỗi khi query URL thay đổi.',
        status: 'in_progress',
        priority: 'urgent',
        position: 2,
        dueDate: offsetDate(0),
        tags: ['Bug', 'API'],
      },
      {
        projectCode: 'AUTH',
        assigneeIdx: 0,
        title: 'Triển khai Optimistic UI & Rollback trên Kanban',
        description:
          'Cập nhật trạng thái ngay trên UI khi thả card sang cột mới, tự động rollback và bật toast lỗi nếu API thất bại.',
        status: 'in_review',
        priority: 'high',
        position: 2,
        dueDate: offsetDate(4),
        tags: ['UI/UX', 'API'],
      },
      {
        projectCode: 'AUTH',
        assigneeIdx: 3,
        title: 'Thêm Error Boundary & trang 404 thân thiện',
        description:
          'Tạo src/app/error.tsx và src/app/not-found.tsx giúp người dùng thử lại hoặc quay về Dashboard an toàn.',
        status: 'todo',
        priority: 'medium',
        position: 2,
        dueDate: offsetDate(6),
        tags: ['UI/UX', 'Bug'],
      },
      {
        projectCode: 'DOCS',
        assigneeIdx: 3,
        title: 'Kiểm tra độ tương phản màu WCAG AA cho trạng thái Badge',
        description:
          'Rà soát tỉ lệ contrast >= 4.5:1 cho toàn bộ badge trạng thái và độ ưu tiên ở cả Light & Dark mode.',
        status: 'done',
        priority: 'medium',
        position: 3,
        dueDate: offsetDate(-1),
        tags: ['Accessibility', 'Testing'],
      },
      {
        projectCode: 'DOCS',
        assigneeIdx: 1,
        title: 'Viết tài liệu ôn tập Frontend gắn với từng file trong repo',
        description:
          'Tổng hợp checklist App Router, SQLite CRUD, URL SearchParams Sync, Debounce, và Optimistic UI vào README.md.',
        status: 'todo',
        priority: 'high',
        position: 3,
        dueDate: offsetDate(5),
        tags: ['Testing'],
      },
    ];

    const insertTaskTag = db.prepare(`
      INSERT INTO task_tags (task_id, tag_id) VALUES (?, ?)
    `);

    const taskIds: number[] = [];
    for (const seed of taskSeeds) {
      const projectId = projectMap.get(seed.projectCode)!;
      const assigneeId =
        seed.assigneeIdx !== null ? memberIds[seed.assigneeIdx] : null;
      const info = insertTask.run(
        projectId,
        assigneeId,
        seed.title,
        seed.description,
        seed.status,
        seed.priority,
        seed.position,
        seed.dueDate
      );
      const taskId = Number(info.lastInsertRowid);
      taskIds.push(taskId);

      for (const tagName of seed.tags) {
        const tagId = tagMap.get(tagName);
        if (tagId) {
          insertTaskTag.run(taskId, tagId);
        }
      }
    }

    const insertSubtask = db.prepare(`
      INSERT INTO subtasks (task_id, title, completed) VALUES (?, ?, ?)
    `);

    const subtaskSeeds: Array<[number, string, number]> = [
      [taskIds[0], 'Định nghĩa @custom-variant dark trong globals.css', 1],
      [taskIds[0], 'Chèn script inline đọc localStorage vào layout.tsx', 1],
      [taskIds[1], 'Hỗ trợ đóng Drawer bằng phím Escape', 1],
      [taskIds[1], 'Thêm animation slide mượt và backdrop blur', 1],
      [taskIds[1], 'Kiểm tra scroll lock trên body khi mở Modal', 0],
      [taskIds[2], 'Hook useDebounce 200ms cho ô tìm kiếm', 1],
      [taskIds[2], 'Điều hướng bằng phím mũi tên lên/xuống và Enter', 0],
      [taskIds[2], 'Phím tắt toàn cục Ctrl+K / Cmd+K', 1],
      [taskIds[4], 'Đo CLS trước khi tối ưu bằng Lighthouse', 1],
      [taskIds[4], 'Thêm Skeleton row khớp chiều cao bảng', 0],
      [taskIds[4], 'Kiểm tra lại với Slow 3G throttling', 0],
      [taskIds[9], 'Tích hợp AbortController trong fetchTasks', 1],
      [taskIds[9], 'Bỏ qua AbortError khi unmount component', 0],
      [taskIds[10], 'Lưu snapshot state trước khi optimistic move', 1],
      [taskIds[10], 'Rollback về vị trí cũ nếu PATCH trả lỗi', 1],
      [taskIds[10], 'Hỗ trợ chọn trạng thái bằng dropdown cho mobile', 0],
      [taskIds[13], 'Liệt kê sơ đồ database SQLite', 0],
      [taskIds[13], 'Gắn link file cụ thể cho từng khái niệm FE', 0],
    ];

    for (const [taskId, title, completed] of subtaskSeeds) {
      insertSubtask.run(taskId, title, completed);
    }

    const insertComment = db.prepare(`
      INSERT INTO comments (task_id, author_name, content) VALUES (?, ?, ?)
    `);

    const commentSeeds: Array<[number, string, string]> = [
      [
        taskIds[0],
        'Minh Tuấn',
        'Đã test reload trang ở Dark Mode, không còn hiện tượng nháy trắng FOUC.',
      ],
      [
        taskIds[1],
        'Lan Anh',
        'Drawer đã mở được trực tiếp từ thẻ Kanban và có nút nhảy sang trang chi tiết.',
      ],
      [
        taskIds[1],
        'Hà My',
        'Mình test phím Escape và click ngoài backdrop trên mobile thấy hoạt động ổn.',
      ],
      [
        taskIds[4],
        'Quốc Bảo',
        'Cột trạng thái đang bị giật nhẹ khi fetch trang 2, sẽ cố định min-height cho tbody.',
      ],
      [
        taskIds[6],
        'Minh Tuấn',
        'Nhớ giữ page.tsx là Server Component để params được await chuẩn Next.js 16.',
      ],
      [
        taskIds[9],
        'Hà My',
        'Khi gõ liên tiếp "api" rồi xóa nhanh không còn bị response cũ ghi đè kết quả mới.',
      ],
      [
        taskIds[10],
        'Lan Anh',
        'Nên thêm viền dashed highlight ở cột đích khi kéo card qua để UX rõ ràng hơn.',
      ],
      [
        taskIds[13],
        'Quốc Bảo',
        'Sẽ bổ sung thêm bảng mapping API endpoints và SQLite schema vào README.',
      ],
    ];

    for (const [taskId, authorName, content] of commentSeeds) {
      insertComment.run(taskId, authorName, content);
    }

    const insertActivity = db.prepare(`
      INSERT INTO activities (entity_type, entity_id, action, summary)
      VALUES (?, ?, ?, ?)
    `);

    const activitySeeds: Array<
      ['project' | 'task' | 'member' | 'tag', number, string, string]
    > = [
      [
        'project',
        projectMap.get('DS')!,
        'created',
        'Khởi tạo dự án Design System v2 (DS)',
      ],
      [
        'project',
        projectMap.get('PERF')!,
        'created',
        'Khởi tạo dự án Tối ưu Core Web Vitals (PERF)',
      ],
      [
        'task',
        taskIds[0],
        'status_changed',
        'Hoàn thành task "Thiết kế Token màu & Dark Mode không FOUC"',
      ],
      [
        'task',
        taskIds[5],
        'status_changed',
        'Hoàn thành task "Tối ưu Query SQLite tránh N+1 khi hydrate tasks"',
      ],
      [
        'task',
        taskIds[4],
        'commented',
        'Quốc Bảo bình luận về task "Sửa lỗi CLS nhảy layout khi load bảng công việc"',
      ],
      [
        'task',
        taskIds[10],
        'status_changed',
        'Chuyển "Triển khai Optimistic UI & Rollback trên Kanban" sang Đang review',
      ],
    ];

    for (const [entityType, entityId, action, summary] of activitySeeds) {
      insertActivity.run(entityType, entityId, action, summary);
    }

    const insertDependency = db.prepare(`
      INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_id)
      VALUES (?, ?)
    `);

    const dependencySeeds: Array<[number, number]> = [
      [taskIds[2], taskIds[1]],
      [taskIds[4], taskIds[3]],
      [taskIds[10], taskIds[9]],
      // Blocker đã hoàn thành: task này không còn bị chặn.
      [taskIds[6], taskIds[5]],
      // Task đã hoàn thành nhưng blocker còn mở.
      [taskIds[0], taskIds[2]],
    ];

    for (const [taskId, dependsOnId] of dependencySeeds) {
      insertDependency.run(taskId, dependsOnId);
    }

    return {
      projects: projectSeeds.length,
      members: memberSeeds.length,
      tags: tagSeeds.length,
      tasks: taskSeeds.length,
      subtasks: subtaskSeeds.length,
      comments: commentSeeds.length,
      activities: activitySeeds.length,
    };
  });

  return runSeed();
}
