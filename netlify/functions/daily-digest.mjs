// 매일 오전 10시(한국) 신청 현황 요약 알림
import { sendDigest } from "../lib/digest.mjs";
export default async () => {
  try { const r = await sendDigest(); console.log("daily-digest", r.ok, r.devices, r.reason || ""); } catch (e) { console.error("daily-digest failed", e); }
  return new Response("ok");
};
export const config = { schedule: "0 1 * * *" };   // 01:00 UTC = 10:00 KST
