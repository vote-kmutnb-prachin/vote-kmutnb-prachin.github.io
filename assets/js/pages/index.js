import { boot, h, subnav, pageHero, heading, card, arrowLink, steps, avatar, partyLogo, partySteps, isLight, timeline, newsItem, fmtDate, fmtLong, icon, emptyState, announceWhen } from "../ui.js";
import { visibleParties, membersOf, inTrack } from "./common.js";
import { photoURL } from "../data.js";

/* ── poster hero ── the background shapes are the paths from the Figma design (Hero/Poster) */
const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_FIGURES = 5; // more parties than this: the hero shows the first five, the list below shows all
const JAZZ_PATHS = [
  ["#AE1212", "M1654 520L1673 618L1661 717L1616 807L1542 880L1453 936L1363 979L1282 1021L1209 1070L1137 1127L1058 1187L966 1236L864 1261L759 1257L659 1225L569 1175L489 1118L412 1062L334 1007L257 949L186 880L134 798L108 706L111 611L134 520L166 435L193 355L212 271L226 181L247 85L289 -9L357 -88L449 -141L556 -165L665 -164L768 -151L864 -137L957 -130L1052 -126L1151 -117L1249 -93L1337 -47L1409 19L1462 98L1502 181L1538 263L1576 344L1618 429L1654 520Z"],
  ["#C9261A", "M1529 520L1536 601L1513 680L1465 749L1404 807L1340 856L1280 903L1224 952L1166 1002L1102 1048L1027 1081L946 1095L864 1090L785 1070L711 1044L639 1020L564 998L484 976L403 944L330 897L277 832L250 754L249 672L266 592L289 520L306 452L315 385L320 313L330 237L357 162L404 96L469 47L546 14L627 -6L706 -21L784 -36L864 -51L947 -61L1032 -58L1114 -34L1184 10L1239 71L1280 138L1314 202L1351 261L1396 317L1447 376L1496 444L1529 520Z"],
  ["#E2451F", "M1362 520L1353 579L1329 635L1300 686L1270 736L1241 786L1209 837L1170 887L1120 928L1059 953L992 960L926 952L864 935L807 917L752 905L693 899L629 894L563 881L501 854L451 812L419 757L404 695L401 634L402 576V520L401 464L402 406L413 348L439 294L479 248L530 213L586 186L640 163L692 137L744 107L800 76L864 51L932 41L1000 52L1061 83L1109 129L1147 180L1180 230L1213 274L1250 315L1291 357L1328 406L1354 461L1362 520Z"],
  ["#F36D2A", "M1193 520L1180 558L1166 595L1157 632L1149 671L1139 714L1121 756L1091 792L1050 817L1003 828L953 827L907 820L864 812L823 808L781 805L737 802L693 793L652 775L618 746L593 712L574 674L560 636L545 599L528 561L513 520L505 477L510 433L529 392L560 359L600 333L640 314L677 296L710 275L742 250L777 223L818 200L864 187H912L957 201L997 224L1033 251L1066 278L1099 304L1132 331L1163 361L1188 397L1201 437L1202 479L1193 520Z"],
  ["#FFA14A", "M1050 520L1043 542L1040 563L1038 586L1035 611L1028 636L1013 658L993 674L968 685L941 691L915 695L890 699L864 702L838 705L810 704L784 698L761 684L743 666L729 644L718 623L706 604L692 585L676 566L661 545L650 520L647 494L654 468L669 446L689 427L710 412L731 397L749 382L768 367L788 352L812 340L837 334H864L890 340L914 349L937 358L961 366L986 374L1012 384L1035 399L1053 420L1062 445L1063 471L1057 497L1050 520Z"],
];
const PINK_PATHS = [
  ["#D64545", "M185 130L188 147L186 164L179 179L166 192L151 201L135 209L122 216L109 224L97 234L83 244L68 252L50 257L32 256L15 251L0 242L-14 232L-27 223L-41 213L-54 203L-66 192L-75 178L-79 162V146L-75 130L-69 116L-65 102L-62 87L-59 72L-56 56L-48 39L-37 26L-21 17L-3 13H16L34 15L50 18L66 19L82 20L99 21L116 25L131 33L143 44L152 58L159 72L165 86L172 100L179 114L185 130Z"],
  ["#EA8080", "M153 130L154 143L150 155L143 165L134 174L124 182L114 189L106 197L97 205L87 212L75 217L63 219L50 218L38 215L26 211L15 207L4 204L-9 201L-21 196L-33 188L-41 178L-45 166V153L-43 141L-39 130L-36 120L-35 109L-34 98L-33 86L-29 75L-21 64L-11 57L1 52L13 49L26 46L38 44L50 42L63 40L76 41L89 44L100 51L108 60L114 71L120 81L125 90L132 99L140 108L148 118L153 130Z"],
  ["#F7C2C2", "M114 130L113 138L110 145L106 151L102 158L99 164L95 171L90 177L83 183L75 186L67 187L58 186L50 184L43 181L36 180L28 179L20 178L11 177L3 173L-3 168L-8 161L-9 153L-10 145V137V130V123V115L-8 108L-5 101L0 95L7 90L14 87L21 84L28 81L34 77L42 73L50 69L59 68L68 70L75 74L82 80L87 86L91 92L95 98L100 104L105 109L110 115L113 122L114 130Z"],
];

