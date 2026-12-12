"""Builds the Google-Sheets-ready Excel template AND the sample CSVs the site uses in sample mode.

One source of truth: the SCHEMA below is the column contract the website checks
(assets/js/schema.js mirrors it — bump SCHEMA_VERSION in both when columns change).

All data here is MADE UP. Never put real candidate data in this repo.

Run:  python tools/make_template.py
"""
import csv
import datetime as dt
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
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
LISTS = {"positions": POSITIONS, "platforms": PLATFORMS, "tracks": TRACKS,
         "statuses": STATUSES, "categories": CATEGORIES, "visibility": YESNO}

# ---------------------------------------------------------------- schema
# (key, Thai label shown as the cell note, width, rule)
# rule: req = must not be blank; list:<name>; int:a-b; date; url; hex; file; party_fk; faculty_fk; unique
SCHEMA = {
    "settings": [
        ("key", "ชื่อค่า (ห้ามแก้คอลัมน์นี้)", 26, "req"),
        ("value", "ค่า — แก้ได้", 60, ""),
        ("note", "คำอธิบาย (เว็บไม่ได้ใช้)", 60, ""),
    ],
    "parties": [
        ("party_id", "รหัสพรรค 1–20 ห้ามซ้ำ ใช้เชื่อมกับแท็บอื่น", 10, "int:1-20,unique,req"),
        ("number", "หมายเลขพรรค (หมายเลขบนบัตร)", 10, "int:1-20,req"),
        ("name", "ชื่อพรรค (ไม่ต้องมีคำว่าพรรค)", 24, "req"),
        ("short_name", "ชื่อย่อ 2–3 ตัวอักษร", 10, ""),
        ("slogan", "สโลแกน ไม่เกิน ~60 ตัวอักษร", 40, ""),
        ("color", "สีพรรค รูปแบบ #RRGGBB", 10, "hex,req"),
        ("logo_file", "ชื่อไฟล์โลโก้ใน assets/img/parties เช่น party-1.webp (เว้นว่างได้)", 18, "file"),
        ("about", "แนะนำพรรคสั้น ๆ", 50, ""),
        ("visible", "แสดง / ซ่อน", 10, "list:visibility,req"),
    ],
    "members": [
        ("party_id", "รหัสพรรค (ต้องมีในแท็บ parties)", 10, "party_fk,req"),
        ("order", "ลำดับในพรรค 1–15 (1 = รองนายกฯ)", 8, "int:1-15,req"),
        ("position", "ตำแหน่ง (เลือกจากรายการ)", 40, "list:positions,req"),
        ("name", "ชื่อ-นามสกุล (ไม่ต้องมีคำนำหน้า)", 24, "req"),
        ("faculty", "คณะ (เลือกจากรายการ — แก้รายการได้ที่แท็บ faculties)", 32, "faculty_fk,req"),
        ("year", "ชั้นปี 1–8", 8, "int:1-8,req"),
        ("photo_file", "ชื่อไฟล์รูปใน assets/img/candidates เช่น p1-01.webp (เว้นว่าง = รูปสำรอง)", 18, "file"),
        ("intro", "แนะนำตัวสั้น ๆ", 40, ""),
    ],
    "policies": [
        ("party_id", "รหัสพรรค", 10, "party_fk,req"),
        ("order", "ลำดับนโยบาย 1–20", 8, "int:1-20,req"),
        ("title", "นโยบาย (หัวข้อ)", 50, "req"),
        ("detail", "รายละเอียด (เว้นว่างได้)", 60, ""),
    ],
    "channels": [
        ("party_id", "รหัสพรรค", 10, "party_fk,req"),
        ("platform", "ช่องทาง (เลือกจากรายการ)", 16, "list:platforms,req"),
        ("label", "ชื่อที่แสดง เช่น @pradu.pb", 30, "req"),
        ("url", "ลิงก์ ต้องขึ้นต้นด้วย https:// และเป็นโดเมนของช่องทางนั้น", 46, "url,req"),
    ],
    "council": [
        ("number", "หมายเลขผู้สมัครสภา 1–60 ห้ามซ้ำ", 10, "int:1-60,unique,req"),
        ("name", "ชื่อ-นามสกุล", 24, "req"),
        ("faculty", "คณะ (เลือกจากรายการ — แก้รายการได้ที่แท็บ faculties)", 32, "faculty_fk,req"),
        ("year", "ชั้นปี 1–8", 8, "int:1-8,req"),
        ("photo_file", "ชื่อไฟล์รูป เช่น c-01.webp (เว้นว่าง = รูปสำรอง)", 16, "file"),
        ("slogan", "คำขวัญสั้น ๆ", 34, ""),
        ("intro", "แนะนำตัวสั้น ๆ", 40, ""),
    ],
    "schedule": [
        ("order", "ลำดับ 1–30", 8, "int:1-30,req"),
        ("track", "ใช้กับการเลือกตั้งแบบไหน", 18, "list:tracks,req"),
        ("date", "วันที่ (ถ้ายังไม่รู้ เว้นว่างแล้วใส่ date_text)", 14, "date"),
        ("date_text", "ข้อความแทนวันที่ เช่น ภายใน 5 วันทำการ", 20, ""),
        ("title", "ชื่อขั้นตอน", 34, "req"),
        ("detail", "รายละเอียด / สถานที่ / เวลา", 60, ""),
        ("status", "สถานะ", 12, "list:statuses,req"),
    ],
    "announcements": [
        ("number", "เลขที่ประกาศ เช่น 2/2570", 12, "req"),
        ("date", "วันที่ประกาศ", 14, "date"),
        ("category", "หมวด", 16, "list:categories,req"),
        ("track", "เกี่ยวกับการเลือกตั้งแบบไหน", 18, "list:tracks,req"),
        ("title", "หัวข้อประกาศ", 50, "req"),
        ("summary", "สรุปสั้น ๆ", 50, ""),
        ("pdf_url", "ลิงก์ไฟล์ประกาศ https:// (Google Drive ที่แชร์แบบดูได้ หรือเว็บมหาวิทยาลัย)", 40, "url"),
    ],
    "faculties": [
        ("name", "ชื่อคณะเต็ม (ไม่ต้องมีคำว่า คณะ) ห้ามซ้ำ — ใช้เป็นตัวเลือกในช่องคณะของแท็บอื่น", 40, "unique,req"),
        ("short_name", "ชื่อย่อบนปุ่มกรองหน้ารายชื่อ (เว้นว่าง = ใช้ชื่อเต็ม)", 24, ""),
    ],
}

