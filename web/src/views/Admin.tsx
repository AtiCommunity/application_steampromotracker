/** Statistiques et modération : visibles seulement sur un appareil autorisé par un lien à usage unique. */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminAccountDetail, AdminAccountRow, AdminDevice, AdminOverview, Locale } from "../../../server/src/api.ts";
import { pickLocale } from "../../../server/src/locales.ts";
import type { Api } from "../api/client.ts";
import { BarChart, CountUp, Donut, HBars, LineChart, PALETTE, Sparkline, type Slice } from "../components/AdminCharts.tsx";
import { readAdminPrefs, saveAdminPrefs } from "../device/admin.ts";
import { useDictionary } from "../i18n/useDictionary.ts";
import { translator, type MessageKey, type Translate } from "../i18n/index.ts";

type Tab = "overview" | "activity" | "accounts" | "public" | "views" | "health" | "access";
const TABS: Tab[] = ["overview", "activity", "accounts", "public", "views", "health", "access"];
/** Pictogrammes du menu (décoratifs : le nom de la rubrique est toujours écrit). */
const ICONS: Record<Tab, string> = { overview: "▦", activity: "∿", accounts: "☺", public: "◍", views: "☰", health: "♥", access: "⚿" };
const PERIODS = ["7", "30", "90"];
type Filter = { country?: string; day?: string };

export function Admin({ api, language }: { api: Api; language: string }) {
  const locale: Locale = pickLocale(language.split(","));
  const dictionary = useDictionary(locale);
  const t = useMemo(() => translator(locale), [locale, dictionary]);
  const [ready, setReady] = useState(false);
  const [denied, setDenied] = useState(false);
  // Le lien porte son jeton dans le fragment (jamais envoyé au serveur ni journalisé) : on l'échange puis on l'efface.
  useEffect(() => {
    (async () => {
      const token = location.hash.slice(1);
      if (token) {
        history.replaceState(null, "", location.pathname);
        await api("POST", "/api/admin/enter", { token, label: navigator.userAgent.slice(0, 60) });
      }
      const me = await api("GET", "/api/admin/me");
      // Pas d'accès : la page n'existe pas, on revient au site.
      if (me.ok) setReady(true);
      // Sur le sous-domaine des statistiques, « / » est la page elle-même : on ne boucle pas.
      else if (location.pathname === "/admin") location.replace("/");
      else setDenied(true);
    })();
  }, [api]);
  if (denied) return <main className="page admin"><p className="muted">404</p></main>;
  if (!ready) return <main className="page admin"><p className="muted">{t("admin.loading")}</p></main>;
  return <Dashboard api={api} t={t} locale={locale} />;
}

const dayLabel = (day: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(`${day}T12:00:00Z`));
const country = (code: string, locale: Locale, t: Translate) => {
  if (code === "?") return t("admin.unknown");
  try { return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code; } catch { return code; }
};

