# PulseBoard — Next.js 16 + SQLite Workspace để Ôn tập Frontend

**PulseBoard** là một ứng dụng quản lý dự án & công việc (lấy cảm hứng từ Linear/Jira gọn nhẹ), xây dựng bằng **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4** và lưu trữ dữ liệu trực tiếp trong **SQLite (`better-sqlite3`)** thông qua **Next.js Route Handlers (`/api/**`)**.

Dự án được thiết kế để bạn vừa có một sản phẩm chạy thật end-to-end với nhiều trang và tính năng thực tế, vừa dễ dàng đọc code và ôn tập các kỹ thuật Frontend hiện đại.

---

## 1. Cách chạy dự án

```bash
# Cài đặt dependencies
npm install

# Chạy môi trường phát triển (tự động tạo & seed DB tại data/pulseboard.db ở lần gọi API đầu tiên)
npm run dev
```

Mở trình duyệt tại [http://localhost:3000](http://localhost:3000).

Các lệnh kiểm tra chất lượng code:

```bash
npm run typecheck   # Kiểm tra TypeScript (tsc --noEmit)
npm run lint        # Kiểm tra ESLint
npm run build       # Build production Next.js
npm run start       # Chạy server production
```

---

## 2. Cơ sở dữ liệu SQLite (`data/pulseboard.db`)

Database được khởi tạo lazy singleton trong [`src/lib/db.ts`](src/lib/db.ts) với chế độ `WAL` và `foreign_keys = ON`. Nếu database còn trống, [`src/lib/seed.ts`](src/lib/seed.ts) tự động nạp dữ liệu mẫu.

Các bảng trong SQLite:

| Bảng | Mô tả |
| :--- | :--- |
| `projects` | Danh sách dự án (`id`, `code` UNIQUE, `name`, `description`, `color`, `status`) |
| `members` | Thành viên nhóm (`id`, `name`, `email` UNIQUE, `role`, `avatar_color`) |
| `tasks` | Công việc (`project_id`, `assignee_id`, `title`, `description`, `status`, `priority`, `position`, `due_date`) |
| `subtasks` | Checklist con của task (`task_id`, `title`, `completed`) |
| `comments` | Bình luận trên task (`task_id`, `author_name`, `content`) |
| `tags` | Nhãn phân loại (`id`, `name` UNIQUE, `color`) |
| `task_tags` | Bảng nối nhiều-nhiều giữa `tasks` và `tags` |
| `activities` | Nhật ký thao tác thời gian thực (`entity_type`, `entity_id`, `action`, `summary`) |

---

## 3. Danh sách REST API Endpoints

Tất cả API Route Handlers nằm tại `src/app/api/**/route.ts`, đọc/ghi trực tiếp SQLite và validate dữ liệu đầu vào bằng **Zod**:

| Method & Endpoint | Chức năng |
| :--- | :--- |
| `GET /api/dashboard` | Thống kê KPI, phân bổ trạng thái/ưu tiên, tiến độ dự án, task sắp đến hạn, hoạt động gần đây |
| `GET /api/projects`, `POST /api/projects` | Tìm/lọc danh sách dự án kèm thống kê tiến độ; tạo dự án mới (bắt trùng mã `409`) |
| `GET / PATCH / DELETE /api/projects/[id]` | Lấy dự án + toàn bộ tasks cho Kanban; cập nhật; xóa dự án (cascade tasks) |
| `GET /api/tasks`, `POST /api/tasks` | Lọc (`q`, `status`, `priority`, `projectId`, `assigneeId`, `tagId`), sắp xếp whitelist, phân trang; tạo task mới kèm tags trong transaction |
| `PATCH / DELETE /api/tasks/bulk` | Đổi trạng thái / xóa hàng loạt nhiều task trong một SQLite transaction |
| `GET / PATCH / DELETE /api/tasks/[id]` | Chi tiết task (kèm subtasks, comments, activities); cập nhật từng phần + sync tags; xóa task |
| `POST /api/tasks/[id]/subtasks` | Thêm subtask vào task |
| `PATCH / DELETE /api/subtasks/[id]` | Toggle hoàn thành hoặc xóa subtask |
| `GET / POST /api/tasks/[id]/dependencies` | Xem danh sách phụ thuộc; thêm task chặn (`{ "dependsOnId": 12 }`), chặn tự phụ thuộc, trùng lặp và vòng lặp |
| `DELETE /api/tasks/[id]/dependencies/[dependsOnId]` | Gỡ một quan hệ phụ thuộc |
| `POST /api/tasks/[id]/comments` | Gửi bình luận mới |
| `DELETE /api/comments/[id]` | Xóa bình luận |
| `GET / POST /api/tags`, `DELETE /api/tags/[id]` | Quản lý nhãn |
| `GET / POST /api/members`, `DELETE /api/members/[id]` | Quản lý thành viên |
| `GET /api/search?q=` | Tìm kiếm nhanh dự án & công việc cho Command Palette (`Ctrl + K`) |
| `POST /api/seed` | Xóa sạch và nạp lại dữ liệu mẫu ban đầu vào SQLite |

---

## 4. Hướng dẫn ôn tập Frontend theo từng trang & file

| Trang / Tính năng | Kiến trúc & Kỹ thuật Frontend cần xem | File chính |
| :--- | :--- | :--- |
| **Layout & Global UX** | App Shell responsive, Command Palette (`Ctrl/Cmd + K`) với keyboard navigation, Dark Mode không FOUC dùng `useSyncExternalStore`, Toast Context, Custom Event sync | [`src/app/layout.tsx`](src/app/layout.tsx), [`src/components/layout/AppShell.tsx`](src/components/layout/AppShell.tsx), [`src/components/layout/CommandPalette.tsx`](src/components/layout/CommandPalette.tsx), [`src/components/providers/ThemeProvider.tsx`](src/components/providers/ThemeProvider.tsx), [`src/components/providers/ToastProvider.tsx`](src/components/providers/ToastProvider.tsx) |
| **`/` Dashboard** | Fetch dữ liệu tổng hợp, biểu đồ SVG Donut tương tác hover, thanh tiến độ, inline complete task | [`src/app/page.tsx`](src/app/page.tsx), [`src/components/dashboard/DashboardClient.tsx`](src/components/dashboard/DashboardClient.tsx) |
| **`/projects`** | Debounced search + `AbortController`, chuyển đổi Grid/List view, Modal tạo/sửa dự án validate bằng Zod & hiển thị lỗi 409 theo từng field | [`src/app/projects/page.tsx`](src/app/projects/page.tsx), [`src/components/projects/ProjectsClient.tsx`](src/components/projects/ProjectsClient.tsx), [`src/components/projects/ProjectFormModal.tsx`](src/components/projects/ProjectFormModal.tsx) |
| **`/projects/[id]` Kanban** | Dynamic Route Next.js 16 (`await params`), HTML5 Drag & Drop 4 cột, **Optimistic UI + Rollback**, Slide-over Drawer xem/sửa nhanh task, inline quick-add | [`src/app/projects/[id]/page.tsx`](src/app/projects/[id]/page.tsx), [`src/components/kanban/KanbanBoardClient.tsx`](src/components/kanban/KanbanBoardClient.tsx), [`src/components/kanban/TaskDrawer.tsx`](src/components/kanban/TaskDrawer.tsx) |
| **`/tasks` Data Table** | Đồng bộ bộ lọc, sắp xếp, phân trang với URL (`useSearchParams` trong `<Suspense>`), inline edit, chọn nhiều dòng & Bulk Actions, lọc `blocked=1` cho task đang bị chặn | [`src/app/tasks/page.tsx`](src/app/tasks/page.tsx), [`src/components/tasks/TasksClient.tsx`](src/components/tasks/TasksClient.tsx) |
| **`/tasks/[id]` Chi tiết** | Form chỉnh sửa đầy đủ, chọn multi-tag, quản lý Checklist Subtasks (CRUD), thêm/gỡ phụ thuộc giữa các task, luồng bình luận và nhật ký thay đổi | [`src/app/tasks/[id]/page.tsx`](src/app/tasks/[id]/page.tsx), [`src/components/tasks/TaskDetailClient.tsx`](src/components/tasks/TaskDetailClient.tsx) |
| **`/settings` Cài đặt** | Quản lý Members/Tags, chuyển Theme, Reset/Seed SQLite DB và bảng tóm tắt bản đồ kiến thức FE | [`src/app/settings/page.tsx`](src/app/settings/page.tsx), [`src/components/settings/SettingsClient.tsx`](src/components/settings/SettingsClient.tsx) |
| **Hooks & Shared UI** | Custom hooks (`useDebounce`, `useKeyboardShortcut`), `apiFetch` chuẩn hóa `ApiError`, UI primitives (`Modal`, `Drawer`, `ConfirmDialog`, `Skeleton`) | [`src/hooks/useDebounce.ts`](src/hooks/useDebounce.ts), [`src/hooks/useKeyboardShortcut.ts`](src/hooks/useKeyboardShortcut.ts), [`src/lib/api-client.ts`](src/lib/api-client.ts), [`src/lib/validation.ts`](src/lib/validation.ts) |
