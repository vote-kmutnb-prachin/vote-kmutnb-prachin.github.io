# คู่มือตั้งค่า เว็บเลือกตั้งนักศึกษา (สำหรับ กกต. และผู้ดูแลเว็บ)

```
กกต. แก้ "ไฟล์หลัก" (Google Sheet ส่วนตัว)
   │  เมนู กกต. > เผยแพร่ขึ้นเว็บ   (ส่งเฉพาะคอลัมน์สาธารณะ + รูปจาก Drive, เซ็นด้วยคีย์ลับ)
   ▼
Supabase Edge Function "data"  ── ตรวจลายเซ็น ตรวจทุกแถว ล้างข้อมูลในรูป → ชุดข้อมูลใหม่ สลับขึ้นทีเดียว
   ├─ bucket data   (ส่วนตัว)   ข้อมูลตาราง → ส่งให้เฉพาะหน้าเว็บของเรา (เช็ก Origin)
   └─ bucket photos (สาธารณะ)  รูปผู้สมัคร ชื่อไฟล์เป็น hash
ผู้ชม ──▶ หน้าเว็บ (GitHub Pages ของ org) ──ดึงข้อมูล──▶ function · ──โหลดรูป──▶ bucket photos
```

- หน้าเว็บเป็นไฟล์นิ่งบน GitHub Pages ไม่มีข้อมูลจริงใน repo
- ข้อมูลอยู่บน Supabase (แผนฟรี เซิร์ฟเวอร์สิงคโปร์) ไม่ต้องมีเครื่องของเราเปิดทิ้งไว้ ไม่ต้องมีโดเมน
- แก้ข้อมูลได้ทางเดียว: ปุ่มในชีทที่มีคีย์ลับ
- เบราว์เซอร์เก็บรูปและข้อมูลไว้ในเครื่อง คนที่เคยเข้าแล้วไม่โหลดซ้ำ จนกว่า กกต. จะเผยแพร่ชุดใหม่

ตัวอย่างในคู่มือนี้ใช้ `xxxx` = รหัสโปรเจกต์ Supabase (ส่วนหน้าของ `https://xxxx.supabase.co`) แทนด้วยของจริง

---

## ขั้นที่ 1 — ไฟล์หลัก (กกต., ทำครั้งเดียว)

1. เปิด Google ชีตใหม่ → **ไฟล์ > นำเข้า > อัปโหลด** → เลือก `template/so-election-template.xlsx` → **แทนที่สเปรดชีต**
2. **ไฟล์ > การตั้งค่า > ภาษา (Locale) = ประเทศไทย** แล้วบันทึก
3. เช็กว่าช่องที่มีลูกศร (พรรค ตำแหน่ง คณะ ช่องทาง สถานะ) ยังเลือกได้ — ถ้าพิมพ์ค่าผิด ชีตจะเตือน
   - ไฟล์เริ่มที่แท็บ **เริ่มที่นี่** (วิธีใช้ 3 ขั้นสำหรับ กกต.) · ชื่อแท็บและหัวตารางเป็นภาษาไทย
   - แถวที่ 1 ของทุกแท็บถูกซ่อนไว้: เป็นรหัสระบบที่ปุ่มเผยแพร่ใช้หาคอลัมน์ ห้ามแก้หรือลบ
   - คอลัมน์ที่ซ่อนไว้ (รหัสพรรค, รหัสระบบในแท็บ ตั้งค่าเว็บ) เป็นสูตร/รหัสที่ระบบใช้ ห้ามลบ
4. **ล็อกส่วนที่ห้ามแก้** — ข้อมูล > ชีตและช่วงที่ได้รับการป้องกัน (เลือก "แสดงคำเตือน" ก็พอ):
   แถวที่ 1–2 ของทุกแท็บ (รหัสระบบ + หัวตาราง), คอลัมน์ A และ D ของแท็บ **ตั้งค่าเว็บ**,
   แท็บ **เริ่มที่นี่** และ **รายการตัวเลือก** ทั้งแท็บ
