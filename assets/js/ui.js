// Shared UI: a tiny DOM builder (text only — never innerHTML), page shell, stepped shapes,
// avatars, member popup, motion. All sheet values reach the DOM through textContent.
import { STROKE, BRAND, BRAND_COLOR, BRAND_STEPS } from "./icons.js";
import { loadData, photoURL } from "./data.js";

const SVG_NS = "http://www.w3.org/2000/svg";
export const MAIN = "#ae1212";
export const JAZZ = ["#ae1212", "#c9261a", "#e2451f", "#f36d2a", "#ffa14a"];

/* ───────────────────────────── DOM builder ───────────────────────────── */
const SAFE_ATTRS = new Set(["class", "id", "type", "role", "title", "alt", "loading", "decoding", "width", "height",
  "aria-label", "aria-current", "aria-hidden", "aria-expanded", "aria-controls", "aria-live", "aria-pressed", "aria-busy",
  "tabindex", "data-i", "data-fac", "rel", "target", "for", "name", "value", "datetime", "hidden", "crossorigin", "referrerpolicy"]);

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "text") el.textContent = String(v);
    else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "style") for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k === "href") el.setAttribute("href", v); // callers pass internal paths or links that passed safeLink()
    else if (k === "src") el.setAttribute("src", v);
    else if (SAFE_ATTRS.has(k)) el.setAttribute(k, v === true ? "" : String(v));
    else throw new Error(`attribute not allowed: ${k}`);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function icon(name, cls = "size-5") {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", cls);
  s.setAttribute("aria-hidden", "true");
  if (BRAND[name]) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", BRAND[name]);
    p.setAttribute("fill", "currentColor");
    s.append(p);
    return s;
  }
  s.setAttribute("fill", "none");
  s.setAttribute("stroke", "currentColor");
  s.setAttribute("stroke-width", "1.8");
  s.setAttribute("stroke-linecap", "round");
  s.setAttribute("stroke-linejoin", "round");
  for (const d of STROKE[name] || []) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    s.append(p);
  }
  return s;
}

