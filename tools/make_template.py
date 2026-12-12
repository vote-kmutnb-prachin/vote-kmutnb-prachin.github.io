"""Builds the Google-Sheets-ready Excel template AND the sample CSVs the site uses in sample mode.

One source of truth: SCHEMA below is the column contract the website checks
(assets/js/schema.js mirrors it — bump SCHEMA_VERSION in both when columns change).
LAYOUT is only how the sheet looks to กกต.: Thai tab names and headers, columns in the order
people fill them, helper columns. apps-script/Code.gs finds every column by the system key in
the hidden first row, so the layout can change without touching the website.

All data here is MADE UP. Never put real candidate data in this repo.

Run:  python tools/make_template.py
"""
import csv
import datetime as dt
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_VERSION = "1"

# ---------------------------------------------------------------- lists (dropdowns)
POSITIONS = [
    "รองนายกองค์การนักศึกษา",
    "ผู้ช่วยรองนายกฯ ฝ่ายกิจการภายในและประกันคุณภาพ",
    "ผู้ช่วยรองนายกฯ ฝ่ายกิจการภายนอก",
    "ผู้ช่วยรองนายกฯ ฝ่ายนักศึกษาสัมพันธ์",
    "เลขานุการ",
    "ประธานฝ่ายวิชาการ",
    "ประธานฝ่ายศิลปวัฒนธรรม",
    "ประธานฝ่ายอาสาพัฒนาและบำเพ็ญประโยชน์",
    "ประธานฝ่ายกีฬา",
    "กรรมการ",
]
# faculties tab: (full name, short name for filter chips). Order here = chip order on the site.
FACULTY_ROWS = [
    ("เทคโนโลยีและการจัดการอุตสาหกรรม", "เทคโนฯ อุตสาหกรรม"),
    ("อุตสาหกรรมเกษตร", ""),
    ("บริหารธุรกิจและอุตสาหกรรมบริการ", "บริหารธุรกิจฯ"),
]
FACULTIES = [f for f, _ in FACULTY_ROWS]
PLATFORMS = ["Facebook", "Instagram", "TikTok", "LINE OpenChat", "YouTube"]
TRACKS = ["ทั้งสองแบบ", "คณะกรรมการบริหาร", "สภานักศึกษา"]
STATUSES = ["เสร็จแล้ว", "ตอนนี้", "รอประกาศ"]
CATEGORIES = ["การรับสมัคร", "รายชื่อผู้สมัคร", "วันเลือกตั้ง", "อื่น ๆ"]
YESNO = ["แสดง", "ซ่อน"]
APPLY_STATUSES = ["เปิดรับสมัคร", "ปิดรับสมัครแล้ว"]
PARTY_COLORS = ["#2456D6", "#0F9D6B", "#E07A12", "#7C3AED", "#DB2777", "#0891B2", "#65A30D", "#CA8A04", "#475569", "#17110F"]
# (system key, Thai header, items) — the "รายการตัวเลือก" tab, one column each
LISTS = [
    ("positions", "ตำแหน่ง", POSITIONS),
    ("platforms", "ช่องทาง", PLATFORMS),
    ("tracks", "ใช้กับ", TRACKS),
    ("statuses", "สถานะ", STATUSES),
    ("categories", "หมวดประกาศ", CATEGORIES),
    ("visibility", "แสดง / ซ่อน", YESNO),
    ("apply_statuses", "สถานะรับสมัคร", APPLY_STATUSES),
    ("colors", "สีพรรคแนะนำ", PARTY_COLORS),
]

# ---------------------------------------------------------------- schema (the website's contract)
# key → column order of the CSVs. Types and limits live in assets/js/schema.js.
SCHEMA = {
    "settings": ["key", "value", "note"],
    "parties": ["party_id", "number", "name", "short_name", "slogan", "color", "logo_file", "about", "visible"],
    "members": ["party_id", "order", "position", "name", "faculty", "year", "photo_file", "intro"],
    "policies": ["party_id", "order", "title", "detail"],
    "channels": ["party_id", "platform", "label", "url"],
    "council": ["number", "name", "faculty", "year", "photo_file", "slogan", "intro"],
    "schedule": ["order", "track", "date", "date_text", "title", "detail", "status"],
    "announcements": ["number", "date", "category", "track", "title", "summary", "pdf_url"],
    "faculties": ["name", "short_name"],
}

# ---------------------------------------------------------------- sheet layout (what กกต. sees)
# Tab order = the order people fill things in. Keep these names in sync with TAB_NAMES in apps-script/Code.gs.
TAB_NAMES = {
    "settings": "ตั้งค่าเว็บ",
    "schedule": "กำหนดการ",
    "announcements": "ประกาศ",
    "parties": "พรรค",
    "members": "ผู้สมัครพรรค",
    "policies": "นโยบาย",
    "channels": "ช่องทางพรรค",
    "council": "ผู้สมัครสภา",
    "faculties": "คณะ",
}
GUIDE, LISTS_TAB, PRIVATE = "เริ่มที่นี่", "รายการตัวเลือก", "ข้อมูลส่วนตัว"
MAX_ROWS = 300  # rows prepared with dropdowns, checks and formulas
FIRST = 3       # row 1 = system keys (hidden), row 2 = Thai headers, data from row 3

PARTY_LOOKUP = ("=IF($A{r}=\"\",\"\",IFERROR(INDEX('พรรค'!$I$3:$I$300,MATCH($A{r},'พรรค'!$B$3:$B$300,0)),\"?\"))")


def col(key, label, width, help="", rule="", req=False, kind="input", formula=None):
    """kind: input = people type here · info = shown, never sent · auto = hidden formula, sent."""
    return dict(key=key, label=label, width=width, help=help, rule=rule, req=req, kind=kind, formula=formula)


PHOTO_HELP = ("คลิกช่องนี้ › เมนู แทรก › รูปภาพ › แทรกรูปภาพในเซลล์ แล้วเลือกรูป (จากเครื่อง มือถือ หรือ Drive)\n"
              "รูปหน้าตรง ระบบย่อให้เอง · เว้นว่าง = เว็บแสดงตัวอักษรแรกของชื่อแทนรูป")
