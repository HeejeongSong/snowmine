# SNOWMINE 개발 수정 명세: 공고 우선 흐름 (공고 선택, 역량 분석, 자소서, 면접)

작성일: 2026-12-11
상태: 초안 (구현 전 검토용)
기준 코드: C:\Dev\snowmine (2026-12-11 시점 파일 확인)

## 1. 변경 요약

현재 흐름
1. 학사연동, 이력서, 경험 인터뷰 (`SchoolSyncPanel`)
2. 팩트추적 자소서: 강점 분석(coach_a) + 자소서 코칭(coach_b) (`FactTracePanel`)
3. SNOWISE 공고 선택과 6개 항목 요약 (`SnowwisePanel`)
4. 모의면접 (`InterviewStage`)
5. 최종 리포트 (`FeedbackDashboard`)

변경 후 흐름
1. 학사연동, 이력서, 경험 인터뷰 (변경 없음)
2. SNOWISE 공고 선택, 공고 역량 분석 (`SnowwisePanel` 확장, 신규 산출물 `job_analysis.md`)
3. 팩트추적 자소서: 강점 분석 + 역량 갭 진단 + 자소서 코칭 (`FactTracePanel` 수정)
4. 모의면접 (같은 공고, 같은 역량 분석 사용)
5. 최종 리포트 (변경 없음)

핵심 아이디어
- 공고를 먼저 정하고 공고의 역량을 분석한 뒤, 2번 챗봇(B)이 그 역량과 관련해 자소서에 쓸 만한 경험이 있는지 묻는다.
- 강점은 공고와 무관하게 경험 근거에서 먼저 도출하고, 그다음 공고 역량과 대조한다. 공고에 끼워 맞추는 방향을 막기 위해서다.
- 근거가 없는 역량은 "없음"을 정상 답변으로 받는다. AI가 예시 경험을 만들어 주거나 압박하지 않는다.
- 새로 나온 사실은 기존 승인 카드를 거쳐 `experience_notes.md`에 반영한다. 반영 여부와 서술은 학생이 확정한다.

## 2. 흐름 재검토 결과 (코드 기준 문제점)

| 번호 | 확인한 사실 | 문제 | 대응 |
|---|---|---|---|
| P1 | `chat.py`의 `_gather_context_docs`가 선택 공고가 없으면 기본값 `"1081"`을 사용한다 (`progress.get("selected_job_id") or "1081"`) | 새 순서에서는 공고 미선택으로 자소서 단계에 들어올 수 있고, 그러면 모르는 사이 1081 기준으로 코칭이 진행된다 | 기본값 제거, 공고 미선택과 분석 미승인 상태는 자소서 챗봇 호출을 막는 게이트 추가 (5.2) |
| P2 | 현재 SnowwisePanel의 "6개 핵심 요건"은 `snowwise_jobs.json`의 구조화 필드를 화면에 나열한 것이며 LLM 분석이 아니다 | "역량" 단위 분석(공고 근거 문구, 비중)은 현재 존재하지 않는다 | B 챗봇에 공고 분석 모드를 추가하고 결과를 `job_analysis.md`로 승인 저장 (4장) |
| P3 | `select_job`(school.py)은 `target.md`를 다시 쓰고 완료된 면접만 초기화한다 | 공고를 바꿔도 이전 공고 기준의 분석과 자소서가 남는다 | 공고 변경 시 분석 승인 상태를 무효화하고 경고 표시 (5.2) |
| P4 | `ApproveDocRequest.filename`은 `experience_notes.md`, `strengths.md`, `resume.md`만 허용한다 | 새 파일을 승인 저장할 수 없다 | Literal에 `job_analysis.md` 추가 (프론트 `approveDoc` 타입도 동일) |
| P5 | `extract_approval_doc`은 코드블록에서 키워드로 대상 문서를 판별한다 (`strengths.md`는 "강점", `experience_notes.md`는 "## E01" 등) | `job_analysis.md` 블록에 해당 키워드가 들어가면 잘못 분류될 수 있다 | `job_analysis.md` 템플릿에서 "강점", "# 경험 상세 기록", "## E01", "## AI 피드백" 문자열 사용 금지, 항목 ID는 `J01` 형식 사용 (역량 ID를 `C01`로 하면 챗봇 C와 혼동) |
| P6 | 단계 번호가 여러 곳에 하드코딩되어 있다: `App.tsx`, `DemoCheckpointBar.tsx`의 `STEPS`, `demo.py`의 `load_checkpoint`, `ResumeChoiceModal`의 `STEP_NAMES`, `FactTracePanel`의 "3단계 SNOWISE 공고로 이동" 문구 | 2번과 3번을 바꿀 때 한 곳이라도 빠지면 화면과 체크포인트가 어긋난다 | 변경 대상 목록을 6장에 명시 |
| P7 | 저장된 진행 상태(`progress.current_step`)의 의미가 바뀐다 | 기존 세션을 이어서 열면 엉뚱한 화면으로 간다 | 시연용이므로 `workspace/state.db`를 초기화하거나 읽을 때 2와 3을 교환 매핑 |
| P8 | `demo.py`의 `load_checkpoint`는 step 2 이상에서 자소서 프리셋을, step 4 이상에서 기본 공고(1081)를 만든다 | 새 번호 체계에서는 공고가 자소서보다 먼저 있어야 한다 | 번호 기준 재배치, 공고 분석 프리셋 추가 (6장) |
| P9 | 인터뷰 사전 설정(`InterviewSetupRequest`)에서 학생이 공고 자격요건과 우대사항 중 핵심 요건 2개를 직접 고른다 | 이제 분석 결과가 있으므로 중복 입력이다 | (P2 우선순위) 분석 상위 역량을 기본 선택지로 제공 |
| P10 | 공고는 3건이 있다 (1079, 1080, 1081) | mock 모드에서 `job_analysis`를 챗봇 응답으로 만들려면 공고별 스크립트가 필요하다 | 공고별 mock 문서 3개 작성 (6장) |

