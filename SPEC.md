# SPEC.md — AI 취업 준비 올인원 프로토타입 기술 구현 명세서

> **대상 실행 환경**: 로컬 데스크탑 우선 테스트 (`ENV=local`) → 추후 AWS 서버리스 무수정 확장 (`ENV=aws`)  
> **AI 엔진**: 교내 SNOWCHAT API (`mindlogic.ai`, OpenRouter 유사 OpenAI 호환 인터페이스, 멀티모달 Vision 지원)  
> **용도**: AI 아이디어 경진대회 3분 데모 시연용 풀스택 웹 프로토타입

---

## 1. 아키텍처 개요 (Adapter 패턴 기반 로컬 → AWS 확장)

단일 FastAPI 백엔드(BFF)가 프롬프트 라우팅, 상태 머신, Mock/실제 API 프록시, 파일 저장, 음성 처리를 담당한다. 저장소와 외부 연동을 Adapter로 추상화하여 `.env`의 `ENV` 값만으로 로컬 데스크탑과 AWS 클라우드를 전환한다.

| 계층 | 로컬 테스트 (`ENV=local`) | AWS 클라우드 (`ENV=aws`) |
| --- | --- | --- |
| **Frontend** | React + Vite + TypeScript + Tailwind CSS (`localhost:5173`) | AWS Amplify 또는 S3 + CloudFront |
| **Backend API** | Python 3.11+ FastAPI (`localhost:8000`, SSE 스트리밍) | AWS App Runner (동일 Docker 컨테이너) |
| **학교/SNOWWISE 연동** | `SchoolApiAdapter` → `./mock_api/*.json` 및 이미지 로드 | `SchoolApiAdapter` → 교내 학사/SNOWWISE REST API |
| **MD/음성 파일 저장** | `StorageAdapter` → `./workspace/{user_id}/` 로컬 파일 | `StorageAdapter` → Amazon S3 (음성 7일 Lifecycle 삭제) |
| **세션·상태 DB** | `StateStore` → `./workspace/state.db` (SQLite) | `StateStore` → Amazon DynamoDB |
| **LLM / Vision** | `SnowchatClient` → `mindlogic.ai` API (OpenAI 호환) | 동일 (AWS Secrets Manager 키 주입) |

---

## 2. 권장 디렉터리 구조

```text
career-ai-prototype/
├── .env.example                    # 환경변수 템플릿
├── run_local.bat                   # Windows 원클릭 실행 스크립트 (Backend + Frontend + Browser)
├── backend/
│   ├── main.py                     # FastAPI 진입점, CORS, 정적 파일 서빙
│   ├── config.py                   # pydantic-settings 기반 설정
│   ├── models/
│   │   └── schemas.py              # Pydantic 요청/응답 스키마
│   ├── adapters/
│   │   ├── school_api.py           # LocalMockSchoolAdapter / RemoteSchoolAdapter
│   │   ├── storage.py              # LocalStorageAdapter / S3StorageAdapter
│   │   └── snowchat_client.py      # SNOWCHAT(mindlogic.ai) 텍스트·멀티모달 스트리밍 클라이언트
│   ├── services/
│   │   ├── prompt_manager.py       # 4개 지침 MD 로드, 동적 조합, PII 분리 필터
│   │   ├── resume_builder.py       # 선택된 JSON 항목 → resume.md 자동 생성
│   │   ├── interview_engine.py     # 면접 라운드 상태 머신 (1R 3문항 / 2R 5문항 / 꼬리질문 카운트)
│   │   └── voice_service.py        # edge-tts(1R/2R 다중 화자) + faster-whisper 말버릇 분석기
│   ├── routers/
│   │   ├── school.py               # 학사 JSON 조회, resume.md 생성, SNOWWISE 공고 조회
│   │   ├── chat.py                 # A(경험발굴), B(작성코치), C(모의면접) 통합 SSE 채팅
│   │   ├── workspace.py            # MD 파일 CRUD, archive 백업, Diff 비교
│   │   ├── voice.py                # STT 전사+말버릇 분석, TTS 오디오 스트림, 비상 샘플 음성
│   │   └── demo.py                 # 3분 데모용 Checkpoint 상태 원클릭 로드 API
│   └── prompts/                    # 수정된 시스템 지침 MD 4종 배치
│       ├── ai_guardrails.md
│       ├── career_interviewer.md
│       ├── ai_role.md
│       └── mock_interviewer_rounds.md
├── mock_api/                       # 가상 내부 시스템 데이터셋
│   ├── student_profile.json        # 학적·장학·상벌·비교과 Mock JSON
│   ├── snowwise_jobs.json          # SNOWWISE 채용 공고 Mock JSON (텍스트형 + 이미지형)
│   ├── job_posters/
│   │   └── job_02_poster.png       # 클라우드브릿지 통이미지 채용 공고 포스터
│   └── demo_presets/               # 3분 데모 점프용 사전 생성 파일
│       ├── demo_experience_notes.md
│       ├── demo_cover_letter_ai_draft.md
│       └── demo_voice_transcript_sample.json
├── workspace/                      # 런타임 생성 파일 (학생별 MD, archive/, audio/)
└── frontend/                       # React + Vite + Tailwind + Lucide Icons
    └── src/
        ├── components/
        │   ├── DemoCheckpointBar.tsx   # 최상단 5단계 데모 점프 바
        │   ├── SchoolSyncPanel.tsx     # 학사/장학/상벌/비교과 체크박스 → resume.md
        │   ├── MarkdownEditorPane.tsx  # 우측 실시간 뷰어/편집기 + 글자 수 카운터 + 피드백 삭제
        │   ├── FactTracePanel.tsx      # 자소서 문장별 근거 카드 & 인과 경고 배지
        │   ├── SnowwiseModal.tsx       # SNOWWISE 공고 선택 팝업 (JSON/포스터 미리보기)
        │   ├── InterviewStage.tsx      # 1R(블루)/2R(다크·레드) 테마 전환 + 음성 녹음/TTS
        │   └── FeedbackDashboard.tsx   # 약점 진단 + 말버릇 차트 + 서류 역수정 바로가기
        └── pages/
            └── MainWorkspace.tsx
```

