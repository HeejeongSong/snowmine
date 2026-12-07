# Antigravity 원샷 빌드 작업 지시서

아래 "준비"를 마친 뒤 "복사용 작업 지시 프롬프트"를 Antigravity 채팅창에 붙여넣어 실행합니다.

## 준비

1. 로컬 작업 폴더에 다음 파일을 넣습니다. `mock_dataset` 폴더 안의 파일도 함께 넣습니다.
   - `SPEC.md`, `SYSTEM_OVERVIEW.md`
   - `ai_guardrails.md`, `career_interviewer.md`, `ai_role.md`, `mock_interviewer_rounds.md`
   - `student_profile.json`, `snowwise_jobs.json`, `job_02_poster.png`
   - `demo_experience_notes.md`, `demo_cover_letter_ai_draft.md`, `demo_voice_transcript_sample.json`
2. `original_prompts_backup` 폴더와 이전 버전의 시작 프롬프트는 넣지 않습니다.
3. Python 3.11 이상과 Node.js가 설치되어 있어야 합니다.
4. 실제 API 키는 프롬프트나 채팅창에 붙여넣지 않고, 구현 후 로컬 `.env` 파일에 직접 입력합니다.

## 복사용 작업 지시 프롬프트

````text
현재 폴더의 `SPEC.md`, `SYSTEM_OVERVIEW.md`, 지침 MD 4개(`ai_guardrails.md`, `career_interviewer.md`, `ai_role.md`, `mock_interviewer_rounds.md`), 가상 데이터셋(`student_profile.json`, `snowwise_jobs.json`, `job_02_poster.png`, `demo_experience_notes.md`, `demo_cover_letter_ai_draft.md`, `demo_voice_transcript_sample.json`)을 모두 먼저 읽어줘. 하위 폴더에 있으면 하위 폴더에서 찾아줘.

그 다음 내 로컬 Windows PC에서 실행할 풀스택 웹 프로토타입(FastAPI 백엔드 + React/Vite/Tailwind 프론트엔드)을 구현해 줘.

[우선순위]
이 지시서의 내용이 `SPEC.md`, `SYSTEM_OVERVIEW.md` 등 다른 문서와 다르면 이 지시서를 따라줘.

[범위]
- 학교 내부 시스템(로그인/SSO, 학사, SNOWWISE)은 아직 연동할 수 없으므로 모두 Mock으로 처리해.
- AWS 배포 코드는 만들지 마. AWS 구성은 향후 목표야.
- 음성 기능(STT, TTS, 마이크 녹음)은 실제로 구현하지 마. `edge-tts`, `faster-whisper`는 설치하지 마.
- 시연은 녹화 영상으로 제출해. 네트워크 장애 대비는 고려하지 않아도 돼.
- 시연과 대화에 시간 제한을 두지 마. 타이머를 만들지 말고 문항 수로만 진행을 제한해. 다른 문서의 "3분", "180초" 조건은 무시해.

[요구사항 1. 폴더 정리]
지침 MD 4개는 `backend/prompts/`로, 가상 데이터셋은 `mock_api/`, `mock_api/job_posters/`, `mock_api/demo_presets/`로 `SPEC.md` 구조에 맞게 배치해.

[요구사항 2. 어댑터 패턴]
학교 API(`adapters/school_api.py`), 파일 저장(`adapters/storage.py`), 상태 저장(`adapters/state_store.py`)을 인터페이스로 분리해. 이번에는 로컬 구현(Mock JSON, `./workspace`, SQLite)만 만들어.

[요구사항 3. 로그인 화면]
- 앱의 첫 화면은 학번과 비밀번호를 입력하는 로그인 화면이야.
- 학번 `2456789`와 가상의 비밀번호를 미리 입력해 두고, 비밀번호는 마스킹(`type="password"`) 처리해.
- SSO가 없는 Mock 로그인이야. 로그인 버튼을 누르면 다음 화면으로 넘어가. 비밀번호는 저장하거나 로그에 남기지 마.
- 로그인 전에는 다른 화면에 접근할 수 없게 해.
- `student_profile.json`의 `student_id`를 `2456789`로 바꿔.

[요구사항 4. 챗봇 API 연동]
챗봇마다 API 주소가 달라. 팩트 추적 자소서와 모의면접(실무면접)은 각각의 챗봇 API를 호출해. 호출 형태는 다음과 같아.

```python
import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["BAZE_API_KEY"],
    base_url="https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/58xxx",
)

resp = client.chat.completions.create(
    model="chatbot",  # ignored by the server; the chatbot's configured model is used
    messages=[
        {"role": "user", "content": "Hello"},
    ],
)
print(resp.choices[0].message.content)
```