결론: 흐름 자체에는 구조적인 문제가 없고, 위 항목만 처리하면 안전하게 바꿀 수 있다.

## 3. 산출물 정의: `job_analysis.md`

저장 위치: 학생 워크스페이스(`storage`), 승인 후 저장 (기존 `/api/workspace/approve-doc`).

```markdown
# 공고 역량 분석 (job_analysis.md)

## 공고 정보
- 공고번호: 1081
- 기업: ...
- 직무: ...

## 역량
### J01. [역량명]
- 비중: 높음
- 공고 근거: [자격 요건] "공고 원문의 짧은 구절"
- 확인 질문: 이 역량과 관련해 떠오르는 경험이 있나요?

### J02. [역량명]
- 비중: 보통
- 공고 근거: [우대 사항] "공고 원문의 짧은 구절"
- 확인 질문: ...

## 공고에서 확인되지 않은 항목
- (공고에 없는 정보는 추정하지 않고 여기에 적는다)
```

작성 규칙
- 역량은 최대 6개, 공고에 근거가 있는 것만 쓴다. 일반적인 직군 상식으로 역량을 추가하지 않는다.
- `비중`은 `높음` / `보통` / `낮음` 중 하나. 기준: 자격 요건에 있거나 담당 업무에서 반복되면 높음, 우대 사항이면 보통, 한 번만 언급되면 낮음.
- `공고 근거`에는 구분(담당 업무 / 자격 요건 / 우대 사항 / 기타)과 원문의 짧은 구절을 적는다.
- 금지 문자열: "강점", "# 경험 상세 기록", "## E01", "## AI 피드백" (P5).
- 합격 가능성과 학생 평가는 쓰지 않는다.

## 4. 챗봇 지침 수정 (Studio에 넣는 md)

### 4.1 B 챗봇 (`02_cover_letter_chatbot_prompt.md`)

1. 모드 추가: `B_JOB_ANALYSIS (공고 역량 분석)`. 입력 프로토콜의 모드 목록과 섹션 구분에 반영한다.
2. 입력 태그 추가: `<job_analysis>` (3장 형식). 기존 인젝션 방어 문구의 태그 목록에도 추가한다.
3. 새 섹션 "공고 역량 분석 모드":
   - `<job_posting>`만 근거로 3장 템플릿을 코드블록 하나로 출력한다.
   - 코드블록 바깥에는 "화면의 저장 카드에서 확인하고 승인해 주세요" 안내만 쓴다.
   - 대화는 하지 않는다. 학생 입력이 오면 "역량 분석은 승인 카드에서 진행합니다"로 안내한다.
