// node --test tests/  — security checks for the sheet → site boundary (no browser needed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSV } from "../assets/js/csv.js";
import { validateTab, safeLink, parseDate, cleanText, settingsMap } from "../assets/js/schema.js";

test("CSV: quotes, commas, newlines, BOM", () => {
  const rows = parseCSV('﻿a,b\r\n"x, ""y""","line1\nline2"\r\n');
  assert.deepEqual(rows, [["a", "b"], ['x, "y"', "line1\nline2"]]);
});

test("links: only https on allowed hosts", () => {
  assert.equal(safeLink("javascript:alert(1)", "Facebook"), null);
  assert.equal(safeLink("http://facebook.com/x", "Facebook"), null);
  assert.equal(safeLink("https://facebook.com.evil.io/x", "Facebook"), null);
  assert.equal(safeLink("https://evil.io/?u=facebook.com", "Facebook"), null);
  assert.equal(safeLink("https://user:pw@facebook.com/x", "Facebook"), null);
  assert.equal(safeLink("data:text/html,<script>", "pdf"), null);
  assert.equal(safeLink("https://www.facebook.com/page", "Facebook"), "https://www.facebook.com/page");
  assert.equal(safeLink("https://drive.google.com/file/d/abc/view", "pdf"), "https://drive.google.com/file/d/abc/view");
  const D = "https://drive.google.com/file/d/1AbCdEfGhIjK_lm-n/view";
  assert.equal(safeLink("https://drive.google.com/file/d/1AbCdEfGhIjK_lm-n/view?usp=sharing", "pdf"), D);
  assert.equal(safeLink("https://drive.google.com/open?id=1AbCdEfGhIjK_lm-n", "pdf"), D);
  assert.equal(safeLink("https://drive.google.com/uc?id=1AbCdEfGhIjK_lm-n&export=download", "pdf"), D);
  assert.equal(safeLink("https://drive.google.com.evil.example/file/d/1AbCdEfGhIjK_lm-n/view", "pdf"), null);
  assert.equal(safeLink("https://www.instagram.com/x", "Facebook"), null); // wrong platform
});

test("channels: a bad url drops the row", () => {
  const t = [["party_id", "platform", "label", "url"], ["1", "Facebook", "ok", "https://facebook.com/a"], ["1", "TikTok", "bad", "https://tiktok.com.evil.io/"]];
  const { rows, problems } = validateTab("channels", t);
  assert.equal(rows.length, 1);
  assert.deepEqual(problems, ["channels แถว 3: ค่าใน url ไม่ถูกต้อง"]); // once, not again as missing
});

test("files: no paths or odd names", () => {
  const t = [["number", "name", "faculty", "year", "photo_file", "slogan", "intro"],
    ["1", "ก", "ค", "2", "../../secret.png", "", ""], ["2", "ข", "ค", "2", "c-02.webp", "", ""], ["3", "ง", "ค", "2", "a.svg", "", ""]];
  const { rows } = validateTab("council", t);
  assert.deepEqual(rows.map((r) => r.photo_file), ["", "c-02.webp", ""]);
});

test("text: control and bidi-override chars stripped, html kept as plain text", () => {
  assert.equal(cleanText("a‮b\u0000c  d"), "abc d");
  assert.equal(cleanText("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>"); // rendered via textContent only
});

test("colors and numbers", () => {
  const t = [["party_id", "number", "name", "short_name", "slogan", "color", "logo_file", "about", "visible"],
    ["1", "1", "A", "", "", "red;background:url(x)", "", "", "แสดง"], ["2", "2", "B", "", "", "#12AB34", "", "", "แสดง"], ["99", "3", "C", "", "", "#123456", "", "", "แสดง"]];
  const { rows } = validateTab("parties", t);
  assert.deepEqual(rows.map((r) => r.color), ["#12ab34"]);
});

test("missing column = reject the whole tab", () => {
  assert.throws(() => validateTab("members", [["party_id", "order", "name"]]), /position/);
});

test("dates: ISO, Thai-locale d/m/y, Buddhist years", () => {
  assert.equal(parseDate("2026-12-11"), "2026-12-11");
  assert.equal(parseDate("11/12/2026"), "2026-12-11");
  assert.equal(parseDate("11/12/2569"), "2026-12-11");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate("tomorrow"), null);
});

test("settings: form links must be google forms", () => {
  const s = settingsMap([{ key: "exec_form_url", value: "https://forms.gle/abc" }, { key: "council_form_url", value: "https://phish.io/form" }]);
  assert.equal(s.exec_form_url, "https://forms.gle/abc");
  assert.equal(s.council_form_url, "");
});

test("faculties: name required, short name optional", () => {
  const { rows } = validateTab("faculties", parseCSV("name,short_name\nอุตสาหกรรมเกษตร,\nบริหารธุรกิจและอุตสาหกรรมบริการ,บริหารธุรกิจฯ\n,ลอย\n"));
  assert.equal(rows.length, 2);
  assert.equal(rows[1].short_name, "บริหารธุรกิจฯ");
});
