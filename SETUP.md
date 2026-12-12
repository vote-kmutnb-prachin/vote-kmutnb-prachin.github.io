# คู่มือตั้งค่า เว็บเลือกตั้ง SO (สำหรับ กกต. และผู้ดูแลเว็บ)

```
กกต. แก้ "ไฟล์หลัก" (Google Sheet ส่วนตัว)
   │  เมนู กกต. > เผยแพร่ขึ้นเว็บ   (ส่งเฉพาะคอลัมน์สาธารณะ + รูปจาก Drive, เซ็นด้วยคีย์ลับ)
   ▼
data.<โดเมน>/api/publish ──▶ เซิร์ฟเวอร์ข้อมูล (เครื่องของเรา, Docker)
                              ตรวจทุกแถว ล้างข้อมูลในรูป → ชุดข้อมูลใหม่ สลับขึ้นทีเดียว
ผู้ชม ──▶ หน้าเว็บ (GitHub Pages ของ org)
            └─ดึงข้อมูล + รูป──▶ Cloudflare (เก็บ cache) ──Tunnel──▶ เซิร์ฟเวอร์ :8088
```

- หน้าเว็บเป็นไฟล์นิ่งบน GitHub Pages ไม่มีข้อมูลจริงใน repo
- ข้อมูลอยู่บนเซิร์ฟเวอร์ของเรา อ่านได้เฉพาะจากหน้าเว็บของเรา (เช็ก Origin ทั้งที่เซิร์ฟเวอร์และที่ Cloudflare)
- แก้ข้อมูลได้ทางเดียว: ปุ่มในชีทที่มีคีย์ลับ

ตัวอย่างในคู่มือนี้ใช้ `so.example.com` = ที่อยู่หน้าเว็บ และ `data.example.com` = เซิร์ฟเวอร์ข้อมูล แทนด้วยของจริง

---

## ขั้นที่ 1 — ไฟล์หลัก (กกต., ทำครั้งเดียว)

1. เปิด Google ชีตใหม่ → **ไฟล์ > นำเข้า > อัปโหลด** → เลือก `template/so-election-template.xlsx` → **แทนที่สเปรดชีต**
2. **ไฟล์ > การตั้งค่า > ภาษา (Locale) = ประเทศไทย** แล้วบันทึก
3. เช็กว่าช่องที่มีลูกศร (ตำแหน่ง คณะ ช่องทาง สถานะ) ยังเลือกได้ — ถ้าพิมพ์ค่าผิด ชีตจะเตือน
4. **ล็อกส่วนที่ห้ามแก้** — ข้อมูล > ชีตและช่วงที่ได้รับการป้องกัน:
   แถวที่ 1 ของทุกแท็บ (หัวคอลัมน์), คอลัมน์ A ของ `settings`, แท็บ `lists` และ `README` ทั้งแท็บ
5. **แชร์** ให้เฉพาะกรรมการ กกต. เป็น "ผู้แก้ไข" — ห้ามเลือก "ทุกคนที่มีลิงก์" และ **ห้ามกด "เผยแพร่ไปยังเว็บ"**
6. ทุกคนที่มีสิทธิ์แก้ เปิด **การยืนยันตัวตน 2 ขั้นตอน** ของบัญชี Google
7. ลบข้อมูลสมมติ แล้วกรอกของจริง (ข้อมูลในเทมเพลตเป็นชื่อสมมติทั้งหมด)
8. สร้างโฟลเดอร์ Drive สำหรับรูปผู้สมัคร (ไม่ต้องแชร์ให้ใคร) — ID คือส่วนท้ายของลิงก์โฟลเดอร์ `drive.google.com/drive/folders/<ID>`

## ขั้นที่ 2 — เซิร์ฟเวอร์ข้อมูล (ผู้ดูแล, บนเครื่องเซิร์ฟเวอร์)

```bash
git clone <repo ของ org> so-election && cd so-election/deploy
cp .env.example .env && chmod 600 .env
openssl rand -hex 32          # คัดลอกค่านี้ไปใส่ PUBLISH_SECRET ใน .env (และใส่ในชีท ขั้นที่ 4)
nano .env                     # ALLOWED_ORIGIN=https://so.example.com  ← ที่อยู่หน้าเว็บ ตรงตามแถบที่อยู่ ไม่มี / ท้าย
docker compose up -d --build
docker compose ps             # ต้องขึ้น (healthy)
```