4. 실습 A(`B_COACH_A`) 2단계 수정:
   - 강점은 지금처럼 `<experience_notes>`에서 먼저 도출한다. (공고를 보고 강점을 만들지 않는다)
   - 강점 확정 후 코드블록 바깥에 "공고 역량 갭 표"를 추가한다.

     | 역량 | 근거 경험 | 상태 | 다음 행동 |
     |---|---|---|---|
     | J01 역량명 | E02 | 근거 있음 / 근거 약함 / 근거 없음 | 위치 안내 또는 확인 질문 |

   - 기존 "지원 직무 맞춤 resume.md 개선안"은 `<job_analysis>`의 역량 기준으로 쓴다. 문장 예시는 제공하지 않는다. (현재 규칙 유지)
5. 실습 B(`B_COACH_B`) 수정:
   - 소재 선택 단계: 문항 해석과 함께 관련 역량(J번호)과 경험(E번호)을 연결해 제안한다.
   - 소재 질문 단계: `근거 없음` 또는 `근거 약함` 역량 중 비중 높은 순으로 최대 3~4개를 역량당 한 질문으로 묻는다. "없다", "기억나지 않는다"를 정상 답변으로 받고 예시 경험을 만들어 주지 않는다. 경험이 있다고 답하면 기존 Q1~Q8 흐름으로 사실을 확인한다.
   - 새로 확인된 사실은 기존 6단계(경험 기록 갱신) 규칙대로 E 번호를 이어서 저장 카드로 보낸다.
   - 초안의 문장별 근거 블록에 "근거 경험 E번호"와 함께 "관련 공고 역량 J번호"를 적는다.
6. 파서 호환 규칙(기존 코드블록 헤더 규칙)은 그대로 유지한다. 새로 추가하는 표와 안내문은 코드블록 바깥에 둔다.

### 4.2 C 챗봇 (`03_interview_chatbot_prompt.md`)

1. 입력 태그에 `<job_analysis>` 추가.
2. 질문 설계 근거: 질문의 "질문 근거"와 약점 유형 `공고 요건 연결 약함` 판단에 `job_analysis`의 J 번호를 인용할 수 있게 한다.
3. 로그 템플릿의 `질문 근거`에 `공고 역량: J01` 항목을 선택적으로 추가한다. 파서가 읽는 고정 헤더는 바꾸지 않는다.

### 4.3 A 챗봇

변경 없음.

## 5. 백엔드 수정

### 5.1 수정 파일 목록

| 파일 | 수정 내용 |
|---|---|
| `models/schemas.py` | `ApproveDocRequest.filename` Literal에 `"job_analysis.md"` 추가 |
| `adapters/state_store.py` | `default_user_progress`에 `job_analysis_confirmed: False`, `job_analysis_job_id: None` 추가 |
| `routers/workspace.py` | `approve_document`에서 `job_analysis.md` 승인 시 `job_analysis_confirmed=True`, `job_analysis_job_id=선택 공고 ID`로 갱신. 파싱 조회 API 추가 (아래) |
| `routers/school.py` | `select_job`에서 공고가 바뀌면 `job_analysis_confirmed=False`로 되돌림 (기존 파일은 삭제하지 않고 다음 승인 때 아카이브로 덮어쓴다) |
| `routers/chat.py` | 5.2 참고 |
| `adapters/chatbot_client.py` | `build_context_xml`의 `tag_order`에 `job_analysis` 추가 (`job_posting` 뒤) |
| `services/doc_parser.py` | `extract_approval_doc`에 `job_analysis.md` 규칙 추가, `parse_job_analysis` 추가 |
| `services/interview_engine.py` | `generate_mock_cover_letter_reply`(348행 부근)가 `sub_mode == "job"`을 처리하도록 확장하고, 선택 공고 ID를 인자로 받게 함 |
| `routers/demo.py` | `load_checkpoint` 재배치 (6장) |
| `mock_api/llm_mock/cover_letter_mock.json` | `job_analysis` 키 추가, `coach_a`와 `coach_b` 스크립트에 J 번호 문구 반영 |
| `mock_api/demo_presets/` | 공고별 `demo_job_analysis_1079.md`, `_1080.md`, `_1081.md` 추가 |

### 5.2 `chat.py` 세부

1. `_gather_context_docs`
   - `selected_job_id`가 없을 때의 `"1081"` 기본값을 제거한다.
   - `job_analysis.md`는 `job_analysis_confirmed`가 참이고 `job_analysis_job_id == selected_job_id`일 때만 읽어 `docs["job_analysis"]`로 넣는다. `cover_letter`와 `interview` 봇 모두 해당한다.
