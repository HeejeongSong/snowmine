# SNOWMINE — Mine My Potential. Make It Mine.

교내 학사·비교과·봉사 연동(샘플, 성적 미연동)부터 경험 발굴, SNOWISE 공고 역량 분석, 강점 분석, 팩트 추적 자기소개서, 라운드제 음성 모의면접(1R 인사 → 2R 실무), 최종 피드백 리포트 및 문서 역수정(Diff)까지 한 흐름으로 검증하는 **팩트 기반 AI 취업 준비 OS** 로컬 풀스택 웹 프로토타입입니다.

- **Backend**: Python FastAPI + SQLite(`aiosqlite`) + OpenAI SDK (`http://127.0.0.1:8000`)
- **Frontend**: React + Vite + TypeScript + Tailwind CSS (`http://127.0.0.1:5173`)
- **AI 연동 범위**:
  - **역할별 챗봇 API 3종** (Mindlogic OpenAI 호환 API): 경험 발굴(A) · 공고 역량 분석/자소서 코치(B) · 라운드제 모의면접(C) — URL 경로(`/mock` ↔ `/API`) 또는 `.env` 설정으로 즉시 전환
  - **OpenAI Audio API**: 실시간 마이크 답변 전사 및 발화·말버릇 실측(`whisper-1` STT) + 라운드별 면접관 음성 합성(`gpt-4o-mini-tts` TTS, 1R `nova` / 2R `fable`, 키 미설정 시 브라우저 TTS 자동 폴백)
  - **로컬 샘플 데이터**: 학교 SSO/학사/SNOWISE 공고 데이터는 로컬 시연용 샘플 데이터로 동작하며, 웹캠 거울 모드는 녹화·분석·서버 전송 없는 로컬 미리보기 전용입니다.

---

## 1. 폴더 구조

```text
snowmine/
├── .env.example                 # 환경변수 템플릿
├── .env                         # 실제 실행용 환경변수 (.gitignore 제외 대상)
├── run_local.bat                # Windows 원클릭 실행 스크립트
├── backend/
│   ├── main.py                  # FastAPI 진입점, CORS, 정적 파일 서빙
│   ├── config.py                # .env 로드, 챗봇별 Mock/API 판별, STT/TTS 설정
│   ├── adapters/                # 어댑터 인터페이스 + 로컬 구현체
│   │   ├── school_api.py        # SchoolApiAdapter (LocalMockSchoolAdapter)
│   │   ├── storage.py           # StorageAdapter (LocalStorageAdapter, archive/ 백업)
│   │   ├── state_store.py       # StateStoreAdapter (SQLiteStateStore)
│   │   └── chatbot_client.py    # Mindlogic OpenAI 호환 API / Mock 분기, PII 마스킹
│   ├── services/                # 이력서 빌더, 문서 파서(표/헤딩 지원), 면접 상태 머신, STT/TTS 서비스
│   ├── routers/                 # auth, school, workspace(파일 업로드 포함), chat, voice(STT/TTS), demo API
│   └── prompts/                 # 시스템 지침 MD (참고/배포용, API 호출 시 system으로 재전송 안 함)
├── mock_api/
│   ├── student_profile.json     # 가상 학생(김스노우, 학번 2456789) 학사·비교과 JSON
│   ├── snowwise_jobs.json       # SNOWISE 공고 JSON (1081 포스터 detail 포함)
│   ├── job_posters/             # job_02_poster.png 채용 포스터 이미지
│   ├── demo_presets/            # 데모용 프리셋 MD 및 1R/2R 음성 샘플 JSON
│   └── llm_mock/                # 챗봇별(experience / cover_letter / interview) Mock 응답
├── workspace/                   # 런타임 생성/첨부 문서, archive/ 백업, state.db
└── frontend/                    # React + Vite + Tailwind 앱
    └── src/
        ├── components/          # 단계별 패널, ApiDocumentAttachModal, MarkdownMessage 등
        └── hooks/               # useTTS (OpenAI TTS + 속도 제어), useVoiceRecorder, useMirrorCamera
```

---

## 2. 로컬 실행 방법 (Windows)