---

## 3. 개인정보(PII) 처리 및 지침 연동 정책

1. **허용 범위**: 학교 시스템 JSON에서 사용자가 체크해 연동한 **이름, 연락처(전화번호·이메일), 학적(학과·학년), 성적(평점)**은 `resume.md` 상단 프로필에 정상 표시 및 저장한다.
2. **LLM 전송 계층 분리 (보안 강화)**:
   - `resume.md` 파일 원문에는 이름·연락처·성적이 모두 저장된다.
   - 단, 백엔드 `prompt_manager.py`가 SNOWCHAT API로 컨텍스트를 보낼 때는 **전화번호·이메일 줄을 자동 마스킹(`[연락처 비공개]`)**하고, 면접·자소서에 필요한 **이름(호칭용), 학과, 성적, 장학·수상·비교과·경험 본문**만 전송한다.
   - 주민번호, 계좌번호, 상세 주소 등 불필요한 민감정보는 요구하거나 기록하지 않는다.
3. **프롬프트 인젝션 방어**:
   - `ai_guardrails.md` + 모드별 지침(`career_interviewer.md` / `ai_role.md` / `mock_interviewer_rounds.md`)을 반드시 `system` 역할 메시지에 고정한다.
   - 사용자 문서와 채용 공고 텍스트는 `<resume>`, `<experience_notes>`, `<cover_letter>`, `<job_posting>` XML 태그로 감싸 `user` 컨텍스트로 전달한다.

---

## 4. 백엔드 REST API 명세

### 4.1 학교 시스템 & SNOWWISE 연동 (`/api/school`)
- `GET /api/school/profile`: `student_profile.json` 반환 (학적·장학·상벌·비교과)
- `POST /api/school/build-resume`: 사용자가 체크한 항목 ID 목록을 받아 `workspace/{user_id}/resume.md` 생성 후 마크다운 반환
- `GET /api/school/jobs`: `snowwise_jobs.json` 공고 목록 반환 (팝업 UI용)
- `POST /api/school/jobs/{job_id}/analyze`:
  - `source_type == "json"`이면 JSON 세부 항목을 정형 요약
  - `source_type == "image"`이면 `job_02_poster.png`를 Base64로 인코딩해 **SNOWCHAT 멀티모달 API**에 전달, 공고 6개 항목(직무, 담당 업무, 자격 요건, 우대 사항, 제출 서류, 전형 절차)을 추출해 반환

