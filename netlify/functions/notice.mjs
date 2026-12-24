// 월간 안내문 API — 수학(/notice) · 영어(/cls-notice, s=cls) · 감일캠퍼스(/gamil-notice, s=gamil) — Netlify Blobs
//  GET  /api/notice              → 게시된 안내문 전체 (최신 달부터)
//  GET  /api/notice-img/:id      → 안내문 이미지
//  GET  /n/2026-12 · /e/2026-12  → 그 달 안내문 화면 (카톡·문자 링크 미리보기에 첫 장이 뜸)
//  POST /api/notice-upload       → 이미지 1장 올리기 (관리자, 본문 = 이미지 파일)
//  POST /api/notice {action}     → login · list · save · delete · import-list · import-img (관리자)
//
// 비밀번호: 1회용 설정 링크(/notice/admin.html#setup=…)에서 직접 정하고, 암호화된 값만 Blobs에 저장.
//          정하기 전에는 환경 변수 NOTICE_PASSWORD · ADMIN_PASSWORD 를 씁니다.
// 안내문에는 수강료 계좌가 들어가므로, 공개 저장소에 적힌 기본 비밀번호로는 열리지 않게 했습니다.
import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import { DEFAULT_ADMIN_PASSWORD } from "../lib/config.mjs";
import { json, clean } from "../lib/db.mjs";

const SUB = {
  math: { name: "서강수학원 중등관", dir: "month/", home: "/notice/", link: "/n/", old: "https://seokang-monthly-notice.seokangmid3900.chatgpt.site" },
  cls: { name: "CLS어학원 중등관", dir: "cls/month/", home: "/cls-notice", link: "/e/", old: "https://cls-middle-monthly-notice.seokangmid3900.chatgpt.site" },
  // 감일캠퍼스는 기존 사이트가 없어, 만들어 둔 이미지(public/notice/gamil/)를 불러옵니다.
  gamil: { name: "서강수학원 감일캠퍼스", dir: "gamil/month/", home: "/gamil-notice", link: "/g/", ready: { "2026-12": 7, "2027-01": 6 } },
};
const pick = v => Object.hasOwn(SUB, v) ? v : "math";
const LINK = { n: "math", e: "cls", g: "gamil" };
const MAX = 5 * 1024 * 1024;
const YM = /^20\d\d-(0[1-9]|1[0-2])$/;
const ID = /^[a-f0-9]{24}$/;
const db = () => getStore({ name: "monthly-notice", consistency: "strong" });
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// 최초 비밀번호 설정 링크: 아래 값은 링크 속 1회용 키의 해시라서 공개되어도 키를 알 수 없습니다.
// 비밀번호를 잊으면 새 키의 해시와 기한으로 바꿔 배포하면 됩니다.
const SETUP_HASH = "1ef2ab59a00ed339dbae269495bf9fb52ca177f26fc26a7918e9c4719eefb863";
const SETUP_UNTIL = Date.parse("2027-01-07T00:00:00+09:00");
const sha = v => crypto.createHash("sha256").update(String(v ?? "")).digest();
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw ?? ""), salt, 32, (e, k) => e ? no(e) : ok(k)));

