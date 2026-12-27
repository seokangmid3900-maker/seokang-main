# 서강수학원 중등관(본관) · 예비중1 결과 상담 · 등록 사이트 (Netlify)

본관은 예비중1 진단평가 · 반배치고사를 마친 상태라, 이 사이트는 **반배치 결과 상담 → 등록**과 **미응시 가정의 추가 반배치고사**를 중심으로 만들었습니다.
신청 내용은 Netlify 안(Netlify Blobs)에 저장됩니다.

| 주소 | 내용 |
|---|---|
| `/` | 결과 상담 · 등록 신청 (상담 목적, 반배치 응시 여부) |
| `/leaflet` | 온라인 리플렛 — 선풀 · 힌풀 · 함풀 → 혼풀, 180분 수업 구조, 시즌제, 3년 로드맵 |
| `/test` | 추가 반배치고사 신청 (회차별 정원 · 선착순 · 중복 방지 · 친구 공유) |
| `/admin.html` | 신청 관리 (상태 · 메모 · 학부모 문자 · CSV) |
| `/grade.html` | 반배치 분석실 (틀린 문항 체크 채점 · 리포트 링크 · 통계 · 시험 설정) |
| `/r.html?t=…` | 학부모용 결과 분석 리포트 (개인 링크) |
| `/qr.html` | 사이트 주소에 맞춰 자동 생성되는 QR |

## 배포
1. GitHub **Private** 저장소 `seokang-main-consult` 생성 → 파일 업로드(또는 Claude가 올림)
2. Netlify → Import from GitHub → 저장소 선택 → Project name 정하고 Deploy
3. 관리자 비밀번호 기본값 **seokang3900** (`netlify/lib/config.mjs`, 환경 변수 `ADMIN_PASSWORD` 우선)

## 바꾸는 곳
- 추가 반배치 날짜 · 회차 · 정원 · 장소: `netlify/lib/config.mjs` 의 `EVENT`
- 시험 문항 · 단원 · 배점 · 추천 기준(선풀 · 힌풀 %): 분석실 '시험 설정' 탭
- 문자 자동 발송(솔라피): 환경 변수 `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SMS_FROM`(024063900), `ADMIN_PHONES`

## 월간 안내문 (`/notice`)
| 주소 | 내용 |
|---|---|
| `/notice/` | 최신 달 안내문 + 지난 안내 |
| `/n/2026-12` | 특정 달 안내문 (문자·카톡에 보내는 주소, 첫 장이 미리보기로 뜸) |
| `/cls-notice` · `/e/2026-12` | 영어(CLS) 안내문 — 같은 화면, 다른 색 |
| `/gamil-notice` · `/g/2027-01` | 감일캠퍼스 안내문 (번호 02.406.3900 / 02.406.6708, 카톡 1:1) |
| `/notice/admin.html` | 이미지 업로드 · 순서 · 제목 · 게시 · 학부모 문자 |

- **비밀번호:** 1회용 설정 링크에서 직접 정합니다(암호화해 Blobs에 저장). 잊었을 때는 `netlify/functions/notice.mjs`의 `SETUP_HASH`·`SETUP_UNTIL`을 새 값으로 바꿔 배포합니다.
- 저장소: Netlify Blobs `monthly-notice` (한 달에 안내문 1건)
- `public/notice/presets.json`: 달별 제목·주요 내용 초안 (관리자 화면의 '채우기' 버튼)

## 매일 현황 알림
- 매일 오전 10시(한국)에 신청·진단평가 현황 요약이 원장 기기로 갑니다 (`netlify/functions/daily-digest.mjs`, 내용은 `netlify/lib/digest.mjs`). 시간은 daily-digest의 schedule(UTC)에서 바꿉니다.
- 관리자 화면의 "현황 알림 받아 보기"로 바로 시험할 수 있습니다.
