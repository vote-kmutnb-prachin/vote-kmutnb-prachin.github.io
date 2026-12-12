# เว็บเลือกตั้งนักศึกษา — มจพ. วิทยาเขตปราจีนบุรี

เว็บข้อมูลการเลือกตั้งองค์การนักศึกษา (คณะกรรมการบริหาร + สภานักศึกษา): พรรค ผู้สมัคร นโยบาย ช่องทางหาเสียง กำหนดการ และประกาศ กกต. — ไม่แสดงผลคะแนน

- **หน้าเว็บ:** HTML + JavaScript modules + Tailwind CSS (build ด้วย Tailwind CLI) · ขึ้น GitHub Pages
- **ข้อมูล:** Google Sheet ของ กกต. → ปุ่ม "เผยแพร่ขึ้นเว็บ" (Apps Script, เซ็นด้วยคีย์ลับ) → Supabase Edge Function (`server/edge.mjs`, ไม่มี dependency) เก็บลง Supabase Storage → หน้าเว็บดึง CSV + รูป (เบราว์เซอร์เก็บไว้ในเครื่อง ไม่โหลดซ้ำจนกว่าจะเผยแพร่ชุดใหม่)
- **เทมเพลตข้อมูล:** [`template/so-election-template.xlsx`](template/so-election-template.xlsx) — นำเข้า Google Sheets ได้เลย มี dropdown และกฎตรวจข้อมูล
- **วิธีตั้งค่าทั้งหมด:** [SETUP.md](SETUP.md)

ข้อมูลใน repo นี้ (ชื่อ พรรค นโยบาย) เป็นข้อมูลสมมติทั้งหมด

```
index.html        ภาพรวม (คณะกรรมการบริหาร)
party.html?id=N   รายละเอียดพรรค + ป๊อปอัปผู้สมัคร
council.html      ภาพรวมสภานักศึกษา
candidates.html   รายชื่อผู้สมัครสภา (กรองตามคณะ)
schedule.html     กำหนดการ   (?track=council สำหรับสภา)
news.html         ประกาศ กกต. (?track=council)
apply.html        วิธีสมัคร
server/               เซิร์ฟเวอร์ข้อมูล (รับการเผยแพร่ + ให้หน้าเว็บอ่าน) — Supabase หรือเครื่องของเราเอง (deploy/ = Docker)
supabase/             Edge Function "data" (โค้ดจริงอยู่ใน server/ คัดลอกมาตอน deploy)
apps-script/          ปุ่มเผยแพร่ในชีท
tools/build-site.mjs  สร้าง _site/ สำหรับ GitHub Pages (ใส่ที่อยู่เซิร์ฟเวอร์จากตัวแปร DATA_BASE)
```
