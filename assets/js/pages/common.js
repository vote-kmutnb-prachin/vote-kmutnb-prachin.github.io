// Data helpers shared by the page modules.
// Short names and order come from the faculties tab; unknown faculties keep their full name.
export function facultyInfo(data) {
  const rows = data.faculties || [];
  const short = new Map(rows.map((r) => [r.name, r.short_name || r.name]));
  const rank = new Map(rows.map((r, i) => [r.name, i]));
  return {
    short: (f) => short.get(f) || f,
    sort: (list) => [...list].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99)),
  };
}
export const no2 = (n) => String(n).padStart(2, "0");

export function visibleParties(data) {
  return data.parties.filter((p) => p.visible === "แสดง").sort((a, b) => a.number - b.number);
}

export function membersOf(data, pid) {
  return data.members.filter((m) => m.party_id === pid).sort((a, b) => a.order - b.order);
}

export const inTrack = (row, track) => row.track === "ทั้งสองแบบ" || row.track === (track === "council" ? "สภานักศึกษา" : "คณะกรรมการบริหาร");

export function personFromMember(m) {
  return { no: no2(m.order), name: m.name, role: m.position, faculty: m.faculty, year: m.year, photo_file: m.photo_file, intro: m.intro };
}
export function personFromCouncil(c) {
  return { no: no2(c.number), name: c.name, role: "ผู้สมัครสมาชิกสภานักศึกษา", faculty: c.faculty, year: c.year, photo_file: c.photo_file, slogan: c.slogan, intro: c.intro };
}

export function intParam(name) {
  const v = new URLSearchParams(location.search).get(name);
  return v && /^\d{1,3}$/.test(v) ? Number(v) : null;
}