function shapes(viewBox, paths, cls) {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", viewBox);
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", `pointer-events-none absolute ${cls}`);
  paths.forEach(([fill, d], i) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", fill);
    p.setAttribute("class", "step-band");
    p.style.setProperty("--i", String(i));
    s.append(p);
  });
  return s;
}

// First name only, without นาย / นางสาว, for the small name tag.
const nick = (name = "") => name.trim().replace(/^(นางสาว|นาง|นาย|น\.ส\.)\s*/, "").split(/\s+/)[0] || name;

// True when the photo's top corners are see-through, i.e. its background was removed.
function isCutout(img) {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, 16, 16);
    const a = g.getImageData(0, 0, 16, 16).data;
    return a[3] < 24 && a[63] < 24; // alpha of the top-left and top-right pixels
  } catch {
    return false;
  }
}

function silhouette() {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", "0 0 100 110");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "absolute bottom-[12%] left-1/2 w-[92%] -translate-x-1/2 fill-white/40");
  const p = document.createElementNS(SVG_NS, "path");
  p.setAttribute("d", "M50 6a23 23 0 1 1 0 46a23 23 0 1 1 0-46zM4 110c0-30 21-50 46-50s46 20 46 50z");
  s.append(p);
  return s;
}

// One party's first candidate standing at the bottom of the hero:
// a background-removed photo stands free with a white outline (the Figma look);
// an ordinary photo sits in an arch; no photo (or a broken one) leaves an outline figure.
function figure(p, m, i) {
  const arch = (kid) => h("span", { class: "absolute inset-x-[8%] bottom-0 h-[88%] overflow-hidden rounded-t-full bg-white/15 ring-4 ring-white" }, kid);
  const slot = h("span", { class: "absolute inset-0 transition duration-300 group-hover:-translate-y-2" }, arch(silhouette()));
  if (m.photo_file) {
    const img = h("img", { src: photoURL(m.photo_file), alt: "", decoding: "async", crossorigin: "anonymous", referrerpolicy: "no-referrer",
      class: "size-full object-cover object-top grayscale" });
    img.addEventListener("load", () => {
      if (isCutout(img)) {
        img.setAttribute("class", "absolute bottom-0 left-1/2 h-full w-auto max-w-[150%] -translate-x-1/2 object-contain object-bottom [filter:grayscale(1)_drop-shadow(3px_0_0_#fff)_drop-shadow(-3px_0_0_#fff)_drop-shadow(0_3px_0_#fff)_drop-shadow(0_-3px_0_#fff)]");
        slot.replaceChildren(img);
      } else slot.replaceChildren(arch(img));
    }, { once: true });
  }
  const tag = h("span", { class: "absolute bottom-[38px] left-1 inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-1 shadow-sm md:bottom-[46px] lg:bottom-[62px] lg:px-2.5" },
    h("span", { class: "grid size-[18px] place-items-center rounded-full font-head text-[9px] font-semibold leading-none lg:size-[22px] lg:text-[11px]",
      style: { "background-color": p.color, color: isLight(p.color) ? "#141414" : "#ffffff" }, text: String(p.number) }),
    h("span", { class: "whitespace-nowrap font-head text-[11px] font-semibold leading-tight text-ink lg:text-[13px]", text: nick(m.name) }));
  return h("a", { href: `party?id=${p.party_id}`, class: `rise group relative block min-w-0 max-w-[220px] flex-1 ${i % 2 ? "h-[88%]" : "h-full"}`, // every other one a little shorter, as in the design
    style: { "--i": String(i) }, title: `${m.name} · พรรค${p.name}`, "aria-label": `${m.name} · พรรค${p.name}` }, slot, tag);
}

