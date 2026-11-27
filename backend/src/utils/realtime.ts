import { EventEmitter } from 'events';

export type RealtimeEventType =
  | 'kot.created'
  | 'kot.updated'
  | 'kot.voided'
  | 'menu.stock_changed'
  | 'order.updated';

export interface RealtimePayload {
  event: RealtimeEventType;
  branchId: string;
  data: unknown;
  timestamp: string;
}

const bus = new EventEmitter();
bus.setMaxListeners(0);

export function emitBranchEvent(branchId: string, event: RealtimeEventType, data: unknown = {}) {
  const payload: RealtimePayload = {
    event,
    branchId,
    data,
    timestamp: new Date().toISOString(),
  };
  bus.emit(`branch:${branchId}`, payload);
}

export function subscribeBranchEvents(
  branchId: string,
  listener: (payload: RealtimePayload) => void,
): () => void {
  const channel = `branch:${branchId}`;
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

