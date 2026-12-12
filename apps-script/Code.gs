/**
 * ปุ่ม "เผยแพร่ขึ้นเว็บ" สำหรับไฟล์หลักของ กกต.
 * วางไฟล์นี้ใน ส่วนขยาย > Apps Script ของไฟล์หลัก (ดู SETUP.md)
 *
 * ส่งเฉพาะแท็บและคอลัมน์ใน PUBLIC ด้านล่าง — แท็บ เริ่มที่นี่, รายการตัวเลือก, ข้อมูลส่วนตัว
 * และคอลัมน์ช่วยกรอก (หัวข้อ, คำอธิบาย, ชื่อพรรค) ไม่ถูกส่งออก
 *
 * หาแท็บจากชื่อไทยใน TAB_NAMES (หรือชื่อระบบแบบเทมเพลตรุ่นแรก) และหาคอลัมน์จากรหัสระบบ
 * ในแถวที่ 1 ที่ซ่อนไว้ แถวที่ 2 คือหัวตารางภาษาไทย ใช้แปลข้อความแจ้งผิดให้คนกรอกอ่านเข้าใจ
 *
 * Script Properties (การตั้งค่าโปรเจกต์ > พร็อพเพอร์ตี้ของสคริปต์):
 *   PUBLISH_URL      https://<project ref>.supabase.co/functions/v1/data/api/publish
 *                    (เซิร์ฟเวอร์ข้อมูล ไม่ใช่ที่อยู่หน้าเว็บ — ดู SETUP.md)
 *   PUBLISH_SECRET   คีย์ลับ (อย่างน้อย 32 ตัวอักษร) ต้องตรงกับ PUBLISH_SECRET ที่ตั้งใน Supabase
 *
 * รูปผู้สมัครและโลโก้: แทรกลงในช่องรูปของชีทเลย (แทรก > รูปภาพ > แทรกรูปภาพในเซลล์)
 * ตอนเผยแพร่ ระบบให้ Google ย่อรูปเหลือ 400 px และแปลงเป็น WebP (ไม่มีข้อมูลกล้อง/GPS ติดไป)
 */

// Keep in sync with assets/js/schema.js (tests/receiver.test.mjs checks this).
var PUBLIC = {
  settings: ["key", "value"],
  parties: ["party_id", "number", "name", "short_name", "slogan", "color", "logo_file", "about", "visible"],
  members: ["party_id", "order", "position", "name", "faculty", "year", "photo_file", "intro"],
  policies: ["party_id", "order", "title", "detail"],
  channels: ["party_id", "platform", "label", "url"],
  council: ["number", "name", "faculty", "year", "photo_file", "slogan", "intro"],
  schedule: ["order", "track", "date", "date_text", "title", "detail", "status"],
  announcements: ["number", "date", "category", "track", "title", "summary", "pdf_url"],
  faculties: ["name", "short_name"]
};
var PHOTO_COLS = { members: "photo_file", council: "photo_file", parties: "logo_file" };
// Thai tab names — keep in sync with TAB_NAMES in tools/make_template.py
var TAB_NAMES = {
  settings: "ตั้งค่าเว็บ", schedule: "กำหนดการ", announcements: "ประกาศ", parties: "พรรค", members: "ผู้สมัครพรรค",
  policies: "นโยบาย", channels: "ช่องทางพรรค", council: "ผู้สมัครสภา", faculties: "คณะ"
};
var LABELS = {}; // tab → { key: Thai header } of the sheet being published (filled by readTab_)
var HEX = /^#[0-9a-fA-F]{6}$/;
// Size option for an in-cell image's Google-hosted copy: 400 px on the longest side, re-encoded
// as WebP (keeps logo transparency, drops camera metadata).
var PHOTO_SIZE = "=s400-rw";
var PHOTO_WHERE = {}; // photo name sent → where it is in the sheet, for messages
                      // 400 is sharp at the sizes the site shows and keeps first visits light
                      // (the free data plan counts every byte sent to new visitors).

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("กกต.")
    .addItem("เผยแพร่ขึ้นเว็บ", "publish")
    .addSeparator()
    .addItem("ตรวจการตั้งค่า", "checkSetup")
    .addToUi();
  try { paintColors_(findSheet_("parties")); } catch (e) {}
}