boot({ tabs: ["parties", "members", "council", "schedule", "announcements"], active: "index" }, (data, main) => {
  const s = data.settings;
  const parties = visibleParties(data);
  const candidates = parties.reduce((n, p) => n + membersOf(data, p.party_id).length, 0);

  const when = announceWhen(data.schedule);
  const council = data.council || [];

  main.append(subnav("exec", "overview"));
  if (parties.length) {
    // Poster hero, as in Figma (Hero/Poster): each party's first candidate stands at the bottom with a name tag.
    const stat = (big, label) => h("div", { class: "w-[90px] md:w-auto" },
      h("p", { class: "font-head text-[30px] font-medium leading-[1.05] md:text-[44px]", text: big }),
      h("p", { class: "text-xs font-medium leading-[1.4]", text: label }));
    const leads = parties.map((p) => ({ p, m: membersOf(data, p.party_id)[0] })).filter((x) => x.m).slice(0, MAX_FIGURES);
    main.append(h("section", { class: "reveal relative isolate h-[560px] overflow-hidden rounded-[24px] bg-main text-white md:h-[640px] lg:h-[460px]" },
      shapes("108 -165 1565 1426", JAZZ_PATHS, "-z-10 left-[-400px] top-[41px] w-[1277px] md:left-[-326px] md:top-[-5px] md:w-[1565px] lg:left-auto lg:right-[-473px] lg:top-[-165px]"),
      shapes("-80 0 260 260", PINK_PATHS, "-z-10 bottom-[-40px] left-[-60px] w-[160px] md:bottom-[-110px] md:left-[-80px] md:w-[260px]"),
      h("div", { class: "pointer-events-none relative z-10 flex flex-col items-start gap-2.5 px-5 pt-6 md:p-12" },
        h("p", { class: "text-sm font-medium leading-[1.55] md:text-base", text: "การเลือกตั้งองค์การนักศึกษา" }),
        h("h1", { class: "font-head text-[36px] font-semibold leading-[1.1] md:text-[56px]" },
          h("span", { class: "block", text: "รู้จักผู้สมัคร" }), h("span", { class: "block", text: "ก่อนเข้าคูหา" })),
        h("div", { class: "flex gap-6 md:gap-9" }, stat(String(parties.length), "พรรค"), stat(String(candidates), "ผู้สมัครกรรมการบริหาร"),
          stat(council.length ? String(council.length) : "รอ", "ผู้สมัครสภานักศึกษา")),
        h("a", { href: "#parties", class: "pointer-events-auto hidden items-center gap-2 rounded-full bg-white px-[22px] py-3 font-head font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg md:inline-flex" },
          "ดูทุกพรรค", icon("arrow", "size-[18px]"))),
      h("div", { class: "absolute inset-x-[13px] bottom-[-30px] flex h-[230px] items-end justify-center gap-1 md:inset-x-12 md:bottom-[-36px] md:h-[330px] md:gap-4 lg:left-auto lg:right-10 lg:bottom-[-40px] lg:h-[340px] lg:w-[48%] xl:right-[55px] xl:h-[380px] xl:w-[610px]" },
        ...leads.map(({ p, m }, i) => figure(p, m, i)))));
  } else {
    const ghostFace = (txt) => h("span", { class: "grid place-items-center rounded-full bg-white/15 font-head font-semibold text-white ring-4 ring-white/70 size-14 text-lg md:size-28 md:text-3xl", text: txt });
    main.append(pageHero({
      big: true,
      kicker: `การเลือกตั้งองค์การนักศึกษา ปีการศึกษา ${s.academic_year || ""}`.trim(),
      title: ["เลือกตั้ง", `คณะกรรมการบริหาร ${s.academic_year || ""}`.trim()],
      extra: h("div", { class: "mt-8 flex flex-col gap-8 md:flex-row md:items-end md:justify-between" },
        h("div", {},
          h("p", { class: "max-w-md text-lg opacity-95", text: `ยังไม่ประกาศรายชื่อพรรค${when ? ` · จะประกาศ ${when}` : ""}` }),
          h("a", { href: s.apply_status ? "apply" : "schedule", class: "mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-lg" },
            s.apply_status ? "วิธีสมัครแบบพรรค" : "ดูกำหนดการ", icon("arrow", "size-5"))),
        h("div", { class: "flex -space-x-3 md:-space-x-4", "aria-hidden": "true" }, ghostFace("?"), ghostFace("?"), ghostFace("?"))),
    }));
  }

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