- 챗봇 지침은 서버의 각 챗봇에 이미 등록되어 있어. 지침 MD를 `system` 메시지로 다시 보내지 말고, 대화 내용과 필요한 자료(이력서, 경험 원장, 공고, 현재 라운드와 문항 번호)만 보내.
- 서버가 이전 대화를 기억한다고 가정하지 말고, 호출할 때마다 필요한 대화 이력을 `messages`에 담아.
- 경험 발굴 챗봇도 만들어. `1. 학사연동·이력서` 단계에서 이력서 생성 후 대화할 수 있게 해.
- 그 밖의 AI 기능(공고 포스터 분석, 최종 리포트 등)은 Mock 데이터로 처리해.
- API는 백엔드에서만 호출하고, 키를 프론트엔드 코드나 저장소에 넣지 마.
- 전화번호와 이메일은 API로 보내기 전에 마스킹해.
- `SPEC.md`의 `SNOWCHAT_*` 설정은 사용하지 마.

[요구사항 5. .env와 Mock 모드]
- 아래 내용으로 `.env.example`과 `.env`를 만들고, `.env`는 `.gitignore`에 추가해.

```ini
# 아래 값은 가상의 데이터. 실제 값으로 바꾸면 해당 챗봇은 API를 호출함
BAZE_API_KEY=mock-api-key

# 경험 발굴 챗봇
EXPERIENCE_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-experience
# 팩트 추적 자소서 챗봇
COVER_LETTER_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-cover-letter
# 모의면접 챗봇 (1라운드, 2라운드 공통)
INTERVIEW_BASE_URL=https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-interview

# 챗봇마다 키가 다를 때만 입력 (비워 두면 BAZE_API_KEY 사용)
EXPERIENCE_API_KEY=
COVER_LETTER_API_KEY=
INTERVIEW_API_KEY=
```

- 챗봇별로 판단해. 키가 비어 있거나 `mock-`으로 시작하거나, 주소의 챗봇 ID가 `mock-`으로 시작하면 외부 호출 없이 Mock 응답을 사용해. 그렇지 않으면 실제 API를 호출해. 코드 수정 없이 `.env` 변경과 백엔드 재시작만으로 전환되어야 해.
- Mock 응답은 `mock_api/llm_mock/`에 챗봇별 파일로 만들어. 가상 학생과 선택한 공고에 맞는 내용으로, 실제 대화처럼 순서대로 한 글자씩 표시해. 자료에 없는 성과나 수치는 지어내지 마.
- 실제 API 호출이 실패하면 Mock으로 조용히 바꾸지 말고 화면에 오류를 알려줘.
- 설정 확인을 위해 챗봇 화면에 `Mock` 또는 `API` 표시를 작게 보여줘.
- 실제 API는 스트리밍을 지원하지 않으면 전체 응답을 받아 표시하게 해.

[요구사항 6. 데모 UI]
- 로그인 후 상단에 5단계 `DemoCheckpointBar`를 배치해: `1. 학사연동·이력서` → `2. 팩트추적 자소서` → `3. SNOWWISE 공고` → `4. 모의면접` → `5. 최종 리포트`
- 자소서 화면: 문장 클릭 시 원본 경험(`E01`, `E02`) 하이라이트, `인과 미확인`/`확인 필요` 경고 배지, 실시간 글자 수 카운터, AI 피드백 블록 원클릭 삭제.
- 모의면접 화면: 항상 1라운드가 먼저 보여야 해. 1라운드(블루, 친절한 인사 면접관, 핵심 질문 3개)를 마치면 2라운드(다크·레드, 건조한 실무 면접관, 핵심 질문 5개)로 전환해. 꼬리질문은 핵심 질문당 최대 2개야.
- 음성: 녹음 버튼, 면접관 음성 재생 버튼, 말버릇 분석 화면은 모양만 보여줘. 녹음 버튼을 누르면 `demo_voice_transcript_sample.json`의 샘플 답변과 분석 결과를 표시하고, "샘플 데이터"라고 적어 줘. 필요하면 샘플 데이터를 더 만들어.
- 최종 리포트: 약점 진단 카드, 말버릇 빈도 막대 차트(샘플), 이력서·자소서 수정 위치 바로가기.

[요구사항 7. 실행 검증]
패키지를 설치하고 백엔드(8000)와 프론트엔드(5173)를 실제로 실행해. Mock 상태에서 로그인부터 5개 단계까지 브라우저에서 직접 확인한 뒤, `run_local.bat`와 `README.md`(실행 방법, `.env`에 실제 API를 입력하는 방법)를 만들어 줘.
````