PARTY_HELP = "เลือกพรรคจากรายการ (รายการมาจากแท็บ พรรค — กรอกแท็บนั้นก่อน)"
LAYOUT = {
    "settings": [
        col("topic", "หัวข้อ", 30, kind="info"),
        col("value", "ค่า  ✎ กรอกช่องนี้", 52, "กรอกหรือแก้เฉพาะคอลัมน์นี้ · ช่องที่เว้นว่างได้ เว็บจะซ่อนหรือขึ้นว่า รอประกาศ", req=True),
        col("note", "คำอธิบาย", 60, kind="info"),
        col("key", "รหัสระบบ", 20, kind="auto"),  # hidden: written by the template, never typed
    ],
    "schedule": [
        col("order", "ลำดับ", 8, "ลำดับขั้นตอนบนเว็บ 1, 2, 3 …", "int:1-30", True),
        col("title", "ขั้นตอน", 34, "ชื่อขั้นตอน เช่น ประกาศรายชื่อผู้สมัคร", req=True),
        col("track", "ใช้กับ", 18, "ขั้นตอนนี้ของการเลือกตั้งแบบไหน", "list:tracks", True),
        col("date", "วันที่", 14, "ดับเบิลคลิกเพื่อเลือกจากปฏิทิน · ถ้ายังไม่รู้ เว้นว่าง", "date"),
        col("date_text", "หรือพิมพ์แทนวันที่", 22, "ใช้เมื่อยังไม่มีวันที่แน่นอน เช่น ภายใน 5 วันทำการ"),
        col("detail", "รายละเอียด", 60, "สถานที่ เวลา หรือสิ่งที่ต้องทำ"),
        col("status", "สถานะ", 13, "เสร็จแล้ว / ตอนนี้ / รอประกาศ — ควรมี ตอนนี้ ทีละขั้น", "list:statuses", True),
    ],
    "announcements": [
        col("number", "เลขที่ประกาศ", 13, "เช่น 2/2570", req=True),
        col("date", "วันที่ประกาศ", 14, "ดับเบิลคลิกเพื่อเลือกจากปฏิทิน", "date"),
        col("title", "หัวข้อประกาศ", 50, req=True),
        col("category", "หมวด", 16, rule="list:categories", req=True),
        col("track", "เกี่ยวกับ", 18, "ประกาศนี้เกี่ยวกับการเลือกตั้งแบบไหน", "list:tracks", True),
        col("summary", "สรุปสั้น ๆ", 44, "1–2 ประโยค ให้คนอ่านรู้ว่าประกาศเรื่องอะไร"),
        col("pdf_url", "ลิงก์ไฟล์ประกาศ (PDF)", 40,
            "ใน Google Drive: คลิกขวาที่ไฟล์ › แชร์ › ทุกคนที่มีลิงก์ (ผู้ดู) › คัดลอกลิงก์ แล้ววางที่นี่", "url"),
    ],
    "parties": [
        col("number", "หมายเลขพรรค", 12, "หมายเลขบนบัตรเลือกตั้ง", "int:1-20", True),
        col("name", "ชื่อพรรค", 24, "ไม่ต้องมีคำว่า พรรค · ห้ามซ้ำกัน · ชื่อนี้จะไปขึ้นเป็นตัวเลือกในแท็บอื่น", "unique", True),
        col("short_name", "ชื่อย่อ", 10, "2–3 ตัวอักษร ใช้ในวงกลมสีพรรคถ้าไม่มีโลโก้"),
        col("color", "สีพรรค", 14, "เลือกจากรายการ หรือพิมพ์รหัสสีเอง เช่น #2456D6 — ช่องจะเปลี่ยนเป็นสีนั้นให้ดู", "color", True),
        col("slogan", "สโลแกน", 36, "ไม่เกินประมาณ 60 ตัวอักษร"),
        col("about", "แนะนำพรรค", 48, "แนะนำพรรคสั้น ๆ"),
        col("logo_file", "โลโก้", 10, "แทรกรูปในช่อง เหมือนช่อง รูป ของผู้สมัคร · ใช้ PNG พื้นใส ได้ · เว้นว่าง = ใช้ชื่อย่อในวงกลมสีพรรค", "photo"),
        col("visible", "แสดงบนเว็บ", 12, "ซ่อน = ยังไม่ขึ้นเว็บ (ข้อมูลยังอยู่ในชีท)", "list:visibility", True),
        col("party_id", "รหัสพรรค", 8, kind="auto", formula="=IF(COUNTA($A{r}:$H{r})=0,\"\",ROW()-2)"),
    ],
    "members": [
        col("party_name", "พรรค", 22, PARTY_HELP, "party", True, kind="info"),
        col("order", "ลำดับในพรรค", 11, "1 = รองนายกองค์การนักศึกษา แล้วเรียงตามบัตร", "int:1-15", True),
        col("position", "ตำแหน่ง", 44, rule="list:positions", req=True),
        col("name", "ชื่อ-นามสกุล", 24, "ไม่ต้องมีคำนำหน้า", req=True),
        col("faculty", "คณะ", 36, "รายการมาจากแท็บ คณะ", "faculty", True),
        col("year", "ชั้นปี", 8, rule="int:1-8", req=True),
        col("photo_file", "รูป", 10, PHOTO_HELP, "photo"),
        col("intro", "แนะนำตัว", 40, "แนะนำตัวสั้น ๆ"),
        col("party_id", "พรรค", 8, kind="auto", formula=PARTY_LOOKUP),
    ],
    "policies": [
        col("party_name", "พรรค", 22, PARTY_HELP, "party", True, kind="info"),
        col("order", "ลำดับ", 8, "ลำดับนโยบายของพรรคนี้ 1, 2, 3 …", "int:1-20", True),
        col("title", "นโยบาย", 50, "หัวข้อนโยบาย 1 บรรทัด", req=True),
        col("detail", "รายละเอียด", 60, "เว้นว่างได้"),
        col("party_id", "พรรค", 8, kind="auto", formula=PARTY_LOOKUP),
    ],
    "channels": [
        col("party_name", "พรรค", 22, PARTY_HELP, "party", True, kind="info"),
        col("platform", "ช่องทาง", 16, "พรรคไหนไม่มีช่องทางไหน ไม่ต้องใส่แถวนั้น", "list:platforms", True),
        col("label", "ชื่อที่แสดง", 30, "เช่น @pradu.pb หรือชื่อเพจ", req=True),
        col("url", "ลิงก์", 46, "คัดลอกลิงก์จากแอป ต้องขึ้นต้นด้วย https://", "url", True),
        col("party_id", "พรรค", 8, kind="auto", formula=PARTY_LOOKUP),
    ],
    "council": [
        col("number", "เบอร์ผู้สมัคร", 11, "หมายเลขบนบัตร ห้ามซ้ำ", "int:1-60,unique", True),
        col("name", "ชื่อ-นามสกุล", 24, "ไม่ต้องมีคำนำหน้า", req=True),
        col("faculty", "คณะ", 36, "รายการมาจากแท็บ คณะ", "faculty", True),
        col("year", "ชั้นปี", 8, rule="int:1-8", req=True),
        col("photo_file", "รูป", 10, PHOTO_HELP, "photo"),
        col("slogan", "คำขวัญ", 34, "สั้น ๆ 1 บรรทัด"),
        col("intro", "แนะนำตัว", 40, "แนะนำตัวสั้น ๆ"),
    ],
    "faculties": [
        col("name", "ชื่อคณะ", 40, "ชื่อเต็ม ไม่ต้องมีคำว่า คณะ · ห้ามซ้ำ · จะไปขึ้นเป็นตัวเลือกในช่องคณะ", "unique", True),
        col("short_name", "ชื่อย่อบนปุ่มกรอง", 24, "ใช้บนปุ่มกรองหน้ารายชื่อ · เว้นว่าง = ใช้ชื่อเต็ม"),
    ],
}

