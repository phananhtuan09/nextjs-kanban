import { z } from 'zod';

const hexColorRegex = /^#[0-9a-fA-F]{6}$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const projectStatusEnum = z.enum(['active', 'paused', 'completed']);
export const taskStatusEnum = z.enum([
  'todo',
  'in_progress',
  'in_review',
  'done',
]);
export const taskPriorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);

export const createProjectSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(
      z
        .string()
        .min(2, 'Mã dự án tối thiểu 2 ký tự')
        .max(10, 'Mã dự án tối đa 10 ký tự')
        .regex(/^[A-Z0-9]+$/, 'Mã dự án chỉ gồm chữ in hoa và số (VD: FE2026)')
    ),
  name: z
    .string()
    .trim()
    .min(2, 'Tên dự án tối thiểu 2 ký tự')
    .max(100, 'Tên dự án tối đa 100 ký tự'),
  description: z
    .string()
    .trim()
    .max(500, 'Mô tả tối đa 500 ký tự')
    .optional()
    .default(''),
  color: z
    .string()
    .regex(hexColorRegex, 'Mã màu hex không hợp lệ (VD: #6366f1)')
    .optional()
    .default('#6366f1'),
  status: projectStatusEnum.optional().default('active'),
});

export const updateProjectSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(
        z
          .string()
          .min(2, 'Mã dự án tối thiểu 2 ký tự')
          .max(10, 'Mã dự án tối đa 10 ký tự')
          .regex(/^[A-Z0-9]+$/, 'Mã dự án chỉ gồm chữ in hoa và số')
      )
      .optional(),
    name: z
      .string()
      .trim()
      .min(2, 'Tên dự án tối thiểu 2 ký tự')
      .max(100, 'Tên dự án tối đa 100 ký tự')
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Mô tả tối đa 500 ký tự')
      .optional(),
    color: z
      .string()
      .regex(hexColorRegex, 'Mã màu hex không hợp lệ')
      .optional(),
    status: projectStatusEnum.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất 1 trường để cập nhật',
  });

const optionalDueDateSchema = z
  .union([
    z.literal(''),
    z.null(),
    z.string().regex(dateRegex, 'Ngày hết hạn phải theo định dạng YYYY-MM-DD'),
  ])
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

export const createTaskSchema = z.object({
  projectId: z.coerce
    .number()
    .int('Dự án không hợp lệ')
    .positive('Vui lòng chọn dự án'),
  assigneeId: z.union([z.null(), z.coerce.number().int().positive()]).optional(),
  title: z
    .string()
    .trim()
    .min(2, 'Tiêu đề task tối thiểu 2 ký tự')
    .max(160, 'Tiêu đề task tối đa 160 ký tự'),
  description: z
    .string()
    .trim()
    .max(4000, 'Mô tả tối đa 4000 ký tự')
    .optional()
    .default(''),
  status: taskStatusEnum.optional().default('todo'),
  priority: taskPriorityEnum.optional().default('medium'),
  position: z.number().int().min(0).optional(),
  dueDate: optionalDueDateSchema,
  tagIds: z.array(z.number().int().positive()).optional().default([]),
});

export const updateTaskSchema = z
  .object({
    projectId: z.coerce.number().int().positive().optional(),
    assigneeId: z
      .union([z.null(), z.coerce.number().int().positive()])
      .optional(),
    title: z
      .string()
      .trim()
      .min(2, 'Tiêu đề task tối thiểu 2 ký tự')
      .max(160, 'Tiêu đề task tối đa 160 ký tự')
      .optional(),
    description: z
      .string()
      .trim()
      .max(4000, 'Mô tả tối đa 4000 ký tự')
      .optional(),
    status: taskStatusEnum.optional(),
    priority: taskPriorityEnum.optional(),
    position: z.number().int().min(0).optional(),
    dueDate: z
      .union([
        z.literal(''),
        z.null(),
        z.string().regex(dateRegex, 'Ngày hết hạn phải theo định dạng YYYY-MM-DD'),
      ])
      .optional()
      .transform((val) => (val === '' ? null : val)),
    tagIds: z.array(z.number().int().positive()).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất 1 trường để cập nhật',
  });

export const bulkCreateTasksSchema = z.object({
  projectId: z.coerce
    .number()
    .int('Dự án không hợp lệ')
    .positive('Dự án không hợp lệ'),
  status: z.string().optional().default('todo'),
  priority: z.string().optional().default('medium'),
  titles: z.array(z.string()).min(1, 'Cần ít nhất 1 công việc'),
});

export const bulkUpdateTasksSchema = z
  .object({
    ids: z
      .array(z.number().int().positive())
      .min(1, 'Cần chọn ít nhất 1 công việc'),
    status: taskStatusEnum.optional(),
    priority: taskPriorityEnum.optional(),
    assigneeId: z
      .union([z.null(), z.coerce.number().int().positive()])
      .optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.priority !== undefined ||
      data.assigneeId !== undefined,
    {
      message: 'Cần chọn trạng thái, độ ưu tiên hoặc người phụ trách để cập nhật',
    }
  );

export const bulkDeleteTasksSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, 'Cần chọn ít nhất 1 công việc để xóa'),
});

export const createSubtaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Nội dung subtask không được để trống')
    .max(200, 'Nội dung subtask tối đa 200 ký tự'),
});

export const updateSubtaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Nội dung subtask không được để trống')
      .max(200, 'Nội dung subtask tối đa 200 ký tự')
      .optional(),
    completed: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.completed !== undefined, {
    message: 'Cần truyền title hoặc completed',
  });

export const createCommentSchema = z.object({
  authorName: z
    .string()
    .trim()
    .min(2, 'Tên tác giả tối thiểu 2 ký tự')
    .max(80, 'Tên tác giả tối đa 80 ký tự'),
  content: z
    .string()
    .trim()
    .min(1, 'Nội dung bình luận không được để trống')
    .max(2000, 'Bình luận tối đa 2000 ký tự'),
});

export const createTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tên nhãn không được để trống')
    .max(30, 'Tên nhãn tối đa 30 ký tự'),
  color: z
    .string()
    .regex(hexColorRegex, 'Mã màu hex không hợp lệ')
    .optional()
    .default('#6366f1'),
});

export const createMemberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Họ tên tối thiểu 2 ký tự')
    .max(80, 'Họ tên tối đa 80 ký tự'),
  email: z
    .string()
    .trim()
    .email('Email không hợp lệ')
    .max(120, 'Email tối đa 120 ký tự'),
  role: z
    .string()
    .trim()
    .min(2, 'Vai trò tối thiểu 2 ký tự')
    .max(80, 'Vai trò tối đa 80 ký tự'),
  avatarColor: z
    .string()
    .regex(hexColorRegex, 'Mã màu avatar không hợp lệ')
    .optional()
    .default('#6366f1'),
});

export function formatZodErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}