# ---------------------------------------------------------------- sample data (made up)
D = dt.date
SETTINGS = [
    ("schema_version", SCHEMA_VERSION, "เวอร์ชันโครงสร้างข้อมูล — ห้ามแก้"),
    ("site_title", "เลือกตั้งนักศึกษา 2570", "ชื่อเว็บบนแถบด้านบน"),
    ("org_name", "กกต. มจพ. วิทยาเขตปราจีนบุรี", "บรรทัดเล็กใต้ชื่อเว็บ"),
    ("academic_year", "2570", "ปีการศึกษา"),
    ("election_date", "", "วันเลือกตั้ง (เว้นว่าง = รอประกาศ)"),
    ("election_time", "", "เวลาลงคะแนน เช่น 08:30–16:30 น."),
    ("election_place", "", "สถานที่ / วิธีลงคะแนน"),
    ("debate_date", "", "วันดีเบตผู้สมัครรองนายกองค์การ (เว้นว่าง = รอประกาศ)"),
    ("debate_place", "", "สถานที่ดีเบต"),
    ("apply_open", "2026-12-11", "วันเปิดรับสมัคร (ปี ค.ศ. รูปแบบ ปปปป-ดด-วว)"),
    ("apply_close", "", "วันปิดรับสมัคร"),
    ("apply_status", "เปิดรับสมัคร", "ข้อความบนปุ่มมุมขวาบน: เปิดรับสมัคร / ปิดรับสมัครแล้ว / (เว้นว่าง = ซ่อนปุ่ม)"),
    # real application forms from กกต. announcement 2/2570 (public QR codes; sign-in with a university account)
    ("exec_form_url", "https://docs.google.com/forms/d/e/1FAIpQLSde1dxpXXi-lr5TKZUOTDiZMLN8NJWdDUtma4mVqEaXHq3yQQ/viewform",
     "ลิงก์ฟอร์มสมัครแบบพรรค (https://forms.gle/... หรือ docs.google.com/forms/...)"),
    ("council_form_url", "https://docs.google.com/forms/d/e/1FAIpQLSe3izp95nZ5yVnJXCki5-4myMk0B0Zrm_I36esKNXuamAvI0Q/viewform",
     "ลิงก์ฟอร์มสมัครสภานักศึกษา"),
    ("verify_place", "กลุ่มงานกิจการนักศึกษา ชั้น 1 อาคารบริหาร", "ที่ยืนยันตัวตนผู้สมัคร"),
    ("verify_time", "16:00–20:00 น.", "เวลายืนยันตัวตน"),
    ("verify_note", "ภายใน 5 วันทำการหลังสมัคร", "หมายเหตุการยืนยันตัวตน"),
    ("ect_facebook_url", "https://www.facebook.com/sc.kmutnb.prachinburi", "เพจ Facebook ที่ลงประกาศเลือกตั้ง"),
    ("ect_facebook_label", "สภานักศึกษา มจพ.ปราจีนบุรี", "ชื่อที่แสดง"),
    ("ect_instagram_url", "https://www.instagram.com/sc.kmutnb.prachinburi/", "Instagram ที่ลงประกาศเลือกตั้ง"),
    ("ect_instagram_label", "@sc.kmutnb.prachinburi", "ชื่อที่แสดง"),
    ("notice", "", "ข้อความแจ้งเตือนด่วนบนสุดของทุกหน้า (เว้นว่าง = ไม่แสดง)"),
]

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
    fac = lambda i: FACULTIES[i % 3]
    out = {"settings": [list(s) for s in SETTINGS], "parties": [list(p) for p in PARTIES]}
    out["members"] = [[pid, i + 1, POSITIONS[min(i, 9)], n, fac(i + pid), 1 + (i + pid) % 4, "", ""]
                      for pid, names in NAMES.items() for i, n in enumerate(names)]
    out["policies"] = [[pid, i + 1, t, ""] for pid, ps in POLICIES.items() for i, t in enumerate(ps)]
    out["channels"] = [list(c) for c in CHANNELS]
    out["council"] = [[i + 1, n, FACULTIES[f], y, "", COUNCIL_SLOGANS[i % 7], ""] for i, (n, f, y) in enumerate(COUNCIL)]
    out["schedule"] = [list(s) for s in SCHEDULE]
    out["announcements"] = [list(a) for a in ANNOUNCEMENTS]
    out["faculties"] = [list(f) for f in FACULTY_ROWS]
    return out