- พอร์ต 8088 เปิดเฉพาะในเครื่อง (`127.0.0.1`) — ทางเข้าจากข้างนอกมีทางเดียวคือ Tunnel
- ข้อมูลอยู่ใน Docker volume `so-election_so-data` (รื้อ/สร้าง container ใหม่ ข้อมูลไม่หาย)
- ครั้งแรกยังไม่มีข้อมูล เว็บจะขึ้นหน้า "ยังไม่ประกาศรายชื่อ" เอง
- ทดสอบในเครื่อง:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8088/live/manifest.json        # 403 (ไม่ได้มาจากหน้าเว็บ)
  curl -s -H "Origin: https://so.example.com" http://127.0.0.1:8088/live/manifest.json     # {"id":"..."}
  ```
- อัปเดตโค้ด: `git pull && docker compose up -d --build`
- ย้อนข้อมูลกลับชุดก่อนหน้า (เก็บไว้ 20 ชุด): `docker compose exec data node server/receiver.mjs rollback`
- ดู log: `docker compose logs --tail 50`

## ขั้นที่ 3 — Cloudflare (ผู้ดูแล)

ต้องมีโดเมนที่ใช้ DNS ของ Cloudflare

**3.1 Tunnel** — Zero Trust > Networks > Tunnels > tunnel ของเครื่องเซิร์ฟเวอร์ > Public hostname > Add
- Subdomain `data` · Domain `example.com` · Service **HTTP** · URL `localhost:8088`
- ถ้า cloudflared รันเป็น container (ไม่ใช่บนเครื่องตรง ๆ) ให้รันแบบ `network_mode: host` ไม่อย่างนั้น `localhost` จะไม่ใช่เครื่องนี้

**3.2 กฎ WAF: อ่านได้เฉพาะหน้าเว็บเรา** — โดเมน > Security > WAF > Custom rules > Create rule

- Rule name: `SO data: only our website`
- Edit expression แล้ววาง:
  ```
  (http.host eq "data.example.com" and http.request.uri.path ne "/api/publish" and not any(http.request.headers["origin"][*] eq "https://so.example.com"))
  ```
- Action: **Block** → Deploy

ทำไมต้องมี: Cloudflare ส่งไฟล์ที่ cache ไว้ให้ผู้ชมเองโดยไม่ถามเซิร์ฟเวอร์ กฎนี้ทำให้ไฟล์ใน cache ยังต้องผ่านเงื่อนไขเดียวกับที่เซิร์ฟเวอร์เช็ก (ถ้าเปลี่ยนที่อยู่หน้าเว็บ ต้องแก้ทั้งกฎนี้และ `ALLOWED_ORIGIN`)

**3.3 จำกัดความถี่ปุ่มเผยแพร่** — Security > WAF > Rate limiting rules > Create rule
- เงื่อนไข: `http.host eq "data.example.com" and http.request.uri.path eq "/api/publish"`
- 5 requests / 10 seconds ต่อ IP → Block 10 seconds
- **ไม่ต้อง** จำกัดฝั่งอ่าน: นักศึกษาในมหาวิทยาลัยใช้ IP ออกเน็ตร่วมกัน จำกัดต่อ IP จะบล็อกคนจริง (Cloudflare กัน DDoS ให้อยู่แล้ว และไฟล์ส่วนใหญ่มาจาก cache)

**3.4 อื่น ๆ**
- SSL/TLS > Edge Certificates: เปิด **Always Use HTTPS**, Minimum TLS **1.2**
- Cache: ไม่ต้องตั้งอะไร — `.csv` `.jpg` `.png` `.webp` ถูก cache เองตาม header `immutable` ที่เซิร์ฟเวอร์ส่ง ส่วน `manifest.json` ไม่ถูก cache (สดเสมอ) **อย่าสร้างกฎ Cache Everything ให้ `/live/`**
- อย่าเปิด **Under Attack Mode** กับโดเมนนี้ (มันให้เบราว์เซอร์ทำ challenge ซึ่ง `fetch()` ทำไม่ได้ เว็บจะโหลดข้อมูลไม่ขึ้น)
- ทดสอบจากข้างนอก: เปิด `https://data.example.com/live/manifest.json` ตรง ๆ ในเบราว์เซอร์ → ต้องถูกบล็อก