2. 모드 분기
   - 현재 `sub_mode`는 `coach_a`가 아니면 모두 coach_b로 처리된다. `sub_mode == "job"`을 추가하고 세 방향으로 나눈다.
   - 시스템 상태 블록: 모드를 `B_JOB_ANALYSIS (공고 역량 분석)`으로, 선택 공고 ID를 추가한다. coach_a/coach_b 상태에는 `공고 분석 확인 여부`를 추가한다.
3. 게이트 (기존 개요 미확인 게이트와 같은 방식으로 `HTTPException(400)`)
   - `bot_type == "cover_letter"`이고 `sub_mode`가 `coach_a` 또는 `coach_b`인데 `selected_job_id`가 없으면: "공고를 먼저 선택해 주세요."
   - 공고는 있으나 `job_analysis_confirmed`가 거짓이면: "공고 역량 분석을 먼저 승인해 주세요."
   - 이 게이트는 mock 모드에서도 동일하게 동작시킨다.
4. 후처리
   - `sub == "job"`일 때 `extract_approval_doc(full_reply, "job_analysis.md")` 결과를 `pending_approval = {"filename": "job_analysis.md", "content": ...}`로 반환한다.
   - mock 모드에서는 선택 공고 ID로 `cover_letter_mock.json`의 `job_analysis` 문서를 응답으로 쓴다.
5. `/api/workspace/job-analysis` (신규 GET)
   - `parse_job_analysis` 결과(`items`: id, name, weight, evidence, question, `job_id`, `confirmed`)를 반환한다. 기존 `/parse-cover-letter`와 같은 방식이다.

### 5.3 `doc_parser.py` 세부

- `extract_approval_doc`: `expected_type == "job_analysis.md"`일 때 코드블록에 `# 공고 역량 분석`이 있는 블록을 반환한다. 다른 문서 판별 규칙과 충돌하지 않도록 판별 순서를 `job_analysis.md`를 먼저 검사하게 한다.
- `parse_job_analysis(md)`: `### J\d+\.` 헤더 단위로 이름, 비중, 공고 근거, 확인 질문을 추출한다. 파싱 실패 시 원문 텍스트를 보존하고 `parse_success=False`로 반환한다. (기존 `parse_interview_outputs`와 같은 방식)

## 6. 프론트엔드 수정

| 파일 | 수정 내용 |
|---|---|
| `App.tsx` | 단계 순서 변경: 1 SchoolSync, 2 SnowwisePanel, 3 FactTracePanel, 4 InterviewStage, 5 FeedbackDashboard. SnowwisePanel에 `botMode(cover_letter)`, `ensureConsent`, `onGoNext(자소서로)`를 전달 |
| `components/DemoCheckpointBar.tsx` | `STEPS` 라벨과 순서: `2. SNOWISE 공고·역량`, `3. 팩트추적 자소서` |
| `components/ResumeChoiceModal.tsx` | `STEP_NAMES` 갱신 |
| `components/SnowwisePanel.tsx` | 6개 항목 요약 아래에 "공고 역량 분석" 영역 추가: [역량 분석 실행] 버튼 (동의 확인 후 `streamChat`, `sub_mode: "job"`) → 결과가 승인 카드로 표시 → 학생 확인 후 `approveDoc("job_analysis.md")` → 역량 목록(이름, 비중, 공고 근거) 표시 → [이 공고로 자소서 작성하기] 활성화. 기존 [이 공고로 모의면접 설정하기] 버튼은 제거 |
| `components/FactTracePanel.tsx` | 상단에 선택 공고 칩과 역량 요약 표시, 진입 시 공고 미선택 또는 분석 미승인이면 안내 배너와 2단계로 돌아가는 버튼, `onGoNext` 문구를 "4단계 모의면접으로"로 수정 |
| `components/InterviewStage.tsx` | `jobsRes.selected_job_id \|\| '1081'` 기본값 제거 (선택 공고가 없으면 안내), (P2) 핵심 요건 2개 선택지를 `job_analysis` 상위 역량으로 우선 제공 |
| `api/client.ts` | `approveDoc` 파일명 타입에 `job_analysis.md` 추가, `getJobAnalysis()` 추가 |
| `types/index.ts` | `JobAnalysisItem`, `JobAnalysis` 타입 추가 |