### 4.2 통합 챗봇 & 상태 머신 (`/api/chat`)
- `POST /api/chat/stream` (Server-Sent Events 스트리밍)
  - Body: `{ "session_id": "...", "mode": "A_INTERVIEWER" | "B_COACH_A" | "B_COACH_B" | "C_MOCK_INTERVIEW", "message": "...", "voice_metrics": {...} }`
  - 백엔드 상태 머신(`interview_engine.py`)이 매 턴 `[현재 시스템 상태]` 블록을 `system` 프롬프트 하단에 주입한다.
    - 예: `현재 라운드: 2라운드(실무 면접관) | 현재 핵심 질문 번호: 2/5 | 현재 질문 꼬리질문 횟수: 1/2 | 강도: 기본(건조·회의적)`
  - C 챗봇 종료 시 `interview_log.md`와 `interview_feedback.md`를 파싱해 각각 S3/로컬에 저장하고, 프론트엔드 대시보드용 구조화 JSON을 함께 반환한다.

### 4.3 파일 워크스페이스 & 버전 백업 (`/api/workspace`)
- `GET /api/workspace/files`: 현재 세션의 MD 파일 목록 및 내용 조회
- `PUT /api/workspace/files/{filename}`: 학생이 편집기에서 수정한 MD 저장 (수정 전 기존 파일은 `archive/{filename}_{timestamp}.md`로 자동 백업)
- `POST /api/workspace/diff`: B 챗봇이 제안한 `experience_notes.md` 갱신본과 기존 원본의 라인별 Diff 반환 → 승인 모달에서 확정 시 반영

### 4.4 음성 STT/TTS & 말버릇 분석 (`/api/voice`)
- `POST /api/voice/tts`: 텍스트와 `role` (`hr_friendly` | `tech_skeptical`)을 받아 `edge-tts` MP3 스트림 반환
  - `hr_friendly`: `ko-KR-SunHiNeural` (속도 `+0%`, 부드러운 어조)
  - `tech_skeptical`: `ko-KR-InJoonNeural` (속도 `+5%`, 낮고 건조한 어조)
- `POST /api/voice/stt`: 브라우저 `MediaRecorder` WebM/WAV 오디오 업로드 → `faster-whisper` 실행
  - **핵심 옵션**: `initial_prompt="음, 어, 그니까, 약간, 저기, 뭐랄까, 사실은, 이제..."`, `word_timestamps=True`로 필러 워드(간투사) 삭제를 방지한다.
  - Python 후처리로 아래 정량 지표를 계산해 전사 텍스트와 함께 반환:
    - `filler_counts`: `{"음": 2, "어": 1, "약간": 2, "그니까": 1}`
    - `total_fillers`: 총 말버릇 횟수
    - `speech_rate_spm`: 분당 음절 수 (적정 범위: 300~380 음절/분)
    - `long_pauses`: 2.0초 이상 침묵 구간 횟수
- `GET /api/voice/demo-sample`: 발표장 마이크 장애 시 즉시 사용하는 `demo_voice_transcript_sample.json` 반환

### 4.5 3분 데모 점프 API (`/api/demo`)
- `POST /api/demo/load-checkpoint/{step}` (`step`: `1_resume` | `2_coach_trace` | `3_snowwise_job` | `4_interview_2r` | `5_feedback_dashboard`)
  - 각 단계에 필요한 사전 MD 파일과 세션 상태를 0.2초 만에 로드하여 발표 중 병목 없이 하이라이트 구간으로 즉시 이동한다.

---

## 5. SNOWCHAT (`mindlogic.ai`) 멀티모달 연동 규격

`.env` 파일에 API 주소와 키만 주입하면 동작하도록 OpenAI Python SDK 호환 방식으로 작성한다.

```ini
# .env.example
ENV=local
SNOWCHAT_BASE_URL=https://api.mindlogic.ai/v1   # 실제 교내 SNOWCHAT 엔드포인트로 교체
SNOWCHAT_API_KEY=your_snowchat_api_key_here
SNOWCHAT_TEXT_MODEL=gpt-4o-mini                 # 또는 학교 제공 모델명
SNOWCHAT_VISION_MODEL=gpt-4o                    # 포스터 이미지 분석용 멀티모달 모델명
STT_ENGINE=faster-whisper                       # faster-whisper | mock
WHISPER_MODEL_SIZE=small
```