## ขั้นที่ 4 — ปุ่มเผยแพร่ในชีท (ผู้ดูแล)

1. ในไฟล์หลัก: **ส่วนขยาย > Apps Script**
2. วางเนื้อหา `apps-script/Code.gs` แทนโค้ดเดิม
3. การตั้งค่าโปรเจกต์ (รูปเฟือง) > ติ๊ก **แสดงไฟล์ Manifest "appsscript.json"** → กลับไปหน้าเขียนโค้ด เปิด `appsscript.json` วางเนื้อหา `apps-script/appsscript.json`
4. การตั้งค่าโปรเจกต์ > **คุณสมบัติของสคริปต์** เพิ่ม 3 ค่า:

   | คุณสมบัติ | ค่า |
   |---|---|
   | `PUBLISH_URL` | `https://data.example.com/api/publish` |
   | `PUBLISH_SECRET` | ค่าเดียวกับ `.env` บนเซิร์ฟเวอร์ |
   | `PHOTO_FOLDER_ID` | ID โฟลเดอร์รูปจากขั้นที่ 1 |

5. บันทึก แล้วรีเฟรชชีท → เมนู **กกต. > ตรวจการตั้งค่า** → อนุญาตสิทธิ์ (ครั้งแรกครั้งเดียว) → ต้องขึ้น ✓ ทุกข้อ
6. คีย์ลับอยู่แค่ 2 ที่: คุณสมบัติของสคริปต์ และ `.env` บนเซิร์ฟเวอร์ — ห้ามพิมพ์ลงในชีท แชท หรือ commit
   ถ้าคิดว่าหลุด: สร้างใหม่ด้วย `openssl rand -hex 32` แก้ทั้งสองที่ แล้ว `docker compose up -d`

## ขั้นที่ 5 — หน้าเว็บบน GitHub Pages (org)

1. push repo ขึ้น org (repo สาธารณะได้ — มีแค่โค้ดและข้อมูลสมมติ ไม่มีคีย์)
2. Settings > Secrets and variables > Actions > **Variables** > New variable
   `DATA_BASE` = `https://data.example.com` (ถ้าเซิร์ฟเวอร์ยังไม่พร้อม ใส่ `sample` ก่อน เว็บจะขึ้น "ยังไม่ประกาศรายชื่อ")
3. Settings > Pages > Source: **GitHub Actions** → push เข้า `main` แล้วดูที่แท็บ Actions
   - workflow รันเทสต์ → build → คัดเฉพาะไฟล์หน้าเว็บ → ใส่ที่อยู่เซิร์ฟเวอร์ลง `config.js` และ CSP ของทุกหน้า
   - ถ้าเทสต์ไม่ผ่าน หรือ `DATA_BASE` ผิดรูปแบบ เว็บจะไม่ถูกอัปเดต (เว็บเดิมยังอยู่)
4. ติ๊ก **Enforce HTTPS** · ถ้าใช้โดเมนตัวเอง ใส่ใน Custom domain
5. `ALLOWED_ORIGIN` บนเซิร์ฟเวอร์ = ที่อยู่หน้าเว็บแบบไม่มี path เช่น `https://<org>.github.io` หรือ `https://so.example.com`
   (ถ้าตั้ง Custom domain ภายหลัง GitHub จะพาไปโดเมนใหม่ → แก้ `ALLOWED_ORIGIN` และกฎ WAF ให้เป็นโดเมนใหม่)

---

## ใช้งานประจำวัน (กกต.)

- แก้ข้อมูลในไฟล์หลัก แล้วกด **กกต. > เผยแพร่ขึ้นเว็บ**
  - ผ่าน: ขึ้นสรุปจำนวนพรรค/ผู้สมัคร/รูป + รหัสชุดข้อมูล → คนที่เปิดเว็บใหม่เห็นทันที คนที่เปิดค้างไว้เห็นภายใน ~20 วินาทีเมื่อเปลี่ยนหน้า
  - ไม่ผ่าน: ขึ้นรายการแถวที่ผิด **เว็บยังเป็นข้อมูลชุดเดิมทั้งหมด** จนกว่าจะแก้ครบแล้วกดใหม่