async function auth(st, given) {
  const own = await st.get("auth/password", { type: "json" });
  let good;
  if (own) good = crypto.timingSafeEqual(await scrypt(given, own.salt), Buffer.from(own.hash, "hex"));
  else {
    const pw = process.env.NOTICE_PASSWORD || process.env.ADMIN_PASSWORD || "";
    if (!pw || pw === DEFAULT_ADMIN_PASSWORD)
      return json({ ok: false, code: "setup", message: "관리자 비밀번호를 아직 정하지 않았습니다. 받으신 비밀번호 설정 링크를 먼저 열어 주세요." }, 403);
    good = crypto.timingSafeEqual(sha(given), sha(pw));
  }
  return good ? null : json({ ok: false, code: "pw", message: "비밀번호가 맞지 않습니다." }, 401);
}
async function setup(st, d) {
  const used = await st.get("auth/setup-used");
  if (!crypto.timingSafeEqual(sha(d.token), Buffer.from(SETUP_HASH, "hex")) || used === SETUP_HASH || Date.now() > SETUP_UNTIL)
    return json({ ok: false, message: "이미 사용했거나 기한이 지난 설정 링크입니다. 새 링크를 받아 주세요." }, 403);
  const pw = typeof d.password === "string" ? d.password : "";
  if (pw.length < 8 || pw.length > 100) return json({ ok: false, message: "비밀번호는 8자 이상으로 정해 주세요." }, 400);
  if (pw === DEFAULT_ADMIN_PASSWORD) return json({ ok: false, message: "예전에 쓰던 비밀번호는 쓸 수 없습니다. 다른 비밀번호로 정해 주세요." }, 400);
  const salt = crypto.randomBytes(16).toString("hex");
  await st.setJSON("auth/password", { salt, hash: (await scrypt(pw, salt)).toString("hex"), at: new Date().toISOString() });
  await st.set("auth/setup-used", SETUP_HASH);
  return json({ ok: true });
}
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}
async function putImage(st, buf) {
  const type = buf.length > 12 && sniff(buf);
  if (!type) return { error: "JPG · PNG · WEBP 이미지만 올릴 수 있습니다." };
  if (buf.length > MAX) return { error: "이미지 용량이 너무 큽니다. 5MB 이하로 줄여 주세요." };
  const id = crypto.randomBytes(12).toString("hex");
  await st.set(`img/${id}`, new Blob([buf]), { metadata: { type } });
  return { id };
}
async function all(st, S) {
  const { blobs } = await st.list({ prefix: S.dir });
  return (await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })))).filter(Boolean)
    .sort((a, b) => b.ym.localeCompare(a.ym));
}
// 이미지 위 한 부분을 누르면 열리는 링크 (위치는 %: 왼쪽, 위, 너비, 높이)
const link = p => /^https:\/\/[^\s"'<>]{4,200}$/.test(p.href || "") && Array.isArray(p.hot) && p.hot.length === 4 && p.hot.every(v => v >= 0 && v <= 100)
  ? { href: p.href, hot: p.hot.map(Number), label: clean(p.label, 30) || "열기" } : {};
// 감일캠퍼스 12월 안내문(기존 /letter/2026-12)을 한 번만 저장합니다. 이후 관리자 화면에서 고치거나 지우면 그대로 유지됩니다.
async function seed(st, origin) {
  const S = SUB.gamil, ym = "2026-12", mark = "seed/gamil/" + ym, key = S.dir + ym;
  if (await st.get(mark)) return;
  await st.set(mark, "1");
  try {
    if (!await st.get(key, { type: "json" })) {
      const get = async p => { const r = await fetch(origin + p, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(p); return r; };
      const list = (await (await get("/notice/presets.json")).json())["gamil/" + ym];
      const pages = await Promise.all(list.map(async (p, i) => {
        const r = await putImage(st, Buffer.from(await (await get(`/notice/gamil/${ym}/${i + 1}.jpg`)).arrayBuffer()));
        if (r.error) throw new Error(r.error);
        return { id: r.id, title: p.title, note: p.note, w: p.w, h: p.h, ...link(p) };
      }));
      await st.setJSON(key, { ym, pages, status: "published", sms: "", updatedAt: new Date().toISOString() });
    }
    // 이미 게시된 1월 안내문의 옛 표기(감일관)를 감일캠퍼스로
    const jan = await st.get(S.dir + "2027-01", { type: "json" }), txt = JSON.stringify(jan);
    if (jan && txt.includes("감일관")) await st.setJSON(S.dir + "2027-01", JSON.parse(txt.replaceAll("감일관", "감일캠퍼스")));
  } catch (e) { console.error("seed", e); await st.delete(mark); }
}
// 이미 게시된 그림을 새 파일로 한 번만 바꿉니다: [달, 처음 그림 id, 새 파일, 판]. 그림을 고치면 판 번호만 올립니다. 그 사이 직접 바꾼 그림은 건드리지 않습니다.
const SWAP = [["2027-01", "570253c48b649d4a177e28a5", "/notice/gamil/2027-01/1.jpg", 1]];
async function swap(st, origin) {
  for (const [ym, first, file, v] of SWAP) {
    const mark = "swap" + file, last = await st.get(mark, { type: "json" }), old = last?.id || first;
    if (last?.v === v) continue;
    const key = SUB.gamil.dir + ym, n = await st.get(key, { type: "json" }), p = n?.pages.find(p => p.id === old);
    if (!p) continue;
    try {
      const f = await fetch(origin + file, { signal: AbortSignal.timeout(8000) });
      if (!f.ok) throw new Error(file);
      const r = await putImage(st, Buffer.from(await f.arrayBuffer()));
      if (r.error) throw new Error(r.error);
      p.id = r.id;
      await st.setJSON(key, { ...n, updatedAt: new Date().toISOString() });
      await st.setJSON(mark, { id: r.id, v });
      await st.delete(`img/${old}`);
    } catch (e) { console.error("swap", e); }
  }
}
const pub = n => ({ ym: n.ym, pages: n.pages, updatedAt: n.updatedAt });

async function oldList(S) {
  if (S.ready) return Object.entries(S.ready).map(([ym, n]) => ({ ym, pages: Array.from({ length: n }, (_, i) => ({ name: "", url: `/notice/gamil/${ym}/${i + 1}.jpg` })) }));
  if (S === SUB.cls) {
    const r = await fetch(`${S.old}/api/months`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("old site " + r.status);
    return ((await r.json()).months || []).filter(m => YM.test(m.month) && m.images?.length)
      .map(m => ({ ym: m.month, pages: m.images.map(p => ({ name: "", url: String(p.src) })) })).sort((a, b) => a.ym.localeCompare(b.ym));
  }
  const r = await fetch(`${S.old}/api/notices`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("old site " + r.status);
  const best = {};
  for (const n of (await r.json()).notices || []) {
    const ym = `${n.year}-${String(n.month).padStart(2, "0")}`;
    if (!YM.test(ym)) continue;
    const pages = [...(n.assets || [])].sort((a, b) => a.sort_order - b.sort_order);
    // 다른 달 파일이 잘못 올라간 묶음은 건너뜀 (예: 9월 자리에 올라간 '12월 수업계획')
    if (!pages.length || pages.some(p => { const m = /(\d{1,2})월/.exec(p.filename || ""); return m && +m[1] !== n.month; })) continue;
    const rank = (n.status === "published" ? "1" : "0") + (n.published_at || n.created_at || "");
    if (!best[ym] || rank > best[ym].rank)
      best[ym] = { ym, rank, pages: pages.map(p => ({ name: clean(p.filename, 80), url: String(p.url) })) };
  }
  return Object.values(best).map(({ ym, pages }) => ({ ym, pages })).sort((a, b) => a.ym.localeCompare(b.ym));
}

export default async (req) => {
  const url = new URL(req.url), path = url.pathname, st = db();
  if (req.method === "GET" && (url.searchParams.get("s") === "gamil" || path.startsWith("/g/"))) { await seed(st, url.origin); await swap(st, url.origin); }

  if (req.method === "GET" && path.startsWith("/api/notice-img/")) {
    const id = path.split("/").pop();
    const r = ID.test(id) && await st.getWithMetadata(`img/${id}`, { type: "arrayBuffer" });
    if (!r) return new Response("not found", { status: 404 });
    return new Response(r.data, { headers: { "Content-Type": r.metadata.type || "image/jpeg", "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable" } });
  }

  const page = /^\/([neg])\/([^/]+)$/.exec(path), home = /^\/(cls|gamil)-notice\/?$/.exec(path);
  if (req.method === "GET" && (page || home)) {
    const s = home ? home[1] : LINK[page[1]], S = SUB[s], ym = page?.[2];
    let t = `${S.name} 월간 안내`, d = "이달의 수업계획, 행사, 수강등록 안내를 확인하세요.", img = "";
    if (ym) {
      const n = YM.test(ym) && await st.get(S.dir + ym, { type: "json" });
      if (!n || n.status !== "published") return Response.redirect(url.origin + S.home, 302);
      const [y, m] = ym.split("-").map(Number);
      t = `${y}년 ${m}월 ${S.name} 안내`; d = n.pages.map(p => p.title).join(", ");
      img = `<meta property="og:image" content="${esc(`${url.origin}/api/notice-img/${n.pages[0].id}`)}"><meta name="twitter:card" content="summary_large_image">`;
    }
    const og = `<title>${esc(t)}</title><meta property="og:type" content="website"><meta property="og:title" content="${esc(t)}">` +
      `<meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${esc(url.origin + path)}">${img}`;
    const html = (await (await fetch(`${url.origin}/notice/index.html`)).text())
      .replace(/<!--og-->[\s\S]*?<!--\/og-->/, () => og).replace('<html lang="ko">', `<html lang="ko" data-s="${s}">`);
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
  }

  if (req.method === "GET") {
    const s = pick(url.searchParams.get("s")), on = async k => (await all(st, SUB[k])).filter(n => n.status === "published").map(pub);
    const [mine, others] = await Promise.all([on(s), s === "gamil" ? [] : on(s === "cls" ? "math" : "cls")]);
    return json({ ok: true, notices: mine, other: others.map(n => n.ym) });
  }
  if (req.method !== "POST") return json({ ok: false }, 405);

  if (path === "/api/notice-upload") {
    let pw = ""; try { pw = decodeURIComponent(req.headers.get("x-notice-pw") || ""); } catch {}
    const no = await auth(st, pw); if (no) return no;
    const r = await putImage(st, Buffer.from(await req.arrayBuffer()));
    return r.error ? json({ ok: false, message: r.error }, 400) : json({ ok: true, id: r.id });
  }

  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400); }
  if (d.action === "setup") return setup(st, d);
  const no = await auth(st, d.password); if (no) return no;

  const S = SUB[pick(d.s)], OLD = S.old || url.origin;
  if (d.action === "save") {
    if (!YM.test(d.ym)) return json({ ok: false, message: "연도와 월을 확인해 주세요." }, 400);
    const pages = (Array.isArray(d.pages) ? d.pages : []).slice(0, 30).filter(p => ID.test(p?.id))
      .map((p, i) => ({ id: p.id, title: clean(p.title, 40) || `안내 ${i + 1}`, note: clean(p.note, 400), w: Math.min(9999, +p.w || 0), h: Math.min(9999, +p.h || 0), ...link(p) }));
    if (!pages.length) return json({ ok: false, message: "이미지를 한 장 이상 올려 주세요." }, 400);
    const key = S.dir + d.ym, prev = await st.get(key, { type: "json" });
    await st.setJSON(key, { ym: d.ym, pages, status: d.status === "draft" ? "draft" : "published", sms: clean(d.sms, 1500), updatedAt: new Date().toISOString() });
    const keep = new Set(pages.map(p => p.id));
    await Promise.all((prev?.pages || []).filter(p => !keep.has(p.id)).map(p => st.delete(`img/${p.id}`)));
  } else if (d.action === "delete") {
    const key = YM.test(d.ym) && S.dir + d.ym, prev = key && await st.get(key, { type: "json" });
    if (prev) { await st.delete(key); await Promise.all(prev.pages.map(p => st.delete(`img/${p.id}`))); }
  } else if (d.action === "import-list") {
    try { return json({ ok: true, months: await oldList(S) }); }
    catch { return json({ ok: false, message: "기존 사이트에서 목록을 가져오지 못했습니다. 이미지를 직접 올려 주세요." }, 502); }
  } else if (d.action === "import-img") {
    let u; try { u = new URL(String(d.url), OLD); } catch { return json({ ok: false }, 400); }
    if (u.origin !== OLD || (S.ready && !u.pathname.startsWith("/notice/gamil/"))) return json({ ok: false }, 400);
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(8000), redirect: "error" });
      if (!r.ok) throw 0;
      const p = await putImage(st, Buffer.from(await r.arrayBuffer()));
      return p.error ? json({ ok: false, message: p.error }, 400) : json({ ok: true, id: p.id });
    } catch { return json({ ok: false, message: "기존 이미지를 가져오지 못했습니다." }, 502); }
  }
  return json({ ok: true, notices: await all(st, S) });
};

export const config = { path: ["/api/notice", "/api/notice-upload", "/api/notice-img/:id", "/n/:ym", "/e/:ym", "/g/:ym", "/cls-notice", "/cls-notice/", "/gamil-notice", "/gamil-notice/"] };
