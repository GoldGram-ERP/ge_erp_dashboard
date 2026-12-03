"use client";
import { businessRoleOf } from "@/lib/actions";
import { THING_HOME } from "@/components/engine/thing-home";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { playChime } from "@/lib/notify-sound";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api, SESSION_ENDED } from "@/lib/api";
import { isSuper, useForgetMe, useMe } from "@/lib/session";
import { NAV, allLeaves, leafShown } from "@/nav/tree";
import { useUi, type Me } from "@/stores/ui";
import { useTodo } from "@/components/jobs/todo";
import { JobBar } from "@/components/jobs/job-bar";
import { JOBS_ENABLED } from "@/lib/jobs/enabled";
import { SEEN_KEY, canSeeChangelog, unseenCount } from "@/lib/changelog";
import { ChangePassword } from "./change-password";
import { ChromeButton } from "@/components/ui/Button";
import { Icon } from "./icon";
import { SessionLock } from "./session-lock";
import { ReportBug } from "./report-bug";
import { SearchPalette, SidebarSearch } from "./search-palette";
import { DASHBOARD_VERSION } from "@/version";
import { identifyForRum } from "@/lib/rum";
import { notificationText, useNotificationStream, useUnreadNotifications } from "@/lib/notifications";
import { useT } from "@/lib/t";
import { toast } from "@/components/engine";
import { NotificationsPanel } from "./notifications-panel";

/** Everyone sees the release number; the build commit after the "+" (and its -dirty mark) is for Admin and Super admin only. */
const RELEASE_VERSION = DASHBOARD_VERSION.split("+")[0];

const JOBS_ITEMS = [["", "jobsHome"], ["questions", "jobsQuestions"], ["todo", "jobsTodo"]] as const;
const NARROW = "(max-width:900px)";
const narrow = () => matchMedia(NARROW).matches;
const onNarrow = (cb: () => void) => { const m = matchMedia(NARROW); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };

export function Shell({ initialMe, children }: { initialMe: Me; children: ReactNode }) {
  const router = useRouter();
  const forget = useForgetMe();
  const { data, error } = useMe(initialMe);
  const me = data ?? initialMe;
  const t = useTranslations();
  const { L } = useT();
  const pathname = usePathname();
  // Notifications (owner, 2026-11-25, backend #227): the live stream while signed in, and the unread count on the bell. A new one also shows a short toast with Open.
  const live = me.mustChangePassword ? undefined : me.id;
  const unread = useUnreadNotifications(Boolean(live));
  // A new notification also plays a sound unless muted (owner, 2026-12-03): from the live stream, and, where the stream is cut by a proxy,
  // when the unread count goes up. One chime per 5 s, so the stream and the count it refreshes never sound twice.
  const lastChime = useRef(0), seenUnread = useRef<number | null>(null);
  const chime = () => { if (!useUi.getState().notifSound || Date.now() - lastChime.current < 5000) return; lastChime.current = Date.now(); playChime(); };
  useNotificationStream(live, (n) => { chime(); toast(notificationText(L, n), n.link ? { action: L("فتح", "Open"), run: () => router.push(n.link as string) } : {}); });
  useEffect(() => { if (seenUnread.current !== null && unread > seenUnread.current) chime(); seenUnread.current = unread; }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps
  // Real user monitoring: id, login username, user code and role; never the full name, email or phone (src/lib/rum.ts).
  useEffect(() => identifyForRum(me), [me.id, me.username, me.userCode, me.userType]); // eslint-disable-line react-hooks/exhaustive-deps
  // WCAG 2.4.2: each route gets a title from its page heading ("Users - GoldGram"). Kept in sync whenever the heading or the
  // title changes: a language switch re-applies the layout's metadata title ("GoldGram") after the page's heading has rendered.
  // A page with no heading (the sales desk) takes its menu name.
  const leafNow = allLeaves().find((l) => pathname === l.route || pathname.startsWith(l.route + "/"));
  const navTitle = leafNow ? t(`nav.item.${leafNow.id}`) : undefined;
  useEffect(() => {
    const sync = () => {
      const h = document.querySelector("#ws h1, h1")?.textContent?.trim() || navTitle;
      if (h && document.title !== `${h} - GoldGram`) document.title = `${h} - GoldGram`;
    };
    let raf = 0;
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); });
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    sync();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [navTitle]);
  const ui = useUi();
  const [drawer, setDrawer] = useState(false);
  const isNarrow = useSyncExternalStore(onNarrow, narrow, () => false);
  const [palette, setPalette] = useState(false);
  // The notification sheet (bell in the menu header): the person's notifications (NotificationsPanel).
  const [notif, setNotif] = useState(false);
  useEffect(() => { if (!notif) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setNotif(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [notif]);
  // The Admin and the Super admin get What's new from the version label; a dot says there is a version they have not looked at.
  const showLog = canSeeChangelog(me.userType);
  const businessRole = businessRoleOf(me);   // accountant, call center, ... beside "User" (owner, 2026-11-29)
  const [seenLog, setSeenLog] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => { try { setSeenLog(localStorage.getItem(SEEN_KEY)); } catch { setSeenLog(null); } };
    read();
    window.addEventListener("ge-erp:whats-new-seen", read); window.addEventListener("storage", read);
    return () => { window.removeEventListener("ge-erp:whats-new-seen", read); window.removeEventListener("storage", read); };
  }, []);
  const unseenLog = showLog && seenLog !== undefined && unseenCount(seenLog) > 0;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || (e.target as HTMLElement)?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // Hard navigation: drops every in-memory cache with the page.
  const leave = () => { forget(); location.assign(`/${document.documentElement.lang || "en"}/sign-in`); };
  const signOut = async () => { await api("/auth/sign-out", { method: "POST" }).catch(() => {}); leave(); };
  useEffect(() => { window.addEventListener(SESSION_ENDED, leave); return () => window.removeEventListener(SESSION_ENDED, leave); });
  useEffect(() => { if ((error as { status?: number } | null)?.status === 401) leave(); });

  const collapsedNow = () => document.documentElement.classList.contains("sb-collapsed");
  // The collapsed state lives on <html> (set before paint by the head script) and in the saved interface state.
  useEffect(() => { document.documentElement.classList.toggle("sb-collapsed", ui.collapsed); }, [ui.collapsed]);
  // The server draws the sidebar with default open groups; the saved ones are applied right after load. Until then the content is hidden and
  // does not animate (see html:not([data-ready]) in globals.css), so it appears once, already in the saved state.
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.setAttribute("data-ready", "1")));
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => { document.body.classList.toggle("sb-open", drawer); }, [drawer]);
  const toggleSidebar = () => { if (narrow()) setDrawer((d) => !d); else ui.setCollapsed(!collapsedNow()); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSidebar(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the drawer after a navigation
  useEffect(() => { setDrawer(false); if (pathname !== "/sign-in") ui.setLastRoute(pathname); const leaf = allLeaves().find((l) => pathname === l.route || pathname.startsWith(l.route + "/")); if (leaf) ui.recordRecent(me.id, leaf.route);
    // the current item is always visible: opening a page unfolds its section (it can still be folded by hand afterwards)
    const g = NAV.find((n) => n.items.some((i) => pathname === i.route || pathname.startsWith(i.route + "/"))); if (g) useUi.setState((s) => (s.openGroups.includes(g.id) ? s : { openGroups: [...s.openGroups, g.id] })); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const [health, setHealth] = useState<"checking" | "ok" | "bad">("checking");
  useEffect(() => {
    const ping = () => fetch("/api/health", { cache: "no-store" }).then((r) => setHealth(r.ok ? "ok" : "bad")).catch(() => setHealth("bad"));
    ping();
    const timer = setInterval(ping, 30000);
    const off = () => setHealth("bad");
    window.addEventListener("online", ping); window.addEventListener("offline", off);
    return () => { clearInterval(timer); window.removeEventListener("online", ping); window.removeEventListener("offline", off); };
  }, []);

  const groups = NAV.filter((g) => !g.superOnly || isSuper(me)).map((g) => ({ ...g, items: g.items.filter((i) => leafShown(me, i)) })).filter((g) => g.items.length);
  const pins = (ui.pins[me.id] ?? []).map((r) => groups.flatMap((g) => g.items).find((i) => i.route === r)).filter((x) => !!x);
  const todo = useTodo(me);
  const isActive = (route: string) => pathname === route || pathname.startsWith(route + "/");
  const jobsActive = pathname === "/jobs" || pathname.startsWith("/jobs/");
  const open = (id: string) => ui.openGroups.includes(id);
  const allIds = [...groups.map((g) => g.id), ...(JOBS_ENABLED ? ["jobs"] : [])];
  const allOpen = allIds.every(open);
  // On a phone the button opens and closes the drawer (no keyboard there); on a wide screen it folds the sidebar, Ctrl+B.
  const toggleLabel = isNarrow ? t(drawer ? "app.closeMenu" : "app.openMenu") : `${ui.collapsed ? t("app.expand") : t("app.collapse")} (Ctrl+B)`;
  const locale = useLocale();
  const other = locale === "ar" ? "en" : "ar";
  const statusText = health === "ok" ? t("app.statusOk") : health === "bad" ? t("app.statusBad") : t("app.statusChecking");

  const section = (id: string, icon: string, label: string, active: boolean, isOpen: boolean, items: ReactNode) => (
    <div className={`sec ${isOpen ? "open" : ""} ${active ? "has-active" : ""}`} key={id}>
      <ChromeButton kind="sec" aria-expanded={isOpen} title={label}
        onClick={() => { if (ui.collapsed && !narrow()) { ui.setCollapsed(false); if (!isOpen) ui.toggleGroup(id); } else ui.toggleGroup(id); }}>
        <span className="ico"><Icon name={icon} size={19} /></span><span className="name">{label}</span><span className="chev"><Icon name="chev" size={16} /></span>
      </ChromeButton>
      <div className="things"><div inert={!isOpen}><ul>{items}</ul></div></div>
    </div>
  );
  const row = (leaf: { id: string; route: string }) => {
    const label = t(`nav.item.${leaf.id}`), pinned = (ui.pins[me.id] ?? []).includes(leaf.route);
    const pinLabel = `${pinned ? t("app.unpin") : t("app.pin")} ${label}`;
    return (
      <li className="row" key={leaf.route}>
        {/* The link of the page already open goes back to that page's start (owner, 2026-12-02): from /sales/desk?new=draft or an
            opened draft, «مكتب المبيعات» shows the desk again. The page drops a form or record it holds itself (THING_HOME), and the
            address loses its query. */}
        <Link className="thing" href={leaf.route} aria-current={isActive(leaf.route) ? "page" : undefined}
          onClick={(e) => { if (pathname !== leaf.route || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); window.dispatchEvent(new Event(THING_HOME)); router.push(leaf.route); }}>{label}</Link>
        <ChromeButton kind="pin" aria-pressed={pinned} title={pinned ? t("app.unpin") : t("app.pin")} aria-label={pinLabel} onClick={() => { ui.togglePin(me.id, leaf.route); if (!open("pins")) ui.toggleGroup("pins"); }}><Icon name="pin" size={15} /></ChromeButton>
      </li>
    );
  };

  return (
    <>
      <a className="sr-only" href="#ws">{t("shell.skipToContent")}</a>
      {drawer ? <div className="scrim" onClick={() => setDrawer(false)} /> : null}
      {notif ? (
        <>
          <div className="notif-scrim" onClick={() => setNotif(false)} />
          <section id="notif" className="notif" role="dialog" aria-modal="false" aria-labelledby="notif-title">
            <header><h2 id="notif-title">{t("app.notifications.title")}</h2>
              <span className="notif-tools">
                <ChromeButton id="notif-sound" aria-pressed={!ui.notifSound} aria-label={ui.notifSound ? t("app.notifications.mute") : t("app.notifications.unmute")} title={ui.notifSound ? t("app.notifications.mute") : t("app.notifications.unmute")}
                  onClick={() => ui.setNotifSound(!ui.notifSound)}><Icon name={ui.notifSound ? "volume" : "volume-x"} size={16} /></ChromeButton>
                <ChromeButton aria-label={t("app.notifications.close")} title={t("app.notifications.close")} onClick={() => setNotif(false)}><Icon name="x" size={16} /></ChromeButton>
              </span>
            </header>
            <NotificationsPanel onClose={() => setNotif(false)} />
          </section>
        </>
      ) : null}
      <aside id="side"><div className="side-inner">
        <div className="side-head">
          <div className="brand" id="brand"><img className="brand-mark" src="/goldgram-mark.png" alt="" width={32} height={19} />GoldGram</div>
          <ChromeButton id="notif-btn" aria-haspopup="dialog" aria-expanded={notif} title={t("app.notifications.title")} aria-label={unread ? `${t("app.notifications.title")} (${unread})` : t("app.notifications.title")} onClick={() => setNotif((v) => !v)}><Icon name="bell" size={18} />{unread > 0 && <span className="notif-badge" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}</ChromeButton>
          <ChromeButton id="fold-all" title={allOpen ? t("app.foldAll") : t("app.unfoldAll")} aria-label={allOpen ? t("app.foldAll") : t("app.unfoldAll")} onClick={() => ui.setGroups(allOpen ? [] : allIds)}><Icon name={allOpen ? "fold" : "unfold"} /></ChromeButton>
          <ChromeButton id="collapse" title={toggleLabel} aria-label={toggleLabel} onClick={toggleSidebar}><Icon name="panel" /></ChromeButton>
        </div>
        <SidebarSearch me={me} onOpenSheet={() => setPalette(true)} />
        <nav id="nav" aria-label="GoldGram">
          <div className={`sec ${pathname === "/" ? "has-active" : ""}`}>
            <Link className="sec-head" href="/" aria-current={pathname === "/" ? "page" : undefined} title={t("nav.home")}><span className="ico"><Icon name="home" size={19} /></span><span className="name">{t("nav.home")}</span></Link>
          </div>
          {showLog && (
            <div className={`sec ${pathname === "/whats-new" ? "has-active" : ""}`}>
              <Link className="sec-head" id="nav-whats-new" href="/whats-new" aria-current={pathname === "/whats-new" ? "page" : undefined} title={t("app.whatsNew.title")}><span className="ico"><Icon name="sparkle" size={19} /></span><span className="name">{t("app.whatsNew.title")}{unseenLog ? <i className="wn-dot" aria-hidden="true" /> : null}</span></Link>
            </div>
          )}
          {section("pins", "pin", t("nav.pinned"), pins.some((p) => p && isActive(p.route)), open("pins"),
            pins.length ? pins.map((p) => p && row(p)) : <li className="hint">{t("app.pinHint")}</li>)}
          {groups.map((g) => section(g.id, g.icon, t(`nav.group.${g.id}`), g.items.some((i) => isActive(i.route)), open(g.id), g.items.map(row)))}
          {JOBS_ENABLED && <div className="divider" />}
          {JOBS_ENABLED && section("jobs", "jobs", t("nav.jobs"), jobsActive, jobsActive || open("jobs"), JOBS_ITEMS.map(([view, key]) => {
            const href = view ? `/jobs/${view}` : "/jobs";
            const current = view ? pathname === href : pathname === "/jobs";
            return <li key={key}><Link className="thing" href={href} aria-current={current ? "page" : undefined}>{t(`nav.${key}`)}{view === "todo" && todo.count ? <span className="dot">{todo.count}</span> : null}</Link></li>;
          }))}
        </nav>
        <div className="side-foot">
          <div className="foot-top">
          <div className={`status ${health === "ok" ? "ok" : health === "bad" ? "bad" : ""}`} id="status" role="status" aria-live="polite" title={statusText}><i /><div><b>{statusText}</b></div></div>
          <div className="langbar" id="langbar">
            <div className="seg" role="group" aria-label={t("app.language")}>
              <ChromeButton kind="bare" aria-pressed={locale === "ar"} lang="ar" onClick={() => locale !== "ar" && router.replace(pathname + window.location.search, { locale: "ar" })}>العربية</ChromeButton>
              <ChromeButton kind="bare" aria-pressed={locale === "en"} lang="en" onClick={() => locale !== "en" && router.replace(pathname + window.location.search, { locale: "en" })}>English</ChromeButton>
            </div>
            <ChromeButton className="short" title={other === "en" ? "English" : "العربية"} aria-label={other === "en" ? "EN English" : "ع العربية"} onClick={() => router.replace(pathname + window.location.search, { locale: other })}>{other === "en" ? "EN" : "ع"}</ChromeButton>
          </div>
          </div>
          <div className="me" id="me">
            <div className="who"><b>{me.name}</b><small id="me-type">{t(`app.userType.${me.userType}`)}{businessRole ? ` · ${t(`administration.users.roles.${businessRole}`)}` : null}</small>{showLog
              ? <Link className="ver" id="app-version" dir="ltr" href="/whats-new" title={t("app.whatsNew.link")} aria-label={`${t("app.whatsNew.link")} v${DASHBOARD_VERSION}`}>v{DASHBOARD_VERSION}{unseenLog ? <i className="wn-dot" aria-hidden="true" /> : null}</Link>
              : <span className="ver" id="app-version" dir="ltr" title={`GoldGram dashboard ${RELEASE_VERSION}`}>v{RELEASE_VERSION}</span>}</div>
            <span className="actions">
              <ReportBug />
              <Link className="ic-btn" href="/account" title={t("app.myAccount")} aria-label={t("app.myAccount")}><Icon name="profile" /></Link>
              <ChromeButton title={t("app.signOut")} aria-label={t("app.signOut")} onClick={signOut}><Icon name="out" /></ChromeButton>
            </span>
          </div>
        </div>
      </div></aside>
      <div className="main">
        <div className="topbar"><ChromeButton id="trigger" title={toggleLabel} aria-label={toggleLabel} onClick={toggleSidebar}><Icon name="panel" /></ChromeButton></div>
        {me.mustChangePassword || !JOBS_ENABLED ? null : <Suspense><JobBar /></Suspense>}
        <main className="ws" id="ws">
          {me.mustChangePassword ? <ChangePassword forced /> : children}
        </main>
      </div>
      <SearchPalette me={me} open={palette} onClose={() => setPalette(false)} />
      <SessionLock me={me} onSignOut={signOut} />
    </>
  );
}
