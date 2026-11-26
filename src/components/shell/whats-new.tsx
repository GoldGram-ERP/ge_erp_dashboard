"use client";
import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { ButtonLink, Chip, Skeleton } from "@/components/hallmark";
import { useMe } from "@/lib/session";
import { CHANGELOG, SEEN_KEY, canSeeChangelog, latestVersion, type Change } from "@/lib/changelog";
import { findLeaf } from "@/nav/tree";

// What's new, version by version, for the Admin and the Super admin (src/lib/changelog.ts holds the words).
// "Where" is Group > Screen from the real menu names; the button opens that screen.
export function WhatsNewView() {
  const t = useTranslations();
  const w = useTranslations("app.whatsNew");
  const lang = useLocale() === "ar" ? "ar" : "en";
  const router = useRouter();
  const { data: me } = useMe();
  const allowed = canSeeChangelog(me?.userType);

  // Someone who may not see it goes Home; whoever may, has now seen the newest version (the dot in the menu goes).
  useEffect(() => {
    if (!me) return;
    if (!allowed) { router.replace("/"); return; }
    try { localStorage.setItem(SEEN_KEY, latestVersion()); window.dispatchEvent(new Event("ge-erp:whats-new-seen")); } catch { /* private mode: the dot stays */ }
  }, [me, allowed, router]);

  if (!me) return <div className="hallmark mx-auto w-full max-w-[44rem] pt-1" aria-busy="true"><Skeleton lines={6} /></div>;
  if (!allowed) return null;
  const where = (c: Change): string | null => {
    if (!c.route) return null;
    if (c.route === "/") return t("nav.home");
    const leaf = findLeaf(c.route);
    return leaf ? `${t(`nav.group.${leaf.group.id}`)} › ${t(`nav.item.${leaf.id}`)}` : null;
  };
  const tone = (k: string) => (k === "better" ? "lapis" : k === "fixed" ? "malachite" : "gold") as "lapis" | "malachite" | "gold";
  return (
    <div className="hallmark mx-auto flex w-full max-w-[44rem] flex-col gap-5 pt-1">
      <div><h1 className="text-title font-semibold text-label">{w("title")}</h1><p className="meta">{w("sub")}</p></div>
      <div id="whats-new" className="flex flex-col gap-5">
        {CHANGELOG.map((r, i) => (
          <section key={r.version} aria-labelledby={`wn-${r.version}`}>
            <h2 id={`wn-${r.version}`} className="mb-1.5 flex items-center gap-2 px-3 text-body font-semibold text-label"><span dir="ltr">v{r.version}</span>{i === 0 ? <Chip tone="gold">{w("latest")}</Chip> : null}<span dir="ltr" className="meta ms-auto">{r.date}</span></h2>
            <ul className="hm-grp">
              {r.changes.map((c, j) => {
                const place = where(c);
                return (
                  <li data-wn-change className="flex items-start gap-3 px-3 py-2.5" key={j} data-kind={c.kind}>
                    <span data-wn-kind className="mt-0.5 shrink-0"><Chip tone={tone(c.kind)}>{w(`kind.${c.kind}`)}</Chip></span>
                    <div data-wn-text className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <p className="text-body text-label">{c[lang]}</p>
                      {place && <div className="flex flex-wrap items-center gap-2"><span className="meta">{w("where")}: <b className="font-semibold text-secondary">{place}</b></span>{c.route ? <ButtonLink size="sm" variant="soft" href={c.route}>{w("open")}</ButtonLink> : null}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