5. **แชร์** ให้เฉพาะกรรมการ กกต. เป็น "ผู้แก้ไข" — ห้ามเลือก "ทุกคนที่มีลิงก์" และ **ห้ามกด "เผยแพร่ไปยังเว็บ"**
6. ทุกคนที่มีสิทธิ์แก้ เปิด **การยืนยันตัวตน 2 ขั้นตอน** ของบัญชี Google
7. ลบข้อมูลสมมติ แล้วกรอกของจริง (ข้อมูลในเทมเพลตเป็นชื่อสมมติทั้งหมด)
8. สร้างโฟลเดอร์ Drive สำหรับรูปผู้สมัคร (ไม่ต้องแชร์ให้ใคร) — ID คือส่วนท้ายของลิงก์โฟลเดอร์ `drive.google.com/drive/folders/<ID>`

## ขั้นที่ 2 — Supabase (ผู้ดูแล, ทำครั้งเดียว)

**2.1 สร้างโปรเจกต์** — [supabase.com](https://supabase.com) → Sign in (ใช้บัญชี GitHub ได้) → **New project**
- Name: `vote-kmutnb-prachin` · Region: **Southeast Asia (Singapore)** · Plan: **Free**
- Database password: กด Generate แล้วเก็บไว้ในที่ปลอดภัย (ระบบนี้ไม่ได้ใช้ฐานข้อมูล แต่ Supabase บังคับให้ตั้ง)
- ไม่ต้องผูกบัตร

**2.2 ที่เก็บไฟล์** — Storage → **New bucket** สองอัน

| ชื่อ | Public bucket | ตั้งเพิ่ม |
|---|---|---|
| `data` | **ปิด** | — |
| `photos` | **เปิด** | Restrict file upload size: `3 MB` · Allowed MIME types: `image/jpeg, image/png, image/webp` |

**2.3 คีย์ลับสำหรับปุ่มเผยแพร่** — สร้างบนเครื่องตัวเอง ใน PowerShell (คัดลอกลงคลิปบอร์ดเลย ไม่แสดงบนจอ):

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString("x2") }) -join "" | Set-Clipboard
```

**2.4 ค่าของ function** — Edge Functions → **Secrets** → Add new secret

| Name | Value |
|---|---|
| `PUBLISH_SECRET` | วางคีย์จากข้อ 2.3 |
| `ALLOWED_ORIGIN` | `https://vote-kmutnb-prachin.github.io` (ที่อยู่หน้าเว็บ ตรงตามแถบที่อยู่ ไม่มี `/` ท้าย) |

**2.5 ให้ GitHub ส่งโค้ด function ขึ้น Supabase เอง**
1. Supabase → รูปโปรไฟล์ → **Account preferences → Access Tokens** → Generate new token ชื่อ `github-deploy` → คัดลอก
2. GitHub repo → Settings → Secrets and variables → Actions
   - แท็บ **Secrets** → New repository secret: `SUPABASE_ACCESS_TOKEN` = token ข้อ 1
   - แท็บ **Variables** → New repository variable: `SUPABASE_PROJECT_REF` = `xxxx` (Supabase → Project Settings → General → Project ID)
3. แท็บ **Actions** → **Deploy data function (Supabase)** → **Run workflow** → ต้องขึ้นเครื่องหมายถูกสีเขียว
   (ต่อไปทุกครั้งที่โค้ดใน `server/` เปลี่ยนแล้ว push เข้า `main` ระบบจะเทสต์แล้วส่งขึ้นให้เอง)
4. ทดสอบ: เปิด `https://xxxx.supabase.co/functions/v1/data/live/manifest.json` ในเบราว์เซอร์ตรง ๆ → ต้องขึ้น `forbidden` (ถูกต้อง: อ่านได้เฉพาะจากหน้าเว็บ)