// Typing a colour in the พรรค tab turns the cell that colour, so people see what they picked.
function onEdit(e) {
  try {
    var sh = e.range.getSheet();
    if (sh.getName() === TAB_NAMES.parties || sh.getName() === "parties") paintColors_(sh);
  } catch (err) {}
}

function findSheet_(tab) {
  var ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(TAB_NAMES[tab]) || ss.getSheetByName(tab);
}

function paintColors_(sh) {
  if (!sh) return;
  var keys = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0], c = keys.indexOf("color");
  var first = sh.getName() === TAB_NAMES.parties ? 3 : 2, last = sh.getLastRow();
  if (c < 0 || last < first) return;
  var range = sh.getRange(first, c + 1, last - first + 1, 1);
  var vals = range.getDisplayValues().map(function (v) { return v[0].trim(); });
  range.setBackgrounds(vals.map(function (v) { return [HEX.test(v) ? v : null]; }));
  range.setFontColors(vals.map(function (v) { return [HEX.test(v) ? textOn_(v) : null]; }));
}

function textOn_(hex) {
  var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 160 ? "#ffffff" : "#17110f";
}

function props_() {
  var p = PropertiesService.getScriptProperties();
  return { url: p.getProperty("PUBLISH_URL") || "", secret: p.getProperty("PUBLISH_SECRET") || "" };
}