function Dashboard({ api, t, locale }: { api: Api; t: Translate; locale: Locale }) {
  const [kept] = useState(() => readAdminPrefs(TABS, PERIODS));
  const [tab, setTab] = useState<Tab>(kept.tab as Tab);
  const [days, setDays] = useState(kept.days);
  useEffect(() => { saveAdminPrefs({ days, tab }); }, [days, tab]);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>({});

  useEffect(() => {
    let current = true;
    api<AdminOverview>("GET", `/api/admin/overview?days=${days}`).then((r) => {
      if (!current) return;
      setFailed(!r.ok);
      if (r.ok) setData(r.data);
    });
    return () => { current = false; };
  }, [api, days]);

  const open = (next: Tab, nextFilter: Filter = {}) => { setFilter(nextFilter); setTab(next); };
  const totals = data?.totals;
  const onCountry = (c: string) => open("accounts", { country: c });
  const onDay = (day: string) => open("accounts", { day });
  return (
    <main className="page admin">
      <div className="admin-layout">
        <nav aria-label={t("admin.title")} className="admin-nav">
          <strong className="admin-nav-title">{t("admin.title")}</strong>
          {TABS.map((id) => (
            <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => open(id)}>
              <span aria-hidden="true">{ICONS[id]}</span>{t(`admin.tab.${id}` as MessageKey)}
            </button>
          ))}
        </nav>
        <div className="admin-content">
          <header className="admin-head">
            <h1>{t(`admin.tab.${tab}` as MessageKey)}</h1>
            <div className="admin-seg" role="group" aria-label={t("admin.period")}>
              {PERIODS.map((d) => (
                <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{t("admin.days", { n: d })}</button>
              ))}
            </div>
          </header>
          {failed && <p role="alert">{t("admin.error")}</p>}
          {!data && !failed && <p className="muted">{t("admin.loading")}</p>}
          {data && tab === "overview" && totals && (
            <>
              <div className="admin-kpis">
                <Kpi label={t("admin.kpi.accounts")} value={totals.accounts} note={t("admin.kpi.newAccounts", { n: totals.newAccounts7 })}
                  action={t("admin.seeChart")} onClick={() => open("accounts")} />
                <Kpi label={t("admin.kpi.active")} value={totals.active1} note={t("admin.kpi.activeRange", { a: totals.active7, b: totals.active30 })}
                  trend={data.daily.map((d) => d.accounts)} action={t("admin.seeChart")} onClick={() => open("activity")} />
                <Kpi label={t("admin.kpi.visitors", { n: days })} value={data.daily.reduce((a, d) => a + d.visitors, 0)} note=""
                  trend={data.daily.map((d) => d.visitors)} action={t("admin.seeChart")} onClick={() => open("activity")} />
                <Kpi label={t("admin.kpi.push")} value={totals.pushDevices} note={t("admin.kpi.pushAccounts", { n: totals.pushAccounts })}
                  action={t("admin.seeChart")} onClick={() => open("public")} />
              </div>
              <div className="admin-main-row">
                <section className="admin-card"><h2>{t("admin.chart.daily")}</h2><Activity data={data} t={t} locale={locale} onPick={onDay} /></section>
                <section className="admin-card">
                  <h2>{t("admin.countries")}</h2><Countries data={data} t={t} locale={locale} onPick={onCountry} />
                  <h2 className="admin-sub">{t("admin.devices.kind")}</h2>
                  <HBars rows={data.devices.map((d) => ({ key: d.key, label: t(d.key === "mobile" ? "admin.device.mobile" : "admin.device.pc"), value: d.hits }))} />
                </section>
              </div>
              <div className="admin-three">
                <section className="admin-card"><h2>{t("admin.tab.views")}</h2><Views data={data} t={t} /></section>
                <section className="admin-card"><h2>{t("admin.tab.health")}</h2><HealthSummary data={data} t={t} /></section>
                <section className="admin-card"><h2>{t("admin.recent")}</h2><Recent api={api} t={t} locale={locale} onOpen={() => open("accounts")} /></section>
              </div>
            </>
          )}
          {data && tab === "activity" && (
            <section className="admin-card"><h2>{t("admin.chart.daily")}</h2><Activity data={data} t={t} locale={locale} onPick={onDay} /></section>
          )}
          {data && tab === "public" && (
            <div className="admin-two">
              <section className="admin-card"><h2>{t("admin.countries")}</h2><p className="muted">{t("admin.countries.hint")}</p>
                <Countries data={data} t={t} locale={locale} onPick={onCountry} /></section>
              <section className="admin-card"><h2>{t("admin.locales")}</h2>
                <Donut slices={data.locales.map((l) => ({ key: l.key, label: l.key === "?" ? t("admin.unknown") : l.key.toUpperCase(), value: l.hits }))} /></section>
              <section className="admin-card"><h2>{t("admin.devices.kind")}</h2><Devices data={data} t={t} /></section>
            </div>
          )}
          {data && tab === "views" && (
            <>
              <section className="admin-card"><h2>{t("admin.chart.views")}</h2><ViewsOverTime data={data} t={t} locale={locale} />
                <p className="muted">{t("admin.chart.viewsHint")}</p></section>
              <section className="admin-card"><h2>{t("admin.tab.views")}</h2><Views data={data} t={t} /></section>
            </>
          )}
          {data && tab === "health" && (
            <section className="admin-card"><h2>{t("admin.tab.health")}</h2><p className="muted">{t("admin.health.hint")}</p>
              {data.status.length === 0 ? <p>{t("admin.health.none")}</p> : (
                <ul>{data.status.map((s) => <li key={s.day + s.key}>{dayLabel(s.day, locale)} · {t(s.key === "429" ? "admin.health.429" : "admin.health.5xx")} : <strong>{s.hits}</strong></li>)}</ul>
              )}
            </section>
          )}
          {tab === "accounts" && <Accounts api={api} t={t} locale={locale} filter={filter} setFilter={setFilter} />}
          {tab === "access" && <Access api={api} t={t} locale={locale} />}
        </div>
      </div>
    </main>
  );
}