## ขั้นที่ 3 — ปุ่มเผยแพร่ในชีท (ผู้ดูแล)

1. ในไฟล์หลัก: **ส่วนขยาย > Apps Script**
2. วางเนื้อหา `apps-script/Code.gs` แทนโค้ดเดิม
3. การตั้งค่าโปรเจกต์ (รูปเฟือง) > ติ๊ก **แสดงไฟล์ Manifest "appsscript.json"** → กลับไปหน้าเขียนโค้ด เปิด `appsscript.json` วางเนื้อหา `apps-script/appsscript.json`
4. การตั้งค่าโปรเจกต์ > **พร็อพเพอร์ตี้ของสคริปต์** > เพิ่มพร็อพเพอร์ตี้ของสคริปต์ ใส่ 3 ค่า:

   | พร็อพเพอร์ตี้ | ค่า |
   |---|---|
   | `PUBLISH_URL` | `https://xxxx.supabase.co/functions/v1/data/api/publish` |
   | `PUBLISH_SECRET` | คีย์เดียวกับข้อ 2.4 |
   | `PHOTO_FOLDER_ID` | ID โฟลเดอร์รูปจากขั้นที่ 1 |

5. บันทึก แล้วรีเฟรชชีท → เมนู **กกต. > ตรวจการตั้งค่า** → อนุญาตสิทธิ์ (ครั้งแรกครั้งเดียว) → ต้องขึ้น ✓ ทุกข้อ
6. กด **กกต. > เผยแพร่ขึ้นเว็บ** หนึ่งครั้ง (ต้องมีข้อมูลชุดแรกก่อนเปลี่ยนหน้าเว็บไปใช้ Supabase ในขั้นที่ 4)
7. คีย์ลับอยู่แค่ 2 ที่: พร็อพเพอร์ตี้ของสคริปต์ และ Secrets ใน Supabase — ห้ามพิมพ์ลงในชีท แชท หรือ commit
   ถ้าคิดว่าหลุด: สร้างใหม่ตามข้อ 2.3 แล้วแก้ทั้งสองที่

## ขั้นที่ 4 — หน้าเว็บบน GitHub Pages (org)

1. Settings > Pages > Source: **GitHub Actions**
2. Settings > Secrets and variables > Actions > **Variables** → `DATA_BASE` = `https://xxxx.supabase.co/functions/v1/data`
   (ระหว่างที่ Supabase ยังไม่พร้อม ใส่ `sample` — เว็บจะขึ้น "ยังไม่ประกาศรายชื่อ")
3. Actions → **Deploy to GitHub Pages** → Run workflow
   - workflow รันเทสต์ → build → คัดเฉพาะไฟล์หน้าเว็บ → ใส่ที่อยู่ข้อมูลและที่อยู่รูป (`…/storage/v1/object/public/photos`) ลง `config.js` และ CSP ของทุกหน้า
   - ถ้าเทสต์ไม่ผ่าน หรือ `DATA_BASE` ผิดรูปแบบ เว็บจะไม่ถูกอัปเดต (เว็บเดิมยังอยู่)
4. ติ๊ก **Enforce HTTPS** · ถ้าภายหลังตั้ง Custom domain ต้องแก้ `ALLOWED_ORIGIN` ใน Supabase ให้เป็นโดเมนใหม่ด้วย
5. workflow **Keep the data server awake** จะเรียก Supabase วันละครั้งเอง (แผนฟรีพักโปรเจกต์ที่ไม่มีคนใช้ 7 วัน)
   GitHub ปิด workflow ตั้งเวลาเองถ้า repo ไม่มี commit 60 วัน → ถ้าเห็นว่าปิด ให้เปิดใหม่ในแท็บ Actions

---

## ใช้งานประจำวัน (กกต.)