### 방법 A: 원클릭 실행 (`run_local.bat`)
1. 프로젝트 루트의 `run_local.bat`을 더블클릭합니다.
2. 최초 실행 시 `.venv` 생성, 백엔드 패키지 설치, `frontend/node_modules` 설치가 필요하면 자동으로 진행됩니다.
3. 백엔드(`http://127.0.0.1:8000`)와 프론트엔드(`http://127.0.0.1:5173`)가 각각 별도 창에서 실행되고 기본 브라우저가 열립니다.

### 방법 B: 터미널 수동 실행
```powershell
# 1) 백엔드 환경 설치 및 실행
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# 2) 새 터미널에서 프론트엔드 설치 및 실행
# (Node.js가 PATH에 없을 경우: $env:PATH = "C:\Program Files\nodejs;$env:PATH")
npm --prefix frontend install
npm --prefix frontend run dev
```

### 접속 경로 (`Mock` ↔ `API` 듀얼 모드)
- **`http://127.0.0.1:5173/API`**: 실제 Mindlogic 챗봇 API 연동 + **API 모드 전용 로컬 문서 파일(`.md`/`.txt`) 첨부** 활성화
- **`http://127.0.0.1:5173/mock`**: 스크립트 기반 안정 데모 모드 *(OpenAI 키가 `.env`에 있으면 TTS 음성은 그대로 OpenAI TTS로 재생)*
- **`http://127.0.0.1:5173/`**: `.env` 설정 자동 감지 모드

> **마이크 녹음 권장 브라우저**: 실시간 마이크 녹음(Whisper STT)은 브라우저 마이크 권한이 필요하므로 IDE 내장 탭 대신 일반 **Chrome 또는 Edge** 브라우저에서 접속하는 것을 권장합니다.

---

## 3. `.env` 설정 (챗봇 API · OpenAI STT/TTS)

코드 수정 없이 루트의 `.env` 파일만 수정한 뒤 **백엔드를 재시작**하면 즉시 반영됩니다.

```ini
# 공통 챗봇 API 키 (mock- 으로 시작하거나 비워 두면 Mock 모드로 동작)
BAZE_API_KEY=실제_발급받은_API_KEY

# 역할별 Mindlogic 챗봇 엔드포인트
EXPERIENCE_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_경험발굴_챗봇ID
COVER_LETTER_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_자소서_챗봇ID
INTERVIEW_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_모의면접_챗봇ID

# 챗봇마다 API 키가 다를 때만 개별 입력 (비워 두면 BAZE_API_KEY 사용)
EXPERIENCE_API_KEY=
COVER_LETTER_API_KEY=
INTERVIEW_API_KEY=

# OpenAI Whisper STT 설정 (입력 시 OpenAI TTS도 동일 키를 자동 재사용)
STT_API_KEY=sk-발급받은_OpenAI_API_KEY
STT_BASE_URL=https://api.openai.com/v1
STT_MODEL=whisper-1

# OpenAI TTS 선택 설정 (비워 두면 STT_API_KEY / STT_BASE_URL 및 아래 기본값 사용)
# TTS_API_KEY=
# TTS_BASE_URL=
# TTS_MODEL=gpt-4o-mini-tts
# TTS_VOICE_1R=nova
# TTS_VOICE_2R=fable
```

### 동작 및 보안 규칙
- **챗봇별 독립 판별**: API 키 또는 엔드포인트 ID가 비어 있거나 `mock-`으로 시작하면 `Mock`, 그 외에는 실제 Mindlogic OpenAI 호환 엔드포인트(`model="chatbot"`)를 호출합니다.
- **실패 투명성**: 실제 API 호출이 실패할 경우 Mock으로 조용히 전환하지 않고 오류 메시지를 화면에 표시합니다.
- **개인정보 보호**: 성적(평점)은 연동하지 않으며, 전화번호·이메일은 외부 API 전송 전 백엔드에서 `[연락처 비공개]`, `[이메일 비공개]`로 자동 마스킹됩니다. 음성 녹음 원본 오디오는 STT 전사 직후 메모리에서 즉시 폐기됩니다.

---

## 4. API 모드 전용 문서 파일 첨부 기능

`/API` 모드(또는 실제 챗봇 API 활성 상태)에서는 로컬 PC의 `.md` / `.txt` 문서를 직접 첨부해 실제 챗봇 응답을 바로 테스트·시연할 수 있습니다. (`/mock` 모드에는 노출되지 않습니다.)

