// The Apps Script in the sheet: finds tabs and columns in this template and in the first one,
// and turns the server's messages into the names people see. Runs Code.gs with a fake sheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { TABS, validateTab } from "../assets/js/schema.js";

const root = new URL("..", import.meta.url);
const code = fs.readFileSync(new URL("apps-script/Code.gs", root), "utf8");
const gs = () => { const ctx = {}; vm.createContext(ctx); vm.runInContext(code, ctx); return ctx; };
const plain = (x) => JSON.parse(JSON.stringify(x)); // arrays made inside the script
const sheet = (name, values) => ({ getName: () => name, getDataRange: () => ({ getDisplayValues: () => values }) });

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
