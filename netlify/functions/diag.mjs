// 수학 진단평가 사이트(/diag) 저장 API — Netlify Blobs
//  GET  /api/diag?r=토큰                       → 학부모용 보고서 1건 (연락처 제외)
//  POST {action:"submit", result}               → 학생 온라인 응시 결과 저장 (공개)
//  POST {password, action:"list"}               → 전체 결과 + 11/28 진단평가 신청자 목록 (관리자)
//  POST {password, action:"save", result}       → 결과 저장 · 수정 (종이 시험 입력, 오답 원인 · 의견)
//  POST {password, action:"delete", id}         → 삭제
import crypto from "node:crypto";
import { DEFAULT_ADMIN_PASSWORD } from "../lib/config.mjs";
import { store, json, clean } from "../lib/db.mjs";

const EXAMS = { p62: 20, m11: 25, m21: 25, m22: 25, x11p: 20, x11a: 20, x11d: 20, x12g: 20, x21i: 20, x21a: 20, x22a: 20, y11: 25, y12: 15 };
const WHY = ["", "구", "조", "개", "식", "계"];

function sanitize(r, admin) {
  const exam = clean(r.exam, 10);
  if (!EXAMS[exam]) return null;
  const n = EXAMS[exam];
  const items = Array.from({ length: n }, (_, i) => {
    const it = (r.items || []).find(x => Number(x.n) === i + 1) || {};
    return { n: i + 1, a: clean(it.a, 40), ok: it.ok === true, h: Math.min(2, Math.max(0, Number(it.h) || 0)),
      p2: it.p2 ? 1 : 0, why: WHY.includes(it.why) ? it.why : "", note: clean(it.note, 120) };
  });
  const out = { exam, name: clean(r.name, 20), school: clean(r.school, 30), mode: clean(r.mode, 12) || "온라인 응시",
    date: clean(r.date, 30) || new Date().toISOString(), sec: Math.min(6 * 3600, Math.max(0, Number(r.sec) || 0)), items };
  if (admin) Object.assign(out, { comment: clean(r.comment, 800), memo: clean(r.memo, 400), appId: clean(r.appId, 40),
    parentPhone: clean(r.parentPhone, 20), cls: clean(r.cls, 40), clsStart: clean(r.clsStart, 40), welcomeAt: clean(r.welcomeAt, 30), grp: clean(r.grp, 30), lvSet: [0, 1, 2].includes(r.lvSet) ? r.lvSet : null });
  return out.name ? out : null;
}
const pub = r => { const { parentPhone, appId, ...rest } = r; return rest; };

export default async (req) => {
  const st = store();
  if (req.method === "GET") {
    const tok = clean(new URL(req.url).searchParams.get("r"), 40);
    const id = tok && await st.get(`dtok/${tok}`);
    const r = id && await st.get(`diag/${id}`, { type: "json" });
    return r ? json({ ok: true, result: pub(r) }) : json({ ok: false, message: "보고서를 찾을 수 없습니다." }, 404);
  }
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }

  if (d.action === "submit") {
    const r = sanitize(d.result || {}, false);
    if (!r) return json({ ok: false, message: "응시 정보를 확인해 주세요." }, 400);
    r.id = Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
    r.token = crypto.randomBytes(9).toString("base64url");
    await st.setJSON(`diag/${r.id}`, r); await st.set(`dtok/${r.token}`, r.id);
    return json({ ok: true, id: r.id, token: r.token });
  }

  if (d.password !== (process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD)) return json({ ok: false, message: "비밀번호가 맞지 않습니다." }, 401);

  if (d.action === "save") {
    const r = sanitize(d.result || {}, true);
    if (!r) return json({ ok: false, message: "이름과 시험을 확인해 주세요." }, 400);
    const id = clean(d.result.id, 40);
    const prev = id ? await st.get(`diag/${id}`, { type: "json" }) : null;
    r.id = prev ? prev.id : Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
    r.token = prev?.token || crypto.randomBytes(9).toString("base64url");
    if (prev && !d.result.date) r.date = prev.date;
    await st.setJSON(`diag/${r.id}`, r); await st.set(`dtok/${r.token}`, r.id);
    return json({ ok: true, result: r });
  }
  if (d.action === "delete") {
    const id = clean(d.id, 40), r = await st.get(`diag/${id}`, { type: "json" });
    if (r) { await st.delete(`diag/${id}`); if (r.token) await st.delete(`dtok/${r.token}`); }
    return json({ ok: true });
  }
  // list
  const { blobs } = await st.list({ prefix: "diag/" });
  const results = (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const { blobs: ab } = await st.list({ prefix: "app/" });
  const apps = (await Promise.all(ab.map(b => st.get(b.key, { type: "json" })))).filter(a => a && a.type === "진단평가")
    .map(a => ({ id: a.id, studentName: a.studentName, school: a.school, slot: a.slot, parentPhone: a.parentPhone }))
    .sort((x, y) => (x.slot || "").localeCompare(y.slot || "") || String(x.studentName).localeCompare(String(y.studentName), "ko"));
  try {
    const { blobs: nb } = await st.list({ prefix: "apply2/" });
    (await Promise.all(nb.map(b => st.get(b.key, { type: "json" })))).filter(a => a && a.parentPhone)
      .forEach(a => apps.push({ id: "n-" + a.id, studentName: a.studentName, school: [a.school, a.grade].filter(Boolean).join(" "), slot: a.createdAt || "", parentPhone: a.parentPhone }));
  } catch { }
  return json({ ok: true, results, apps });
};

export const config = { path: "/api/diag" };
