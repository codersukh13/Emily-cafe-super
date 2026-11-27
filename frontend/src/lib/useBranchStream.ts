import { useEffect, useRef, useState } from 'react';
import { getAccessToken, refreshAccessToken } from '../api/client';

export type BranchStreamEvent =
  | 'connected'
  | 'kot.created'
  | 'kot.updated'
  | 'kot.voided'
  | 'menu.stock_changed'
  | 'order.updated';

export function useBranchStream(
  branchId: string,
  onEvent: (event: BranchStreamEvent, data: unknown) => void,
) {
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!branchId) {
      setConnected(false);
      return;
    }

    let cancelled = false;
    let controller: AbortController | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    async function connect() {
      if (cancelled) return;
      controller = new AbortController();

      try {
        let token = getAccessToken();
        if (!token) {
          token = await refreshAccessToken().catch(() => null);
        }
        if (!token || cancelled) return;

        let res = await fetch(`/api/kots/stream?branchId=${encodeURIComponent(branchId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
          signal: controller.signal,
        });

        if (res.status === 401 && !cancelled) {
          token = await refreshAccessToken().catch(() => null);
          if (token) {
            res = await fetch(`/api/kots/stream?branchId=${encodeURIComponent(branchId)}`, {
              headers: { Authorization: `Bearer ${token}` },
              credentials: 'include',
              signal: controller.signal,
            });
          }
        }

        if (!res.ok || !res.body) {
          throw new Error(`SSE stream failed (${res.status})`);
        }

        setConnected(true);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            let eventName: BranchStreamEvent = 'kot.updated';
            let dataLine = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim() as BranchStreamEvent;
              else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (dataLine) {
              try {
                onEventRef.current(eventName, JSON.parse(dataLine));
              } catch {
                onEventRef.current(eventName, dataLine);
              }
            }
          }
        }
      } catch {
        // Reconnect below if not cancelled
      } finally {
        setConnected(false);
        if (!cancelled) {
          retryTimer = setTimeout(connect, 3000);
        }
      }
    }

    void connect();

    return () => {
      cancelled = true;
      controller?.abort();
      if (retryTimer) clearTimeout(retryTimer);
      setConnected(false);
    };
  }, [branchId]);

  return { connected };
}