/* ───────────────────────────── colours ───────────────────────────── */
export function mix(hex, to, t) {
  const a = hex.match(/\w\w/g).map((x) => parseInt(x, 16));
  const b = to.match(/\w\w/g).map((x) => parseInt(x, 16));
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export function isLight(hex) {
  const [r, g, b] = hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}
export const partySteps = (c) => [mix(c, "#ffffff", 0.18), mix(c, "#ffffff", 0.38), mix(c, "#ffffff", 0.6)];

/* ───────────────────────────── stepped shapes ───────────────────────────── */
// Concentric wobbly blobs, biggest first, each a flat colour step (the site's signature shape).
export function steps({ size = 260, colors = JAZZ.slice(1, 4), corner = "br", cls = "" } = {}) {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", `0 0 ${size} ${size}`);
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", `pointer-events-none absolute ${cls}`);
  const cx = corner.includes("r") ? size : 0;
  const cy = corner.includes("b") ? size : 0;
  const r0 = size * 0.92, dr = size * 0.26;
  colors.forEach((c, i) => {
    const R = r0 - i * dr;
    if (R <= 0) return;
    const pts = [];
    for (let k = 0; k < 48; k++) {
      const a = (2 * Math.PI * k) / 48;
      const rr = R * (1 + 0.06 * Math.sin(5 * a + i) + 0.04 * Math.cos(3 * a - i));
      pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * 0.92 * Math.sin(a)).toFixed(1)}`);
    }
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", `M${pts.join(" L")} Z`);
    p.setAttribute("fill", c);
    p.setAttribute("class", "step-band");
    p.style.setProperty("--i", String(i));
    s.append(p);
  });
  return s;
}

export function squares() {
  return h("span", { class: "inline-flex gap-1", "aria-hidden": "true" },
    ...[JAZZ[0], JAZZ[2], JAZZ[4]].map((c) => h("span", { class: "size-2.5 rounded-[3px]", style: { "background-color": c } })));
}

export function heading(title, right) {
  return h("div", { class: "mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2" },
    h("h2", { class: "flex items-center gap-3 font-head text-[22px] font-semibold text-ink md:text-[28px]" }, squares(), title),
    right || null);
}

/* ───────────────────────────── dates ───────────────────────────── */
const DF = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
const DL = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
const DP = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
const asDate = (iso) => new Date(`${iso}T12:00:00+07:00`);
export const fmtDate = (iso) => (iso ? DF.format(asDate(iso)) : "");
export const fmtLong = (iso) => (iso ? DL.format(asDate(iso)) : "");
export function dateParts(iso) {
  const parts = DP.formatToParts(asDate(iso));
  const yy = String(asDate(iso).getFullYear() + 543).slice(2);
  return { day: parts.find((p) => p.type === "day").value, sub: `${parts.find((p) => p.type === "month").value} ${yy}` };
}

/* ───────────────────────────── avatars ───────────────────────────── */
const LEAD = /^[เแโใไ]/;
const initial = (name) => { const n = name.replace(/\s/g, ""); return (LEAD.test(n) ? n[1] : n[0]) || "?"; };

export function avatar(person, color = MAIN, cls = "size-16", folder = "candidates") {
  const wrap = h("span", { class: `@container relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full ${cls}`,
    style: { "background-color": mix(color, "#ffffff", 0.82), color } });
  const fallback = () => wrap.replaceChildren(h("span", { class: "font-head text-[42cqw] font-semibold leading-none", "aria-hidden": "true",
    text: initial(person.name) }));
  if (person.photo_file) {
    // crossorigin: the data server only answers requests that carry our site's Origin header
    const img = h("img", { src: photoURL(person.photo_file), alt: "", loading: "lazy", decoding: "async",
      crossorigin: "anonymous", referrerpolicy: "no-referrer", class: "absolute inset-0 size-full object-cover object-top grayscale" }); // pinned + top: keeps the face in a tall or background-removed photo
    img.addEventListener("error", fallback, { once: true });
    wrap.append(img);
  } else fallback();
  return wrap;
}

// Party mark: the logo from the sheet filling a white circle (cover — a square logo fits best; kept in colour,
// a logo is not a face), or the party's short name on a circle of the party colour when there is no logo
// or it fails to load.
// The white ring keeps the short-name circle visible on the party-colour heroes.
export function partyLogo(p, cls = "size-12") {
  const wrap = h("span", { class: `@container inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ring-white ${cls}` });
  const fallback = () => {
    wrap.style.backgroundColor = p.color;
    wrap.replaceChildren(h("span", { class: `font-head text-[34cqw] font-semibold leading-none ${isLight(p.color) ? "text-ink" : "text-white"}`,
      "aria-hidden": "true", text: p.short_name || initial(p.name) }));
  };
  if (p.logo_file) {
    const img = h("img", { src: photoURL(p.logo_file), alt: "", loading: "lazy", decoding: "async",
      crossorigin: "anonymous", referrerpolicy: "no-referrer", class: "size-full object-cover" });
    img.addEventListener("error", fallback, { once: true });
    wrap.append(img);
  } else fallback();
  return wrap;
}

/* ───────────────────────────── page shell ───────────────────────────── */
const NAV = [["index", "ภาพรวม", "./"], ["party", "รายพรรค", "party"], ["council", "สภานักศึกษา", "council"],
  ["schedule", "กำหนดการ", "schedule"], ["news", "ประกาศ", "news"]];

export function getTrack() {
  return new URLSearchParams(location.search).get("track") === "council" ? "council" : "exec";
}
export const withTrack = (file, track) => (track === "council" ? `${file}?track=council` : file);

function header(settings, active, track) {
  const navActive = (k) => k === active;
  const links = NAV.map(([k, label, href]) => h("a", { href, class: "nav-link", "aria-current": navActive(k) ? "page" : null, text: label }));
  const cta = settings.apply_status ? h("a", { href: "apply", class: "inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-main transition hover:-translate-y-0.5 hover:shadow-lg" },
    h("span", { class: "size-2 animate-pulse rounded-full bg-main" }), settings.apply_status) : null;

  const panel = h("div", { id: "mnav", class: "mnav", hidden: true },
    h("nav", { class: "flex flex-col gap-1 p-4", "aria-label": "เมนูหลัก (มือถือ)" },
      ...NAV.map(([k, label, href]) => h("a", { href, class: "rounded-xl px-4 py-3 font-head text-lg font-medium text-ink hover:bg-soft aria-[current=page]:bg-soft aria-[current=page]:text-main",
        "aria-current": k === active ? "page" : null, text: label })),
      cta ? h("a", { href: "apply", class: "mt-2 rounded-full bg-main px-4 py-3 text-center font-semibold text-white", text: settings.apply_status }) : null));
  const burger = h("button", { type: "button", class: "grid size-11 place-items-center rounded-full text-white hover:bg-white/10 md:hidden",
    "aria-label": "เปิดเมนู", "aria-expanded": "false", "aria-controls": "mnav" }, icon("menu", "size-6"));
  burger.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open;
    burger.setAttribute("aria-expanded", String(open));
    burger.replaceChildren(icon(open ? "close" : "menu", "size-6"));
  });

  return h("header", { class: "sticky top-0 z-40 bg-main text-white shadow-[0_1px_0_rgba(0,0,0,.08)]" },
    h("div", { class: "mx-auto flex h-16 max-w-[1240px] items-center gap-2 px-5 md:h-[72px] md:gap-4 md:px-8" },
      h("a", { href: "./", class: "flex min-w-0 items-center gap-3" },
        logos("size-9 md:size-11", true),
        h("span", { class: "min-w-0 leading-tight" },
          h("span", { class: "block truncate font-head text-base font-semibold sm:text-lg md:text-xl", text: settings.site_title || "เลือกตั้งนักศึกษา" }),
          h("span", { class: "block truncate text-xs text-white/80", text: settings.org_name || "" }))),
      h("nav", { class: "ml-auto hidden items-center gap-1 md:flex", "aria-label": "เมนูหลัก" }, ...links, cta ? h("span", { class: "ml-2" }, cta) : null),
      h("span", { class: "ml-auto md:hidden" }, burger)),
    panel);
}

// SO + student council marks, side by side (same height, both round).
// tight: overlap them on phones so the site name keeps its width in the header.
function logos(size, tight = false) {
  const img = (src, alt, cls) => h("img", { src, alt, width: "64", height: "64", decoding: "async", class: `${size} shrink-0 rounded-full ${cls}` });
  return h("span", { class: `flex shrink-0 items-center ${tight ? "-space-x-2 md:space-x-0 md:gap-1.5" : "gap-1.5"}` },
    img("assets/img/so-logo.webp", "ตราองค์การนักศึกษา", "bg-white object-contain p-0.5"),
    img("assets/img/council-logo.webp", "ตราสภานักศึกษา", "object-cover ring-1 ring-white/40"));
}

function footer() {
  return h("footer", { class: "mt-20 bg-[#171717] text-white" },
    h("div", { class: "mx-auto flex max-w-[1240px] flex-col gap-5 px-5 py-10 sm:flex-row sm:items-center md:px-8" },
      logos("size-14"),
      h("div", {},
        h("p", { class: "font-medium", text: "คณะกรรมการการเลือกตั้ง (กกต.) มจพ. วิทยาเขตปราจีนบุรี" }),
        h("p", { class: "mt-1 text-sm text-white/60", text: "ข้อมูลอัปเดตโดย กกต. · ไม่แสดงผลคะแนน" }))));
}

// Exec / council switch + underline tabs (same pattern as the Figma design)
export function subnav(track, current) {
  const sw = h("div", { class: "inline-flex rounded-full bg-[#f1f1f1] p-1", role: "group", "aria-label": "ประเภทการเลือกตั้ง" },
    ...[["exec", "คณะกรรมการบริหาร", "./"], ["council", "สภานักศึกษา", "council"]].map(([k, label, href]) =>
      h("a", { href, "aria-current": k === track ? "page" : null,
        class: "rounded-full px-4 py-2 text-sm font-medium text-[#555] transition aria-[current=page]:bg-main aria-[current=page]:text-white aria-[current=page]:shadow md:px-5", text: label })));
  const tabs = track === "council"
    ? [["overview", "ภาพรวม", "council"], ["list", "รายชื่อผู้สมัคร", "candidates"], ["schedule", "กำหนดการ", "schedule?track=council"], ["news", "ประกาศ", "news?track=council"]]
    : [["overview", "ภาพรวม", "./"], ["party", "รายพรรค", "party"], ["schedule", "กำหนดการ", "schedule"], ["news", "ประกาศ", "news"]];
  return h("div", { class: "mb-8 flex flex-col gap-5" }, h("div", {}, sw),
    h("nav", { class: "no-scrollbar -mx-5 flex gap-6 overflow-x-auto border-b border-[#ececec] px-5 md:mx-0 md:px-0", "aria-label": "หัวข้อ" },
      ...tabs.map(([k, label, href]) => h("a", { href, "aria-current": k === current ? "page" : null,
        class: "-mb-px shrink-0 border-b-2 border-transparent pb-3 text-[15px] font-medium text-[#777] transition hover:text-ink aria-[current=page]:border-main aria-[current=page]:font-semibold aria-[current=page]:text-main", text: label }))));
}

export function pageHero({ kicker, title, sub, colors = JAZZ.slice(1, 5), bg = MAIN, extra = null, big = false, mark = null }) {
  const ink = isLight(bg) ? "text-ink" : "text-white";
  return h("section", { class: `reveal relative isolate overflow-hidden rounded-[28px] ${ink} ${big ? "min-h-[300px]" : ""}`, style: { "background-color": bg } },
    steps({ size: big ? 520 : 420, colors, corner: "br", cls: `-z-10 ${big ? "-right-10 -bottom-24 w-[110%] max-w-[620px] md:w-[620px]" : "-right-6 -bottom-16 w-[80%] max-w-[480px] md:w-[480px]"}` }),
    h("div", { class: "relative p-7 md:p-12" },
      mark ? h("div", { class: "mb-5" }, mark) : null,
      kicker ? h("p", { class: "text-sm font-medium opacity-90 md:text-base", text: kicker }) : null,
      h("h1", { class: `mt-2 font-head font-semibold leading-[1.15] [word-break:keep-all] ${big ? "text-4xl md:text-6xl" : "text-3xl md:text-5xl"}` },
        ...[].concat(title).map((line) => h("span", { class: "block", text: line }))),
      sub ? h("p", { class: "mt-3 max-w-[60ch] text-pretty opacity-90", text: sub }) : null,
      extra));
}

export function card(cls = "", ...kids) {
  return h("div", { class: `rounded-[20px] border border-[#ececec] bg-white ${cls}` }, ...kids);
}

export function arrowLink(href, label, cls = "text-main") {
  return h("a", { href, class: `group inline-flex items-center gap-1 text-sm font-semibold ${cls}` }, label,
    icon("arrow", "size-4 transition group-hover:translate-x-1"));
}

/* ───────────────────────────── shared blocks ───────────────────────────── */
const STATUS_CLS = { "เสร็จแล้ว": "bg-ink text-white", "ตอนนี้": "bg-main text-white", "รอประกาศ": "bg-[#f1f1f1] text-[#666]" };

export function timeline(rows, { compact = false } = {}) {
  const list = h("ol", { class: "relative" });
  rows.forEach((r, i) => {
    const now = r.status === "ตอนนี้", done = r.status === "เสร็จแล้ว";
    let big = "รอ", small = "ประกาศ";
    if (r.date) ({ day: big, sub: small } = dateParts(r.date));
    else if (r.date_text) { const m = /(\d+)/.exec(r.date_text); big = m ? m[1] : "—"; small = m ? r.date_text.replace(/^.*?\d+\s*/, "") || "วัน" : r.date_text; }
    if (compact) {
      const last = i === rows.length - 1;
      list.append(h("li", { class: `reveal relative flex gap-4 ${last ? "" : "pb-7"} ${last ? "" : "before:absolute before:top-8 before:bottom-1 before:left-[11px] before:w-0.5 before:bg-[#ececec]"}` },
        h("span", { class: `relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${done ? "bg-ink text-white" : now ? "bg-main ring-4 ring-soft" : "border-2 border-[#ddd] bg-white"}` }, done ? icon("check", "size-3.5") : null),
        h("div", { class: `min-w-0 flex-1 ${now ? "rounded-2xl bg-soft p-4" : ""}` },
          h("p", { class: `text-xs ${now ? "font-semibold text-main" : "text-[#888]"}`, text: now ? `ตอนนี้ · ${r.date ? fmtDate(r.date) : r.date_text || ""}` : r.date ? fmtDate(r.date) : r.date_text || "รอประกาศ" }),
          h("p", { class: "mt-1 text-pretty text-[15px] font-medium leading-snug text-ink", text: r.title }),
          now && r.detail ? h("p", { class: "mt-2 text-pretty text-sm leading-relaxed text-[#666]", text: r.detail }) : null)));
      return;
    }
    list.append(h("li", { class: "reveal flex gap-4 pb-4 md:gap-5" },
      h("div", { class: "flex flex-col items-center" },
        h("div", { class: `relative grid size-16 shrink-0 place-content-center overflow-hidden rounded-[18px] text-center md:size-[84px] ${done ? "bg-ink text-white" : now ? "bg-main text-white" : "bg-[#f4f4f4] text-[#777]"}` },
          now ? steps({ size: 84, colors: JAZZ.slice(1, 4), cls: "inset-0 size-full" }) : null,
          h("span", { class: "relative font-head text-2xl font-semibold leading-none md:text-[28px]", text: big }),
          h("span", { class: "relative mt-1 text-[11px] font-medium md:text-xs", text: small })),
        i < rows.length - 1 ? h("span", { class: "mt-2 w-0.5 flex-1 bg-[#e6e6e6]" }) : null),
      h("div", { class: `mb-1 flex-1 rounded-2xl p-4 md:p-5 ${now ? "bg-soft" : "border border-[#ececec] bg-white"}` },
        h("span", { class: `inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLS[r.status]}`, text: r.status }),
        h("h3", { class: "mt-2 font-head text-lg font-semibold text-ink md:text-[22px]", text: r.title }),
        r.detail ? h("p", { class: "mt-1 text-sm leading-relaxed text-[#666]", text: r.detail }) : null)));
  });
  return list;
}

export function newsItem(a, { compact = false } = {}) {
  const link = a.pdf_url;
  const label = link && (link.includes("drive.google.com") || /\.pdf($|\?)/i.test(link)) ? "เปิด PDF" : "เปิดไฟล์";
  // pill sits on the right from sm up, under the text on phones so the title keeps its width
  const pill = (where) => link
    ? h("span", { class: `${where} shrink-0 items-center gap-1.5 rounded-full bg-soft px-3 py-1 text-xs font-semibold text-main transition group-hover:bg-main group-hover:text-white`, "aria-hidden": "true" },
        icon("doc", "size-3.5"), label, icon("external", "size-3.5"))
    : h("span", { class: `${where} shrink-0 rounded-full bg-[#f1f1f1] px-2.5 py-0.5 text-xs text-[#888]`, text: "ยังไม่มีไฟล์" });
  const inner = [
    h("span", { class: "grid size-11 shrink-0 place-items-center rounded-xl bg-soft text-main" }, icon("doc", "size-5")),
    h("div", { class: "min-w-0 flex-1" },
      h("p", { class: "font-semibold text-ink", text: `ประกาศ กกต. ที่ ${a.number}` }),
      h("p", { class: `mt-0.5 text-pretty text-sm text-[#666] ${compact ? "line-clamp-2" : ""}`, text: a.title }),
      h("p", { class: "mt-1 text-xs text-[#999]", text: [a.date ? fmtDate(a.date) : "", compact ? "" : a.category].filter(Boolean).join(" · ") }),
      !compact && a.summary ? h("p", { class: "mt-2 text-sm text-[#555]", text: a.summary }) : null,
      h("div", { class: "mt-3 sm:hidden" }, pill("inline-flex"))),
    pill("hidden sm:inline-flex"),
  ];
  const cls = "group flex items-start gap-4 py-4";
  return link ? h("a", { href: link, target: "_blank", rel: "noopener noreferrer", class: `${cls} -mx-2 rounded-xl px-2 transition hover:bg-[#fafafa]`,
    "aria-label": `เปิดประกาศ ${a.number} (เปิดแท็บใหม่)` }, ...inner) : h("div", { class: cls }, ...inner);
}

export function channelTile(platform, label, url, sub) {
  const col = BRAND_COLOR[platform] || MAIN;
  return h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "reveal tile group relative isolate flex min-h-[140px] flex-col justify-between overflow-hidden rounded-[20px] p-5 text-white transition hover:-translate-y-1 hover:shadow-xl",
    style: { "background-color": col }, "aria-label": `${sub || platform}: ${label} (เปิดแท็บใหม่)` },
    steps({ size: 130, colors: BRAND_STEPS[platform] || partySteps(col), cls: "-z-10 right-0 bottom-0 size-[130px] transition duration-500 group-hover:scale-110 origin-bottom-right" }),
    h("div", { class: "flex items-center gap-3" }, icon(platform, "size-7"),
      h("span", { class: "text-sm opacity-90", text: sub || platform }),
      h("span", { class: "ml-auto transition group-hover:translate-x-1" }, icon("arrow", "size-5"))),
    h("p", { class: "mt-6 font-head text-lg font-semibold leading-snug", text: label }));
}

/* ───────────────────────────── person popup ───────────────────────────── */
let dlg;
export function openPeople(people, start, { color = MAIN, chip = "", folder = "candidates" } = {}) {
  if (!dlg) {
    dlg = h("dialog", { class: "person-dialog", "aria-label": "ข้อมูลผู้สมัคร" });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") dlg.querySelector("[data-i='next']")?.click();
      if (e.key === "ArrowLeft") dlg.querySelector("[data-i='prev']")?.click();
    });
    document.body.append(dlg);
  }
  const show = (i) => {
    const p = people[i];
    const prev = people[i - 1], next = people[i + 1];
    const fact = (k, v) => h("div", { class: "flex items-center justify-between gap-4 rounded-xl bg-[#f6f6f6] px-4 py-3" },
      h("span", { class: "shrink-0 text-sm text-[#888]", text: k }), h("span", { class: "text-right font-semibold text-ink", text: v }));
    const navBtn = (q, dir) => q
      ? h("button", { type: "button", "data-i": dir, class: `flex-1 truncate rounded-full px-4 py-3 text-sm font-semibold transition ${dir === "next" ? "text-white hover:brightness-110" : "border border-[#ddd] text-ink hover:bg-[#f6f6f6]"}`,
          style: dir === "next" ? { "background-color": color } : {}, on: { click: () => show(i + (dir === "next" ? 1 : -1)) },
          text: dir === "next" ? `${q.no} ${q.name.split(" ")[0]} →` : `← ${q.no} ${q.name.split(" ")[0]}` })
      : dir === "next"
        ? h("button", { type: "button", class: "flex-1 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white", on: { click: () => dlg.close() }, text: "ปิด" })
        : h("span", { class: "flex-1" });
    const body = h("div", { class: "person-card grid overflow-hidden bg-white md:grid-cols-[360px_1fr]" },
      h("div", { class: "relative isolate grid min-h-[260px] place-items-center overflow-hidden md:min-h-[520px]", style: { "background-color": color } },
        steps({ size: 360, colors: partySteps(color), corner: "b", cls: "-z-10 bottom-0 left-0 w-full" }),
        h("span", { class: `absolute top-4 left-5 font-head text-5xl font-semibold ${isLight(color) ? "text-ink" : "text-white"}`, text: p.no }),
        h("span", { class: "rounded-full ring-[6px] ring-white" }, avatar(p, color, "size-40 md:size-[200px]", folder))),
      h("div", { class: "flex flex-col p-6 md:p-8" },
        h("div", { class: "flex items-start justify-between gap-4" },
          chip ? h("span", { class: "rounded-full px-3 py-1 text-xs font-semibold text-white", style: { "background-color": color }, text: chip }) : h("span"),
          h("button", { type: "button", class: "grid size-10 shrink-0 place-items-center rounded-full bg-[#f3f3f3] hover:bg-[#e9e9e9]", "aria-label": "ปิด", on: { click: () => dlg.close() } }, icon("close", "size-5"))),
        h("h2", { class: "mt-4 font-head text-3xl font-semibold text-ink", text: p.name }),
        h("p", { class: "mt-1 font-medium", style: { color: isLight(color) ? "#17110f" : color }, text: p.role }),
        p.slogan ? h("p", { class: "mt-3 text-[#444]", text: `“${p.slogan}”` }) : null,
        p.intro ? h("p", { class: "mt-2 text-sm text-[#666]", text: p.intro }) : null,
        h("div", { class: "mt-5 flex flex-col gap-2" }, fact("คณะ", p.faculty), fact("ชั้นปี", String(p.year)), fact("ลำดับ", `${p.no} จาก ${String(people.length).padStart(2, "0")}`)),
        h("p", { class: "mt-3 text-xs text-[#999]", text: "ข้อมูลตามใบสมัครที่ส่ง กกต." }),
        h("div", { class: "mt-auto flex gap-3 pt-6" }, navBtn(prev, "prev"), navBtn(next, "next"))));
    dlg.replaceChildren(body);
    dlg.querySelector("[data-i='next']")?.focus({ preventScroll: true });
  };
  show(start);
  if (!dlg.open) dlg.showModal();
}

