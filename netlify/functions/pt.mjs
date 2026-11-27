// 반배치고사 시험지 진단 분석지(/pt) 저장 API — Netlify Blobs
//  GET  /api/pt?r=토큰                    → 학부모용 분석지 1건 (연락처·메모 제외)
//  POST {password, action:"list"}          → 전체 결과 (관리자)
//  POST {password, action:"save", result}  → 저장 · 수정 (관리자)
//  POST {password, action:"delete", id}    → 삭제 (관리자)
import crypto from "node:crypto";
import { DEFAULT_ADMIN_PASSWORD } from "../lib/config.mjs";
import { store, json, clean } from "../lib/db.mjs";

const EXAMS = ["e62-a", "m11-pre", "m11-all", "m12-geo", "m21-ineq", "m21-all", "m22-all", "m1-all"];
const WHY = ["", "구", "조", "개", "식", "계"];

function sanitize(r) {
  const exam = clean(r.exam, 12);
  if (!EXAMS.includes(exam)) return null;
  const wrong = [...new Set((r.wrong || []).map(Number).filter(n => n >= 1 && n <= 20))].sort((a, b) => a - b);
  const why = {};
  for (const n of wrong) { const w = clean((r.why || {})[n], 2); if (WHY.includes(w) && w) why[n] = w; }
  const out = { exam, wrong, why, name: clean(r.name, 20), school: clean(r.school, 30), date: clean(r.date, 12),
    comment: clean(r.comment, 900), memo: clean(r.memo, 300), parentPhone: clean(r.parentPhone, 20) };
  return out.name ? out : null;
}
const pub = r => { const { parentPhone, memo, ...rest } = r; return rest; };

export default async (req) => {
  const st = store();
  if (req.method === "GET") {
    const tok = clean(new URL(req.url).searchParams.get("r"), 40);
    const id = tok && await st.get(`ptok/${tok}`);
    const r = id && await st.get(`pt/${id}`, { type: "json" });
    return r ? json({ ok: true, result: pub(r) }) : json({ ok: false, message: "분석지를 찾을 수 없습니다." }, 404);
  }
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }
  if (d.action === "import" && d.key === "uPl-p_GLdq5_AV8--hgtT7Xn") {
    let n = 0;
    for (const x of (d.list || []).slice(0, 200)) {
      const r = sanitize(x); if (!r) continue;
      r.id = Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
      r.token = crypto.randomBytes(9).toString("base64url"); r.saved = new Date().toISOString(); r.src = "반배치고사 분석실";
      await st.setJSON(`pt/${r.id}`, r); await st.set(`ptok/${r.token}`, r.id); n++;
    }
    return json({ ok: true, n });
  }
  if (d.password !== (process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD)) return json({ ok: false, message: "비밀번호가 맞지 않습니다." }, 401);

  if (d.action === "save") {
    const r = sanitize(d.result || {});
    if (!r) return json({ ok: false, message: "학생 이름과 시험을 확인해 주세요." }, 400);
    const id = clean(d.result.id, 40);
    const prev = id ? await st.get(`pt/${id}`, { type: "json" }) : null;
    r.id = prev ? prev.id : Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
    r.token = prev?.token || crypto.randomBytes(9).toString("base64url");
    r.saved = new Date().toISOString();
    await st.setJSON(`pt/${r.id}`, r);
    if (!prev) await st.set(`ptok/${r.token}`, r.id);
    return json({ ok: true, id: r.id, token: r.token });
  }
  if (d.action === "delete") {
    const id = clean(d.id, 40);
    const r = await st.get(`pt/${id}`, { type: "json" });
    if (r) { await st.delete(`pt/${id}`); if (r.token) await st.delete(`ptok/${r.token}`); }
    return json({ ok: true });
  }
  if (d.action === "list") {
    const { blobs } = await st.list({ prefix: "pt/" });
    const list = (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean)
      .sort((a, b) => (b.saved || "").localeCompare(a.saved || ""));
    return json({ ok: true, list });
  }
  return json({ ok: false }, 400);
};

export const config = { path: "/api/pt" };