- แก้ข้อมูลในไฟล์หลัก แล้วกด **กกต. > เผยแพร่ขึ้นเว็บ**
  - ผ่าน: ขึ้นสรุปจำนวนพรรค/ผู้สมัคร/รูป + รหัสชุดข้อมูล → คนที่เปิดเว็บใหม่เห็นทันที คนที่เปิดค้างไว้เห็นภายใน ~20 วินาทีเมื่อเปลี่ยนหน้า
  - ไม่ผ่าน: ขึ้นรายการแท็บ แถว และช่องที่ผิด (ใช้ชื่อแท็บและหัวตารางภาษาไทย) **เว็บยังเป็นข้อมูลชุดเดิมทั้งหมด** จนกว่าจะแก้ครบแล้วกดใหม่
  - เผยแพร่ผิด: แก้ในชีทแล้วกดใหม่ (ระบบเก็บ 20 ชุดล่าสุดไว้ใน Storage > `data` > `releases`)
- เพิ่ม/ลบแถวได้ แถวว่างคั่นไม่เป็นไร (ระบบข้ามให้) แต่ **ห้ามรวมเซลล์ ห้ามแก้แถวหัวตาราง ห้ามเปลี่ยนชื่อแท็บ**
- กรอกแท็บ **พรรค** ก่อน แล้วแท็บ ผู้สมัครพรรค / นโยบาย / ช่องทางพรรค จะเลือกพรรคจากลูกศรได้ (ระบบแปลงชื่อพรรคเป็นรหัสให้เอง)
- พรรคไหนไม่มีช่องทางไหน **ไม่ต้องใส่แถวนั้น** เว็บจะซ่อนเอง
- ซ่อนพรรคชั่วคราว: แท็บ **พรรค** ช่อง **แสดงบนเว็บ** = `ซ่อน`
- แจ้งเตือนด่วน: แท็บ **ตั้งค่าเว็บ** หัวข้อ **ข้อความแจ้งเตือนด่วน** → ขึ้นแถบดำบนสุดทุกหน้า
- สถานะกำหนดการ: แท็บ **กำหนดการ** ช่อง **สถานะ** เป็น เสร็จแล้ว / ตอนนี้ / รอประกาศ (ควรมี "ตอนนี้" ทีละขั้น)
- ลิงก์ PDF ประกาศ (แท็บ **ประกาศ** ช่อง **ลิงก์ไฟล์ประกาศ (PDF)**):
  1. อัปโหลด PDF ขึ้น Google Drive (โฟลเดอร์ของ กกต. ที่แยกจากไฟล์ส่วนตัว)
  2. คลิกขวาที่ไฟล์ → **แชร์** → การเข้าถึงทั่วไป: **ทุกคนที่มีลิงก์** · บทบาท **ผู้ดู** → **คัดลอกลิงก์**
  3. วางลิงก์ในช่อง `pdf_url` ได้เลย (ลิงก์แบบ `…/view?usp=sharing`, `open?id=…` เว็บแปลงเป็นลิงก์เปิดดูให้เอง)
  - รับเฉพาะลิงก์ Google Drive/Docs หรือเว็บ `kmutnb.ac.th` ลิงก์อื่นเว็บจะไม่แสดงและขึ้น "ยังไม่มีไฟล์"
  - แชร์ทีละไฟล์ อย่าแชร์ทั้งโฟลเดอร์ และอย่าตั้งเป็น "ผู้แก้ไข"

### รูปผู้สมัคร

1. อัปโหลดรูปลงโฟลเดอร์รูป (ขั้นที่ 1 ข้อ 8) ตั้งชื่อด้วย a-z 0-9 และ `-` เช่น `p1-01.jpg` (พรรค 1 คนที่ 1), `c-07.jpg` (สภา เบอร์ 7)
2. พิมพ์ชื่อไฟล์เดียวกันในช่อง **ไฟล์รูป** (หรือ **ไฟล์โลโก้** ของพรรค) แล้วกดเผยแพร่ — ระบบย่อรูปเหลือ 400 px และลบข้อมูลแฝงในรูป (ตำแหน่ง GPS, รุ่นกล้อง) ก่อนขึ้นเว็บ
3. ช่อง **ไฟล์รูป** ว่าง = เว็บแสดงตัวอักษรแรกของชื่อแทน · มีชื่อแต่หาไฟล์ในโฟลเดอร์ไม่เจอ = เผยแพร่ไม่ผ่าน (บอกชื่อไฟล์ที่หาไม่เจอ)

