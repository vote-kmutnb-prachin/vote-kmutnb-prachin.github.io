import { boot, h, pageHero, heading, steps, icon, fmtDate, JAZZ } from "../ui.js";

boot({ tabs: [], active: "apply" }, (data, main) => {
  const s = data.settings;
  const period = s.apply_open ? `${fmtDate(s.apply_open)}${s.apply_close ? ` – ${fmtDate(s.apply_close)}` : ""}` : "";
  main.append(pageHero({
    kicker: "ประกาศ กกต. ที่ 2/" + (s.academic_year || ""),
    title: "สมัครรับเลือกตั้ง",
    sub: ["เลือกประเภทที่จะสมัคร แล้วทำตาม 4 ขั้น", period && `รับสมัคร ${period}`].filter(Boolean).join(" · "),
  }));

  const type = (kind, title, lines, cta, url, dark) => h("div", { class: `reveal relative isolate flex flex-col overflow-hidden rounded-[24px] p-7 text-white md:p-8 ${dark ? "bg-ink" : "bg-main"}` },
    steps({ size: 260, colors: dark ? ["#2a2a2a", "#3a3a3a", "#4d4d4d"] : JAZZ.slice(1, 5), cls: "-z-10 -right-8 -bottom-16 size-[260px]" }),
    h("span", { class: `w-fit rounded-full bg-white px-3 py-1 text-sm font-semibold ${dark ? "text-ink" : "text-main"}`, text: kind }),
    h("h3", { class: "mt-4 font-head text-2xl font-semibold leading-snug md:text-3xl", text: title }),
    h("ul", { class: "mt-4 flex flex-col gap-2" }, ...lines.map((l) => h("li", { class: "flex gap-2" }, icon("check", "mt-0.5 size-5 shrink-0 opacity-90"), l))),
    h("div", { class: "mt-auto pt-8" }, url
      ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
          cta, icon("external", "size-4"))
      : h("span", { class: "inline-flex rounded-full bg-white/15 px-5 py-3 text-sm font-medium", text: "ลิงก์ฟอร์มจะประกาศเร็ว ๆ นี้" })));

  main.append(h("section", { class: "mt-14" }, heading("สมัครแบบไหน"),
    h("div", { class: "grid gap-5 md:grid-cols-2" },
      type("แบบพรรค", "คณะกรรมการบริหารองค์การนักศึกษา",
        ["ส่งครบ 9 ตำแหน่งหลัก ตั้งแต่รองนายกถึงประธานฝ่ายกีฬา", "เพิ่มกรรมการได้ไม่เกิน 6 คน", "โลโก้พรรคไม่เกิน 600×600 px"], "กรอกฟอร์มพรรค", s.exec_form_url, false),
      type("แบบบุคคล", "สมาชิกสภานักศึกษา", ["สมัครคนเดียว ไม่สังกัดพรรค", "ใช้รูปตามข้อกำหนดเดียวกัน"], "กรอกฟอร์มสภา", s.council_form_url, true))));

  const stepsList = [
    ["กรอกฟอร์มออนไลน์", "เลือกฟอร์มตามประเภทที่สมัคร"],
    ["แนบรูปถ่าย", "ชุดนักศึกษา หน้าตรง พื้นหลังสีเรียบ"],
    ["ยืนยันตัวตน", [s.verify_place, s.verify_time, s.verify_note].filter(Boolean).join(" · ")],
    ["รอประกาศรายชื่อ", "ติดตามทาง Facebook และ Instagram กกต. และเว็บนี้"],
  ];
  main.append(h("section", { class: "mt-14 grid gap-10 lg:grid-cols-[1fr_360px]" },
    h("div", {}, heading("4 ขั้นตอน"),
      h("ol", { class: "grid gap-4 sm:grid-cols-2" }, ...stepsList.map(([t, d], i) => h("li", { class: "reveal rounded-[20px] border border-[#ececec] bg-white p-5" },
        h("span", { class: "grid size-10 place-items-center rounded-xl bg-main font-head text-lg font-semibold text-white", text: String(i + 1) }),
        h("p", { class: "mt-3 font-head text-lg font-semibold", text: t }),
        d ? h("p", { class: "mt-1 text-sm text-[#666]", text: d }) : null)))),
    h("div", {}, heading("รูปผู้สมัคร"),
      h("div", { class: "reveal rounded-[20px] bg-soft p-5" },
        h("div", { class: "grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-[#d9a0a0] bg-white text-[#c77]" }, icon("user", "size-24")),
        h("ul", { class: "mt-4 flex flex-col gap-1.5 text-sm text-[#555]" },
          ...["ชุดนักศึกษาถูกระเบียบ", "หน้าตรง เห็นใบหน้าชัด", "ไฟล์ .jpg หรือ .png อย่างน้อย 600×600 px"].map((t) =>
            h("li", { class: "flex gap-2" }, icon("check", "mt-0.5 size-4 shrink-0 text-main"), t)))))));
});