# ---------------------------------------------------------------- sample data (made up)
D = dt.date
# (section, [(key, Thai topic, value, explanation, check)]) — check: date / apply / form / facebook / instagram
SETTINGS = [
    ("ข้อมูลเว็บ", [
        ("site_title", "ชื่อเว็บ", "เลือกตั้งนักศึกษา 2570", "แสดงบนแถบด้านบนของทุกหน้า", ""),
        ("org_name", "ชื่อหน่วยงาน", "กกต. มจพ. วิทยาเขตปราจีนบุรี", "บรรทัดเล็กใต้ชื่อเว็บ", ""),
        ("academic_year", "ปีการศึกษา", "2570", "", ""),
        ("notice", "ข้อความแจ้งเตือนด่วน", "", "ขึ้นเป็นแถบบนสุดของทุกหน้า · เว้นว่าง = ไม่แสดง", ""),
    ]),
    ("การรับสมัคร", [
        ("apply_status", "สถานะรับสมัคร", "เปิดรับสมัคร", "ข้อความบนปุ่มมุมขวาบน · เว้นว่าง = ซ่อนปุ่ม", "apply"),
        ("apply_open", "วันเปิดรับสมัคร", D(2026, 12, 11), "ดับเบิลคลิกเพื่อเลือกจากปฏิทิน", "date"),
        ("apply_close", "วันปิดรับสมัคร", "", "เว้นว่าง = ยังไม่กำหนด", "date"),
        # real application forms from กกต. announcement 2/2570 (public QR codes; sign-in with a university account)
        ("exec_form_url", "ลิงก์ฟอร์มสมัครแบบพรรค",
         "https://docs.google.com/forms/d/e/1FAIpQLSde1dxpXXi-lr5TKZUOTDiZMLN8NJWdDUtma4mVqEaXHq3yQQ/viewform",
         "ลิงก์ Google Form (forms.gle/… หรือ docs.google.com/forms/…)", "form"),
        ("council_form_url", "ลิงก์ฟอร์มสมัครสภานักศึกษา",
         "https://docs.google.com/forms/d/e/1FAIpQLSe3izp95nZ5yVnJXCki5-4myMk0B0Zrm_I36esKNXuamAvI0Q/viewform",
         "ลิงก์ Google Form", "form"),
        ("verify_place", "ที่ยืนยันตัวตนผู้สมัคร", "กลุ่มงานกิจการนักศึกษา ชั้น 1 อาคารบริหาร", "", ""),
        ("verify_time", "เวลายืนยันตัวตน", "16:00–20:00 น.", "", ""),
        ("verify_note", "หมายเหตุการยืนยันตัวตน", "ภายใน 5 วันทำการหลังสมัคร", "", ""),
    ]),
    ("ดีเบตและวันเลือกตั้ง", [
        ("debate_date", "วันดีเบต", "", "ดีเบตผู้สมัครรองนายกองค์การ · เว้นว่าง = รอประกาศ", "date"),
        ("debate_place", "สถานที่ดีเบต", "", "", ""),
        ("election_date", "วันเลือกตั้ง", "", "เว้นว่าง = รอประกาศ", "date"),
        ("election_time", "เวลาลงคะแนน", "", "เช่น 08:30–16:30 น.", ""),
        ("election_place", "สถานที่ / วิธีลงคะแนน", "", "", ""),
    ]),
    ("ช่องทางประกาศของ กกต.", [
        ("ect_facebook_url", "ลิงก์ Facebook", "https://www.facebook.com/sc.kmutnb.prachinburi", "เพจที่ลงประกาศเลือกตั้ง", "facebook"),
        ("ect_facebook_label", "ชื่อเพจ Facebook", "สภานักศึกษา มจพ.ปราจีนบุรี", "ชื่อที่แสดงบนเว็บ", ""),
        ("ect_instagram_url", "ลิงก์ Instagram", "https://www.instagram.com/sc.kmutnb.prachinburi/", "", "instagram"),
        ("ect_instagram_label", "ชื่อ Instagram", "@sc.kmutnb.prachinburi", "ชื่อที่แสดงบนเว็บ", ""),
    ]),
    ("ระบบ — ห้ามแก้", [
        ("schema_version", "เวอร์ชันโครงสร้างข้อมูล", SCHEMA_VERSION, "เว็บใช้ตรวจว่าไฟล์นี้ตรงรุ่นกับเว็บ", "locked"),
    ]),
]
SETTINGS_ROWS = [(k, v, f"{t} — {note}" if note else t) for _s, items in SETTINGS for (k, t, v, note, _c) in items]

