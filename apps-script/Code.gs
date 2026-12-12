/**
 * ปุ่ม "เผยแพร่ขึ้นเว็บ" สำหรับไฟล์หลักของ กกต.
 * วางไฟล์นี้ใน ส่วนขยาย > Apps Script ของไฟล์หลัก (ดู SETUP.md)
 *
 * ส่งเฉพาะแท็บและคอลัมน์ใน PUBLIC ด้านล่าง — แท็บ _private, README, lists
 * และคอลัมน์ note ใน settings ไม่ถูกส่งออก
 *
 * Script Properties (การตั้งค่าโปรเจกต์ > คุณสมบัติของสคริปต์):
 *   PUBLISH_URL      https://<project ref>.supabase.co/functions/v1/data/api/publish
 *                    (เซิร์ฟเวอร์ข้อมูล ไม่ใช่ที่อยู่หน้าเว็บ — ดู SETUP.md)
 *   PUBLISH_SECRET   คีย์ลับ (อย่างน้อย 32 ตัวอักษร) ต้องตรงกับ PUBLISH_SECRET ที่ตั้งใน Supabase
 *   PHOTO_FOLDER_ID  ID ของโฟลเดอร์ Drive ที่เก็บรูปผู้สมัคร (ส่วนท้ายของลิงก์โฟลเดอร์)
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
var PHOTO_SIZE = 400; // px, longest side — Drive resizes and re-encodes (drops camera metadata).
                      // 400 is sharp at the sizes the site shows and keeps first visits light
                      // (the free data plan counts every byte sent to new visitors).

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("กกต.")
    .addItem("เผยแพร่ขึ้นเว็บ", "publish")
    .addSeparator()
    .addItem("ตรวจการตั้งค่า", "checkSetup")
    .addToUi();
}

function props_() {
  var p = PropertiesService.getScriptProperties();
  return { url: p.getProperty("PUBLISH_URL") || "", secret: p.getProperty("PUBLISH_SECRET") || "", folder: p.getProperty("PHOTO_FOLDER_ID") || "" };
}

function checkSetup() {
  var ui = SpreadsheetApp.getUi(), c = props_(), msg = [];
  msg.push(/^https:\/\/[^\/?#]+(\/[\w.-]+)*\/api\/publish$/.test(c.url) ? "✓ PUBLISH_URL" : "✗ PUBLISH_URL ต้องเป็น https://…/api/publish (ดู SETUP.md)");
  msg.push(c.secret.length >= 32 ? "✓ PUBLISH_SECRET" : "✗ PUBLISH_SECRET สั้นเกินไป (อย่างน้อย 32 ตัว)");
  try { msg.push(c.folder ? "✓ โฟลเดอร์รูป: " + DriveApp.getFolderById(c.folder).getName() : "– ยังไม่ตั้ง PHOTO_FOLDER_ID (ถ้าไม่มีรูปก็ไม่เป็นไร)"); }
  catch (e) { msg.push("✗ เปิดโฟลเดอร์รูปไม่ได้ — ตรวจ PHOTO_FOLDER_ID และสิทธิ์เข้าถึง"); }
  var missing = Object.keys(PUBLIC).filter(function (t) { return t !== "faculties" && !SpreadsheetApp.getActive().getSheetByName(t); });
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

    var tabs = {}, problems = [];
    Object.keys(PUBLIC).forEach(function (t) {
      var sh = SpreadsheetApp.getActive().getSheetByName(t);
      if (!sh) { if (t !== "faculties") problems.push("ไม่พบแท็บ " + t); return; }
      tabs[t] = readTab_(sh, PUBLIC[t], problems);
    });
    var photos = problems.length ? {} : collectPhotos_(tabs, c.folder, problems);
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
      ui.alert("ข้อมูลยังไม่ถูกต้อง — เว็บยังแสดงชุดเดิม", (out.problems || []).slice(0, 20).join("\n"), ui.ButtonSet.OK);
    } else if (code === 401) {
      ui.alert("เซิร์ฟเวอร์ไม่รับ (คีย์ไม่ตรงหรือเวลาเครื่องคลาดเคลื่อน) — ติดต่อผู้ดูแลเว็บ");
    } else {
      ui.alert("ส่งไม่สำเร็จ (HTTP " + code + ")", (out.problems || [out.error || "ลองใหม่อีกครั้ง"]).join("\n"), ui.ButtonSet.OK);
    }
  } finally {
    lock.releaseLock();
  }
}

// Header row + data rows as display strings, only the public columns, in schema order.
function readTab_(sh, cols, problems) {
  var values = sh.getDataRange().getDisplayValues();
  var header = (values[0] || []).map(function (h) { return String(h).trim(); });
  var idx = cols.map(function (k) {
    var i = header.indexOf(k);
    if (i < 0) problems.push(sh.getName() + ": ไม่พบคอลัมน์ " + k);
    return i;
  });
  var rows = [cols.slice()];
  for (var r = 1; r < values.length; r++) {
    var row = idx.map(function (i) { return i < 0 ? "" : String(values[r][i]); });
    if (row.join("").trim() !== "") rows.push(row);
  }
  return rows;
}

function collectPhotos_(tabs, folderId, problems) {
  var names = {};
  Object.keys(PHOTO_COLS).forEach(function (t) {
    var table = tabs[t]; if (!table) return;
    var col = table[0].indexOf(PHOTO_COLS[t]);
    for (var r = 1; r < table.length; r++) { var n = table[r][col].trim(); if (n) names[n] = true; }
  });
  var list = Object.keys(names);
  if (!list.length) return {};
  if (!folderId) { problems.push("มีชื่อไฟล์รูปในชีท แต่ยังไม่ได้ตั้ง PHOTO_FOLDER_ID"); return {}; }
  var folder = DriveApp.getFolderById(folderId), out = {};
  list.forEach(function (name) {
    var it = folder.getFilesByName(name);
    if (!it.hasNext()) { problems.push("ไม่พบรูป " + name + " ในโฟลเดอร์"); return; }
    var file = it.next();
    if (it.hasNext()) { problems.push("มีรูปชื่อ " + name + " ซ้ำกันในโฟลเดอร์"); return; }
    try { out[name] = Utilities.base64Encode(resized_(file)); }
    catch (e) { problems.push("อ่านรูป " + name + " ไม่ได้: " + e.message); }
  });
  return out;
}

// Drive's thumbnail service returns a resized, re-encoded copy. Falls back to the original file.
function resized_(file) {
  var meta = Drive.Files.get(file.getId(), { fields: "thumbnailLink" });
  if (meta.thumbnailLink) {
    var link = meta.thumbnailLink.replace(/=s\d+$/, "") + "=s" + PHOTO_SIZE;
    var res = UrlFetchApp.fetch(link, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) return res.getContent();
  }
  if (file.getSize() > 3 * 1024 * 1024) throw new Error("ไฟล์ใหญ่เกิน 3 MB");
  return file.getBlob().getBytes();
}

function hex_(bytes) {
  return bytes.map(function (b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");
}