function Devices({ data, t }: { data: AdminOverview; t: Translate }) {
  return <Donut slices={data.devices.map((d) => ({ key: d.key, label: t(d.key === "mobile" ? "admin.device.mobile" : "admin.device.pc"), value: d.hits }))} />;
}

function HealthSummary({ data, t }: { data: AdminOverview; t: Translate }) {
  const sum = (key: string) => data.status.filter((s) => s.key === key).reduce((a, s) => a + s.hits, 0);
  const errors = sum("5xx");
  const limits = sum("429");
  return (
    <>
      <p><span className="muted">{t("admin.health.5xx")}</span> <strong>{errors}</strong><br /><span className="muted">{t("admin.health.429")}</span> <strong>{limits}</strong></p>
      <p className="muted">{errors + limits === 0 ? t("admin.health.none") : t("admin.health.hint")}</p>
    </>
  );
}

function Recent({ api, t, locale, onOpen }: { api: Api; t: Translate; locale: Locale; onOpen(): void }) {
  const [rows, setRows] = useState<AdminAccountRow[] | null>(null);
  useEffect(() => { void api<{ accounts: AdminAccountRow[] }>("GET", "/api/admin/accounts").then((r) => r.ok && setRows(r.data.accounts.slice(0, 4))); }, [api]);
  return (
    <>
      {rows?.length === 0 && <p className="muted">{t("admin.accounts.none")}</p>}
      <ul className="admin-list">
        {rows?.map((a) => (
          <li key={a.id}><span><strong>{a.personaName ?? `#${a.id}`}</strong>
            <small>{a.lastSeen ? t("admin.accounts.lastSeen", { day: dayLabel(a.lastSeen, locale) }) : t("admin.accounts.never")} · {country(a.country, locale, t)}</small></span></li>
        ))}
      </ul>
      <button type="button" className="link-button" onClick={onOpen}>{t("admin.recent.all")}</button>
    </>
  );
}

function Kpi({ label, value, note, action, onClick, trend }: { label: string; value: number; note: string; action: string; onClick(): void; trend?: number[] }) {
  return (
    <button type="button" className="admin-kpi" onClick={onClick}>
      <span>{label}</span><strong><CountUp value={value} /></strong><small>{note}</small>{trend && <Sparkline values={trend} />}<u>{action}</u>
    </button>
  );
}

function Activity({ data, t, locale, onPick }: { data: AdminOverview; t: Translate; locale: Locale; onPick(day: string): void }) {
  const bars = data.daily.map((d) => ({ key: d.day, label: dayLabel(d.day, locale), values: [d.accounts, d.visitors],
    detail: t("admin.chart.day", { day: dayLabel(d.day, locale), accounts: d.accounts, visitors: d.visitors }) }));
  return (
    <>
      <p className="admin-legend"><span className="admin-dot" style={{ background: "var(--accent)" }} />{t("admin.chart.accounts")}
        <span className="admin-dot" style={{ background: "var(--vert-franc)" }} />{t("admin.chart.visitors")}</p>
      <BarChart bars={bars} colors={["var(--accent)", "var(--vert-franc)"]} onPick={onPick} pickLabel={t("admin.chart.seeAccounts")} empty={t("admin.chart.empty")} />
      <p className="muted">{t("admin.chart.hint")}</p>
    </>
  );
}

