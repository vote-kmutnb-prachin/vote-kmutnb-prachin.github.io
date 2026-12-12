// ─────────────────────────────────────────────────────────────────────────────
//  ตั้งค่าแหล่งข้อมูล — แก้ไฟล์นี้ไฟล์เดียวตอนเชื่อม Google Sheet (ดู SETUP.md)
// ─────────────────────────────────────────────────────────────────────────────
export const CONFIG = {
  // "sample" = ยังไม่ต่อชีท: แสดงหน้า "ยังไม่ประกาศรายชื่อ" (data/sample)   |   "sheet" = อ่านจากไฟล์เผยแพร่ของ กกต.
  mode: "sample",

  // จาก "ไฟล์เผยแพร่" (ไม่ใช่ไฟล์หลัก): ไฟล์ > แชร์ > เผยแพร่ไปยังเว็บ
  // ลิงก์จะหน้าตาแบบ https://docs.google.com/spreadsheets/d/e/2PACX-xxxx/pub?gid=123&single=true&output=csv
  // publishId = ส่วน 2PACX-xxxx      gids = เลข gid ของแต่ละแท็บ
  publishId: "",
  gids: {
    settings: "",
    parties: "",
    members: "",
    policies: "",
    channels: "",
    council: "",
    schedule: "",
    announcements: "",
    faculties: "",
  },

  // เก็บข้อมูลไว้ในเครื่องผู้ชมกี่นาทีก่อนโหลดใหม่ (Google เองก็แคชไว้ ~5 นาที)
  cacheMinutes: 3,
};
