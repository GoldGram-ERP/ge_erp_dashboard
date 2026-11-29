"use client";
// The bell's sheet (owner, 2026-11-25, backend #227): the person's notifications, newest first, the unread ones marked. A click marks it read and opens its page;
// "mark all read" clears the count. The list reloads by itself when a live notification arrives (the shell's stream) and every time the sheet opens. Older ones are
// read page after page as the list is scrolled to its end (owner, 2026-11-29).
import { useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { dateTimeText } from "@/lib/format";
import { LIST_KEY, listedNotifications, nextNotificationsPage, notificationText, type NotificationPage, type NotificationRow } from "@/lib/notifications";
import { useT } from "@/lib/t";
import { TextButton } from "@/components/ui/Button";
import { Icon } from "./icon";

export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const { L } = useT();
  const qc = useQueryClient();
  const router = useRouter();
  const q = useInfiniteQuery({
    queryKey: LIST_KEY,
    queryFn: ({ pageParam }) => api<NotificationPage>("/notifications", { query: { page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: nextNotificationsPage,
    refetchOnMount: "always",
  });
  const items = listedNotifications(q.data?.pages ?? []);
  const unread = q.data?.pages[0]?.unreadCount ?? 0;
  // The end of the list coming into view reads the next page. After a failure it waits for the button, so it never asks again and again.
  const end = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  useEffect(() => {
    const node = end.current;
    if (!node || !hasNextPage || isFetchingNextPage || isFetchNextPageError || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) { watch.disconnect(); void fetchNextPage(); } });
    watch.observe(node);
    return () => watch.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, items.length]);
  const reload = () => qc.invalidateQueries({ queryKey: ["notifications"] });

  const open = async (n: NotificationRow) => {
    if (!n.readAt) await api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined);
    void reload();
    onClose();
    if (n.link) router.push(n.link);
  };
  const markAll = async () => {
    await api("/notifications/read-all", { method: "POST" }).catch(() => undefined);
    void reload();
  };

  if (q.isPending) return <div className="notif-empty" aria-busy="true"><p>{L("جارٍ التحميل…", "Loading…")}</p></div>;
  // Only a first page that cannot be read: a later one failing keeps what is listed.
  if (q.isError && !q.data) return <div className="notif-empty" role="alert"><p>{L("تعذّر تحميل الإشعارات.", "Could not load the notifications.")}</p></div>;
  if (items.length === 0) {
    return (
      <div className="notif-empty"><span className="notif-ico"><Icon name="bell" size={22} /></span>
        <b>{L("لا توجد إشعارات", "No notifications")}</b><p>{L("هنا هتلاقي اللي محتاج انتباهك، أول ما يحصل.", "What needs your attention shows here as soon as it happens.")}</p></div>
    );
  }
  return (
    <>
      {unread > 0 && <div className="notif-bar"><TextButton id="notif-read-all" onClick={() => void markAll()}>{L("تعليم الكل كمقروء", "Mark all read")}</TextButton></div>}
      <ul className="notif-list">
        {items.map((n) => (
          <li key={n.id} data-unread={n.readAt ? undefined : ""}>
            <TextButton className="notif-item" onClick={() => void open(n)}>
              <span className="notif-text">{notificationText(L, n)}</span>
              <small dir="ltr">{dateTimeText(n.createdAt)}</small>
            </TextButton>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <div className="notif-more" ref={end} aria-busy={isFetchingNextPage}>
          {isFetchingNextPage ? <span>{L("جارٍ التحميل…", "Loading…")}</span>
            : <TextButton id="notif-more" onClick={() => void fetchNextPage()}>{isFetchNextPageError ? L("تعذّر التحميل. حاول مرة أخرى", "Could not load. Try again") : L("عرض المزيد", "Show more")}</TextButton>}
        </div>
      )}
    </>
  );
}