`demo.py` `load_checkpoint` 재배치 (새 번호 기준)
- step >= 3: 선택 공고가 없으면 기본 공고(1081) 선택과 `target.md` 생성, 공고별 `job_analysis` 프리셋 저장과 `job_analysis_confirmed=True` 설정. 자소서 AI 초안 프리셋 생성도 이 조건으로 옮긴다.
- step == 2: 공고를 선택하지 않은 상태 유지 (현재 step 3의 동작을 이동).
- step >= 4: 확정 자소서(`cover_letter_draft.md`) 프리셋 생성 (현재와 동일).
- 경험 기록과 이력서 프리셋은 step >= 2 조건 유지.

## 7. 확인 기준 (수용 시험)

1. 로그인 직후 step 2에서 공고를 선택하고 [역량 분석 실행]을 누르면 승인 카드가 나타나고, 승인 전에는 자소서 단계로 이동할 수 없다.
2. 승인 후 `job_analysis.md`가 저장되고 역량 목록이 화면에 표시된다.
3. 공고를 선택하지 않고 자소서 챗봇을 호출하면 400 오류와 안내 문구가 나온다. (mock과 API 모두)
4. 공고를 바꾸면 분석 승인 상태가 해제되고 자소서 단계에서 재분석 안내가 나온다.
5. coach_a 출력에 역량 갭 표가 나타나고 강점 코드블록의 파서 호환은 유지된다.
6. coach_b에서 근거 없는 역량에 대해 역량당 한 질문이 나오고, "없음" 답변 후 다음으로 넘어간다.
7. 새로 확인된 사실은 승인 카드를 거쳐 `experience_notes.md`에 E 번호 이어서 저장된다.
8. 모의면접(C)이 같은 공고와 `job_analysis`를 받아 질문한다.
9. 체크포인트 바로 step 3과 step 4로 점프해도 공고, 분석, 자소서 프리셋이 채워진다.
10. mock 모드로 전 구간 시연이 가능하다.

## 8. 우선순위

- P0 (흐름이 성립하는 최소 범위): 단계 재배치(6장), 게이트와 기본값 제거(5.2), `job_analysis` 생성과 승인(3장, 5장, 6장 SnowwisePanel), 컨텍스트 주입, B 지침의 공고 분석 모드, mock 데이터
- P1: coach_a 역량 갭 표, coach_b 소재 및 질문 단계 개편, 공고 변경 처리, FactTracePanel 안내 배너
- P2: 인터뷰 핵심 요건 선택지 자동 제공, 분석 결과에서 학생이 항목을 제거하거나 수정, 공고 없는 학생을 위한 직군 일반 경로(직군 역량 기준표)

## 9. 결정 필요 사항

1. 공고 분석을 B의 모드로 둘지 별도 챗봇(네 번째)으로 둘지. 이 명세는 B 모드로 가정했다. B 지침이 길어져 Studio에서 불편하면 분리를 검토한다.
2. 이번 범위를 공고 1개 기준으로 한정할지. 현재 자소서 파일이 하나(`cover_letter_draft.md`)라 다중 공고 지원은 이번 범위에서 제외한다.
3. 공고 변경 시 기존 자소서 초안 처리: 경고만 표시할지, 개요 확인 상태까지 초기화할지. 이 명세는 경고만 표시하는 것을 권장한다.
4. 공고 없는 학생(진로 탐색 단계) 경로 제공 여부.
5. 기존 저장 세션 처리: 데이터베이스 초기화 또는 단계 번호 변환.

## 10. 관련 작업과의 조율

- 음성(STT, TTS)과 영상 지표 기능은 별도 작업이다. 이번 확인 시점에 `routers/voice.py`의 `/api/voice/stt`, `services/voice_service.py`, `hooks/useVoiceRecorder.ts` 등이 이미 코드에 존재한다. 프로젝트의 `snowmine-voice-video-plan.md`는 이 구현 이전에 작성된 계획이므로 현재 코드와 차이가 있을 수 있다.
- `InterviewStage.tsx`는 두 작업이 모두 수정하는 파일이다 (이 명세는 공고 기본값 제거와 선택지 변경만). 작업 순서를 정하거나 같은 브랜치에서 병합 충돌에 유의한다.
- 이 명세는 코드를 수정하지 않았다. 구현은 별도 지시 후 진행한다.