function checkSetup() {
  var ui = SpreadsheetApp.getUi(), c = props_(), msg = [];
  msg.push(/^https:\/\/[^\/?#]+(\/[\w.-]+)*\/api\/publish$/.test(c.url) ? "✓ PUBLISH_URL" : "✗ PUBLISH_URL ต้องเป็น https://…/api/publish (ดู SETUP.md)");
  msg.push(c.secret.length >= 32 ? "✓ PUBLISH_SECRET" : "✗ PUBLISH_SECRET สั้นเกินไป (อย่างน้อย 32 ตัว)");
  var missing = Object.keys(PUBLIC).filter(function (t) { return t !== "faculties" && !findSheet_(t); })
    .map(function (t) { return TAB_NAMES[t]; });
  msg.push(missing.length ? "✗ ไม่พบแท็บ: " + missing.join(", ") : "✓ แท็บครบ");
  ui.alert("ตรวจการตั้งค่า", msg.join("\n"), ui.ButtonSet.OK);
}

function publish() {
  var ui = SpreadsheetApp.getUi();
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) { ui.alert("มีคนกำลังเผยแพร่อยู่ ลองใหม่อีกสักครู่"); return; }
  try {
    var c = props_();
    if (!c.url || c.secret.length < 32) { ui.alert("ยังตั้งค่าไม่ครบ — เมนู กกต. > ตรวจการตั้งค่า"); return; }
    if (ui.alert("เผยแพร่ขึ้นเว็บ", "ข้อมูลในไฟล์นี้จะขึ้นเว็บทันทีหลังตรวจผ่าน ดำเนินการต่อ?", ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

    var tabs = {}, images = [], problems = [];
    Object.keys(PUBLIC).forEach(function (t) {
      var sh = findSheet_(t);
      if (!sh) { if (t !== "faculties") problems.push("ไม่พบแท็บ " + TAB_NAMES[t]); return; }
      tabs[t] = readTab_(sh, t, PUBLIC[t], problems, images);
    });
    var photos = problems.length ? {} : collectPhotos_(tabs, images, problems);
    if (problems.length) { ui.alert("ยังเผยแพร่ไม่ได้", problems.slice(0, 20).join("\n"), ui.ButtonSet.OK); return; }

    var body = JSON.stringify({ schema_version: "1", tabs: tabs, photos: photos });
    var ts = String(Math.floor(Date.now() / 1000));
    var sig = hex_(Utilities.computeHmacSha256Signature(Utilities.newBlob(ts + "." + body).getBytes(), Utilities.newBlob(c.secret).getBytes()));
    var res = UrlFetchApp.fetch(c.url, {
      method: "post", contentType: "application/json; charset=utf-8", payload: Utilities.newBlob(body).getBytes(),
      headers: { "X-SO-Timestamp": ts, "X-SO-Signature": sig }, muteHttpExceptions: true, followRedirects: false
    });
    var code = res.getResponseCode(), out = {};
    try { out = JSON.parse(res.getContentText()); } catch (e) {}
    if (code === 200 && out.ok) {
      var n = out.counts || {};
      ui.alert("เผยแพร่แล้ว ✓", "พรรค " + n.parties + " · ผู้สมัครพรรค " + n.members + " · ผู้สมัครสภา " + n.council +
        " · ประกาศ " + n.announcements + " · รูป " + out.photos + "\nรหัสชุดข้อมูล " + out.id, ui.ButtonSet.OK);
    } else if (code === 422) {
      ui.alert("ข้อมูลยังไม่ถูกต้อง — เว็บยังแสดงชุดเดิม", (out.problems || []).slice(0, 20).map(translate_).join("\n"), ui.ButtonSet.OK);
    } else if (code === 401) {
      ui.alert("เซิร์ฟเวอร์ไม่รับ (คีย์ไม่ตรงหรือเวลาเครื่องคลาดเคลื่อน) — ติดต่อผู้ดูแลเว็บ");
    } else {
      ui.alert("ส่งไม่สำเร็จ (HTTP " + code + ")", (out.problems || [out.error || "ลองใหม่อีกครั้ง"]).join("\n"), ui.ButtonSet.OK);
    }
  } finally {
    lock.releaseLock();
  }
}

// The public columns as display strings, in schema order: [keys, then one row per sheet row].
// Columns are found by the system keys in row 1. In a tab with a Thai name (this template), row 2
// holds the Thai headers: it is sent as an empty row (skipped by the server) and its text is kept
// for translate_. Tabs named by key are the first template (data from row 2). Empty rows stay in
// place, so the server's "แถว N" is the row number people see in the sheet.
function readTab_(sh, tab, cols, problems, images) {
  var values = sh.getDataRange().getDisplayValues();
  var keys = (values[0] || []).map(function (h) { return String(h).trim(); });
  var labelRow = sh.getName() === TAB_NAMES[tab] && values.length > 1 ? 1 : -1;
  var labels = {};
  var idx = cols.map(function (k) {
    var i = keys.indexOf(k);
    if (i < 0) problems.push("แท็บ " + sh.getName() + ": ไม่พบคอลัมน์ " + k + " (แถวหัวตารางถูกแก้หรือลบ)");
    labels[k] = (i >= 0 && labelRow > 0 && String(values[labelRow][i]).trim()) || k;
    return i;
  });
  LABELS[tab] = labels;
  var rows = [cols.slice()];
  for (var r = 1; r < values.length; r++) {
    rows.push(idx.map(function (i) { return i < 0 || r === labelRow ? "" : String(values[r][i]); }));
  }
  if (PHOTO_COLS[tab]) readImages_(sh, tab, rows, cols.indexOf(PHOTO_COLS[tab]), idx, labelRow, problems, images || []);
  while (rows.length > 1 && rows[rows.length - 1].join("").trim() === "") rows.pop();
  return rows;
}

// Photo cells hold images inserted into the cell. Each is queued for collectPhotos_, which puts
// the photo's name in the cell. Text, or an image floating over the grid, is a problem to fix.
function readImages_(sh, tab, rows, k, idx, labelRow, problems, images) {
  var i = idx[k];
  if (i < 0) return;
  var where = function (r) { return "แท็บ " + sh.getName() + " แถว " + (r + 1); };
  var label = "“" + LABELS[tab][PHOTO_COLS[tab]] + "”";
  var raw = sh.getRange(1, i + 1, rows.length, 1).getValues();
  for (var r = 1; r < rows.length; r++) {
    if (r === labelRow) continue;
    var v = raw[r][0];
    if (v && typeof v === "object" && typeof v.getContentUrl === "function") {
      images.push({ tab: tab, row: r, col: k, image: v, where: where(r) });
      rows[r][k] = "(รูป)"; // not blank, so the row is kept until collectPhotos_ names it
      continue;
    }
    if (rows[r][k].trim() !== "") {
      problems.push(where(r) + ": ช่อง " + label + " ต้องเป็นรูป — คลิกช่องนั้น แล้วเมนู แทรก › รูปภาพ › แทรกรูปภาพในเซลล์");
    }
    rows[r][k] = "";
  }
  (sh.getImages ? sh.getImages() : []).forEach(function (img) {
    var r = img.getAnchorCell().getRow() - 1;
    if (r > Math.max(labelRow, 0)) problems.push(where(r) + ": มีรูปวางลอยบนตาราง — คลิกรูป › ⋮ › วางรูปภาพในเซลล์ที่เลือก (ให้รูปอยู่ในช่อง " + label + ")");
  });
}

// The server names tabs and columns by system key ("members แถว 5: ค่าใน year ไม่ถูกต้อง");
// say it with the names people see in the sheet ("แท็บ ผู้สมัครพรรค แถว 5: ช่อง “ชั้นปี” ไม่ถูกต้อง").
function translate_(msg) {
  msg = String(msg).replace(/^รูป (img-[0-9a-f]+\.\w+): /, function (all, n) { return PHOTO_WHERE[n] ? "รูปใน " + PHOTO_WHERE[n].join(", ") + ": " : all; }).replace(/^ไม่พบแท็บ ([a-z_]+) /, function (all, t) { return TAB_NAMES[t] ? "ไม่พบแท็บ " + TAB_NAMES[t] + " " : all; });
  var m = /^(?:แท็บ )?([a-z_]+)((?: แถว \d+)?:.*)$/.exec(msg);
  if (!m || !TAB_NAMES[m[1]]) return msg;
  var labels = LABELS[m[1]] || {};
  var name = function (k) { return "“" + (labels[k] || k) + "”"; };
  var rest = m[2]
    .replace(/ค่าใน ([a-z_]+) ไม่ถูกต้อง/, function (_, k) { return "ช่อง " + name(k) + " ไม่ถูกต้อง"; })
    .replace(/ขาด ([a-z_, ]+?) — ข้ามแถวนี้/, function (_, ks) { return "ยังไม่ได้กรอก " + ks.split(/,\s*/).map(name).join(", "); });
  return "แท็บ " + TAB_NAMES[m[1]] + rest;
}

// Fetches Google's resized copy of every queued image (20 at a time) and names each by its
// content, so the same photo in two rows is sent once.
function collectPhotos_(tabs, images, problems) {
  var photos = {};
  PHOTO_WHERE = {};
  for (var i = 0; i < images.length; i += 20) {
    var batch = images.slice(i, i + 20).filter(function (it) {
      it.url = String(it.image.getContentUrl() || "").replace(/=s\d+[\w-]*/, PHOTO_SIZE);
      if (/^https:\/\//.test(it.url)) return true;
      problems.push(it.where + ": อ่านรูปไม่ได้ ลองลบรูปแล้วแทรกใหม่");
      return false;
    });
    var responses = UrlFetchApp.fetchAll(batch.map(function (it) { return { url: it.url, muteHttpExceptions: true }; }));
    responses.forEach(function (res, j) {
      var it = batch[j];
      if (res.getResponseCode() !== 200) { problems.push(it.where + ": อ่านรูปไม่ได้ ลองลบรูปแล้วแทรกใหม่"); return; }
      var bytes = res.getContent();
      var ext = { "image/png": "png", "image/jpeg": "jpg" }[res.getBlob().getContentType()] || "webp";
      var name = "img-" + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)).slice(0, 24) + "." + ext;
      if (!photos[name]) photos[name] = Utilities.base64Encode(bytes);
      (PHOTO_WHERE[name] = PHOTO_WHERE[name] || []).push(it.where);
      tabs[it.tab][it.row][it.col] = name;
    });
  }
  return photos;
}

function hex_(bytes) {
  return bytes.map(function (b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");
}
