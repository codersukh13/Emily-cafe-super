export interface QueuedPosOrder {
  queueId: string;
  clientOrderId: string;
  createdAt: string;
  label: string;
  payload: Record<string, unknown>;
}

const STORAGE_KEY = 'emily_pos_offline_queue_v1';

export function getOfflineQueue(): QueuedPosOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: QueuedPosOrder[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function enqueueOfflineOrder(payload: Record<string, unknown>, label: string): QueuedPosOrder {
  const entry: QueuedPosOrder = {
    queueId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    clientOrderId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
    createdAt: new Date().toISOString(),
    label,
    payload,
  };
  const next = [...getOfflineQueue(), entry];
  saveOfflineQueue(next);
  return entry;
}

export function removeOfflineOrder(queueId: string): QueuedPosOrder[] {
  const next = getOfflineQueue().filter((q) => q.queueId !== queueId);
  saveOfflineQueue(next);
  return next;
}

export async function syncOfflineQueue(
  postOrder: (payload: Record<string, unknown>) => Promise<unknown>,
): Promise<{ syncedCount: number; remaining: QueuedPosOrder[]; lastError?: string }> {
  const current = getOfflineQueue();
  let syncedCount = 0;
  let lastError: string | undefined;

  for (const item of current) {
    try {
      await postOrder(item.payload);
      removeOfflineOrder(item.queueId);
      syncedCount++;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err.message : 'Sync failed';
      break;
    }
  }

  return { syncedCount, remaining: getOfflineQueue(), lastError };
}
