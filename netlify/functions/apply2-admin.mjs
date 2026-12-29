// /apply 관리자 API — list / update / delete / smslog (비밀번호는 기존 관리자와 같음)
import { DEFAULT_ADMIN_PASSWORD } from "../lib/config.mjs";
import { store, json, clean } from "../lib/db.mjs";
import { applyEdit } from "../lib/apply2edit.mjs";

export const STATUSES2 = ["접수", "연락 완료", "진단평가 예약", "상담 완료", "등록", "보류", "취소"];

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }
  if (d.password !== (process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD))
    return json({ ok: false, message: "비밀번호가 맞지 않습니다." }, 401);
  const st = store();
  if (["update", "delete", "smslog"].includes(d.action)) {
    const key = `apply2/${clean(d.id, 40)}`;
    const app = await st.get(key, { type: "json" });
    if (!app) return json({ ok: false, message: "신청 내역을 찾을 수 없습니다." }, 404);
    if (d.action === "delete") {
      await st.delete(key);
      await st.delete(`apply2-dup/${String(app.parentPhone).replace(/\D/g, "")}-${app.studentName}-${app.kind}${app.want ? "-" + app.want : ""}`);
    } else {
      if (d.action === "smslog") { app.sms = [...(app.sms || []), { at: new Date().toISOString(), text: clean(d.text, 1000), via: "phone" }]; if (app.status === "접수") app.status = "연락 완료"; }
      if (STATUSES2.includes(d.status)) app.status = d.status;
      if (typeof d.adminMemo === "string") app.adminMemo = clean(d.adminMemo, 500);
      if (d.action === "update" && d.edit && typeof d.edit === "object") applyEdit(app, d.edit);
      app.updatedAt = new Date().toISOString();
      await st.setJSON(key, app);
    }
  }
  const { blobs } = await st.list({ prefix: "apply2/" });
  const apps = (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({ ok: true, apps, statuses: STATUSES2 });
};

export const config = { path: "/api/apply2-admin" };
