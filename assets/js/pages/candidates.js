import { boot, h, subnav, pageHero, steps, avatar, openPeople, emptyState, MAIN, JAZZ } from "../ui.js";
import { facultyInfo, personFromCouncil, intParam, no2 } from "./common.js";

boot({ tabs: ["council", "schedule", "faculties"], active: "council" }, (data, main) => {
  const list = [...data.council].sort((a, b) => a.number - b.number);
  const fac = facultyInfo(data);
  const facs = fac.sort(new Set(list.map((c) => c.faculty)));
  let current = intParam("fac");
  if (current !== null && !facs[current]) current = null;

  main.append(subnav("council", "list"), pageHero({
    kicker: `การเลือกตั้งสมาชิกสภานักศึกษา ${data.settings.academic_year || ""}`.trim(),
    title: "ผู้สมัครสมาชิกสภานักศึกษา",
    sub: list.length ? `สมัครแบบบุคคล ไม่สังกัดพรรค · ${list.length} คน · เรียงตามหมายเลข` : "สมัครแบบบุคคล ไม่สังกัดพรรค",
  }));
  if (!list.length) {
    main.append(h("div", { class: "mt-10" }, emptyState({ title: "ยังไม่มีผู้สมัครสภาที่ประกาศรายชื่อ", sub: "รายชื่อทั้งหมดจะเรียงตามหมายเลข กรองตามคณะได้ และกดดูประวัติแต่ละคนได้ หลัง กกต. ประกาศ",
      settings: data.settings, schedule: data.schedule, track: "council", ghost: "เบอร์" })));
    return;
  }

  const chips = h("div", { class: "mt-8 flex flex-wrap gap-2", role: "group", "aria-label": "กรองตามคณะ" });
  const grid = h("div", { class: "mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4", "aria-live": "polite" });

  const draw = () => {
    chips.replaceChildren(...[null, ...facs.map((_, i) => i)].map((i) => {
      const on = i === current;
      const label = i === null ? `ทั้งหมด ${list.length}` : `${fac.short(facs[i])} ${list.filter((c) => c.faculty === facs[i]).length}`;
      return h("button", { type: "button", "aria-pressed": String(on), text: label,
        class: `rounded-full px-4 py-2 text-sm font-medium transition ${on ? "bg-ink text-white" : "border border-[#e6e6e6] bg-white text-ink hover:border-[#bbb]"}`,
        on: { click: () => { current = i; history.replaceState(null, "", i === null ? "candidates.html" : `candidates.html?fac=${i}`); draw(); } } });
    }));
    const shown = list.filter((c) => current === null || c.faculty === facs[current]);
    const people = shown.map(personFromCouncil);
    grid.replaceChildren(...shown.map((c, i) => h("button", { type: "button", "aria-label": `ดูข้อมูล ${c.name}`, on: { click: () => openPeople(people, i, { color: MAIN, chip: "ผู้สมัครสภานักศึกษา" }) },
      class: "lift group relative isolate flex flex-col items-start overflow-hidden rounded-[20px] border border-[#ececec] bg-white p-4 text-left md:p-5" },
      steps({ size: 130, colors: JAZZ.slice(2, 5), corner: "tr", cls: "-z-10 top-0 right-0 size-[130px] transition duration-500 group-hover:scale-110 origin-top-right" }),
      h("span", { class: "absolute top-3 right-4 font-head text-4xl font-semibold text-white drop-shadow-sm", text: no2(c.number) }),
      h("span", { class: "rounded-full ring-2 ring-main" }, avatar(c, MAIN, "size-14 md:size-16")),
      h("span", { class: "mt-3 font-head text-lg font-semibold leading-tight text-ink", text: c.name }),
      h("span", { class: "mt-1 text-[13px] leading-snug text-[#777]", text: `คณะ${c.faculty}` }),
      h("span", { class: "mt-0.5 text-[13px] font-medium text-[#555]", text: `ชั้นปี ${c.year}` }),
      c.slogan ? h("span", { class: "mt-3 w-full rounded-lg bg-soft px-3 py-1.5 text-[13px] font-medium text-main", text: `“${c.slogan}”` }) : null)));
  };
  draw();
  main.append(chips, grid);
});
