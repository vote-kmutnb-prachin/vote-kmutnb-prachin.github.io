import { boot, h, subnav, pageHero, heading, card, arrowLink, steps, avatar, timeline, newsItem, icon, MAIN, emptyState, announceWhen } from "../ui.js";
import { inTrack } from "./common.js";

const BLUSH = ["#d64545", "#ea8080", "#f7c2c2"];

boot({ tabs: ["council", "schedule", "announcements"], active: "council" }, (data, main) => {
  const s = data.settings;
  const list = [...data.council].sort((a, b) => a.number - b.number);
  const facs = [...new Set(list.map((c) => c.faculty))];

  const stat = (big, label) => h("div", {}, h("p", { class: "font-head text-4xl font-semibold leading-none md:text-5xl", text: big }), h("p", { class: "mt-2 text-sm opacity-90", text: label }));
  main.append(subnav("council", "overview"), pageHero({
    big: true,
    kicker: "การเลือกตั้งสมาชิกสภานักศึกษา",
    title: ["ผู้สมัคร", `สภานักศึกษา ${s.academic_year || ""}`.trim()],
    extra: h("div", { class: "mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between" },
      list.length ? h("div", {},
        h("div", { class: "flex gap-8 md:gap-12" }, stat(String(list.length), "ผู้สมัคร"), stat(String(facs.length), "คณะ"), stat("0", "สังกัดพรรค")),
        h("a", { href: "candidates.html", class: "mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
          "ดูรายชื่อทั้งหมด", icon("arrow", "size-5")))
      : h("div", {},
        h("p", { class: "max-w-md text-lg opacity-95", text: `ยังไม่ประกาศรายชื่อผู้สมัคร${announceWhen(data.schedule) ? ` · จะประกาศ ${announceWhen(data.schedule)}` : ""}` }),
        h("a", { href: s.apply_status ? "apply.html" : "schedule.html?track=council", class: "mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
          s.apply_status ? "วิธีสมัครสภานักศึกษา" : "ดูกำหนดการ", icon("arrow", "size-5"))),
      list.length ? h("div", { class: "flex max-w-[460px] flex-wrap justify-start gap-1.5 lg:justify-end" },
        ...list.slice(0, 15).map((c) => h("span", { class: "rounded-full ring-[3px] ring-white" }, avatar(c, MAIN, "size-14 md:size-[68px]")))) : null),
  }));

  // by faculty
  main.append(h("section", { class: "mt-14" }, heading("ผู้สมัครแยกตามคณะ", list.length ? arrowLink("candidates.html", "ดูทั้งหมด") : null),
    facs.length ? h("div", { class: "grid gap-4 md:grid-cols-3" }, ...facs.map((f, i) => {
      const ppl = list.filter((c) => c.faculty === f);
      return h("a", { href: `candidates.html?fac=${i}`, class: "reveal lift group relative isolate flex flex-col overflow-hidden rounded-[20px] bg-soft p-6" },
        steps({ size: 150, colors: BLUSH, corner: "tr", cls: "-z-10 top-0 right-0 size-[150px] transition duration-500 group-hover:scale-110 origin-top-right" }),
        h("p", { class: "font-head text-5xl font-semibold leading-none text-main", text: String(ppl.length) }),
        h("p", { class: "mt-3 pr-16 font-semibold text-ink", text: `คณะ${f}` }),
        h("div", { class: "mt-4 flex flex-wrap gap-1.5" }, ...ppl.slice(0, 8).map((c) => avatar(c, MAIN, "size-9"))),
        h("span", { class: "mt-5 inline-flex items-center gap-1 text-sm font-semibold text-main" }, "ดูรายชื่อ", icon("arrow", "size-4 transition group-hover:translate-x-1")));
    })) : emptyState({ title: "ยังไม่มีผู้สมัครสภาที่ประกาศรายชื่อ", sub: "ผู้สมัครสมาชิกสภานักศึกษาจะขึ้นที่นี่ แยกตามคณะ หลัง กกต. ประกาศรายชื่อ",
      settings: s, schedule: data.schedule, track: "council", ghost: "เบอร์", ghosts: 0 })));

  const news = data.announcements.filter((a) => inTrack(a, "council")).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 3);
  main.append(h("section", { class: "mt-14 grid gap-6 lg:grid-cols-[1fr_420px]" },
    card("reveal p-5 sm:p-7", heading("ประกาศ กกต.", arrowLink("news.html?track=council", "ทั้งหมด")),
      news.length ? h("div", { class: "divide-y divide-[#eee]" }, ...news.map((a) => newsItem(a, { compact: true }))) : h("p", { class: "text-[#888]", text: "ยังไม่มีประกาศ" })),
    card("reveal p-5 sm:p-7", heading("กำหนดการ", arrowLink("schedule.html?track=council", "ทั้งหมด")),
      timeline(data.schedule.filter((r) => inTrack(r, "council")).sort((a, b) => a.order - b.order), { compact: true }))));
});