- เพิ่ม/ลบแถวได้ แต่ **ห้ามเว้นแถวว่างคั่น** ห้ามรวมเซลล์ ห้ามแก้แถวหัวตาราง
- พรรคไหนไม่มีช่องทางไหน **ไม่ต้องใส่แถวนั้น** เว็บจะซ่อนเอง
- ซ่อนพรรคชั่วคราว: แท็บ `parties` คอลัมน์ `visible` = `ซ่อน`
- แจ้งเตือนด่วน: แท็บ `settings` ค่า `notice` → ขึ้นแถบดำบนสุดทุกหน้า
- สถานะกำหนดการ: เปลี่ยน `status` เป็น เสร็จแล้ว / ตอนนี้ / รอประกาศ (ควรมี "ตอนนี้" ทีละขั้น)
- ลิงก์ PDF ประกาศ (คอลัมน์ `pdf_url` แท็บ announcements):
  1. อัปโหลด PDF ขึ้น Google Drive (โฟลเดอร์ของ กกต. ที่แยกจากไฟล์ส่วนตัว)
  2. คลิกขวาที่ไฟล์ → **แชร์** → การเข้าถึงทั่วไป: **ทุกคนที่มีลิงก์** · บทบาท **ผู้ดู** → **คัดลอกลิงก์**
  3. วางลิงก์ในช่อง `pdf_url` ได้เลย (ลิงก์แบบ `…/view?usp=sharing`, `open?id=…` เว็บแปลงเป็นลิงก์เปิดดูให้เอง)
  - รับเฉพาะลิงก์ Google Drive/Docs หรือเว็บ `kmutnb.ac.th` ลิงก์อื่นเว็บจะไม่แสดงและขึ้น "ยังไม่มีไฟล์"
  - แชร์ทีละไฟล์ อย่าแชร์ทั้งโฟลเดอร์ และอย่าตั้งเป็น "ผู้แก้ไข"

### รูปผู้สมัคร

1. อัปโหลดรูปลงโฟลเดอร์รูป (ขั้นที่ 1 ข้อ 8) ตั้งชื่อด้วย a-z 0-9 และ `-` เช่น `p1-01.jpg` (พรรค 1 คนที่ 1), `c-07.jpg` (สภา เบอร์ 7)
2. พิมพ์ชื่อไฟล์เดียวกันในช่อง `photo_file` แล้วกดเผยแพร่ — ระบบย่อรูปเหลือ 800 px และลบข้อมูลแฝงในรูป (ตำแหน่ง GPS, รุ่นกล้อง) ก่อนขึ้นเว็บ
3. ช่อง `photo_file` ว่าง = เว็บแสดงตัวอักษรแรกของชื่อแทน · มีชื่อแต่หาไฟล์ในโฟลเดอร์ไม่เจอ = เผยแพร่ไม่ผ่าน (บอกชื่อไฟล์ที่หาไม่เจอ)

---

## สิ่งที่ป้องกันไว้แล้ว (อิง OWASP API Security Top 10 / CORS / HTTP Headers cheat sheets)