- **텍스트 호출**: `client.chat.completions.create(model=SNOWCHAT_TEXT_MODEL, messages=[...], stream=True)`
- **이미지(포스터) 호출**: `user` 메시지의 `content` 배열에 `{"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64_img}"}}`를 포함하여 전송한다.
- **API 키 미설정 시 Fallback**: 데모 리허설 중 네트워크 장애나 키 미입력 상황에서도 UI가 죽지 않도록 `MOCK_LLM_FALLBACK=true` 옵션을 지원한다.

---

## 6. 프론트엔드 UX/UI 핵심 요구사항

1. **최상단 Demo Checkpoint Bar (토글로 숨김 가능)**
   - `[1. 학사연동·이력서]` → `[2. 팩트추적 자소서]` → `[3. SNOWWISE 공고]` → `[4. 2R 실무면접]` → `[5. 최종 리포트]`
2. **좌/우 Split View 레이아웃**
   - 좌측(50%): 챗봇 대화창 + 음성 녹음 버튼 + 숨김형 **[샘플 답변 입력]** 비상 버튼
   - 우측(50%): 탭 전환형 패널 (`이력서 MD` / `경험 원장` / `자소서+근거검증` / `공고 요약`)
3. **자소서 팩트 추적 UI (`FactTracePanel.tsx`)**
   - `ai_role.md`의 `## AI 피드백` 블록을 파싱해 **문장별 근거 표**를 인터랙티브 카드로 시각화한다.
   - 본문 문장을 클릭하면 연결된 `experience_notes.md`의 항목(`E01`, `E02`)이 하이라이트된다.
   - `확인되지 않은 인과·연결` 항목에는 **노란색 경고 배지(`인과 미확인`)**, `[확인 필요]` 항목에는 **주황색 배지(`사실 확인 필요`)**를 띄운다.
   - 편집기 하단에 **공백 포함 / 공백 제외 실시간 글자 수 카운터**와 **[AI 피드백 블록 원클릭 삭제]** 버튼을 제공한다.
4. **모의면접 테마 전환 (`InterviewStage.tsx`)**
   - **1라운드(인사 면접관)**: 밝은 블루/화이트 카드, 진행률 `Q1/3`, 친절한 아바타 및 부드러운 TTS
   - **2라운드(실무 면접관)**: 다크 슬레이트 + 레드 포인트 배너(`압박 검증 모드`), 진행률 `Q1/5`, 꼬리질문 카운터 배지, 건조한 TTS
   - 우측 하단에 실시간 **[강도 낮추기]** 버튼 및 **[면접 종료 및 리포트 생성]** 버튼 배치
5. **최종 입체 피드백 대시보드 (`FeedbackDashboard.tsx`)**
   - ① **가장 약했던 답변 TOP 카드** (약점 유형 태그: `근거 부족`, `팀/개인 혼동`, `공고 연결 약함`, `문서 불일치`)
   - ② **음성 말버릇 분석 카드** (필러 워드별 횟수 막대 그래프, 발화 속도 게이지, 하이라이트된 발화 원문)
   - ③ **서류 역수정 루프 카드** (이력서·자소서 수정 후보 항목 클릭 시 해당 MD 편집기로 바로 이동)
   - 상단 **[MD 원문 보기 / 다운로드]** 토글로 `interview_log.md`와 `interview_feedback.md` 원본 확인 가능

---

## 7. 로컬 실행 방법 (`run_local.bat`)

1. Python 가상환경 생성 및 `backend/requirements.txt` 설치 (`fastapi`, `uvicorn`, `openai`, `edge-tts`, `faster-whisper`, `python-multipart`, `pydantic-settings`, `aiosqlite`).
2. `frontend/`에서 `npm install`.
3. `.env`에 교내 `SNOWCHAT_API_KEY`와 `SNOWCHAT_BASE_URL` 입력.
4. `run_local.bat` 더블클릭 → 백엔드(`:8000`)와 프론트엔드(`:5173`) 자동 실행 후 기본 브라우저로 `http://localhost:5173` 오픈.
