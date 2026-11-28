// 입학 원서 API
//  POST {action:"submit", form}            → 원서 접수 (학부모)  → {ok, token}
//  GET  ?r=token                           → 원서 1건 보기 (학부모·인쇄용)
//  POST {password, action:"list"}          → 전체 원서 (관리자)
//  POST {password, action:"update", id, status, adminMemo}
//  POST {password, action:"delete", id}
import crypto from "node:crypto";
import { DEFAULT_ADMIN_PASSWORD } from "../lib/config.mjs";
import { store, json, clean } from "../lib/db.mjs";
import { sendSms, adminPhones } from "../lib/sms.mjs";

const F = {
  studentName: 30, gender: 4, birth: 12, school: 40, grade: 20, studentPhone: 20,
  parentName: 30, relation: 10, parentPhone: 20, parentPhone2: 20, address: 120,
  course: 30, startDate: 12, days: 20, bus: 10, busStop: 60, sibling: 60,
  prevAcademy: 60, progress: 80, source: 30, note: 600, request: 800,
};
const pub = r => { const o = { ...r }; delete o.adminMemo; delete o.id; return o; };

export default async (req) => {
  const st = store();
  if (req.method === "GET") {
    const t = clean(new URL(req.url).searchParams.get("r"), 40);
    const id = t && await st.get(`etok/${t}`);
    const r = id && await st.get(`enroll/${id}`, { type: "json" });
    return r ? json({ ok: true, result: pub(r) }) : json({ ok: false, message: "원서를 찾을 수 없습니다." }, 404);
  }
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }

  if (d.action === "submit") {
    const f = d.form || {};
    if (f.website) return json({ ok: true, token: "x" });
    const r = {};
    for (const k in F) r[k] = clean(f[k], F[k]);
    if (!r.studentName || !r.school || !r.grade || !r.parentName || !r.parentPhone)
      return json({ ok: false, message: "필수 항목(학생 이름·학교·학년·보호자 이름·연락처)을 입력해 주세요." }, 400);
    if (!/^01\d-?\d{3,4}-?\d{4}$/.test(r.parentPhone)) return json({ ok: false, message: "보호자 연락처를 확인해 주세요." }, 400);
    if (f.agreePrivacy !== true || f.agreeRule !== true) return json({ ok: false, message: "필수 동의 항목에 체크해 주세요." }, 400);
    const sign = String(f.sign || "");
    if (!sign.startsWith("data:image/png;base64,") || sign.length > 300000) return json({ ok: false, message: "보호자 서명을 해 주세요." }, 400);
    r.agreePrivacy = true; r.agreeRule = true; r.agreePhoto = f.agreePhoto === true; r.agreeSms = f.agreeSms === true;
    r.sign = sign;
    r.id = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-" + Math.random().toString(36).slice(2, 6);
    r.token = crypto.randomBytes(9).toString("base64url");
    r.createdAt = new Date().toISOString(); r.status = "접수"; r.adminMemo = "";
    await st.setJSON(`enroll/${r.id}`, r); await st.set(`etok/${r.token}`, r.id);
    const ph = adminPhones();
    if (ph.length) {
      const site = process.env.URL || new URL(req.url).origin;
      await sendSms(ph, `[입학원서] ${r.studentName}(${r.school} ${r.grade}) ${r.course || ""}\n보호자 ${r.parentName} ${r.parentPhone}\n${site}/enroll?admin`).catch(() => {});
    }
    return json({ ok: true, token: r.token });
  }

  if (d.password !== (process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD))
    return json({ ok: false, message: "비밀번호가 맞지 않습니다." }, 401);
  if (d.action === "list") {
    const { blobs } = await st.list({ prefix: "enroll/" });
    const list = (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean)
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return json({ ok: true, list });
  }
  const key = `enroll/${clean(d.id, 40)}`;
  const r = await st.get(key, { type: "json" });
  if (!r) return json({ ok: false, message: "원서를 찾을 수 없습니다." }, 404);
  if (d.action === "update") {
    if (d.status != null) r.status = clean(d.status, 20);
    if (d.adminMemo != null) r.adminMemo = clean(d.adminMemo, 1000);
    await st.setJSON(key, r); return json({ ok: true });
  }
  if (d.action === "delete") {
    await st.delete(key); if (r.token) await st.delete(`etok/${r.token}`);
    return json({ ok: true });
  }
  return json({ ok: false }, 400);
};

export const config = { path: "/api/enroll" };