# ---------------------------------------------------------------- workbook
RED = "AE1212"
HEAD = PatternFill("solid", fgColor=RED)
KEYF = PatternFill("solid", fgColor="F4F4F4")
THIN = Border(bottom=Side(style="thin", color="DDDDDD"))
FONT = "IBM Plex Sans Thai"
MAX_ROWS = 300  # validation range per tab


def add_dv(ws, col, rule, ncols):
    L = get_column_letter(col)
    rng = f"{L}2:{L}{MAX_ROWS}"
    c = f"{L}2"
    for r in [x for x in rule.split(",") if x]:
        dv = None
        if r.startswith("list:"):
            name = r[5:]
            lc = get_column_letter(list(LISTS).index(name) + 1)
            dv = DataValidation(type="list", formula1=f"lists!${lc}$2:${lc}${len(LISTS[name]) + 1}", allow_blank=True)
            dv.error = "เลือกจากรายการเท่านั้น"
        elif r == "faculty_fk":
            dv = DataValidation(type="list", formula1="faculties!$A$2:$A$40", allow_blank=True)
            dv.error = "เลือกคณะจากรายการ (เพิ่มคณะได้ที่แท็บ faculties)"
        elif r.startswith("int:"):
            a, b = r[4:].split("-")
            dv = DataValidation(type="whole", operator="between", formula1=a, formula2=b, allow_blank=True)
            dv.error = f"ใส่ตัวเลข {a}–{b}"
        elif r == "date":
            dv = DataValidation(type="date", operator="between", formula1="DATE(2020,1,1)", formula2="DATE(2040,12,31)", allow_blank=True)
            dv.error = "ใส่วันที่ (ปี ค.ศ.)"
        elif r == "url":
            dv = DataValidation(type="custom", formula1=f'=OR({c}="",LEFT({c},8)="https://")', allow_blank=True)
            dv.error = "ลิงก์ต้องขึ้นต้นด้วย https://"
        elif r == "hex":
            dv = DataValidation(type="custom", formula1=f'=OR({c}="",AND(LEN({c})=7,LEFT({c},1)="#"))', allow_blank=True)
            dv.error = "ใส่สีแบบ #RRGGBB เช่น #2456D6"
        elif r == "file":
            dv = DataValidation(type="custom", formula1=f'=OR({c}="",RIGHT(LOWER({c}),5)=".webp",RIGHT(LOWER({c}),4)=".jpg",RIGHT(LOWER({c}),4)=".png")', allow_blank=True)
            dv.error = "ชื่อไฟล์ต้องลงท้าย .webp .jpg หรือ .png (ภาษาอังกฤษตัวเล็ก ตัวเลข และ - เท่านั้น)"
        elif r == "party_fk":
            dv = DataValidation(type="custom", formula1=f"=COUNTIF(parties!$A$2:$A${MAX_ROWS},{c})>0", allow_blank=True)
            dv.error = "ไม่มีรหัสพรรคนี้ในแท็บ parties"
        elif r == "unique":
            dv = DataValidation(type="custom", formula1=f"=COUNTIF(${L}$2:${L}${MAX_ROWS},{c})=1", allow_blank=True)
            dv.error = "ค่านี้ซ้ำกับแถวอื่น"
        if dv:
            dv.errorTitle = "ข้อมูลไม่ถูกต้อง"
            dv.showErrorMessage = True
            dv.errorStyle = "stop"
            dv.add(rng)
            ws.add_data_validation(dv)


