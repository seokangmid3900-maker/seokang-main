// 신청 내용 고치기 — 관리자(/api/apply2-admin)와 학부모 확인·수정(/api/apply2-check)이 함께 씀
import { clean } from "./db.mjs";
export const EN_COURSES = ["수능 독해 특강 (월수금)", "수능 High Level 구문 (화목)", "문법 특강 Level 2 (월수금)", "문법 특강 Level 2 (화목)", "문법 특강 Level 3 (화목)"];
export function applyEdit(app, e) {
  const pick = (v, l) => (l.includes(v) ? v : undefined), set = (k, v) => { if (v !== undefined) app[k] = v; };
        if (typeof e.studentName === "string" && clean(e.studentName, 30)) app.studentName = clean(e.studentName, 30);
        if (typeof e.school === "string") app.school = clean(e.school, 40);
        if (typeof e.parentPhone === "string" && /^01\d-\d{3,4}-\d{4}$/.test(e.parentPhone)) app.parentPhone = e.parentPhone;
        if (typeof e.memo === "string") app.memo = clean(e.memo, 600);
        set("grade", pick(e.grade, ["예비중1", "예비중2", "예비중3"]));
        set("member", pick(e.member, ["재원생", "비재원생"]));
        if (app.kind === "영어 겨울특강") {
          const EC = EN_COURSES;
          set("want", pick(e.want, ["수강 신청", "상담 요청"]));
          if (typeof e.enClass === "string") app.enClass = clean(e.enClass, 10);
          if (Array.isArray(e.courses)) app.courses = [...new Set(e.courses.filter(x => EC.includes(x)))];
          if (typeof e.withMath === "boolean") app.withMath = e.withMath;
          if (e.bus === "" || ["등원 차량 이용", "직접 등원"].includes(e.bus)) app.bus = e.bus;
        }
        if (app.kind === "과제 올클리어") {
          set("want", pick(e.want, ["참여 신청", "상담 요청"]));
          if (e.klass === "" || ["월수금반", "화목토반"].includes(e.klass)) app.klass = e.klass;
          if (e.part === "" || ["1부", "2부"].includes(e.part)) { app.part = e.part; app.slot = e.part === "1부" ? "수업 후 6:30~8:30" : e.part === "2부" ? "수업 전 1:30~3:30" : ""; }
        }
        return app;
}