### โควตาแผนฟรีของ Supabase (ดูได้ที่ Supabase → Usage)

| โควตา/เดือน | ใช้กับ | ประมาณการ |
|---|---|---|
| Egress 5 GB | ทุกไบต์ที่ส่งให้ผู้ชม (รูปเป็นส่วนใหญ่) | คนเข้าครั้งแรกราว 1 MB (รูป 400 px โหลดเฉพาะที่เลื่อนมาเห็น) · คนเดิมแทบไม่ใช้ |
| Edge Function 500,000 ครั้ง | ทุกครั้งที่เปิดหน้า (ถามรหัสชุดล่าสุด) + โหลดตารางครั้งแรก | ราว 30 ครั้งต่อคนต่อเดือน |
| Storage 1 GB | ไฟล์ทั้งหมด | ไม่ถึง 50 MB |

ถ้า Egress ใกล้เต็ม: ลด `PHOTO_SIZE` ใน Apps Script แล้วเผยแพร่ใหม่ หรืออัปเกรดเป็นแผนเสียเงินชั่วคราว

---

## สิ่งที่ป้องกันไว้แล้ว (อิง OWASP API Security Top 10 / CORS / HTTP Headers cheat sheets)

| ความเสี่ยง | สิ่งที่ทำ |
|---|---|
| คนอื่นแก้ข้อมูลบนเว็บ (API2 Broken Authentication) | เผยแพร่ได้เฉพาะคำขอที่เซ็น HMAC-SHA256 ด้วยคีย์ลับ 256 บิต, เวลาต้องไม่ห่างเกิน 5 นาที, ส่งซ้ำไม่ได้ (จำลายเซ็นไว้ 1 ชั่วโมง), เดาผิด 10 ครั้ง/IP → พัก 10 นาที · คีย์ service ของ Supabase อยู่ใน function เท่านั้น ไม่เคยส่งออกไป |
| เว็บอื่นดึงข้อมูลไปใช้ (CORS misconfiguration) | ข้อมูลตาราง: อนุญาต Origin เดียวแบบตรงตัว — ไม่ใช้ `*`, ไม่สะท้อน Origin ที่ส่งมา, ไม่รับ `null`, ไม่เปิด credentials · ไม่มี Origin = 403 · รูป: อยู่ใน bucket สาธารณะ ชื่อไฟล์เป็น hash 20 หลักที่เดาไม่ได้ (รูปเป็นข้อมูลสาธารณะบนเว็บอยู่แล้ว และการส่งผ่าน function จะกินโควตา 2 เท่า) |
| เดาไฟล์ (path traversal, API9) | function มีแค่ 3 รูปแบบ path ที่ตรงตัว ไม่รับ query ไม่มีหน้ารายการไฟล์ อย่างอื่น 404 · bucket `data` เป็นส่วนตัว |
| ข้อมูลส่วนตัวหลุด (API3) | ชีทส่งเฉพาะคอลัมน์สาธารณะ function เขียน CSV ใหม่เฉพาะคอลัมน์ใน schema · ลบ EXIF/GPS ในรูป · ชื่อรูปเป็น hash |
| ข้อมูลผิดรูปแบบขึ้นเว็บ | ตรวจทุกแถวด้วยกฎเดียวกับหน้าเว็บ ผิดแถวเดียวไม่รับทั้งชุด · ไฟล์ชี้ชุดปัจจุบันเขียนเป็นอย่างสุดท้าย เว็บจึงไม่เห็นชุดครึ่ง ๆ กลาง ๆ |
| ยิงจนล่ม (API4) | ขนาด body ≤ 20 MB · Supabase จำกัด CPU/เวลา/หน่วยความจำของ function · ไฟล์ข้อมูลและรูป cache ในเบราว์เซอร์ 1 ปี (immutable) |
| เซิร์ฟเวอร์ถูกเจาะ (API8) | ไม่มีเครื่องของเราให้เจาะ · ไม่มี npm dependency ใน function · bucket `photos` อ่านได้อย่างเดียว เขียนต้องใช้คีย์ service |
| Header ความปลอดภัย | คำตอบจาก function: `nosniff`, CSP `default-src 'none'; sandbox`, `X-Frame-Options: DENY`, CORP `same-origin`, `Referrer-Policy: no-referrer`, HSTS |
| มีคนใส่สคริปต์ในชีท (XSS) | หน้าเว็บแสดงทุกช่องแบบข้อความล้วน (`textContent`) + CSP ของหน้าเว็บอนุญาตแค่เว็บตัวเองและ Supabase |
| ลิงก์หลอก / สีแทรกโค้ด | ลิงก์ต้อง `https://` และโดเมนตรงกับช่องทาง · สีรับเฉพาะ `#RRGGBB` |
| Supabase ช้า / ล่ม / เกินโควตา | หน้าเว็บอยู่ GitHub ไม่ล่มตาม · รอไม่เกิน 8 วินาที แล้วแสดงข้อมูลชุดล่าสุดที่เครื่องเก็บไว้พร้อมแถบแจ้ง (คนที่ไม่เคยเข้ารอ 15 วินาที แล้วขึ้นปุ่มลองใหม่) |