| ความเสี่ยง | สิ่งที่ทำ |
|---|---|
| คนอื่นแก้ข้อมูลบนเว็บ (API2 Broken Authentication) | เผยแพร่ได้เฉพาะคำขอที่เซ็น HMAC-SHA256 ด้วยคีย์ลับ ≥ 32 ตัว, เวลาต้องไม่ห่างเกิน 5 นาที, ส่งซ้ำไม่ได้, เดาผิด 10 ครั้ง/IP → พัก 10 นาที, Cloudflare จำกัดความถี่อีกชั้น |
| เว็บอื่นดึงข้อมูล/รูปไปใช้ (CORS misconfiguration) | อนุญาต Origin เดียวแบบตรงตัว — ไม่ใช้ `*`, ไม่สะท้อน Origin ที่ส่งมา, ไม่รับ `null`, ไม่เปิด credentials · ไม่มี Origin = 403 (เปิดลิงก์ตรง ๆ / hotlink ไม่ได้) · กฎเดียวกันที่ Cloudflare WAF |
| เดาไฟล์บนเซิร์ฟเวอร์ (path traversal, API9) | มีแค่ 3 รูปแบบ path ที่ตรงตัว ไม่ถอดรหัส URL ไม่รับ query ไม่มีหน้ารายการไฟล์ อย่างอื่น 404 |
| ข้อมูลส่วนตัวหลุด (API3) | ชีทส่งเฉพาะคอลัมน์สาธารณะ เซิร์ฟเวอร์เขียน CSV ใหม่เฉพาะคอลัมน์ใน schema · ลบ EXIF/GPS ในรูป · ชื่อรูปเป็น hash |
| ข้อมูลผิดรูปแบบขึ้นเว็บ | ตรวจทุกแถวด้วยกฎเดียวกับหน้าเว็บ ผิดแถวเดียวไม่รับทั้งชุด · สลับชุดข้อมูลแบบ atomic ย้อนกลับได้ 20 ชุด |
| ยิงจนเซิร์ฟเวอร์ล่ม (API4) | ไฟล์ข้อมูล/รูป cache ที่ Cloudflare (immutable) · ขนาด body ≤ 30 MB · timeout คำขอช้า · container จำกัด RAM 384 MB, 64 process, 1.5 CPU |
| เซิร์ฟเวอร์ถูกเจาะแล้วลามถึงเครื่อง (API8) | Docker: ผู้ใช้ไม่ใช่ root, ไฟล์ระบบอ่านอย่างเดียว, ตัด capability ทั้งหมด, no-new-privileges, พอร์ตเปิดแค่ 127.0.0.1, ไม่มี npm dependency |
| Header ความปลอดภัย | `nosniff`, CSP `default-src 'none'`, `X-Frame-Options: DENY`, CORP `same-origin`, `Referrer-Policy: no-referrer`, HSTS, ไม่มี header บอกชนิดเซิร์ฟเวอร์ |
| มีคนใส่สคริปต์ในชีท (XSS) | หน้าเว็บแสดงทุกช่องแบบข้อความล้วน (`textContent`) + CSP ของหน้าเว็บอนุญาตแค่เว็บตัวเองและเซิร์ฟเวอร์ข้อมูล |
| ลิงก์หลอก / สีแทรกโค้ด | ลิงก์ต้อง `https://` และโดเมนตรงกับช่องทาง · สีรับเฉพาะ `#RRGGBB` |
| เซิร์ฟเวอร์ล่ม / เน็ตหลุด | หน้าเว็บอยู่ GitHub ไม่ล่มตาม · ผู้ชมที่เคยเปิดเห็นข้อมูลชุดล่าสุดพร้อมแถบแจ้ง |

ข้อจำกัดที่ควรรู้: การเช็ก Origin กันเบราว์เซอร์และเว็บอื่นได้ แต่โปรแกรมที่ไม่ใช่เบราว์เซอร์ปลอม header ได้ — ยอมรับได้เพราะข้อมูลนี้เป็นข้อมูลสาธารณะอยู่แล้ว ส่วนที่ต้องกันจริง (การแก้ข้อมูล) ใช้คีย์ลับ

---

## สำหรับนักพัฒนา

```bash
npm install            # Tailwind CLI + ฟอนต์ (ครั้งแรก)
npm run build          # คัดลอกฟอนต์ + สร้าง assets/css/site.css (commit ไฟล์นี้ด้วย)
npm run watch:css      # ระหว่างแก้หน้าเว็บ
npm test               # กฎข้อมูล + เซิร์ฟเวอร์ (ลายเซ็น รูป CORS header path)
npm run template       # สร้าง template/*.xlsx + data/sample*/ ใหม่จาก tools/make_template.py

npm run dev            # http://localhost:5190 — โหมดตัวอย่าง (data/sample = ยังไม่ประกาศรายชื่อ), URL ไม่มี .html แบบ GitHub Pages
#   ?sample=demo → ข้อมูลสมมติ 3 พรรค   ?sample=many → ข้อมูลสมมติ 7 พรรค (ไว้ดูเลย์เอาต์)

# ลองทั้งระบบในเครื่อง (Docker)
#   deploy/.env: PUBLISH_SECRET=<สุ่ม>  ALLOWED_ORIGIN=http://localhost:5191
docker compose -f deploy/compose.yaml up -d --build
DATA_BASE=http://localhost:8088 node tools/build-site.mjs
node tools/dev-server.mjs _site 5191
```

เปลี่ยนคอลัมน์เมื่อไร ต้องแก้พร้อมกัน: `tools/make_template.py`, `assets/js/schema.js`, `PUBLIC` ใน `apps-script/Code.gs` และเพิ่ม `SCHEMA_VERSION` แล้วรัน `npm run template` (เทสต์จะเตือนถ้า Apps Script ไม่ตรง)