def build_xlsx(data, path):
    wb = Workbook()
    readme = wb.active
    readme.title = "README"
    guide = [
        "เทมเพลตข้อมูลเว็บเลือกตั้งนักศึกษา — ไฟล์หลัก (ส่วนตัว)",
        "",
        f"schema_version = {SCHEMA_VERSION}  (เว็บจะเช็กเลขนี้ ถ้าไม่ตรงจะไม่ใช้ข้อมูลใหม่)",
        "",
        "กฎ 5 ข้อ",
        "1. ห้ามแก้ ลบ ย้าย หรือเปลี่ยนชื่อแถวที่ 1 (หัวคอลัมน์) และห้ามเปลี่ยนชื่อแท็บ",
        "2. 1 แถว = 1 รายการ ห้ามเว้นแถวว่างคั่นกลาง ห้ามรวมเซลล์ (merge)",
        "3. ช่องที่มีลูกศร ให้เลือกจากรายการเท่านั้น รายการอยู่ในแท็บ lists",
        "4. ไฟล์นี้ห้ามกด 'เผยแพร่ไปยังเว็บ' และห้ามแชร์แบบ 'ทุกคนที่มีลิงก์' — เว็บอ่านจากไฟล์เผยแพร่อีกไฟล์ (ดู SETUP.md)",
        "5. ข้อมูลส่วนตัว (รหัสนักศึกษา เบอร์โทร) ใส่ได้เฉพาะแท็บ _private เท่านั้น แท็บนี้จะไม่ถูกส่งไปเว็บ",
        "",
        "แท็บ",
        "settings — ค่าทั่วไป วันเลือกตั้ง ลิงก์ฟอร์ม ช่องทาง กกต.",
        "parties — พรรค (party_id ใช้เชื่อมกับ members / policies / channels)",
        "members — สมาชิกพรรค ลำดับ 1 = รองนายกองค์การนักศึกษา",
        "policies — นโยบายของแต่ละพรรค",
        "channels — ช่องทางหาเสียงของพรรค (พรรคที่ไม่มีช่องทางไหน ไม่ต้องใส่แถวนั้น เว็บจะซ่อนเอง)",
        "council — ผู้สมัครสมาชิกสภานักศึกษา",
        "schedule — กำหนดการ (status: เสร็จแล้ว / ตอนนี้ / รอประกาศ)",
        "announcements — ประกาศ กกต.",
        "faculties — รายชื่อคณะ + ชื่อย่อที่ใช้บนปุ่มกรอง (เพิ่มคณะได้ที่นี่ ลำดับแถว = ลำดับปุ่มบนเว็บ)",
        "lists — ตัวเลือกของ dropdown อื่น ๆ (เพิ่มตำแหน่งได้ที่นี่)",
        "_private — ข้อมูลส่วนตัว ไม่ส่งไปเว็บ",
        "",
        "รูปผู้สมัคร: ส่งไฟล์ให้ผู้ดูแลเว็บใส่ใน assets/img/candidates แล้วพิมพ์ชื่อไฟล์ในช่อง photo_file",
        "ชื่อไฟล์ใช้ได้เฉพาะ a-z 0-9 และ - เช่น p1-01.webp ขนาดแนะนำ 600×600 px",
        "",
        "ข้อมูลในเทมเพลตนี้เป็นข้อมูลสมมติทั้งหมด ลบแล้วกรอกของจริงได้เลย",
    ]
    for i, line in enumerate(guide, 1):
        c = readme.cell(i, 1, line)
        c.font = Font(name=FONT, size=14 if i == 1 else 11, bold=i in (1, 5, 12), color=RED if i == 1 else "17110F")
    readme.column_dimensions["A"].width = 110

    for tab, cols in SCHEMA.items():
        ws = wb.create_sheet(tab)
        for j, (key, label, width, rule) in enumerate(cols, 1):
            c = ws.cell(1, j, key)
            c.font = Font(name=FONT, bold=True, color="FFFFFF")
            c.fill = HEAD
            c.alignment = Alignment(vertical="center")
            c.comment = Comment(label, "กกต.")
            ws.column_dimensions[get_column_letter(j)].width = width
            add_dv(ws, j, rule, len(cols))
        for i, r in enumerate(data[tab], 2):
            for j, v in enumerate(r, 1):
                c = ws.cell(i, j, v if v != "" else None)
                c.font = Font(name=FONT)
                c.border = THIN
                if isinstance(v, dt.date):
                    c.number_format = "yyyy-mm-dd"
                if tab == "settings" and j == 1:
                    c.fill = KEYF
        for j, (key, *_r) in enumerate(cols, 1):
            if key == "date":
                for i in range(2, MAX_ROWS + 1):
                    ws.cell(i, j).number_format = "yyyy-mm-dd"
        ws.freeze_panes = "A2"
        ws.row_dimensions[1].height = 24

    ws = wb.create_sheet("lists")
    for j, (name, items) in enumerate(LISTS.items(), 1):
        h = ws.cell(1, j, name)
        h.font = Font(name=FONT, bold=True, color="FFFFFF")
        h.fill = HEAD
        for i, it in enumerate(items, 2):
            ws.cell(i, j, it).font = Font(name=FONT)
        ws.column_dimensions[get_column_letter(j)].width = 44 if name == "positions" else 30
    ws.freeze_panes = "A2"

    ws = wb.create_sheet("_private")
    ws.cell(1, 1, "ข้อมูลส่วนตัว — ห้าม IMPORTRANGE แท็บนี้ไปไฟล์เผยแพร่เด็ดขาด").font = Font(name=FONT, bold=True, color=RED, size=13)
    for j, k in enumerate(["ref (party_id-order หรือ c-number)", "name", "student_id", "phone", "email", "note"], 1):
        c = ws.cell(2, j, k)
        c.font = Font(name=FONT, bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="17110F")
        ws.column_dimensions[get_column_letter(j)].width = 24
    ws.sheet_properties.tabColor = "17110F"

    for name in SCHEMA:
        wb[name].sheet_properties.tabColor = RED
    wb.save(path)


def to_text(v):
    if isinstance(v, dt.date):
        return v.isoformat()
    return "" if v is None else str(v)


def build_csv(data, folder):
    folder.mkdir(parents=True, exist_ok=True)
    for tab, cols in SCHEMA.items():
        with open(folder / f"{tab}.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow([c[0] for c in cols])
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
