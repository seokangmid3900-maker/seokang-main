// 학생·학부모 신청 확인·수정·취소 (/winter/english/apply, /allclear) — 학생 이름 + 학부모 연락처가 맞아야 함
import { store, json, clean } from "../lib/db.mjs";
import { sendSms, adminPhones } from "../lib/sms.mjs";
import { applyEdit } from "../lib/apply2edit.mjs";

const KINDS = ["영어 겨울특강", "과제 올클리어"];
const digits = v => String(v || "").replace(/\D/g, "");
const PUBLIC = ["id", "kind", "createdAt", "updatedAt", "status", "want", "grade", "member", "enClass", "courses", "withMath", "bus", "klass", "part", "slot", "studentName", "school", "parentPhone", "memo"];
const pub = a => Object.fromEntries(PUBLIC.filter(k => a[k] !== undefined).map(k => [k, a[k]]));

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false, message: "잘못된 요청" }, 400); }
  const name = clean(d.studentName, 30), phone = digits(d.parentPhone);
  if (!KINDS.includes(d.kind)) return json({ ok: false, message: "잘못된 요청" }, 400);
  if (!name || !/^01\d{8,9}$/.test(phone)) return json({ ok: false, message: "학생 이름과 학부모 연락처를 정확히 적어 주세요." }, 400);

  const st = store();
  const { blobs } = await st.list({ prefix: "apply2/" });
  const all = (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean);
  const mine = all.filter(a => a.kind === d.kind && a.studentName === name && digits(a.parentPhone) === phone)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!mine.length) return json({ ok: false, message: "이 이름과 연락처로 접수된 신청이 없습니다. 신청할 때 적은 그대로 입력해 주세요." }, 404);

  if (d.action === "find") return json({ ok: true, app: pub(mine[0]) });

  const app = mine.find(a => a.id === clean(d.id, 40));
  if (!app) return json({ ok: false, message: "신청 내역을 찾을 수 없습니다." }, 404);
  if (app.status === "취소") return json({ ok: false, message: "이미 취소된 신청입니다. 다시 신청해 주세요." }, 400);
  const before = JSON.stringify(pub(app));
  let what;
  if (d.action === "cancel") { app.status = "취소"; what = "신청 취소"; await st.delete(`apply2-dup/${digits(app.parentPhone)}-${app.studentName}-${app.kind}${app.want ? "-" + app.want : ""}`); }
  else if (d.action === "update" && d.edit && typeof d.edit === "object") {
    applyEdit(app, d.edit);
    if (app.kind === "영어 겨울특강" && app.want === "수강 신청" && !(app.courses || []).length)
      return json({ ok: false, message: "듣고 싶은 강좌를 하나 이상 골라 주세요." }, 400);
    what = "신청 수정";
  } else return json({ ok: false, message: "잘못된 요청" }, 400);

  if (JSON.stringify(pub(app)) === before) return json({ ok: true, app: pub(app), unchanged: true });
  app.updatedAt = new Date().toISOString();
  app.history = [...(app.history || []), { at: app.updatedAt, by: "학부모", what }].slice(-20);
  if (app.status !== "취소" && app.status !== "접수") app.adminMemo = clean(`[${what} ${new Date(app.updatedAt).toLocaleDateString("ko-KR")}] ${app.adminMemo || ""}`, 500);
  await st.setJSON(`apply2/${app.id}`, app);

  const phones = adminPhones();
  if (phones.length) {
    const site = process.env.URL || new URL(req.url).origin;
    const detail = app.kind === "영어 겨울특강"
      ? `${(app.courses || []).join(", ") || "강좌 없음"}${app.withMath ? " · 수학 몰입 함께" : ""}`
      : [app.klass, app.part, app.slot].filter(Boolean).join(" · ");
    await sendSms(phones, `[${app.kind} ${what}]\n${app.studentName} (${app.grade})\n학부모 ${app.parentPhone}\n${what === "신청 취소" ? "학부모가 신청을 취소했습니다." : detail}\n${site}/apply/winter.html`).catch(() => {});
  }
  return json({ ok: true, app: pub(app) });
};

export const config = { path: "/api/apply2-check" };