PARTIES = [
    (1, 1, "ประดู่ก้าวหน้า", "ปก", "ฟังทุกเสียง ทำทุกเรื่องให้ถึง", "#2456D6", "", "พรรคที่อยากให้งบองค์การโปร่งใสและตรวจสอบได้", "แสดง"),
    (2, 2, "ปราจีนรวมใจ", "ปจ", "ทุกคณะคือทีมเดียวกัน", "#0F9D6B", "", "รวมทุกคณะให้ทำกิจกรรมด้วยกันง่ายขึ้น", "แสดง"),
    (3, 3, "นักศึกษามาก่อน", "นศ", "สวัสดิการต้องมาก่อน", "#E07A12", "", "เน้นสวัสดิการและชีวิตในหอพัก", "แสดง"),
]
NAMES = {
    1: ["ภูมิ ตั้งมั่น", "ธนพร แก้วใส", "ศุภกร มีสุข", "ณัฐธิดา ทองดี", "ปวีณา ใจงาม", "อนุชา รักเรียน", "กมลชนก ศิลป์ไทย",
        "วรเชษฐ์ อาสา", "ชยพล วิ่งไว", "ปาริฉัตร บุญมา", "ธีรวัฒน์ สมใจ", "จิรายุ ดีงาม"],
    2: ["พิมพ์ชนก ศรีสุข", "ก้องภพ ศรีวงศ์", "มนัสนันท์ ใจกล้า", "ณัฐวุฒิ บุญเรือง", "ชนิดา ทองสุข", "พีรพัฒน์ แก้วกล้า", "อรุณี มณีวงศ์",
        "ศักดิ์ชัย พึ่งบุญ", "วิชญ์พล ทองมา", "ปิยะธิดา ศรีงาม", "เจษฎา พลอยดี", "นิศารัตน์ คำดี"],
    3: ["กฤษดา วงศ์ใหญ่", "สุนิสา รุ่งเรือง", "ธนวัฒน์ สุขใจ", "ปภาวี ศรีทอง", "กันตพงศ์ ดีเลิศ", "เบญจมาศ แก้วตา", "ภูริช มั่นคง",
        "วรรณิสา จันทร์ดี", "อดิศร ทองแท้", "ศิรประภา บุญช่วย", "ชาญวิทย์ ใจเย็น", "ธวัชชัย ศรีเมือง"],
}
POLICIES = {
    1: ["เปิดงบองค์การทุกบาทบนเว็บ อัปเดตทุกเดือน", "รถรับส่งรอบดึกจากอาคารเรียนรวมถึงหอพัก ช่วงสอบ", "ตู้กดน้ำดื่มฟรีและจุดชาร์จแบตทุกอาคาร",
        "กองทุนยืมฉุกเฉินสำหรับนักศึกษา ไม่มีดอกเบี้ย", "รับฟังความเห็นผ่านฟอร์มออนไลน์ ตอบทุกเรื่องภายใน 7 วัน"],
    2: ["สภานักศึกษาสัญจร ลงพบทุกคณะทุกเดือน", "ลานกิจกรรมใหม่ เปิดถึง 22:00 น.", "ทุนอาหารกลางวันสำหรับนักศึกษาที่ขาดแคลน",
        "ชมรมตั้งใหม่ได้ง่ายขึ้น ใช้แค่ 10 คน", "รวมปฏิทินกิจกรรมทุกคณะไว้ที่เดียว"],
    3: ["Wi-Fi ทุกหอพัก แก้ภายใน 48 ชม.", "ห้องอ่านหนังสือ 24 ชม. ช่วงสอบ", "ตลาดนัดนักศึกษา ขายของฟรีค่าที่",
        "จักรยานยืมฟรีระหว่างอาคาร", "ประชุมองค์การถ่ายทอดสดทุกครั้ง"],
}
CHANNELS = [
    (1, "Facebook", "พรรคประดู่ก้าวหน้า มจพ.ปราจีน", "https://www.facebook.com/"),
    (1, "Instagram", "@pradu.kmutnbpb", "https://www.instagram.com/"),
    (1, "TikTok", "@pradu.pb", "https://www.tiktok.com/"),
    (1, "LINE OpenChat", "ประดู่ก้าวหน้า ถามตอบนโยบาย", "https://line.me/"),
    (2, "Facebook", "พรรคปราจีนรวมใจ มจพ.ปราจีน", "https://www.facebook.com/"),
    (2, "Instagram", "@prachinruamjai", "https://www.instagram.com/"),
    (2, "TikTok", "@ruamjai.pb", "https://www.tiktok.com/"),
    (2, "LINE OpenChat", "ปราจีนรวมใจ คุยกับพรรค", "https://line.me/"),
    (3, "Facebook", "นักศึกษามาก่อน KMUTNB PB", "https://www.facebook.com/"),
    (3, "Instagram", "@studentfirst.pb", "https://www.instagram.com/"),
    (3, "LINE OpenChat", "นักศึกษามาก่อน ถามตอบ", "https://line.me/"),
]
COUNCIL = [("ศิริพร แสงทอง", 0, 2), ("ณัฐพล ใจดี", 1, 3), ("วริศรา คงมั่น", 2, 2), ("ธนกฤต ภักดี", 0, 4), ("ชุติมา พรหมมา", 1, 2),
           ("กิตติพัฒน์ ศรีสุข", 2, 3), ("พิชชาภา วงศ์ดี", 0, 3), ("อภิวัฒน์ ทองคำ", 1, 2), ("สุภาวดี มีทรัพย์", 2, 4),
           ("ปฏิภาณ ชัยมงคล", 0, 2), ("ภาคิน สายบุญ", 1, 3), ("ศุภวิชญ์ แก้วมณี", 2, 2), ("รุ่งนภา ดวงใจ", 0, 4), ("ธีรภัทร อินทร์แก้ว", 1, 3)]
COUNCIL_SLOGANS = ["เสียงนักศึกษาต้องถึงสภา", "ตรวจงบทุกโครงการ", "ฟังก่อน ค่อยโหวต", "ห้องเรียนต้องดีกว่านี้",
                   "สภาที่เปิดประชุมให้ดูได้", "ไม่เงียบเมื่อมีปัญหา", "สวัสดิการมาก่อน"]
SCHEDULE = [
    (1, "ทั้งสองแบบ", D(2026, 12, 11), "", "ประกาศรับสมัคร", "ประกาศ กกต. ที่ 2/2570 · เปิดรับสมัครทั้งคณะกรรมการบริหารและสภานักศึกษา", "เสร็จแล้ว"),
    (2, "ทั้งสองแบบ", None, "ภายใน 5 วันทำการ", "ยืนยันตัวตนผู้สมัคร", "กลุ่มงานกิจการนักศึกษา ชั้น 1 อาคารบริหาร · 16:00–20:00 น. · ภายใน 5 วันทำการหลังสมัคร", "ตอนนี้"),
    (3, "ทั้งสองแบบ", None, "", "ประกาศรายชื่อพรรคและผู้สมัคร", "ประกาศทาง Facebook และ Instagram กกต. และหน้านี้", "รอประกาศ"),
    (4, "คณะกรรมการบริหาร", None, "", "เวทีดีเบตผู้สมัครรองนายกองค์การ", "วัน เวลา และสถานที่ กกต. จะแจ้งอีกครั้ง", "รอประกาศ"),
    (5, "ทั้งสองแบบ", None, "", "วันเลือกตั้ง", "วัน เวลา และวิธีลงคะแนน กกต. จะแจ้งอีกครั้ง", "รอประกาศ"),
]
ANNOUNCEMENTS = [
    ("2/2570", D(2026, 12, 11), "การรับสมัคร", "ทั้งสองแบบ", "การรับสมัครผู้ลงสมัครรับเลือกตั้งสมาชิกสภานักศึกษาและคณะกรรมการบริหารองค์การนักศึกษา",
     "คุณสมบัติ เอกสาร และขั้นตอนการสมัครทั้งสองแบบ", ""),
    ("1/2570", D(2026, 12, 1), "วันเลือกตั้ง", "ทั้งสองแบบ", "กำหนดวันเลือกตั้งและวันลงสมัครรับเลือกตั้ง", "กรอบเวลาการเลือกตั้งปีการศึกษา 2570",
     "https://drive.google.com/file/d/1EXAMPLE-sample-file-id/view?usp=sharing"),  # made-up id: replace with a real share link
]


