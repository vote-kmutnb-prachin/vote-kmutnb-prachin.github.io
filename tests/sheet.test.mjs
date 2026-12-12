// The Apps Script in the sheet: finds tabs and columns in this template and in the first one,
// and turns the server's messages into the names people see. Runs Code.gs with a fake sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import { TABS, validateTab } from "../assets/js/schema.js";

const root = new URL("..", import.meta.url);
const code = fs.readFileSync(new URL("apps-script/Code.gs", root), "utf8");
const gs = (globals = {}) => { const ctx = { ...globals }; vm.createContext(ctx); vm.runInContext(code, ctx); return ctx; };
const plain = (x) => JSON.parse(JSON.stringify(x)); // arrays made inside the script
// raw: { "row,col": value } for cells whose value is not their text (images); floating: anchor rows
const sheet = (name, values, raw = {}, floating = []) => ({
  getName: () => name,
  getDataRange: () => ({ getDisplayValues: () => values }),
  getRange: (row, col, n) => ({ getValues: () => Array.from({ length: n }, (_, i) => [raw[`${row + i},${col}`] ?? values[row - 1 + i][col - 1]]) }),
  getImages: () => floating.map((r) => ({ getAnchorCell: () => ({ getRow: () => r }) })),
});
const image = (url) => ({ getContentUrl: () => url });
const fakeGoogle = (fetched) => ({
  UrlFetchApp: {
    fetchAll: (reqs) => reqs.map(({ url }) => {
      fetched.push(url);
      const bytes = [...Buffer.from(url.includes("broken") ? "" : `image of ${url.split("?")[0]}`)];
      return { getResponseCode: () => (url.includes("broken") ? 403 : 200), getContent: () => bytes, getBlob: () => ({ getContentType: () => "image/webp" }) };
    }),
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" },
    computeDigest: (_, bytes) => [...crypto.createHash("sha256").update(Buffer.from(bytes)).digest()].map((b) => (b > 127 ? b - 256 : b)),
    base64Encode: (bytes) => Buffer.from(bytes).toString("base64"),
  },
});

