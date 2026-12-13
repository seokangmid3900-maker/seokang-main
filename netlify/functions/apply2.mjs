// 초·중등 진단평가 신청 · 상담 문의 (/apply) — POST: 신청 저장
import { store, json, clean } from "../lib/db.mjs";
import { sendSms, adminPhones } from "../lib/sms.mjs";

const LEVELS = ["초등", "중등"];
const KINDS = ["진단평가", "상담 문의"];
const METHODS = ["방문 상담", "전화 상담", "카톡 상담"];
const DAYS = ["월", "화", "수", "목", "금", "토"];
const TIMES = ["오후 (2~5시)", "저녁 (5~8시)", "토요일 오전"];

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let d; try { d = await req.json(); } catch { return json({ ok: false, message: "잘못된 요청" }, 400); }
  if (d.website) return json({ ok: true, id: "x" });            // 스팸 방지 숨김 칸

  const app = {
    level: LEVELS.includes(d.level) ? d.level : "",
    kind: KINDS.includes(d.kind) ? d.kind : "",
    grade: clean(d.grade, 20),
    studentName: clean(d.studentName, 30),
    school: clean(d.school, 40),
    parentName: clean(d.parentName, 30),
    parentPhone: clean(d.parentPhone, 20),
    method: METHODS.includes(d.method) ? d.method : "",
    days: (Array.isArray(d.days) ? d.days : []).filter(x => DAYS.includes(x)),
    time: TIMES.includes(d.time) ? d.time : "",
    study: clean(d.study, 120),
    memo: clean(d.memo, 600),
    source: clean(d.source, 30) || "직접 방문",
    adConsent: d.adConsent === true,
  };
  if (!app.level || !app.kind) return json({ ok: false, message: "초등/중등과 신청 종류를 골라 주세요." }, 400);
  if (!app.studentName || !app.grade) return json({ ok: false, message: "학생 이름과 학년을 입력해 주세요." }, 400);
  if (!/^01\d-\d{3,4}-\d{4}$/.test(app.parentPhone)) return json({ ok: false, message: "학부모 연락처를 확인해 주세요. (예: 010-1234-5678)" }, 400);
  if (d.agree !== true) return json({ ok: false, message: "개인정보 수집 · 이용에 동의해 주세요." }, 400);

  const st = store();
  const dupKey = `apply2-dup/${app.parentPhone.replace(/\D/g, "")}-${app.studentName}-${app.kind}`;
  const prev = await st.get(dupKey);
  if (prev && Date.now() - Number(prev) < 1000 * 60 * 60 * 24 * 3)
    return json({ ok: false, message: "이미 신청이 접수되어 있습니다. 곧 연락드리겠습니다. 급하시면 초등 02.406.6707 · 중등 02.406.3900으로 전화 주세요." });

  const id = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-" + Math.random().toString(36).slice(2, 7);
  const rec = { id, createdAt: new Date().toISOString(), ...app, adConsentAt: app.adConsent ? new Date().toISOString() : null, status: "접수", adminMemo: "", sms: [] };
  await st.setJSON(`apply2/${id}`, rec);
  await st.set(dupKey, String(Date.now()));

  const phones = adminPhones();
  if (phones.length) {
    const site = process.env.URL || new URL(req.url).origin;
    const r = await sendSms(phones, `[송파캠퍼스 ${app.level} ${app.kind}]\n${app.studentName} (${app.school || "학교 미입력"} ${app.grade})\n학부모 ${app.parentPhone}\n${app.method || ""} ${app.days.join("")} ${app.time}\n${site}/apply/admin.html`);
    rec.adminAlert = { at: new Date().toISOString(), ok: r.ok, reason: r.reason || "" };
    await st.setJSON(`apply2/${id}`, rec);
  }
  return json({ ok: true, id });
};

export const config = { path: "/api/apply2" };
