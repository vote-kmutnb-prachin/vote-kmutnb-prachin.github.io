import { boot, h, subnav, pageHero, card, newsItem } from "../ui.js";
import { inTrack } from "./common.js";

const CATS = ["การรับสมัคร", "รายชื่อผู้สมัคร", "วันเลือกตั้ง", "อื่น ๆ"];

boot({ tabs: ["announcements"], active: "news" }, (data, main, track) => {
  const all = data.announcements.filter((a) => inTrack(a, track)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  main.append(subnav(track, "news"), pageHero({
    kicker: "คณะกรรมการการเลือกตั้ง (กกต.)",
    title: "ประกาศ กกต.",
    sub: "ประกาศฉบับจริง เปิดอ่านหรือดาวน์โหลดเป็น PDF ได้ที่นี่",
  }));
  let cat = null;
  const chips = h("div", { class: "mt-8 flex flex-wrap gap-2", role: "group", "aria-label": "หมวดประกาศ" });
  const list = card("mt-6 px-5 md:px-7", "");
  const draw = () => {
    const used = CATS.filter((c) => all.some((a) => a.category === c));
    chips.replaceChildren(...[null, ...used].map((c) => h("button", { type: "button", "aria-pressed": String(c === cat), text: c || "ทั้งหมด",
      class: `rounded-full px-4 py-2 text-sm font-medium transition ${c === cat ? "bg-ink text-white" : "border border-[#e6e6e6] bg-white hover:border-[#bbb]"}`,
      on: { click: () => { cat = c; draw(); } } })));
    const shown = all.filter((a) => !cat || a.category === cat);
    list.replaceChildren(shown.length ? h("div", { class: "divide-y divide-[#eee]" }, ...shown.map((a) => newsItem(a)))
      : h("p", { class: "py-8 text-center text-[#888]", text: "ยังไม่มีประกาศ" }));
  };
  draw();
  main.append(chips, list);
});