def rows():
    """Every tab as lists in SCHEMA order (the CSV columns)."""
    fac = lambda i: FACULTIES[i % 3]
    out = {"settings": [list(s) for s in SETTINGS_ROWS], "parties": [list(p) for p in PARTIES]}
    out["members"] = [[pid, i + 1, POSITIONS[min(i, 9)], n, fac(i + pid), 1 + (i + pid) % 4, "", ""]
                      for pid, names in NAMES.items() for i, n in enumerate(names)]
    out["policies"] = [[pid, i + 1, t, ""] for pid, ps in POLICIES.items() for i, t in enumerate(ps)]
    out["channels"] = [list(c) for c in CHANNELS]
    out["council"] = [[i + 1, n, FACULTIES[f], y, "", COUNCIL_SLOGANS[i % 7], ""] for i, (n, f, y) in enumerate(COUNCIL)]
    out["schedule"] = [list(s) for s in SCHEDULE]
    out["announcements"] = [list(a) for a in ANNOUNCEMENTS]
    out["faculties"] = [list(f) for f in FACULTY_ROWS]
    return out


# ---------------------------------------------------------------- look (the website's colours)
RED, INK, SOFT = "AE1212", "17110F", "FBEAEA"
OPT = "5B504D"     # header of a column that may stay empty
MUTED = "8A7F7C"   # explanation text
PALE = "F6F2F1"    # read-only cells (topics in ตั้งค่าเว็บ)
BAND = "FDF7F7"    # every other row
LINE = "EFE6E5"
HEAD_FONT = "Kanit"
FONT = "IBM Plex Sans Thai"


def fill(c):
    return PatternFill("solid", fgColor=c)


def font(size=11, bold=False, color=INK, name=FONT):
    return Font(name=name, size=size, bold=bold, color=color)


