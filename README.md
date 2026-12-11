# SNOWMINE (`career-ai-prototype`) — AI 취업 준비 올인원 프로토타입

교내 학사·비교과·봉사 연동(Mock, 성적 미연동)부터 경험 발굴, 강점 분석, 팩트 추적 자기소개서, SNOWISE 공고 선택, 라운드제 모의면접(1R 인사 → 2R 실무), 최종 피드백 리포트 및 문서 역수정 비교까지 한 흐름으로 시연하는 로컬 풀스택 웹 프로토타입입니다.

- **Backend**: Python FastAPI + SQLite(`aiosqlite`) + OpenAI SDK (`localhost:8000`)
- **Frontend**: React + Vite + TypeScript + Tailwind CSS (`localhost:5173`)
- **범위 안내**: 학교 SSO/학사/SNOWISE 연동, 채용 포스터 인식, 음성 녹음·말버릇 분석은 로컬 시연용 **Mock / 샘플 데이터**로 동작합니다. (`edge-tts`, `faster-whisper` 및 AWS 배포 코드는 포함하지 않습니다.)

---

## 1. 폴더 구조

```text
career-ai-prototype/
├── .env.example                 # 환경변수 템플릿
├── .env                         # 실제 실행용 환경변수 (.gitignore 제외 대상)
├── run_local.bat                # Windows 원클릭 실행 스크립트
├── backend/
│   ├── main.py                  # FastAPI 진입점, CORS, 정적 파일 서빙
│   ├── config.py                # .env 로드 및 챗봇별 Mock/API 판별
│   ├── adapters/                # 어댑터 인터페이스 + 로컬 구현체
│   │   ├── school_api.py        # SchoolApiAdapter (LocalMockSchoolAdapter)
│   │   ├── storage.py           # StorageAdapter (LocalStorageAdapter, archive/ 백업)
│   │   ├── state_store.py       # StateStoreAdapter (SQLiteStateStore)
│   │   └── chatbot_client.py    # Mindlogic OpenAI 호환 API / Mock 분기, PII 마스킹
│   ├── services/                # 이력서 빌더, 문서 파서, 면접 상태 머신
│   ├── routers/                 # auth, school, workspace, chat, voice, demo API
│   └── prompts/                 # 시스템 지침 MD 4종 (참고/관리용, API 호출 시 system으로 재전송 안 함)
├── mock_api/
│   ├── student_profile.json     # 가상 학생(김스노우, 학번 2456789) 학사·비교과 JSON
│   ├── snowwise_jobs.json       # SNOWISE 공고 JSON (1081 포스터 detail 포함)
│   ├── job_posters/             # job_02_poster.png 채용 포스터 이미지
│   ├── demo_presets/            # 데모용 프리셋 MD 및 1R/2R 음성 샘플 JSON
│   └── llm_mock/                # 챗봇별(experience / cover_letter / interview) Mock 응답
├── workspace/                   # 런타임 생성 문서, archive/ 백업, state.db
└── frontend/                    # React + Vite + Tailwind 앱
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

브라우저에서 `http://127.0.0.1:5173` 접속 → 기본 입력된 학번 `2456789`와 가상 비밀번호로 **로그인**합니다.

---

## 3. `.env`에 실제 챗봇 API 입력하기 (`Mock` ↔ `API` 전환)

코드 수정 없이 루트의 `.env` 파일만 수정한 뒤 **백엔드를 재시작**하면 챗봇별로 즉시 실제 API로 전환됩니다.

```ini
# 공통 API 키 (mock- 으로 시작하거나 비워 두면 Mock 모드로 동작)
BAZE_API_KEY=실제_발급받은_API_KEY

# 경험 발굴 챗봇
EXPERIENCE_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_경험발굴_챗봇ID
# 팩트 추적 자소서 챗봇
COVER_LETTER_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_자소서_챗봇ID
# 모의면접 챗봇 (1라운드, 2라운드 공통)
INTERVIEW_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/실제_모의면접_챗봇ID

# 챗봇마다 API 키가 다를 때만 개별 입력 (비워 두면 BAZE_API_KEY 사용)
EXPERIENCE_API_KEY=
COVER_LETTER_API_KEY=
INTERVIEW_API_KEY=
```