function Countries({ data, t, locale, onPick }: { data: AdminOverview; t: Translate; locale: Locale; onPick(code: string): void }) {
  const top = data.countries.slice(0, 5).map((c) => ({ key: c.key, label: country(c.key, locale, t), value: c.hits }));
  const rest = data.countries.slice(5).reduce((a, c) => a + c.hits, 0);
  const slices: Slice[] = rest > 0 ? [...top, { key: "…", label: "…", value: rest }] : top;
  return <Donut slices={slices} onPick={(key) => key !== "?" && key !== "…" && onPick(key)} />;
}

function ViewsOverTime({ data, t, locale }: { data: AdminOverview; t: Translate; locale: Locale }) {
  const days = data.daily.map((d) => ({ key: d.day, label: dayLabel(d.day, locale) }));
  const lines = data.views.map((v, i) => ({
    key: v.key, label: t(`admin.view.${v.key}` as MessageKey), color: PALETTE[i % PALETTE.length]!,
    values: days.map((d) => data.viewsDaily.find((r) => r.day === d.key && r.key === v.key)?.hits ?? 0),
  }));
  return <LineChart days={days} lines={lines} empty={t("admin.chart.empty")} label={t("admin.chart.views")} />;
}

function Views({ data, t }: { data: AdminOverview; t: Translate }) {
  return <HBars rows={data.views.map((v) => ({ key: v.key, label: t(`admin.view.${v.key}` as MessageKey), value: v.hits }))} />;
}

