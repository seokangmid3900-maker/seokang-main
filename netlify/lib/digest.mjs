// 매일 아침 신청 현황 요약 → 원장 휴대폰 알림 (매일 daily-digest · 관리자 화면 '현황 알림 받아 보기')
import * as C from "./config.mjs";
import { store } from "./db.mjs";
import { pushAdmin } from "./sms.mjs";

const CAMPUS = "송파캠";
const DAY = 864e5, KST = 9 * 36e5;
const kst = (t = Date.now()) => new Date(t + KST).toISOString();
const all = async (st, prefix) => (await Promise.all((await st.list({ prefix })).blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean);
const kindOf = a => a.kind || (/진단|반배치/.test(a.type || "") ? "진단평가" : "상담");
const who = a => `${a.studentName}${a.school && !/^(-|미입력)$/.test(a.school) ? "(" + a.school + ")" : ""}`;
const names = (l, n) => l.slice(0, n).map(who).join(", ") + (l.length > n ? ` 외 ${l.length - n}명` : "");

// 순수 계산 (저장소 없이 시험 가능)
export function summarize({ apps, enrolls, results }, now = Date.now(), slotDate = C.slotDate) {
  const since = now - DAY, today = kst(now).slice(0, 10);
  const fresh = l => l.filter(a => { const t = Date.parse(a.createdAt || a.date); return t > since && t <= now; });
  const nw = fresh(apps), ne = fresh(enrolls), nr = fresh(results);
  const wait = [...apps, ...enrolls].filter(a => a.status === "접수").sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const cnt = {}; nw.forEach(a => { const k = kindOf(a).replace("상담 문의", "상담"); cnt[k] = (cnt[k] || 0) + 1; });
  const tests = slotDate ? apps.filter(a => a.slot && a.type === "진단평가" && a.status !== "보류" && slotDate(a.slot) === today).sort((a, b) => a.slot.localeCompare(b.slot)) : [];
  const L = [];
  if (nw.length) L.push(`새 신청 ${nw.length}건 (${Object.entries(cnt).map(([k, n]) => `${k} ${n}`).join(", ")})`, names(nw, 4));
  else L.push("어제부터 새 신청 없음");
  if (ne.length) L.push(`입학원서 ${ne.length}건: ${names(ne, 3)}`);
  if (nr.length) L.push(`진단평가 응시 ${nr.length}건: ${names(nr.map(r => ({ studentName: r.name })), 4)}`);
  if (tests.length) L.push(`오늘 진단평가 ${tests.length}명: ${tests.slice(0, 4).map(a => `${a.slot.split(" ").pop()} ${a.studentName}`).join(", ")}`);
  L.push(wait.length ? `아직 연락 전 ${wait.length}명 (가장 오래된 신청 ${Math.max(0, Math.floor((now - Date.parse(wait[0].createdAt)) / DAY))}일 지남)` : "연락 안 한 신청 없음");
  const [, m, d] = today.split("-");
  return { title: `${CAMPUS} 신청 현황 ${+m}/${+d}`, body: L.join("\n"), fresh: nw.length, wait: wait.length };
}
export async function sendDigest() {
  const st = store();
  const [a1, a2, enrolls, results] = await Promise.all(["app/", "apply2/", "enroll/", "diag/"].map(p => all(st, p)));
  const s = summarize({ apps: [...a1, ...a2], enrolls, results });
  const site = (process.env.URL || "").replace(/\/$/, "");
  const r = await pushAdmin(`${s.title}\n${s.body}\n${site}/apply/admin.html`);
  return { ...r, text: `${s.title}\n${s.body}` };
}