def text_on(hex_color):
    """White or black text, whichever reads better on the colour."""
    r, g, b = (int(hex_color.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    return "FFFFFF" if (0.299 * r + 0.587 * g + 0.114 * b) < 160 else INK


BOTTOM = Border(bottom=Side(style="thin", color=LINE))


def list_range(key):
    i = [k for k, _l, _i in LISTS].index(key)
    letter = get_column_letter(i + 1)
    n = len(LISTS[i][2])
    return f"'{LISTS_TAB}'!${letter}${FIRST}:${letter}${FIRST + n - 1}"


def validation(rule, cell, rng):
    """Dropdowns and checks — the same rules the website enforces, caught while typing."""
    out = []
    if rule.startswith("int:") and rule.endswith(",unique"):  # one cell holds one check: combine them
        a, b = rule[4:-7].split("-")
        letter = "".join(ch for ch in cell if ch.isalpha())
        dv = DataValidation(type="custom", allow_blank=True, formula1=(
            f"=AND(ISNUMBER({cell}),{cell}=INT({cell}),{cell}>={a},{cell}<={b},COUNTIF(${letter}${FIRST}:${letter}${MAX_ROWS},{cell})=1)"))
        dv.error = f"ใส่ตัวเลข {a}–{b} และห้ามซ้ำกับแถวอื่น"
        dv.errorTitle, dv.showErrorMessage, dv.errorStyle = "ข้อมูลยังไม่ถูกต้อง", True, "stop"
        dv.add(rng)
        return [dv]
    for r in [x for x in rule.split(",") if x]:
        dv = None
        if r.startswith("list:"):
            dv = DataValidation(type="list", formula1=list_range(r[5:]), allow_blank=True)
            dv.error = "กดลูกศรแล้วเลือกจากรายการ"
        elif r == "party":
            dv = DataValidation(type="list", formula1="'พรรค'!$B$3:$B$300", allow_blank=True)
            dv.error = "เลือกพรรคจากรายการ (ถ้าไม่มี ให้เพิ่มพรรคที่แท็บ พรรค ก่อน)"
        elif r == "faculty":
            dv = DataValidation(type="list", formula1="'คณะ'!$A$3:$A$60", allow_blank=True)
            dv.error = "เลือกคณะจากรายการ (เพิ่มคณะได้ที่แท็บ คณะ)"
        elif r == "color":
            dv = DataValidation(type="list", formula1=list_range("colors"), allow_blank=True)
            dv.errorStyle = "warning"  # a colour of their own is fine; the website checks #RRGGBB
            dv.error = "รหัสสีต้องเป็นแบบ #RRGGBB เช่น #2456D6"
        elif r.startswith("int:"):
            a, b = r[4:].split("-")
            dv = DataValidation(type="whole", operator="between", formula1=a, formula2=b, allow_blank=True)
            dv.error = f"ใส่ตัวเลข {a}–{b}"
        elif r == "date":
            dv = DataValidation(type="date", operator="between", formula1="DATE(2020,1,1)", formula2="DATE(2045,12,31)", allow_blank=True)
            dv.error = "ใส่วันที่ หรือดับเบิลคลิกเพื่อเลือกจากปฏิทิน"
        elif r == "url":
            dv = DataValidation(type="custom", formula1=f'=OR({cell}="",LEFT({cell},8)="https://")', allow_blank=True)
            dv.error = "ลิงก์ต้องขึ้นต้นด้วย https://"
        elif r == "unique":
            letter = "".join(ch for ch in cell if ch.isalpha())
            dv = DataValidation(type="custom", formula1=f"=COUNTIF(${letter}${FIRST}:${letter}${MAX_ROWS},{cell})=1", allow_blank=True)
            dv.error = "ค่านี้ซ้ำกับแถวอื่น"
        if dv:
            dv.errorTitle = "ข้อมูลยังไม่ถูกต้อง"
            dv.showErrorMessage = True
            if dv.errorStyle != "warning":
                dv.errorStyle = "stop"
            dv.add(rng)
            out.append(dv)
    return out


def header(ws, cols):
    """Row 1: system keys (hidden — Code.gs reads these). Row 2: Thai headers with help notes."""
    for j, c in enumerate(cols, 1):
        k = ws.cell(1, j, c["key"])
        k.font = font(8, color="BBBBBB")
        h = ws.cell(2, j, c["label"])
        h.font = font(11, True, "FFFFFF", HEAD_FONT)
        h.fill = fill(RED if c["req"] else OPT)
        h.alignment = Alignment(vertical="center", horizontal="left", indent=1, wrap_text=True)
        if c["help"] or c["req"]:
            note = ("ต้องกรอก\n" if c["req"] else "เว้นว่างได้\n") + c["help"]
            h.comment = Comment(note.strip(), "กกต.", width=280, height=110)
        ws.column_dimensions[get_column_letter(j)].width = c["width"]
        if c["kind"] == "auto":
            ws.column_dimensions[get_column_letter(j)].hidden = True
    ws.row_dimensions[1].hidden = True
    ws.row_dimensions[2].height = 34
    ws.freeze_panes = f"A{FIRST}"


def data_tab(wb, tab, records):
    ws = wb.create_sheet(TAB_NAMES[tab])
    cols = LAYOUT[tab]
    header(ws, cols)
    photos = any(c["rule"] == "photo" for c in cols)
    for j, c in enumerate(cols, 1):
        letter = get_column_letter(j)
        for dv in validation(c["rule"], f"{letter}{FIRST}", f"{letter}{FIRST}:{letter}{MAX_ROWS}"):
            ws.add_data_validation(dv)
        free_text = not c["rule"] and c["width"] >= 30  # dropdown values stay on one line
        for r in range(FIRST, MAX_ROWS + 1):
            cell = ws.cell(r, j)
            cell.font = font()
            cell.border = BOTTOM
            cell.alignment = Alignment(vertical="center", wrap_text=free_text,
                                       horizontal="center" if c["rule"] == "photo" else None)
            if c["rule"].startswith("date") or c["key"] == "date":
                cell.number_format = "dd/mm/yyyy"
            if c["formula"]:
                cell.value = c["formula"].format(r=r)
    for i, rec in enumerate(records):
        r = FIRST + i
        for j, c in enumerate(cols, 1):
            if c["formula"]:
                continue
            v = rec.get(c["key"], "")
            cell = ws.cell(r, j, v if v not in ("", None) else None)
            if c["key"] == "color" and v:
                cell.fill = fill(v.lstrip("#"))
                cell.font = font(color=text_on(v))
    if photos:  # rows tall enough to see the face in the photo cell
        for r in range(FIRST, MAX_ROWS + 1):
            ws.row_dimensions[r].height = 56
    # banding on every column except the party colour, which shows the colour itself
    plain = [get_column_letter(j) for j, c in enumerate(cols, 1) if c["key"] != "color"]
    ws.conditional_formatting.add(" ".join(f"{L}{FIRST}:{L}{MAX_ROWS}" for L in plain), FormulaRule(formula=["ISEVEN(ROW())"], fill=fill(BAND)))
    return ws


def settings_tab(wb):
    ws = wb.create_sheet(TAB_NAMES["settings"])
    cols = LAYOUT["settings"]
    header(ws, cols)
    r = FIRST
    for section, items in SETTINGS:
        # a section row: only the topic cell has text, so the publish button skips it
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=3)
        s = ws.cell(r, 1, section)
        s.font = font(12, True, RED, HEAD_FONT)
        s.fill = fill(SOFT)
        s.alignment = Alignment(vertical="center", indent=1)
        ws.row_dimensions[r].height = 28
        r += 1
        for key, topic, value, note, check in items:
            t = ws.cell(r, 1, topic)
            t.font = font(11, True)
            t.fill = fill(PALE)
            t.alignment = Alignment(vertical="center", indent=1)
            v = ws.cell(r, 2, value if value != "" else None)
            v.font = font(11, color=MUTED if check == "locked" else INK)
            v.alignment = Alignment(vertical="center", wrap_text=True)
            v.border = Border(bottom=Side(style="thin", color=LINE), left=Side(style="thin", color=LINE), right=Side(style="thin", color=LINE))
            n = ws.cell(r, 3, note or None)
            n.font = font(10, color=MUTED)
            n.alignment = Alignment(vertical="center", wrap_text=True)
            ws.cell(r, 4, key).font = font(9, color=MUTED)
            cell = f"B{r}"
            dv = None
            if check == "date":
                dv = DataValidation(type="date", operator="between", formula1="DATE(2020,1,1)", formula2="DATE(2045,12,31)", allow_blank=True)
                dv.error = "ใส่วันที่ หรือดับเบิลคลิกเพื่อเลือกจากปฏิทิน"
                v.number_format = "dd/mm/yyyy"
            elif check == "apply":
                dv = DataValidation(type="list", formula1=list_range("apply_statuses"), allow_blank=True)
                dv.error = "เลือกจากรายการ หรือเว้นว่างเพื่อซ่อนปุ่ม"
            elif check in ("form", "facebook", "instagram"):
                host = {"form": "docs.google.com|forms.gle", "facebook": "facebook.com|fb.com", "instagram": "instagram.com"}[check]
                dv = DataValidation(type="custom", formula1=f'=OR({cell}="",REGEXMATCH({cell},"^https://([a-z0-9-]+\\.)*({host})/"))', allow_blank=True)
                dv.error = "ลิงก์ต้องขึ้นต้นด้วย https:// และเป็นลิงก์ของ " + {"form": "Google Form", "facebook": "Facebook", "instagram": "Instagram"}[check]
            elif check == "locked":
                dv = DataValidation(type="custom", formula1=f'={cell}="{SCHEMA_VERSION}"', allow_blank=False)
                dv.error = "ช่องนี้ห้ามแก้ ต้องเป็น " + SCHEMA_VERSION
            if dv:
                dv.errorTitle = "ข้อมูลยังไม่ถูกต้อง"
                dv.showErrorMessage = True
                dv.errorStyle = "stop"
                dv.add(cell)
                ws.add_data_validation(dv)
            ws.row_dimensions[r].height = 26
            r += 1
    return ws


def guide_tab(ws):
    ws.title = GUIDE
    ws.sheet_view.showGridLines = False
    for letter, w in zip("ABCDEFGH", (3, 7, 34, 7, 34, 7, 34, 3)):
        ws.column_dimensions[letter].width = w

    def band(r, text, size, bold, color, bg, height):
        ws.merge_cells(f"B{r}:G{r}")
        c = ws.cell(r, 2, text)
        c.font = font(size, bold, color, HEAD_FONT)
        c.fill = fill(bg)
        c.alignment = Alignment(vertical="center", indent=1, wrap_text=True)
        for j in range(3, 8):
            ws.cell(r, j).fill = fill(bg)
        ws.row_dimensions[r].height = height

    def heading(r, text):
        ws.merge_cells(f"B{r}:G{r}")
        c = ws.cell(r, 2, text)
        c.font = font(14, True, RED, HEAD_FONT)
        c.alignment = Alignment(vertical="bottom")
        ws.row_dimensions[r].height = 34

    band(2, "ไฟล์ข้อมูลเว็บเลือกตั้งนักศึกษา", 20, True, "FFFFFF", RED, 46)
    band(3, "กรอกข้อมูลในไฟล์นี้ แล้วกดปุ่มเผยแพร่ ข้อมูลจะขึ้นเว็บให้เอง ไม่ต้องแตะโค้ดเลย", 11, False, "FFFFFF", RED, 26)

    heading(5, "ทำงาน 3 ขั้น")
    steps = [
        ("1", "กรอกข้อมูล", "เลือกแท็บด้านล่าง แล้วกรอกทีละแถว\nหัวตารางสีแดง = ต้องกรอก\nช่องที่มีลูกศร ▾ = กดเลือกจากรายการ"),
        ("2", "ใส่รูป (ถ้ามี)", "คลิกช่อง รูป ของผู้สมัคร\nเมนู แทรก › รูปภาพ › แทรกรูปภาพในเซลล์\nเลือกรูปจากเครื่อง มือถือ หรือ Drive"),
        ("3", "กดเผยแพร่", "เมนู กกต. › เผยแพร่ขึ้นเว็บ\nถ้ามีช่องผิด ระบบจะบอกแท็บ แถว และช่องที่ต้องแก้\nเว็บยังแสดงข้อมูลเดิมจนกว่าจะแก้ครบ"),
    ]
    for i, (num, title, body) in enumerate(steps):
        nc, tc = 2 + i * 2, 3 + i * 2
        ws.merge_cells(start_row=6, start_column=nc, end_row=8, end_column=nc)
        n = ws.cell(6, nc, num)
        n.font = font(26, True, "FFFFFF", HEAD_FONT)
        n.fill = fill(RED)
        n.alignment = Alignment(horizontal="center", vertical="center")
        t = ws.cell(6, tc, title)
        t.font = font(13, True, INK, HEAD_FONT)
        t.fill = fill(SOFT)
        t.alignment = Alignment(vertical="center", indent=1)
        ws.merge_cells(start_row=7, start_column=tc, end_row=8, end_column=tc)
        b = ws.cell(7, tc, body)
        b.font = font(10)
        b.fill = fill(SOFT)
        b.alignment = Alignment(vertical="top", indent=1, wrap_text=True)
        for rr in (7, 8):
            ws.cell(rr, tc).fill = fill(SOFT)
    ws.row_dimensions[6].height = 30
    ws.row_dimensions[7].height = 40
    ws.row_dimensions[8].height = 40

    heading(10, "แต่ละแท็บใช้ทำอะไร")
    head = [("แท็บ", 2, 3), ("กรอกอะไร", 4, 5), ("กรอกเมื่อไร", 6, 7)]
    for text, a, b in head:
        ws.merge_cells(start_row=11, start_column=a, end_row=11, end_column=b)
        c = ws.cell(11, a, text)
        c.font = font(11, True, "FFFFFF", HEAD_FONT)
        c.fill = fill(INK)
        c.alignment = Alignment(vertical="center", indent=1)
        ws.cell(11, b).fill = fill(INK)
    ws.row_dimensions[11].height = 26
    tabs = [
        (TAB_NAMES["settings"], "ชื่อเว็บ วันรับสมัคร ลิงก์ฟอร์มสมัคร วันเลือกตั้ง ข้อความแจ้งเตือนด่วน", "ตั้งแต่เริ่ม แก้ได้ตลอด"),
        (TAB_NAMES["schedule"], "ขั้นตอนการเลือกตั้ง และสถานะ เสร็จแล้ว / ตอนนี้ / รอประกาศ", "เมื่อขั้นตอนเปลี่ยน"),
        (TAB_NAMES["announcements"], "ประกาศ กกต. พร้อมลิงก์ไฟล์ PDF", "ทุกครั้งที่ออกประกาศ"),
        (TAB_NAMES["parties"], "ชื่อพรรค หมายเลข สีพรรค สโลแกน", "หลังปิดรับสมัคร (กรอกก่อนแท็บอื่นของพรรค)"),
        (TAB_NAMES["members"], "สมาชิกแต่ละพรรค — เลือกพรรคที่ช่องซ้ายบน ▾ แล้วกรอกทีละพรรค", "หลังกรอกแท็บ พรรค"),
        (TAB_NAMES["policies"], "นโยบายของแต่ละพรรค — เลือกพรรคที่ช่องซ้ายบน ▾ ก่อน", "หลังกรอกแท็บ พรรค"),
        (TAB_NAMES["channels"], "Facebook / IG / TikTok ของพรรค — เลือกพรรคที่ช่องซ้ายบน ▾ ก่อน", "หลังกรอกแท็บ พรรค"),
        (TAB_NAMES["council"], "ผู้สมัครสมาชิกสภานักศึกษา", "หลังปิดรับสมัคร"),
        (TAB_NAMES["faculties"], "รายชื่อคณะ ที่ใช้เป็นตัวเลือกในช่องคณะ", "ครั้งเดียว"),
        (LISTS_TAB, "ตัวเลือกในช่องที่มีลูกศร เช่น ตำแหน่ง ช่องทาง สีพรรค", "เมื่ออยากเพิ่มตัวเลือก"),
        (PRIVATE, "รหัสนักศึกษา เบอร์โทร — แท็บนี้ไม่ขึ้นเว็บ", "ตามต้องการ"),
    ]
    for i, row in enumerate(tabs):
        r = 12 + i
        for (text, (a, b)) in zip(row, ((2, 3), (4, 5), (6, 7))):
            ws.merge_cells(start_row=r, start_column=a, end_row=r, end_column=b)
            c = ws.cell(r, a, text)
            c.font = font(11, a == 2, RED if a == 2 else INK)
            c.alignment = Alignment(vertical="center", indent=1, wrap_text=True)
            for j in (a, b):
                ws.cell(r, j).border = BOTTOM
                if i % 2:
                    ws.cell(r, j).fill = fill(BAND)
        ws.row_dimensions[r].height = 26

    r = 12 + len(tabs) + 1
    heading(r, "สีหัวตาราง")
    for i, (bg, text) in enumerate(((RED, "ต้องกรอก"), (OPT, "เว้นว่างได้"))):
        rr = r + 1 + i
        ws.merge_cells(start_row=rr, start_column=2, end_row=rr, end_column=3)
        c = ws.cell(rr, 2, "หัวตาราง")
        c.font = font(11, True, "FFFFFF", HEAD_FONT)
        c.fill = fill(bg)
        c.alignment = Alignment(vertical="center", indent=1)
        ws.cell(rr, 3).fill = fill(bg)
        ws.merge_cells(start_row=rr, start_column=4, end_row=rr, end_column=7)
        t = ws.cell(rr, 4, text + ("  —  วางเมาส์บนหัวตารางเพื่อดูคำอธิบายของช่องนั้น" if i == 0 else ""))
        t.font = font(11)
        t.alignment = Alignment(vertical="center", indent=1)
        ws.row_dimensions[rr].height = 26

    r += 4
    heading(r, "ข้อควรระวัง")
    rules = [
        "ห้ามเปลี่ยนชื่อแท็บ และห้ามแก้แถวหัวตาราง (ระบบใช้หาข้อมูล)",
        "1 แถว = 1 รายการ · ห้ามรวมเซลล์",
        "รูปต้องอยู่ในช่อง (แทรกรูปภาพในเซลล์) — รูปที่วางลอยทับตาราง ระบบจะไม่ส่งขึ้นเว็บ",
        "แชร์ไฟล์นี้ให้เฉพาะกรรมการ กกต. · ห้ามแชร์แบบ ทุกคนที่มีลิงก์",
        f"รหัสนักศึกษาและเบอร์โทร ใส่ได้แค่แท็บ {PRIVATE} เท่านั้น",
        "ชื่อในไฟล์ตั้งต้นเป็นข้อมูลสมมติ ลบแล้วกรอกของจริงได้เลย",
    ]
    for i, text in enumerate(rules):
        rr = r + 1 + i
        ws.merge_cells(start_row=rr, start_column=2, end_row=rr, end_column=7)
        c = ws.cell(rr, 2, "•  " + text)
        c.font = font(11)
        c.alignment = Alignment(vertical="center", indent=1)
        ws.row_dimensions[rr].height = 24
    ws.sheet_properties.tabColor = INK


def lists_tab(wb):
    ws = wb.create_sheet(LISTS_TAB)
    cols = [col(k, label, 44 if k == "positions" else 20) for k, label, _i in LISTS]
    for c in cols:
        c["req"] = False
    header(ws, cols)
    for j, (key, _label, items) in enumerate(LISTS, 1):
        for i, it in enumerate(items):
            c = ws.cell(FIRST + i, j, it)
            c.font = font()
            c.border = BOTTOM
            if key == "colors":
                c.fill = fill(it.lstrip("#"))
                c.font = font(color=text_on(it))
    ws.sheet_properties.tabColor = "B7AEAB"


def private_tab(wb):
    ws = wb.create_sheet(PRIVATE)
    ws.merge_cells("A1:F1")
    w = ws.cell(1, 1, "ข้อมูลในแท็บนี้ไม่ถูกส่งขึ้นเว็บ — ใช้เก็บข้อมูลติดต่อผู้สมัครสำหรับ กกต. เท่านั้น")
    w.font = font(12, True, "FFFFFF", HEAD_FONT)
    w.fill = fill(INK)
    w.alignment = Alignment(vertical="center", indent=1)
    ws.row_dimensions[1].height = 30
    for j, (k, width) in enumerate([("อ้างอิง (เช่น พรรค 1 คนที่ 2)", 26), ("ชื่อ-นามสกุล", 24), ("รหัสนักศึกษา", 16),
                                    ("เบอร์โทร", 14), ("อีเมล", 28), ("หมายเหตุ", 30)], 1):
        c = ws.cell(2, j, k)
        c.font = font(11, True, "FFFFFF", HEAD_FONT)
        c.fill = fill(OPT)
        c.alignment = Alignment(vertical="center", indent=1)
        ws.column_dimensions[get_column_letter(j)].width = width
    ws.row_dimensions[2].height = 30
    ws.freeze_panes = "A3"
    ws.sheet_properties.tabColor = INK


def records(tab, data):
    """Rows as dicts by key, plus the party name the sheet shows instead of a number."""
    out = [dict(zip(SCHEMA[tab], r)) for r in data[tab]]
    if tab in ("members", "policies", "channels"):
        names = {p[0]: p[2] for p in data["parties"]}
        for d in out:
            d["party_name"] = names[d["party_id"]]
    return out


def build_xlsx(data, path):
    for tab, cols in LAYOUT.items():  # every website column must exist in the sheet
        missing = set(SCHEMA[tab]) - {c["key"] for c in cols} - ({"key", "note"} if tab == "settings" else set())
        assert not missing, f"{tab}: no sheet column for {missing}"
    wb = Workbook()
    guide_tab(wb.active)
    settings_tab(wb)
    for tab in ("schedule", "announcements", "parties", "members", "policies", "channels", "council", "faculties"):
        data_tab(wb, tab, records(tab, data))
    lists_tab(wb)
    private_tab(wb)
    colors = {"settings": RED, "schedule": RED, "announcements": RED, "parties": "7A0E0E", "members": "7A0E0E",
              "policies": "7A0E0E", "channels": "7A0E0E", "council": "D9534F", "faculties": "B7AEAB"}
    for tab, c in colors.items():
        wb[TAB_NAMES[tab]].sheet_properties.tabColor = c
    wb.save(path)


def to_text(v):
    if isinstance(v, dt.date):
        return v.isoformat()
    return "" if v is None else str(v)


def build_csv(data, folder):
    folder.mkdir(parents=True, exist_ok=True)
    for tab, keys in SCHEMA.items():
        with open(folder / f"{tab}.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(keys)
            for r in data[tab]:
                w.writerow([to_text(v) for v in r])


def rows_many():
    """7 parties — to check layouts beyond 3 (dev only, made up)."""
    import itertools
    d = rows()
    first = ["อนันต์", "บุษบา", "ชัยวัฒน์", "ดารุณี", "เอกชัย", "ฟ้าใส", "กานต์", "หทัย", "อิทธิพล", "จันทร์เพ็ญ", "คมสัน", "ลลิตา"]
    last = ["ใจดี", "ทองคำ", "ศรีสวัสดิ์", "บุญมี", "แก้วกาญจน์", "สุขสันต์", "พรหมวงศ์"]
    extra = [(4, "รักษ์ปราจีน", "#7c3aed", "ปราจีนสะอาด ปลอดภัย"), (5, "ก้าวใหม่", "#db2777", "เริ่มใหม่ไปด้วยกัน"),
             (6, "พลังเกษตร", "#65a30d", "จากไร่สู่มหาวิทยาลัย"), (7, "ดาวรุ่ง", "#0891b2", "ฝันให้ไกล ไปให้ถึง")]
    for pid, name, color, slogan in extra:
        d["parties"].append([pid, pid, name, name[:2], slogan, color, "", "", "แสดง"])
        names = [f"{first[(i + pid) % 12]} {last[(i * 3 + pid) % 7]}" for i in range(12 if pid % 2 else 10)]
        d["members"] += [[pid, i + 1, POSITIONS[min(i, 9)], n, FACULTIES[(i + pid) % 3], 1 + (i + pid) % 4, "", ""] for i, n in enumerate(names)]
        d["policies"] += [[pid, i + 1, t, ""] for i, t in enumerate(POLICIES[1 + pid % 3][:3])]
        d["channels"] += [[pid, pl, f"@{name[:3]}.pb", u] for pl, u in itertools.islice(
            [("Facebook", "https://www.facebook.com/"), ("Instagram", "https://www.instagram.com/"), ("TikTok", "https://www.tiktok.com/"), ("YouTube", "https://www.youtube.com/")], pid % 4 + 1)]
    return d


def rows_empty():
    """Before candidates are announced: no parties, no council (dev only)."""
    d = rows()
    for k in ("parties", "members", "policies", "channels", "council"):
        d[k] = []
    return d


if __name__ == "__main__":
    # data/sample = what the site shows before the sheet is connected: nothing announced yet,
    # so made-up parties can never go live by accident. Demo sets are opt-in via ?sample=.
    build_csv(rows_empty(), ROOT / "data" / "sample")
    build_csv(rows_many(), ROOT / "data" / "sample-many")
    data = rows()
    out = ROOT / "template" / "so-election-template.xlsx"
    build_xlsx(data, out)
    build_csv(data, ROOT / "data" / "sample-demo")
    print("template:", out)
    print("sample csv:", ROOT / "data" / "sample")