test("tab names match the template builder", () => {
  const py = fs.readFileSync(new URL("tools/make_template.py", root), "utf8");
  const block = py.slice(py.indexOf("TAB_NAMES = {"), py.indexOf("}", py.indexOf("TAB_NAMES = {")));
  const fromPy = Object.fromEntries([...block.matchAll(/"(\w+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(JSON.parse(JSON.stringify(gs().TAB_NAMES)), fromPy);
  assert.deepEqual(Object.keys(fromPy).sort(), Object.keys(TABS).sort());
});

test("this template: keys in row 1, Thai headers in row 2, sheet row numbers in messages", () => {
  const ctx = gs();
  const values = [
    ["party_name", "order", "position", "name", "faculty", "year", "photo_file", "intro", "party_id"],
    ["พรรค", "ลำดับในพรรค", "ตำแหน่ง", "ชื่อ-นามสกุล", "คณะ", "ชั้นปี", "ไฟล์รูป", "แนะนำตัว", "พรรค"],
    ["ทดสอบ", "1", "เลขานุการ", "สมมติ ใจดี", "คณะสมมติ", "2", "", "", "1"],
    ["", "", "", "", "", "", "", "", ""],
    ["ทดสอบ", "2", "กรรมการ", "ตัวอย่าง มีสุข", "คณะสมมติ", "9", "", "", "1"],
    ["ไม่มีพรรคนี้", "3", "กรรมการ", "ลอง ดูก่อน", "คณะสมมติ", "1", "", "", "?"],
    ["", "", "", "", "", "", "", "", ""],
  ];
  const problems = [];
  const table = ctx.readTab_(sheet("ผู้สมัครพรรค", values), "members", ctx.PUBLIC.members, problems);
  assert.deepEqual(problems, []);
  assert.deepEqual(plain(table[0]), TABS.members.map(([k]) => k));
  assert.equal(table.length, 6, "header row is sent blank, trailing blank rows dropped");
  assert.equal(table[2][0], "1", "party_id comes from the hidden column");
  const { rows, problems: p } = validateTab("members", table);
  assert.equal(rows.length, 1);
  assert.deepEqual(p.map(ctx.translate_), [
    "แท็บ ผู้สมัครพรรค แถว 5: ช่อง “ชั้นปี” ไม่ถูกต้อง",
    "แท็บ ผู้สมัครพรรค แถว 6: ช่อง “พรรค” ไม่ถูกต้อง",
  ]);
});

test("missing values name the Thai headers", () => {
  const ctx = gs();
  const values = [["order", "title", "track", "date", "date_text", "detail", "status"],
    ["ลำดับ", "ขั้นตอน", "ใช้กับ", "วันที่", "หรือพิมพ์แทนวันที่", "รายละเอียด", "สถานะ"],
    ["1", "", "", "", "", "สมมติ", ""]];
  const table = ctx.readTab_(sheet("กำหนดการ", values), "schedule", ctx.PUBLIC.schedule, []);
  const { problems } = validateTab("schedule", table);
  assert.deepEqual(problems.map(ctx.translate_), ["แท็บ กำหนดการ แถว 3: ยังไม่ได้กรอก “ใช้กับ”, “ขั้นตอน”, “สถานะ”"]);
});

test("settings: section rows and helper columns are not sent", () => {
  const ctx = gs();
  const values = [["topic", "value", "note", "key"], ["หัวข้อ", "ค่า", "คำอธิบาย", "รหัสระบบ"],
    ["ข้อมูลเว็บ", "", "", ""], ["ชื่อเว็บ", "เว็บสมมติ", "แสดงด้านบน", "site_title"]];
  const table = ctx.readTab_(sheet("ตั้งค่าเว็บ", values), "settings", ctx.PUBLIC.settings, []);
  assert.deepEqual(plain(table[0]), TABS.settings.map(([k]) => k));
  const { rows } = validateTab("settings", table);
  assert.deepEqual(rows, [{ key: "site_title", value: "เว็บสมมติ" }]);
});

test("the first template (English tab names, data from row 2) still works", () => {
  const ctx = gs();
  const values = [["key", "value", "note"], ["site_title", "เว็บสมมติ", ""]];
  const problems = [];
  const table = ctx.readTab_(sheet("settings", values), "settings", ctx.PUBLIC.settings, problems);
  assert.deepEqual(problems, []);
  assert.equal(validateTab("settings", table).rows.length, 1);
  assert.equal(ctx.translate_("members แถว 4: ค่าใน year ไม่ถูกต้อง"), "แท็บ ผู้สมัครพรรค แถว 4: ช่อง “year” ไม่ถูกต้อง");
});

test("a removed column and a missing tab are named in Thai", () => {
  const ctx = gs();
  const problems = [];
  ctx.readTab_(sheet("คณะ", [["name"], ["ชื่อคณะ"]]), "faculties", ctx.PUBLIC.faculties, problems);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /แท็บ คณะ: ไม่พบคอลัมน์ short_name/);
  assert.equal(ctx.translate_("ไม่พบแท็บ council หรือรูปแบบไม่ถูกต้อง"), "ไม่พบแท็บ ผู้สมัครสภา หรือรูปแบบไม่ถูกต้อง");
  assert.equal(ctx.translate_("ข้อความอื่น"), "ข้อความอื่น");
});

test("photos: images in cells are fetched small, named by content, sent once", () => {
  const fetched = [];
  const ctx = gs(fakeGoogle(fetched));
  const values = [["number", "name", "faculty", "year", "photo_file", "slogan", "intro"],
    ["เบอร์", "ชื่อ", "คณะ", "ชั้นปี", "รูป", "คำขวัญ", "แนะนำตัว"],
    ["1", "สมมติ ใจดี", "คณะสมมติ", "2", "", "", ""],
    ["2", "ตัวอย่าง มีสุข", "คณะสมมติ", "3", "", "", ""],
    ["3", "ลอง ดูก่อน", "คณะสมมติ", "1", "", "", ""],
    ["", "", "", "", "", "", ""]];
  const same = "https://docs.google.com/made-up/a=s2048?key=k1";
  const raw = { "3,5": image(same), "4,5": image(same), "6,5": image("https://docs.google.com/made-up/b=s2048?key=k2") };
  const images = [], problems = [];
  const table = ctx.readTab_(sheet("ผู้สมัครสภา", values, raw), "council", ctx.PUBLIC.council, problems, images);
  assert.deepEqual(problems, []);
  assert.equal(images.length, 3);
  assert.equal(table.length, 6, "a row with only a photo is kept until the photo is named");
  const tabs = { council: table };
  const photos = ctx.collectPhotos_(tabs, images, problems);
  assert.deepEqual(problems, []);
  assert.ok(fetched.every((u) => u.includes("=s400-rw?key=")), "asks Google for a 400 px WebP copy");
  assert.equal(Object.keys(photos).length, 2, "the same picture twice is sent once");
  const [a, b, , d] = table.slice(2).map((r) => r[4]);
  assert.match(a, /^img-[0-9a-f]{24}\.webp$/);
  assert.equal(a, b);
  assert.notEqual(a, d);
  assert.equal(ctx.translate_(`รูป ${d}: รูปเล็กเกินไป (40×40)`), "รูปใน แท็บ ผู้สมัครสภา แถว 6: รูปเล็กเกินไป (40×40)");
  const { rows, problems: p } = validateTab("council", table);
  assert.equal(rows.length, 3);
  assert.deepEqual(p, ["council แถว 6: ขาด number, name, faculty, year — ข้ามแถวนี้"]);
});

test("photos: typed text, floating images and unreadable images are named in Thai", () => {
  const ctx = gs(fakeGoogle([]));
  const values = [["number", "name", "faculty", "year", "photo_file", "slogan", "intro"],
    ["เบอร์", "ชื่อ", "คณะ", "ชั้นปี", "รูป", "คำขวัญ", "แนะนำตัว"],
    ["1", "สมมติ ใจดี", "คณะสมมติ", "2", "p1-01.jpg", "", ""],
    ["2", "ตัวอย่าง มีสุข", "คณะสมมติ", "3", "", "", ""]];
  const images = [], problems = [];
  const raw = { "4,5": image("https://docs.google.com/made-up/broken=s2048?key=k") };
  const table = ctx.readTab_(sheet("ผู้สมัครสภา", values, raw, [4, 1]), "council", ctx.PUBLIC.council, problems, images);
  assert.equal(table[2][4], "", "text is never sent as a photo name");
  assert.deepEqual(problems, [
    "แท็บ ผู้สมัครสภา แถว 3: ช่อง “รูป” ต้องเป็นรูป — คลิกช่องนั้น แล้วเมนู แทรก › รูปภาพ › แทรกรูปภาพในเซลล์",
    "แท็บ ผู้สมัครสภา แถว 4: มีรูปวางลอยบนตาราง — คลิกรูป › ⋮ › วางรูปภาพในเซลล์ที่เลือก (ให้รูปอยู่ในช่อง “รูป”)",
  ]);
  const more = [];
  ctx.collectPhotos_({ council: table }, images.concat({ tab: "council", row: 3, col: 4, image: image(null), where: "แท็บ ผู้สมัครสภา แถว 4" }), more);
  assert.deepEqual(more, ["แท็บ ผู้สมัครสภา แถว 4: อ่านรูปไม่ได้ ลองลบรูปแล้วแทรกใหม่", "แท็บ ผู้สมัครสภา แถว 4: อ่านรูปไม่ได้ ลองลบรูปแล้วแทรกใหม่"]);
});