- **상단 바 `[문서 첨부 (API)]`**: 5종 문서(`resume.md`, `experience_notes.md`, `job_analysis.md`, `cover_letter_draft.md`, `target.md`) 전체 관리, 다중 파일 드래그 앤 드롭 자동 매칭, 직접 편집 및 샘플 양식 다운로드 지원
- **단계별 맞춤 첨부 버튼**: 각 단계 헤더의 버튼을 누르면 해당 단계 API 호출에 필요한 문서만 필터링해 표시합니다.
  - 1단계 `[이력서 첨부]`: `resume.md` (필수) · `experience_notes.md` (선택)
  - 2단계 `[공고·분석 파일 첨부]`: `target.md` (필수) · `job_analysis.md` (선택)
  - 3단계 `[경험·역량 첨부]`: `experience_notes.md` · `job_analysis.md` (필수) · `resume.md` (선택)
  - 4단계 `[면접 문서 첨부]`: `cover_letter_draft.md`, `experience_notes.md`, `job_analysis.md`, `resume.md` (핵심 4종)
- `job_analysis.md`를 첨부하면 공고 역량 분석 승인 상태가 자동 동기화되어 3·4단계 API 호출이 즉시 열립니다.

---

## 5. 주요 시연 흐름 요약 (공고 우선 흐름)

1. **로그인 (`2456789`) & 이어하기**: 이전 진행 기록이 있으면 `이어하기` / `처음부터` 선택 화면 표시. *(초기화가 필요하면 우측 상단 `초기화` 버튼 사용)*
2. **전송 동의**: 첫 AI 챗봇 호출 전 전송 항목과 비전송·마스킹 항목 안내 및 동의 확인(미동의 시 호출 차단).
3. **1단계 · 학사연동·이력서**: 체크박스(장학·수상·비교과·봉사)로 `resume.md` 생성 → 경험 발굴 챗봇(마크다운 렌더링 지원) 대화 → `experience_notes.md` 승인 저장(`archive/` 자동 백업).
4. **2단계 · SNOWISE 공고·역량**: 팝업 게시판에서 공고(`1079`·`1080`·`1081`) 선택 → **`[역량 분석 실행]`**으로 `job_analysis.md` 생성·수정·승인 저장. *(실제 API가 `### J01.` 헤딩 또는 Markdown 표 형태로 응답해도 자동으로 `J01~J06` 역량 카드로 파싱)*
5. **3단계 · 강점 분석 & 팩트추적 자소서**:
   - **강점 분석 (실습 A)**: 전체 너비 2단계 액션 UI로 강점 후보 2개 도출 → 공고 역량 갭 표 및 이력서 개선안 확인 → **`[승인 저장 & 실습 B로 이동]`** 클릭 시 실습 B 화면 최상단으로 자동 이동.
   - **자소서 작성 · 팩트 추적 (실습 B)**: 6단계 대화 흐름(개요 승인 전 초안 작성 잠금) → 문장 클릭 시 원본 경험(`E01·E02`) 하이라이트, `인과 미확인`/`확인 필요` 배지, 실시간 글자 수 카운터, AI 피드백 블록 원클릭 삭제(`cover_letter_draft.md` 확정).
6. **4단계 · 라운드제 모의면접**:
   - **3단 레이아웃**: 좌측(라운드 대화창) · **중앙(시선 고정 웹캠 거울 모드)** · 우측(음성 발화·말버릇 분석 및 면접 설정).
   - **1라운드(블루, Q1~Q3, `nova` 여성 음성)** → **2라운드(다크·레드, Q4~Q8, `fable` 남성 음성)** 전환, 상단 실시간 **음성 속도 조절(`0.9x~1.4x`)**, **OpenAI `whisper-1` STT** 기반 발화 속도·말버릇·긴 침묵 실측 지원.
7. **5단계 · 최종 리포트 & 수정 전후 비교**: `interview_log.md` / `interview_feedback.md` 구조화 파싱 표시, 약점 진단 카드, 실측/샘플 음성 말버릇 차트(1R/2R 비교), 문서 수정 후보 클릭 → 학생 직접 수정 및 **Before/After Diff 비교**, 하단 웹캠 보며 핵심 질문 3개 재연습.