/* ───────────────────────────── motion ───────────────────────────── */
function reveal(root) {
  const els = root.querySelectorAll(".reveal:not(.is-in)");
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.forEach((e) => e.classList.add("is-in"));
    return;
  }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
  }), { rootMargin: "0px 0px -8% 0px" });
  els.forEach((e, i) => { e.style.setProperty("--d", `${(i % 6) * 60}ms`); io.observe(e); });
}

/* ───────────────────────────── boot ───────────────────────────── */
export async function boot({ tabs, active }, render) {
  const track = getTrack();
  const app = document.getElementById("app");
  app.className = "flex min-h-dvh flex-col"; // footer stays at the bottom on short pages
  const main = h("main", { class: "mx-auto w-full max-w-[1240px] flex-1 px-5 pt-8 md:px-8 md:pt-10", id: "main" }, skeleton());
  app.replaceChildren(header({}, active, track), main, footer());
  try {
    const data = await loadData(tabs);
    // <title data-page="..."> = inner page; no data-page = home (site name first, as in link previews)
    const page = document.querySelector("title")?.dataset.page;
    const site = data.settings.site_title || "เลือกตั้งนักศึกษา";
    document.title = page ? `${page} · ${site}` : [site, data.settings.org_name].filter(Boolean).join(" · ");
    const top = [];
    if (data.settings.notice) top.push(h("div", { class: "bg-ink text-white", role: "status" },
      h("p", { class: "mx-auto flex max-w-[1240px] items-center gap-2 px-5 py-2.5 text-sm md:px-8" }, icon("alert", "size-4 shrink-0 text-[#ffa14a]"), data.settings.notice)));
    if (data.stale) top.push(h("div", { class: "bg-[#fff4e5] text-[#7a4b00]", role: "status" },
      h("p", { class: "mx-auto max-w-[1240px] px-5 py-2 text-sm md:px-8", text: "กำลังแสดงข้อมูลชุดล่าสุดที่โหลดได้ ข้อมูลอาจยังไม่อัปเดต" })));
    const content = h("main", { class: "mx-auto w-full max-w-[1240px] flex-1 px-5 pt-8 md:px-8 md:pt-10", id: "main" });
    render(data, content, track);
    app.replaceChildren(...top, header(data.settings, active, track), content, footer());
    reveal(content);
  } catch (err) {
    console.error(err);
    main.replaceChildren(card("mx-auto mt-10 max-w-lg p-8 text-center",
      h("span", { class: "mx-auto grid size-12 place-items-center rounded-full bg-soft text-main" }, icon("alert", "size-6")),
      h("h1", { class: "mt-4 font-head text-2xl font-semibold", text: "โหลดข้อมูลไม่สำเร็จ" }),
      h("p", { class: "mt-2 text-[#666]", text: "ลองใหม่อีกครั้ง หรือติดตามประกาศทาง Facebook" }),
      h("button", { type: "button", class: "mt-6 rounded-full bg-main px-6 py-3 font-semibold text-white", on: { click: () => location.reload() }, text: "ลองใหม่" })));
  }
}

