import { boot, h, subnav, pageHero, heading, steps, timeline, channelTile, icon, JAZZ } from "../ui.js";
import { inTrack } from "./common.js";

boot({ tabs: ["schedule"], active: "schedule" }, (data, main, track) => {
  const s = data.settings;
  const rows = data.schedule.filter((r) => inTrack(r, track)).sort((a, b) => a.order - b.order);
  main.append(subnav(track, "schedule"), pageHero({
    kicker: track === "council" ? `การเลือกตั้งสมาชิกสภานักศึกษา ${s.academic_year || ""}` : `การเลือกตั้งองค์การนักศึกษา ${s.academic_year || ""}`,
    title: "กำหนดการ",
    sub: "ทุกวันที่มาจากประกาศ กกต. ขั้นไหนยังไม่ประกาศ ขึ้นว่า “รอประกาศ”",
  }));

  const side = h("aside", { class: "flex flex-col gap-4" });
  if (s.verify_place) {
    side.append(h("div", { class: "reveal relative isolate overflow-hidden rounded-[20px] bg-main p-6 text-white" },
      steps({ size: 200, colors: JAZZ.slice(1, 4), cls: "-z-10 -right-6 -bottom-12 size-[200px]" }),
      h("p", { class: "text-sm opacity-90", text: "ยืนยันตัวตนผู้สมัคร" }),
      h("p", { class: "mt-1 font-head text-2xl font-semibold leading-snug", text: s.verify_place }),
      h("ul", { class: "mt-4 flex flex-col gap-2 text-sm" },
        ...[["clock", s.verify_time], ["cal", s.verify_note]].filter(([, t]) => t)
          .map(([ic, t]) => h("li", { class: "flex items-center gap-2" }, icon(ic, "size-4 shrink-0"), t)))));
  }
  if (s.ect_facebook_url) side.append(channelTile("Facebook", "ประกาศรายชื่อและวันเลือกตั้ง จะขึ้นที่นี่ก่อน", s.ect_facebook_url, s.ect_facebook_label || "Facebook Page กกต."));
  if (s.ect_instagram_url) side.append(channelTile("Instagram", "ประกาศชุดเดียวกัน ลงทั้งสองช่องทาง", s.ect_instagram_url, s.ect_instagram_label || "Instagram กกต."));

  main.append(h("div", { class: "mt-12 grid gap-10 lg:grid-cols-[1fr_400px]" },
    h("section", {}, heading("ลำดับขั้น"), rows.length ? timeline(rows) : h("p", { class: "text-[#888]", text: "ยังไม่มีกำหนดการ" })),
    side));
});
