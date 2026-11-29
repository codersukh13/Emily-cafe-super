'use client';

import { useState, useEffect, useRef } from 'react';
import { Bell, CheckCheck, ShoppingBag, AlertTriangle, UtensilsCrossed, Calendar, X, Sparkles } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';

export interface NotificationItem {
  id: string;
  restaurantId: string;
  branchId?: string | null;
  type: string;
  title: string;
  message: string;
  payload?: any;
  readAt?: string | null;
  createdAt: string;
}

export function NotificationBell({ branchId }: { branchId?: string }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const url = branchId ? `/notifications?branchId=${branchId}` : '/notifications';
      const res = await api.get<{ notifications: NotificationItem[]; unreadCount: number }>(url);
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch (err) {
      // Background polling should not trigger Next.js console.error overlays on transient network/DB blips
      console.warn('Failed to fetch notifications:', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    // Poll every 30 seconds
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [branchId]);

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleMarkAsRead = async (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await api.patch('/notifications/read-all', { branchId });
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })),
      );
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const handleTestNotification = async () => {
    try {
      await api.post('/notifications/test', {
        branchId,
        type: 'NEW_ORDER',
        title: 'New Online Order Ingested',
        message: 'Order #ZOM-9921 from Zomato for ₹640 (2 items)',
      });
      fetchNotifications();
    } catch (err) {
      console.error('Failed to trigger test notification:', err);
    }
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'NEW_ORDER':
        return <ShoppingBag size={15} className="text-blue-600" />;
      case 'LOW_STOCK':
        return <AlertTriangle size={15} className="text-amber-600" />;
      case 'KOT_READY':
        return <UtensilsCrossed size={15} className="text-emerald-600" />;
      case 'NEW_RESERVATION':
        return <Calendar size={15} className="text-purple-600" />;
      default:
        return <Bell size={15} className="text-gray-600" />;
    }
  };

  const formatRelativeTime = (isoString: string) => {
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      const diffDay = Math.floor(diffHr / 24);
      return `${diffDay}d ago`;
    } catch {
      return '';
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        aria-label="Notifications"
        onClick={() => {
          setOpen(!open);
          if (!open) fetchNotifications();
        }}
        className="relative flex size-9 items-center justify-center rounded-xl text-[#817a74] transition-colors hover:bg-[#f6f2ec]"
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-[#ef4444] text-[9px] font-bold text-white shadow-sm ring-2 ring-[#fffdfa]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-80 sm:w-96 rounded-2xl border border-[#eee8df] bg-white p-4 shadow-xl ring-1 ring-black/5">
          <div className="flex items-center justify-between border-b border-[#f3eee7] pb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#2e2925]">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#2563eb]">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllAsRead}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#2563eb] hover:underline"
                >
                  <CheckCheck size={13} />
                  Mark all read
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="text-[#aaa29a] hover:text-[#554d45]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#f9f7f4] py-1">
            {loading && notifications.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#aaa29a]">Loading notifications...</p>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center">
                <Bell size={24} className="mx-auto text-[#d8d2c9] mb-2" />
                <p className="text-xs font-medium text-[#716a62]">No notifications yet</p>
                <p className="text-[11px] text-[#aaa29a] mt-0.5">Orders, stock alerts, and updates will appear here.</p>
              </div>
            ) : (
              notifications.map((notif) => {
                const isUnread = !notif.readAt;
                return (
                  <div
                    key={notif.id}
                    onClick={(e) => isUnread && handleMarkAsRead(notif.id, e)}
                    className={`flex items-start gap-3 p-3 transition-colors rounded-xl ${
                      isUnread ? 'bg-blue-50/40 hover:bg-blue-50/70' : 'hover:bg-[#faf7f2]'
                    } cursor-pointer`}
                  >
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white border border-[#eee8df] shadow-xs">
                      {getTypeIcon(notif.type)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <p className={`text-xs ${isUnread ? 'font-semibold text-[#1e1b18]' : 'font-medium text-[#443b35]'}`}>
                          {notif.title}
                        </p>
                        <span className="text-[10px] text-[#aaa29a] shrink-0">
                          {formatRelativeTime(notif.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#716a62] line-clamp-2">
                        {notif.message}
                      </p>
                    </div>
                    {isUnread && (
                      <span className="size-2 rounded-full bg-[#2563eb] shrink-0 mt-1.5" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-[#f3eee7] pt-2 mt-2 flex items-center justify-between text-[11px]">
            <button
              onClick={handleTestNotification}
              className="flex items-center gap-1 text-[#8f70c1] hover:underline"
            >
              <Sparkles size={12} />
              Simulate alert
            </button>
            <span className="text-[10px] text-[#aaa29a]">Real-time queue</span>
          </div>
        </div>
      )}
    </div>
  );
}
