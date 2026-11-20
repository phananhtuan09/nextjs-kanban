import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getDb } from '@/lib/db';
import { seedDatabase } from '@/lib/seed';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const db = getDb();
    const counts = seedDatabase(db, { reset: true });
    return NextResponse.json({
      reset: true,
      counts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
