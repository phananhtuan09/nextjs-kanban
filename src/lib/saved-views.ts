export const SAVED_VIEW_FILTER_KEYS = [
  'q',
  'status',
  'priority',
  'projectId',
  'assigneeId',
] as const;

export type SavedViewFilterKey = (typeof SAVED_VIEW_FILTER_KEYS)[number];

export function buildSavedViewQuery(
  searchParams: Pick<URLSearchParams, 'get'>
): string {
  const params = new URLSearchParams();
  for (const key of SAVED_VIEW_FILTER_KEYS) {
    const value = searchParams.get(key);
    if (value) {
      params.set(key, value);
    }
  }
  return params.toString();
}

export function savedViewToParams(
  query: string
): Record<SavedViewFilterKey, string | null> {
  const params = new URLSearchParams(query);
  const updates = {} as Record<SavedViewFilterKey, string | null>;
  for (const key of SAVED_VIEW_FILTER_KEYS) {
    updates[key] = params.get(key);
  }
  return updates;
}