function skeleton() {
  const bar = (cls) => h("div", { class: `animate-pulse rounded-2xl bg-[#f1f1f1] ${cls}` });
  return h("div", { class: "flex flex-col gap-6", "aria-busy": "true", "aria-label": "กำลังโหลด" },
    bar("h-10 w-72"), bar("h-64 w-full rounded-[28px]"), h("div", { class: "grid gap-4 md:grid-cols-3" }, bar("h-48"), bar("h-48"), bar("h-48")));
}

/* ───────────────────────────── empty state (before candidates are announced) ───────────────────────────── */
// When the list will be announced, read from the schedule step that mentions "ประกาศรายชื่อ".
export function announceWhen(schedule = []) {
  const step = schedule.find((r) => r.title.includes("ประกาศรายชื่อ"));
  if (!step) return "";
  return step.date ? fmtLong(step.date) : step.date_text || "";
}

export function emptyState({ title, sub, settings = {}, schedule = [], track = "exec", ghost = "พรรค", ghosts = 3 }) {
  const when = announceWhen(schedule);
  const btn = (href, label, solid, ext) => h("a", { href, ...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    class: `inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition hover:-translate-y-0.5 ${solid ? "bg-main text-white hover:shadow-lg" : "border border-[#e3caca] bg-white text-ink hover:border-main"}` },
    label, icon(ext ? "external" : "arrow", "size-4"));
  const ghostCard = (i) => h("div", { class: "reveal overflow-hidden rounded-[24px] border-2 border-dashed border-[#efd3d3] bg-white" },
    h("div", { class: "relative isolate h-28 overflow-hidden bg-[#fbf1f1] p-5" },
      steps({ size: 160, colors: ["#f6dede", "#f9e8e8", "#fcf3f3"], cls: "-z-10 -right-4 -bottom-8 size-[160px]" }),
      h("p", { class: "text-xs text-[#c49a9a]", text: `${ghost}หมายเลข` }),
      h("p", { class: "font-head text-5xl font-semibold leading-none text-[#e7c3c3]", text: "?" })),
    h("div", { class: "flex flex-col gap-2.5 p-5" },
      h("span", { class: "h-4 w-2/3 rounded-full bg-[#f4eaea]" }), h("span", { class: "h-3 w-1/2 rounded-full bg-[#f7f0f0]" }),
      h("span", { class: "mt-2 flex items-center gap-3" }, h("span", { class: "size-10 rounded-full bg-[#f4eaea]" }), h("span", { class: "h-3 w-24 rounded-full bg-[#f7f0f0]" }))),
  );
  return h("div", { class: "flex flex-col gap-5" },
    h("div", { class: "reveal relative isolate overflow-hidden rounded-[28px] bg-soft p-7 md:p-12" },
      steps({ size: 340, colors: ["#f3c9c9", "#f7dada", "#fae9e9"], cls: "-z-10 -right-10 -bottom-20 size-[260px] md:size-[340px]" }),
      h("span", { class: "relative inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-main" },
        h("span", { class: "size-2 animate-pulse rounded-full bg-main" }), when ? `ประกาศรายชื่อ ${when}` : "รอ กกต. ประกาศรายชื่อ"),
      h("h3", { class: "mt-4 max-w-xl font-head text-3xl font-semibold leading-tight text-ink md:text-4xl", text: title }),
      h("p", { class: "mt-3 max-w-xl text-pretty text-[#6b4f4f]", text: sub }),
      h("div", { class: "mt-7 flex flex-wrap gap-3" },
        settings.apply_status ? btn("apply", "วิธีสมัคร", true) : null,
        btn(track === "council" ? "schedule?track=council" : "schedule", "ดูกำหนดการ", false),
        settings.ect_facebook_url ? btn(settings.ect_facebook_url, "ติดตามทาง Facebook", false, true) : null)),
    ghosts ? h("div", { class: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3", "aria-hidden": "true" },
      ...Array.from({ length: ghosts }, (_, i) => h("div", { class: ["", "hidden sm:block", "hidden lg:block"][Math.min(i, 2)] }, ghostCard(i)))) : null);
}
