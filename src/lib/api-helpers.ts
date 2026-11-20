import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { formatZodErrors } from '@/lib/validation';

export function jsonError(
  status: number,
  message: string,
  fieldErrors?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    fieldErrors ? { error: message, fieldErrors } : { error: message },
    { status }
  );
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new InvalidJsonError();
  }
}

class InvalidJsonError extends Error {
  constructor() {
    super('Payload JSON không hợp lệ');
    this.name = 'InvalidJsonError';
  }
}

function getSqliteErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}

export function handleApiError(
  error: unknown,
  uniqueFieldMessage = 'Dữ liệu đã tồn tại trong hệ thống',
  uniqueFieldKey?: string
): NextResponse {
  if (error instanceof InvalidJsonError) {
    return jsonError(400, error.message);
  }

  if (error instanceof ZodError) {
    const fieldErrors = formatZodErrors(error);
    const firstMessage =
      Object.values(fieldErrors)[0] || 'Dữ liệu đầu vào không hợp lệ';
    return jsonError(400, firstMessage, fieldErrors);
  }

  const sqliteCode = getSqliteErrorCode(error);
  if (sqliteCode === 'SQLITE_CONSTRAINT_UNIQUE') {
    return jsonError(
      409,
      uniqueFieldMessage,
      uniqueFieldKey ? { [uniqueFieldKey]: uniqueFieldMessage } : undefined
    );
  }

  if (sqliteCode === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return jsonError(400, 'Dữ liệu tham chiếu không tồn tại');
  }

  console.error('[API Error]', error);
  return jsonError(500, 'Lỗi máy chủ nội bộ');
}