function Accounts({ api, t, locale, filter, setFilter }: { api: Api; t: Translate; locale: Locale; filter: Filter; setFilter(f: Filter): void }) {
  const [rows, setRows] = useState<AdminAccountRow[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const query = new URLSearchParams(filter as Record<string, string>).toString();
    void api<{ accounts: AdminAccountRow[] }>("GET", `/api/admin/accounts${query ? `?${query}` : ""}`).then((r) => r.ok && setRows(r.data.accounts));
  }, [api, filter, version]);
  const what = [filter.country && country(filter.country, locale, t), filter.day && dayLabel(filter.day, locale)].filter(Boolean).join(" · ");
  return (
    <div className="admin-accounts">
      <section className="admin-card">
        <h2>{t("admin.tab.accounts")}{rows ? ` (${rows.length})` : ""}</h2>
        {what && <p>{t("admin.accounts.filter", { what })} <button type="button" className="link-button" onClick={() => setFilter({})}>{t("admin.accounts.clear")}</button></p>}
        {rows?.length === 0 && <p className="muted">{t("admin.accounts.none")}</p>}
        <ul className="admin-list">
          {rows?.map((a) => (
            <li key={a.id}>
              <button type="button" aria-pressed={selected === a.id} onClick={() => setSelected(a.id)}>
                <strong>{a.personaName ?? `#${a.id}`}</strong>
                {a.disabled && <em> · {t("admin.accounts.disabled")}</em>}
                <small>{a.lastSeen ? t("admin.accounts.lastSeen", { day: dayLabel(a.lastSeen, locale) }) : t("admin.accounts.never")} · {country(a.country, locale, t)} · {a.devices}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {selected !== null && <AccountPanel api={api} t={t} locale={locale} id={selected} onClose={() => setSelected(null)} onChanged={() => setVersion((v) => v + 1)} />}
    </div>
  );
}

function AccountPanel({ api, t, locale, id, onClose, onChanged }: { api: Api; t: Translate; locale: Locale; id: number; onClose(): void; onChanged(): void }) {
  const [account, setAccount] = useState<AdminAccountDetail | null>(null);
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => { void api<AdminAccountDetail>("GET", `/api/admin/accounts/${id}`).then((r) => r.ok && setAccount(r.data)); }, [api, id]);
  useEffect(() => { setAccount(null); setConfirm(false); load(); }, [load]);
  if (!account) return <aside className="admin-card admin-side"><p className="muted">{t("admin.loading")}</p></aside>;
  const flag = (v: boolean) => t(v ? "admin.on" : "admin.off");
  const toggle = async () => {
    if (!confirm) return setConfirm(true);
    await api("POST", `/api/admin/accounts/${id}/${account.disabled ? "enable" : "disable"}`);
    setConfirm(false);
    load();
    onChanged();
  };
  const bars = account.visits.map((v) => ({ key: v.day, label: dayLabel(v.day, locale), values: [v.hits], detail: `${dayLabel(v.day, locale)} · ${v.hits}` }));
  return (
    <aside className="admin-card admin-side">
      <h2>{account.personaName ?? `#${account.id}`}</h2>
      <p className="muted">{t("admin.account.steamid", { id: account.steamid })} · {t("admin.account.created", { day: dayLabel(account.createdAt.slice(0, 10), locale) })} · {country(account.country, locale, t)} · {account.locale}</p>
      <h3>{t("admin.account.visits")}</h3>
      <BarChart bars={bars} colors={["var(--accent)"]} empty={t("admin.chart.empty")} />
      <h3>{t("admin.account.views")}</h3>
      <HBars rows={account.views.map((v) => ({ key: v.key, label: t(`admin.view.${v.key}` as MessageKey), value: v.hits }))} />
      <h3>{t("admin.account.devices")}</h3>
      <ul>{account.sessions.map((s, i) => <li key={i}>{s.name ?? "?"} · {t(`admin.account.notif.${s.notifications}` as MessageKey)}</li>)}</ul>
      <p className="muted">{t("admin.account.alerts", { follow: flag(account.notify.follow), wishlist: flag(account.notify.wishlist), taste: flag(account.notify.taste), hour: account.notify.hour })}</p>
      <div className="admin-actions">
        <button type="button" className="button" onClick={() => void toggle()}>
          {confirm ? t("admin.account.confirm") : t(account.disabled ? "admin.account.enable" : "admin.account.disable")}
        </button>
        <button type="button" className="button" onClick={onClose}>{t("admin.account.close")}</button>
      </div>
    </aside>
  );
}

function Access({ api, t, locale }: { api: Api; t: Translate; locale: Locale }) {
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const load = useCallback(() => { void api<{ devices: AdminDevice[] }>("GET", "/api/admin/devices").then((r) => r.ok && setDevices(r.data.devices)); }, [api]);
  useEffect(load, [load]);
  const remove = async (device: AdminDevice) => {
    await api("DELETE", `/api/admin/devices/${device.id}`);
    // Sur le sous-domaine des statistiques, on retourne au site principal (adresse donnée par la balise), jamais à ce sous-domaine.
    if (device.current) location.replace(document.querySelector<HTMLMetaElement>("meta[name=spt-admin]")?.content || "/");
    else load();
  };
  return (
    <section className="admin-card"><h2>{t("admin.tab.access")}</h2><p className="muted">{t("admin.access.hint")}</p>
      <ul className="admin-list">
        {devices.map((d) => (
          <li key={d.id}><span><strong>{d.label ?? "?"}</strong>{d.current && <em> · {t("admin.access.current")}</em>}
            <small>{d.lastSeenAt ? t("admin.access.lastSeen", { day: dayLabel(d.lastSeenAt.slice(0, 10), locale) }) : ""}</small></span>
            <button type="button" className="button" onClick={() => void remove(d)}>{d.current ? t("admin.leave") : t("admin.access.remove")}</button></li>
        ))}
      </ul>
    </section>
  );
}
