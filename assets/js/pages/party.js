import { boot, h, subnav, pageHero, heading, steps, avatar, partyLogo, partySteps, mix, isLight, channelTile, openPeople, icon, emptyState } from "../ui.js";
import { visibleParties, membersOf, personFromMember, intParam, no2 } from "./common.js";

boot({ tabs: ["parties", "members", "policies", "channels", "schedule"], active: "party" }, (data, main) => {
  const parties = visibleParties(data);
  main.append(subnav("exec", "party"));
  if (!parties.length) {
    main.append(emptyState({ title: "ยังไม่มีพรรคที่ประกาศรายชื่อ", sub: "หน้านี้จะแสดงรายละเอียดของแต่ละพรรค — ผู้สมัครทั้งทีม นโยบาย และช่องทางหาเสียง — หลัง กกต. ประกาศรายชื่อ",
      settings: data.settings, schedule: data.schedule }));
    return;
  }
  const want = intParam("id");
  const p = parties.find((x) => x.party_id === want) || parties[0];
  const c = p.color;
  const tone = isLight(c) ? "#17110f" : c; // readable accent on white
  document.title = `พรรค${p.name} · ${document.title.split("·").pop().trim()}`;

  // party switcher (on phones it scrolls sideways: bring the current party into view)
  const switcher = h("nav", { class: "no-scrollbar -mx-5 mb-6 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0", "aria-label": "เลือกพรรค" },
    ...parties.map((q) => h("a", { href: `party?id=${q.party_id}`, "aria-current": q === p ? "page" : null,
      class: "inline-flex shrink-0 items-center gap-2 rounded-full border border-[#e6e6e6] bg-white py-1.5 pl-1.5 pr-2 text-sm font-medium transition hover:border-[#ccc] aria-[current=page]:border-transparent aria-[current=page]:text-white",
      style: q === p ? { "background-color": isLight(q.color) ? "#17110f" : q.color } : {} },
      partyLogo(q, "size-7 ring-2"),
      `พรรค${q.name}`,
      h("span", { class: `rounded-full px-2 py-0.5 text-xs font-semibold ${q === p ? "bg-white/25" : "bg-[#f1f1f1] text-[#555]"}`, "aria-label": `หมายเลข ${q.number}`, text: String(q.number) }))));
  main.append(switcher);
  requestAnimationFrame(() => {
    const cur = switcher.querySelector("[aria-current=page]");
    if (cur && switcher.scrollWidth > switcher.clientWidth) switcher.scrollLeft = cur.offsetLeft - switcher.offsetLeft - 20;
  });

  const members = membersOf(data, p.party_id);
  const people = members.map(personFromMember);
  const open = (i) => openPeople(people, i, { color: c, chip: `${p.number} พรรค${p.name}` });
  const core = members.filter((m) => m.position !== "กรรมการ");
  const committee = members.filter((m) => m.position === "กรรมการ");
  const policies = data.policies.filter((x) => x.party_id === p.party_id).sort((a, b) => a.order - b.order);
  const channels = data.channels.filter((x) => x.party_id === p.party_id);

  const stat = (big, label) => h("div", {}, h("p", { class: "font-head text-3xl font-semibold leading-none md:text-4xl", text: big }), h("p", { class: "mt-1.5 text-sm opacity-90", text: label }));
  main.append(pageHero({
    bg: c, colors: partySteps(c), big: true,
    mark: partyLogo(p, "size-20 ring-4 shadow-lg md:size-28"),
    kicker: `พรรคหมายเลข ${p.number}`,
    title: `พรรค${p.name}`,
    sub: p.slogan ? `“${p.slogan}”` : p.about,
    extra: h("div", { class: "mt-8 flex gap-8 md:gap-12" },
      stat(`${Math.min(core.length, 9)}/9`, "ตำแหน่งหลัก"), stat(String(committee.length), "กรรมการ"), stat(String(channels.length), "ช่องทางหาเสียง")),
  }));
  if (p.about && p.slogan) main.append(h("p", { class: "reveal mx-auto mt-6 max-w-3xl text-center text-lg text-[#555]", text: p.about }));

  // team
  const lead = members[0];
  const team = h("section", { class: "mt-14" }, heading("ทีมผู้สมัคร", h("span", { class: "text-sm text-[#888]", text: `${members.length} คน` })));
  if (lead) {
    team.append(h("button", { type: "button", class: "reveal lift group relative isolate mb-5 flex w-full items-center gap-5 overflow-hidden rounded-[24px] p-6 text-left md:gap-8 md:p-8",
      style: { "background-color": c }, on: { click: () => open(0) }, "aria-label": `ดูข้อมูล ${lead.name}` },
      steps({ size: 320, colors: partySteps(c), cls: "-z-10 -right-6 -bottom-16 size-[320px] transition duration-700 group-hover:scale-105 origin-bottom-right" }),
      h("span", { class: "rounded-full ring-[5px] ring-white" }, avatar(lead, c, "size-24 md:size-36")),
      h("span", { class: `min-w-0 ${isLight(c) ? "text-ink" : "text-white"}` },
        h("span", { class: "block text-sm opacity-90", text: `01 · ${lead.position}` }),
        h("span", { class: "mt-1 block font-head text-3xl font-semibold md:text-4xl", text: lead.name }),
        h("span", { class: "mt-1 block text-sm opacity-90", text: `${lead.faculty} · ปี ${lead.year}` }))));
  }
  const grid = h("div", { class: "grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" });
  core.slice(lead ? 1 : 0).forEach((m) => {
    const i = members.indexOf(m);
    grid.append(h("button", { type: "button", class: "reveal lift group relative isolate flex flex-col items-start overflow-hidden rounded-[20px] border border-[#ececec] bg-white p-4 text-left md:p-5",
      on: { click: () => open(i) }, "aria-label": `ดูข้อมูล ${m.name}` },
      steps({ size: 120, colors: [mix(c, "#ffffff", 0.55), mix(c, "#ffffff", 0.75), mix(c, "#ffffff", 0.88)], corner: "tr", cls: "-z-10 top-0 right-0 size-[120px] transition duration-500 group-hover:scale-110 origin-top-right" }),
      h("span", { class: "rounded-full ring-2", style: { "--tw-ring-color": c } }, avatar(m, c, "size-14 md:size-16")),
      h("span", { class: "mt-3 text-sm font-semibold", style: { color: tone }, text: no2(m.order) }),
      h("span", { class: "font-head text-lg font-semibold leading-tight text-ink", text: m.name }),
      h("span", { class: "mt-1 text-[13px] leading-snug text-[#777]", text: m.position })));
  });
  team.append(grid);
  if (committee.length) {
    team.append(h("div", { class: "reveal mt-5 flex flex-wrap items-center gap-2" }, h("span", { class: "mr-1 text-sm text-[#888]", text: "กรรมการ" }),
      ...committee.map((m) => h("button", { type: "button", class: "inline-flex items-center gap-2 rounded-full py-1 pr-4 pl-1 text-sm font-medium transition hover:brightness-95",
        style: { "background-color": mix(c, "#ffffff", 0.88) }, on: { click: () => open(members.indexOf(m)) } }, avatar(m, c, "size-8"), m.name))));
  }
  main.append(team);

  // policies
  if (policies.length) {
    main.append(h("section", { class: "mt-14" }, heading("นโยบาย"),
      h("ol", { class: "grid gap-4 md:grid-cols-2" }, ...policies.map((x, i) =>
        h("li", { class: "reveal flex items-start gap-4 rounded-[20px] p-5", style: { "background-color": mix(c, "#ffffff", 0.92) } },
          h("span", { class: "relative isolate flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl font-head text-xl font-semibold text-white", style: { "background-color": c } },
            steps({ size: 48, colors: partySteps(c).slice(0, 2), cls: "-z-10 top-0 left-0 size-full" }), h("span", { class: `relative leading-none ${isLight(c) ? "text-ink" : ""}`, text: String(i + 1) })),
          h("div", { class: "pt-1" }, h("p", { class: "font-head text-lg font-medium leading-snug text-ink", text: x.title }),
            x.detail ? h("p", { class: "mt-1 text-sm text-[#666]", text: x.detail }) : null))))));
  }

  // channels — only the ones the party actually has
  if (channels.length) {
    main.append(h("section", { class: "mt-14" }, heading("ช่องทางหาเสียงที่แจ้ง กกต."),
      h("p", { class: "-mt-3 mb-5 text-sm text-[#888]", text: "แสดงเฉพาะช่องทางที่พรรคแจ้งไว้" }),
      h("div", { class: `grid gap-4 sm:grid-cols-2 ${channels.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}` },
        ...channels.map((ch) => channelTile(ch.platform, ch.label, ch.url)))));
  }

  // prev/next party
  const at = parties.indexOf(p);
  const nb = (q, dir) => q ? h("a", { href: `party?id=${q.party_id}`, class: `group flex items-center gap-3 rounded-2xl border border-[#ececec] p-4 transition hover:bg-[#fafafa] ${dir === "next" ? "justify-end text-right" : ""}` },
    dir === "prev" ? icon("back", "size-5 text-[#999] transition group-hover:-translate-x-1") : null,
    h("span", {}, h("span", { class: "block text-xs text-[#888]", text: dir === "next" ? "พรรคถัดไป" : "พรรคก่อนหน้า" }), h("span", { class: "font-semibold", text: `${q.number} พรรค${q.name}` })),
    dir === "next" ? icon("arrow", "size-5 text-[#999] transition group-hover:translate-x-1") : null) : h("span");
  main.append(h("nav", { class: "mt-14 grid gap-3 sm:grid-cols-2", "aria-label": "พรรคอื่น" }, nb(parties[at - 1], "prev"), nb(parties[at + 1], "next")));
});