### 챗봇별 자동 판별 규칙
- 각 챗봇(`experience`, `cover_letter`, `interview`)은 독립적으로 판단됩니다.
- **Mock 모드**: 해당 챗봇의 API 키가 비어 있거나 `mock-`으로 시작하거나, `BASE_URL` 끝의 챗봇 ID가 `mock-`으로 시작할 때
- **API 모드**: 위 조건에 해당하지 않을 때 실제 Mindlogic OpenAI 호환 엔드포인트(`model="chatbot"`)를 호출합니다.
- 상단 바 및 각 챗봇 화면의 `Mock` / `API` 배지로 현재 적용된 모드를 바로 확인할 수 있습니다.
- 실제 API 호출이 실패할 경우 Mock으로 조용히 전환하지 않고 화면에 오류 메시지를 표시합니다.
- 전화번호와 이메일은 API 전송 전 백엔드에서 `[연락처 비공개]`, `[이메일 비공개]`로 자동 마스킹됩니다.

---

## 4. 주요 시연 흐름 요약 (공고 우선 흐름)
1. **로그인 (`2456789`) & 이어하기**: 이전 진행 기록이 있으면 `이어하기` / `처음부터` 선택 화면 표시. *(단계 순서 개편 이후 기존 세션 DB를 초기화하려면 `workspace/state.db`를 삭제하고 백엔드를 재시작하거나 화면 우측 상단의 `초기화` 버튼을 사용하세요.)*
2. **전송 동의**: 첫 AI 챗봇 호출 전 전송 항목(이름·학과·학년·교내 활동·봉사·경험)과 비전송 항목(성적/평점 미연동, 전화번호·이메일 자동 마스킹) 안내 및 동의 확인(미동의 시 호출 차단).
3. **1. 학사연동·이력서**: 체크박스(장학·수상·비교과·봉사)로 `resume.md` 생성 → 경험 발굴 챗봇 대화 → `experience_notes.md` 승인 저장(`archive/` 자동 백업).
4. **2. SNOWISE 공고·역량**: 팝업 게시판에서 공고(`1079`·`1080`·`1081`) 선택 → 포스터 이미지 및 6개 원문 요건 확인 → **`[역량 분석 실행]`**으로 `job_analysis.md` 생성·수정·승인 저장(승인 전에는 3단계 자소서 챗봇 호출 차단).
5. **3. 팩트추적 자소서**:
   - 상단에 선택 공고 칩과 승인된 역량(`J01`~`J06`) 요약 표시(공고 변경 시 재분석 경고 배너).
   - **강점 분석 (실습 A)** 탭: `<experience_notes>`에서 강점 후보 2개를 먼저 도출 → 확정 시 `strengths.md` 저장 + `job_analysis.md` 기준 **공고 역량 갭 표** 및 이력서 개선안 제시.
   - **자소서 작성 · 팩트 추적 (실습 B)** 탭: 6단계 대화 흐름(개요 확인 전 초안 작성 잠금, 근거 약함/없음 역량 확인 질문 시 "없음" 정상 수용) → 문장 클릭 시 원본 경험 하이라이트, `인과 미확인`/`확인 필요` 배지, 실시간 글자 수 카운터, AI 피드백 블록 원클릭 삭제(`cover_letter_draft.md` 확정).
6. **4. 모의면접**: 승인된 공고와 `job_analysis.md` 상위 역량 선택지로 사전 설정 → **1라운드(블루, Q1~Q3, 꼬리질문 ≤1)** → **2라운드(다크·레드, Q4~Q8, 꼬리질문 ≤2)** 진행, 실시간 Whisper STT/브라우저 TTS 및 분석 없는 웹캠 거울 모드 지원.
7. **5. 최종 리포트 & 수정 전후 비교**: `interview_log.md` / `interview_feedback.md` 파싱 표시, 약점 진단 카드, 실측/샘플 음성 말버릇 차트(1R/2R 비교), 문서 수정 후보 클릭 → 학생 직접 수정 및 **Diff 비교**, 하단 웹캠 보며 핵심 질문 다시 답하기 연습.
