import { boot, h, subnav, pageHero, heading, card, arrowLink, steps, avatar, partyLogo, partySteps, isLight, timeline, newsItem, fmtDate, fmtLong, icon, emptyState, announceWhen } from "../ui.js";
import { visibleParties, membersOf, inTrack } from "./common.js";

boot({ tabs: ["parties", "members", "schedule", "announcements"], active: "index" }, (data, main) => {
  const s = data.settings;
  const parties = visibleParties(data);
  const candidates = parties.reduce((n, p) => n + membersOf(data, p.party_id).length, 0);

  const stat = (big, label) => h("div", {}, h("p", { class: "font-head text-4xl font-semibold leading-none md:text-5xl", text: big }),
    h("p", { class: "mt-2 text-sm opacity-90", text: label }));
  const leads = parties.map((p) => ({ p, m: membersOf(data, p.party_id)[0] })).filter((x) => x.m);
  const MAXF = 5; // faces shown in the hero; the rest become "+N"
  const ghostFace = (txt) => h("span", { class: "grid place-items-center rounded-full bg-white/15 font-head font-semibold text-white ring-4 ring-white/70 size-14 text-lg md:size-28 md:text-3xl", text: txt });
  const faces = leads.length
    ? h("div", { class: "flex -space-x-3 md:-space-x-4" }, ...leads.slice(0, MAXF).map(({ p, m }) =>
        h("a", { href: `party?id=${p.party_id}`, class: "rounded-full ring-4 ring-white transition hover:z-10 hover:-translate-y-1", title: `${m.name} · พรรค${p.name}` },
          avatar(m, p.color, "size-14 md:size-28"))),
        leads.length > MAXF ? h("a", { href: "#parties", class: "relative rounded-full transition hover:-translate-y-1", "aria-label": `อีก ${leads.length - MAXF} พรรค` }, ghostFace(`+${leads.length - MAXF}`)) : null)
    : h("div", { class: "flex -space-x-3 md:-space-x-4", "aria-hidden": "true" }, ghostFace("?"), ghostFace("?"), ghostFace("?"));
  const when = announceWhen(data.schedule);

  main.append(
    subnav("exec", "overview"),
    pageHero({
      big: true,
      kicker: `การเลือกตั้งองค์การนักศึกษา ปีการศึกษา ${s.academic_year || ""}`.trim(),
      title: ["เลือกตั้ง", `คณะกรรมการบริหาร ${s.academic_year || ""}`.trim()],
      extra: h("div", { class: "mt-8 flex flex-col gap-8 md:flex-row md:items-end md:justify-between" },
        parties.length ? h("div", {},
          h("div", { class: "flex gap-8 md:gap-12" }, stat(String(parties.length), "พรรค"), stat(String(candidates), "ผู้สมัคร"),
            stat(s.election_date ? fmtDate(s.election_date).replace(/ \d{4}$/, "") : "รอ", s.election_date ? "วันเลือกตั้ง" : "ประกาศวันเลือกตั้ง")),
          h("a", { href: "#parties", class: "mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
            "ดูทุกพรรค", icon("arrow", "size-5")))
        : h("div", {},
          h("p", { class: "max-w-md text-lg opacity-95", text: `ยังไม่ประกาศรายชื่อพรรค${when ? ` · จะประกาศ ${when}` : ""}` }),
          h("a", { href: s.apply_status ? "apply" : "schedule", class: "mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
            s.apply_status ? "วิธีสมัครแบบพรรค" : "ดูกำหนดการ", icon("arrow", "size-5"))),
        faces),
    }),
  );

  // parties
  // 4 per row on wide screens when that avoids a lonely last card (4, 7, 8, 10, 12 … parties)
  const four = parties.length > 3 && (parties.length % 4 === 0 || parties.length % 3 === 1);
  const grid = h("div", { class: `grid gap-5 md:grid-cols-2 lg:grid-cols-3 ${four ? "xl:grid-cols-4" : ""}` });
  for (const p of parties) {
    const lead = membersOf(data, p.party_id)[0];
    const ink = isLight(p.color) ? "text-ink" : "text-white";
    grid.append(h("a", { href: `party?id=${p.party_id}`, class: "reveal lift group flex flex-col overflow-hidden rounded-[24px] border border-[#ececec] bg-white" },
      h("div", { class: `relative isolate h-40 overflow-hidden p-6 ${ink}`, style: { "background-color": p.color } },
        steps({ size: 220, colors: partySteps(p.color), cls: "-z-10 -right-4 -bottom-10 size-[220px] transition duration-500 group-hover:scale-110 origin-bottom-right" }),
        h("span", { class: "absolute right-6 top-6" }, partyLogo(p, "size-[72px] ring-4 shadow-md")),
        h("p", { class: "text-sm opacity-90", text: "พรรคหมายเลข" }),
        h("p", { class: "font-head text-6xl font-semibold leading-none", text: String(p.number) })),
      h("div", { class: "flex flex-1 flex-col p-6" },
        h("h3", { class: "font-head text-2xl font-semibold text-ink", text: `พรรค${p.name}` }),
        p.slogan ? h("p", { class: "mt-1 text-[#666]", text: `“${p.slogan}”` }) : null,
        lead ? h("div", { class: "mt-5 flex items-center gap-3 rounded-2xl bg-[#f7f7f7] p-3" }, avatar(lead, p.color, "size-12"),
          h("div", { class: "min-w-0" }, h("p", { class: "text-xs text-[#888]", text: "แคนดิเดตรองนายก" }), h("p", { class: "truncate font-semibold", text: lead.name }))) : null,
        h("span", { class: "mt-auto pt-5" }, h("span", { class: "inline-flex items-center gap-1 text-sm font-semibold", style: { color: isLight(p.color) ? "#17110f" : p.color } },
          "ดูพรรค", icon("arrow", "size-4 transition group-hover:translate-x-1"))))));
  }
  main.append(h("section", { id: "parties", class: "mt-14 scroll-mt-24" }, heading("พรรคที่ลงสมัคร", parties.length ? h("span", { class: "text-sm text-[#888]", text: `${parties.length} พรรค` }) : null),
    parties.length ? grid : emptyState({ title: "ยังไม่มีพรรคที่ประกาศรายชื่อ", sub: "พรรคที่ผ่านการตรวจคุณสมบัติจะขึ้นที่นี่ทันทีที่ กกต. ประกาศ พร้อมผู้สมัครทั้งทีม นโยบาย และช่องทางหาเสียง",
      settings: s, schedule: data.schedule })));

  // key dates
  const dateTile = (label, value, sub, ic) => h("div", { class: "reveal flex items-start gap-4 rounded-[20px] bg-soft p-5" },
    h("span", { class: "grid size-11 shrink-0 place-items-center rounded-full bg-white text-main" }, icon(ic, "size-5")),
    h("div", {}, h("p", { class: "text-sm text-[#7a3a3a]", text: label }), h("p", { class: "mt-0.5 font-head text-lg font-semibold", text: value }),
      sub ? h("p", { class: "text-sm text-[#666]", text: sub }) : null));
  main.append(h("section", { class: "mt-14" }, heading("วันสำคัญ"),
    h("div", { class: "grid gap-4 md:grid-cols-3" },
      dateTile("วันเลือกตั้ง", s.election_date ? fmtLong(s.election_date) : "รอประกาศ", [s.election_time, s.election_place].filter(Boolean).join(" · "), "cal"),
      dateTile("ดีเบตผู้สมัครรองนายกองค์การ", s.debate_date ? fmtLong(s.debate_date) : "รอประกาศ", s.debate_place, "clock"),
      dateTile("รับสมัคร", s.apply_open ? `${fmtDate(s.apply_open)}${s.apply_close ? ` – ${fmtDate(s.apply_close)}` : ""}` : "รอประกาศ", s.apply_status, "doc"))));

  // news + schedule
  const news = data.announcements.filter((a) => inTrack(a, "exec")).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 3);
  main.append(h("section", { class: "mt-14 grid gap-6 lg:grid-cols-[1fr_420px]" },
    card("reveal p-5 sm:p-7", heading("ประกาศ กกต.", arrowLink("news", "ทั้งหมด")),
      news.length ? h("div", { class: "divide-y divide-[#eee]" }, ...news.map((a) => newsItem(a, { compact: true }))) : h("p", { class: "text-[#888]", text: "ยังไม่มีประกาศ" })),
    card("reveal p-5 sm:p-7", heading("กำหนดการ", arrowLink("schedule", "ทั้งหมด")),
      timeline(data.schedule.filter((r) => inTrack(r, "exec")).sort((a, b) => a.order - b.order), { compact: true }))));
});