ข้อจำกัดที่ควรรู้: การเช็ก Origin กันเบราว์เซอร์และเว็บอื่นได้ แต่โปรแกรมที่ไม่ใช่เบราว์เซอร์ปลอม header ได้ — ยอมรับได้เพราะข้อมูลนี้เป็นข้อมูลสาธารณะอยู่แล้ว ส่วนที่ต้องกันจริง (การแก้ข้อมูล) ใช้คีย์ลับ · ตัวนับ "เดาผิด 10 ครั้ง" นับแยกตาม instance ของ function จึงเป็นด่านเสริม ด่านจริงคือคีย์ 256 บิตที่เดาไม่ได้

---

## สำหรับนักพัฒนา

```bash
npm install            # Tailwind CLI + ฟอนต์ (ครั้งแรก)
npm run build          # คัดลอกฟอนต์ + สร้าง assets/css/site.css (commit ไฟล์นี้ด้วย)
npm run watch:css      # ระหว่างแก้หน้าเว็บ
npm test               # กฎข้อมูล + เซิร์ฟเวอร์ทั้งสองแบบ (ลายเซ็น รูป CORS header path การเก็บไฟล์)
npm run template       # สร้าง template/*.xlsx + data/sample*/ ใหม่จาก tools/make_template.py

npm run dev            # http://localhost:5190 — โหมดตัวอย่าง (data/sample = ยังไม่ประกาศรายชื่อ), URL ไม่มี .html แบบ GitHub Pages
#   ?sample=demo → ข้อมูลสมมติ 3 พรรค   ?sample=many → ข้อมูลสมมติ 7 พรรค (ไว้ดูเลย์เอาต์)
```

โค้ดเซิร์ฟเวอร์ข้อมูล (`server/`):

| ไฟล์ | หน้าที่ |
|---|---|
| `release.mjs` | ตรวจลายเซ็น ตรวจข้อมูล ล้างรูป → ไฟล์ของชุดข้อมูล (ใช้ร่วมกันทั้งสองแบบ) |
| `rules.mjs` | รูปแบบ path, header ความปลอดภัย, ตรวจ `ALLOWED_ORIGIN` (ใช้ร่วมกัน) |
| `photo.mjs` | ตรวจว่าเป็นรูปจริง ลบ EXIF/XMP/ข้อความแฝง |
| `edge.mjs` + `supabase-store.mjs` | Supabase Edge Function (`supabase/functions/data/index.ts`) — `tools/stage-function.mjs` คัดลอกไฟล์เหล่านี้ไปไว้ข้าง `index.ts` ตอน deploy |
| `receiver.mjs` + `read.mjs` | แบบรันบนเครื่องของเราเอง (ภาคผนวก) |

เปลี่ยนคอลัมน์เมื่อไร ต้องแก้พร้อมกัน: `tools/make_template.py`, `assets/js/schema.js`, `PUBLIC` ใน `apps-script/Code.gs` และเพิ่ม `SCHEMA_VERSION` แล้วรัน `npm run template` (เทสต์จะเตือนถ้า Apps Script ไม่ตรง)

---

## ภาคผนวก — รันเซิร์ฟเวอร์ข้อมูลบนเครื่องของเราเอง (Docker + Cloudflare Tunnel)

ใช้แทน Supabase ได้ถ้าต้องการ (ไม่มีเพดานโควตา แต่ขึ้นกับไฟบ้าน/เน็ตบ้าน) ต้องมีโดเมนที่ใช้ DNS ของ Cloudflare
ตัวอย่างใช้ `data.example.com` = เซิร์ฟเวอร์ข้อมูล

```bash
git clone <repo ของ org> so-election && cd so-election/deploy
cp .env.example .env && chmod 600 .env
openssl rand -hex 32          # → PUBLISH_SECRET ใน .env (และในชีท)
nano .env                     # ALLOWED_ORIGIN=https://vote-kmutnb-prachin.github.io
docker compose up -d --build
docker compose ps             # ต้องขึ้น (healthy)
```

- พอร์ต 8088 เปิดเฉพาะในเครื่อง (`127.0.0.1`) — ทางเข้าจากข้างนอกมีทางเดียวคือ Tunnel · ข้อมูลอยู่ใน Docker volume `so-election_so-data`
- อัปเดตโค้ด: `git pull && docker compose up -d --build` · ย้อนข้อมูลกลับชุดก่อน: `docker compose exec data node server/receiver.mjs rollback`
- **Tunnel**: Zero Trust > Networks > Tunnels > Public hostname: `data` · Service **HTTP** · `localhost:8088` (cloudflared ใน container ต้องใช้ `network_mode: host`)
- **กฎ WAF** (Security > WAF > Custom rules, Action **Block**) — Cloudflare ส่งไฟล์ที่ cache ไว้โดยไม่ถามเซิร์ฟเวอร์ จึงต้องเช็ก Origin ที่ขอบด้วย:
  ```
  (http.host eq "data.example.com" and http.request.uri.path ne "/api/publish" and not any(http.request.headers["origin"][*] eq "https://vote-kmutnb-prachin.github.io"))
  ```
- **Rate limit** เฉพาะ `/api/publish`: 5 ครั้ง / 10 วินาที ต่อ IP (ไม่จำกัดฝั่งอ่าน: นักศึกษาใช้ IP ออกเน็ตร่วมกัน)
- Always Use HTTPS, TLS ขั้นต่ำ 1.2 · ห้ามตั้ง Cache Everything ให้ `/live/` · ห้ามเปิด Under Attack Mode (`fetch()` ผ่าน challenge ไม่ได้)
- ชีท: `PUBLISH_URL` = `https://data.example.com/api/publish` · GitHub: `DATA_BASE` = `https://data.example.com`

ลองทั้งระบบในเครื่องนักพัฒนา:

```bash
#   deploy/.env: PUBLISH_SECRET=<สุ่ม>  ALLOWED_ORIGIN=http://localhost:5191
docker compose -f deploy/compose.yaml up -d --build
DATA_BASE=http://localhost:8088 node tools/build-site.mjs
node tools/dev-server.mjs _site 5191
```
