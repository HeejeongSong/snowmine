# 공고 우선 흐름: Antigravity 작업 단위 프롬프트

기준 문서: docs/snowmine-job-first-flow-dev-spec.md (이하 "명세")
사용 방법: 아래 작업을 번호 순서대로 하나씩 에이전트에 전달하고, 각 작업이 끝나면 결과를 확인한 뒤 다음 작업으로 넘어간다. 작업마다 새 브랜치 또는 같은 브랜치의 별도 커밋으로 나누는 것을 권장한다.

## 공통 지침 (모든 작업 앞에 붙인다)

```
이 저장소는 FastAPI(backend) + React(frontend) 프로젝트이다.
docs/snowmine-job-first-flow-dev-spec.md 를 먼저 끝까지 읽고, 지정한 작업 범위만 수정한다.

규칙
- 명세에 없는 리팩터링, 파일 이동, 의존성 추가를 하지 않는다.
- 음성/영상 관련 파일은 수정하지 않는다: backend/routers/voice.py, backend/services/voice_service.py, frontend/src/hooks/*, frontend/src/utils/voiceMetricsStore.ts. InterviewStage.tsx는 작업에서 지정한 부분만 수정한다.
- 커밋과 푸시는 하지 않는다. 수정한 파일 목록과 변경 요약만 보고한다.
- 기존 동작(mock 모드 시연, 체크포인트 점프)을 깨지 않는다.
- 불확실한 부분은 추측해서 구현하지 말고 질문으로 남긴다.
```

## 작업 1. 백엔드 P0 (스키마, 상태, 게이트, 컨텍스트, 파서)

```
명세 2장(P1, P3, P4, P5), 3장, 5장을 구현한다.

1) backend/models/schemas.py: ApproveDocRequest.filename Literal 에 "job_analysis.md" 추가.
2) backend/adapters/state_store.py: default_user_progress 에 job_analysis_confirmed(False), job_analysis_job_id(None) 추가.
3) backend/routers/workspace.py: approve_document 에서 filename 이 job_analysis.md 이면 progress 에 job_analysis_confirmed=True, job_analysis_job_id=현재 selected_job_id 를 저장.
   GET /api/workspace/job-analysis 신규: parse_job_analysis 결과(items, job_id, confirmed, parse_success)를 반환.
4) backend/routers/school.py: select_job 에서 선택 공고가 기존 job_analysis_job_id 와 다르면 job_analysis_confirmed=False 로 변경. 파일은 삭제하지 않는다.
5) backend/adapters/chatbot_client.py: build_context_xml 의 tag_order 에 "job_analysis" 를 job_posting 뒤에 추가.
6) backend/services/doc_parser.py:
   - extract_approval_doc 에 expected_type == "job_analysis.md" 규칙 추가("# 공고 역량 분석" 이 포함된 코드블록). 다른 문서 판별보다 먼저 검사.
   - parse_job_analysis(md) 추가: "### J\d+\." 단위로 id, name, weight, evidence, question 추출. 실패 시 원문 보존, parse_success=False.
7) backend/routers/chat.py:
   - _gather_context_docs: selected_job_id 없을 때의 "1081" 기본값 제거. job_analysis.md 는 job_analysis_confirmed 가 참이고 job_analysis_job_id == selected_job_id 일 때만 docs["job_analysis"] 로 추가(cover_letter, interview 모두).
   - sub_mode == "job" 분기 추가(모드 라벨 "B_JOB_ANALYSIS (공고 역량 분석)"). 후처리에서 extract_approval_doc(..., "job_analysis.md") 결과를 pending_approval 로 반환.
   - coach_a/coach_b 에 시스템 상태 항목 "공고 분석 확인 여부" 추가.
   - 게이트: cover_letter 의 coach_a/coach_b 호출 시 selected_job_id 가 없으면 400 "공고를 먼저 선택해 주세요.", job_analysis_confirmed 가 거짓이면 400 "공고 역량 분석을 먼저 승인해 주세요." (mock 모드 포함). 기존 개요 미확인 게이트와 같은 방식.
8) backend/services/interview_engine.py: generate_mock_cover_letter_reply 가 sub_mode "job" 과 선택 공고 ID(job_id 인자)를 처리하도록 확장. 응답은 mock_api/llm_mock/cover_letter_mock.json 의 "job_analysis"[job_id] 문서를 코드블록으로 반환.

완료 기준: 명세 7장 1~4번이 백엔드 단독(curl 또는 테스트)으로 확인된다. 변경한 파일과 새 API 응답 예시를 보고한다.
```

## 작업 2. mock 데이터와 프리셋

```
명세 3장 형식으로 공고별 job_analysis 프리셋을 만든다.

1) mock_api/demo_presets/demo_job_analysis_1079.md, _1080.md, _1081.md 생성. mock_api/snowwise_jobs.json 의 각 공고(detail.responsibilities, qualifications, preferred)에 있는 문구만 근거로 사용하고, 역량은 공고당 4~6개, 일반론 추가 금지. 금지 문자열: "강점", "# 경험 상세 기록", "## E01", "## AI 피드백". 항목 ID 는 J01 형식.
2) mock_api/llm_mock/cover_letter_mock.json: 최상위에 "job_analysis": { "1079": "...", "1080": "...", "1081": "..." } 추가(값은 각 프리셋과 같은 내용을 마크다운 코드블록 문자열로).
3) coach_a.resume_improvement_guide 에 역량 갭 표(역량, 근거 경험, 상태, 다음 행동)를 추가하고, coach_b 의 materials, questions 문구가 J 번호와 역량 이름을 언급하도록 수정. 기존 키 구조와 파서가 읽는 코드블록 헤더는 바꾸지 않는다.
4) backend/routers/demo.py load_checkpoint 재배치(명세 6장 하단): step>=3 에서 선택 공고가 없으면 1081 선택, target.md 생성, job_analysis 프리셋 저장, job_analysis_confirmed=True 및 job_analysis_job_id 설정. 자소서 AI 초안 프리셋 생성은 step>=3 조건으로 이동. step==2 는 공고 미선택 상태 유지. 경험 기록과 이력서 프리셋은 step>=2 유지.

완료 기준: 체크포인트 3, 4 로 점프해도 공고, 분석, 자소서 프리셋이 채워진다(명세 7장 9번).
```

## 작업 3. 프론트엔드 P0 (단계 재배치와 공고 분석 UI)

```
명세 2장(P6, P7), 6장을 구현한다. 작업 1이 완료되어 API가 존재한다고 가정한다.

1) frontend/src/App.tsx: 단계 순서를 1 SchoolSyncPanel, 2 SnowwisePanel, 3 FactTracePanel, 4 InterviewStage, 5 FeedbackDashboard 로 변경. SnowwisePanel 에 botMode(session.bot_modes.cover_letter), ensureConsent, onGoNext(3단계로)를 전달. FactTracePanel 의 onGoNext 는 4단계로.
2) frontend/src/components/DemoCheckpointBar.tsx: STEPS 라벨/순서를 "2. SNOWISE 공고·역량", "3. 팩트추적 자소서" 로 변경.
3) frontend/src/components/ResumeChoiceModal.tsx: STEP_NAMES 갱신.
4) frontend/src/api/client.ts: approveDoc 파일명 타입에 'job_analysis.md' 추가, getJobAnalysis() 추가. frontend/src/types/index.ts: JobAnalysisItem, JobAnalysis 타입 추가.
5) frontend/src/components/SnowwisePanel.tsx: 6개 항목 요약 아래에 "공고 역량 분석" 영역 추가.
   - [역량 분석 실행] 버튼: ensureConsent 후 streamChat(bot_type 'cover_letter', sub_mode 'job') 호출.
   - 응답의 pending_approval(job_analysis.md)을 승인 카드로 표시하고, 학생이 승인하면 approveDoc('job_analysis.md') 호출.
   - 승인 후 역량 목록(이름, 비중, 공고 근거)을 표시하고 [이 공고로 자소서 작성하기] 버튼 활성화. 기존 "이 공고로 모의면접 설정하기" 버튼은 제거.
   - 공고를 다시 선택하면 분석 영역을 초기 상태로 되돌린다.
6) frontend/src/components/FactTracePanel.tsx: 상단에 선택 공고 칩과 역량 요약 표시. 공고 미선택 또는 분석 미승인이면 안내 배너와 2단계로 돌아가는 버튼(새 prop) 표시. "3단계 SNOWISE 공고로 이동" 문구를 "4단계 모의면접으로"로 수정.
7) frontend/src/components/InterviewStage.tsx: jobsRes.selected_job_id || '1081' 기본값 제거(선택 공고가 없으면 2단계로 안내). 그 외는 수정하지 않는다.

완료 기준: 명세 7장 1, 2, 4, 9번을 화면에서 확인한다. npm 빌드와 타입 검사가 통과해야 한다.
```

## 작업 4. 챗봇 지침 (Studio에 입력하는 md)

```
명세 4장을 backend/prompts/deploy/02_cover_letter_chatbot_prompt.md 와 03_interview_chatbot_prompt.md 에 반영한다. 파일을 새로 만들지 말고 기존 파일을 직접 수정한다.

02 (B):
- 모드 목록에 B_JOB_ANALYSIS 추가, 입력 태그에 <job_analysis> 추가(인젝션 방어 태그 목록 포함).
- "공고 역량 분석 모드" 섹션 추가: 명세 3장 템플릿을 코드블록 하나로 출력, <job_posting> 문구만 근거, 최대 6개 역량, 일반론 금지, 금지 문자열 준수, 코드블록 바깥에는 승인 안내 한 줄만.
- 실습 A 2단계: 강점은 <experience_notes> 에서 먼저 도출, 강점 확정 후 코드블록 바깥에 역량 갭 표 출력. 기존 "지원 직무 맞춤 resume.md 개선안"은 <job_analysis> 기준으로 서술. 문장 예시 금지 유지.
- 실습 B: 소재 선택 단계에서 J 번호와 E 번호 연결 제안, 소재 질문 단계에서 근거 없음/약함 역량 중 비중 높은 순 3~4개를 역량당 한 질문으로 묻기. "없다/기억나지 않는다"를 정상 답변으로 처리하고 예시 경험을 만들지 않는다. 새 사실은 기존 6단계 규칙으로 저장 카드 전달. 초안의 문장별 근거 블록에 관련 공고 역량 J 번호 추가.
- 기존 파서 호환 규칙(고정 헤더, 코드블록 규칙)은 변경하지 않는다.

03 (C):
- 입력 태그에 <job_analysis> 추가, 질문 근거와 약점 유형 "공고 요건 연결 약함" 판단에 J 번호를 인용할 수 있게 한다. 로그 템플릿의 질문 근거에 선택 항목으로 "공고 역량: J01" 추가. 파서가 읽는 고정 헤더는 변경하지 않는다.

완료 기준: 두 파일에서 변경한 부분을 diff 로 보고한다. 글자 수가 늘어난 양도 함께 보고한다.
```

## 작업 5. P1 (공고 변경 처리와 마무리)

```
명세 8장 P1 항목을 구현한다.
- 공고 변경 시 progress 에 cover_letter_stale 플래그를 두고, FactTracePanel 에 "공고가 변경되었습니다. 역량 분석을 다시 승인해 주세요" 경고 배너 표시(자소서 파일은 삭제하지 않음).
- 기존 세션 처리: workspace/state.db 초기화 방법을 README 에 안내하거나, progress.current_step 읽을 때 구 번호 2와 3을 교환하는 임시 변환 중 하나를 선택해 구현(어느 쪽을 택했는지 보고).
- 명세 7장 전체(10개 항목)를 mock 모드에서 순서대로 점검한 결과를 표로 보고한다.
```

## 작업 순서와 확인 지점

1. 작업 1 완료 후: API가 단독으로 동작하는지(공고 미선택 400, 승인 저장, 파싱 조회) 직접 확인
2. 작업 2 완료 후: 체크포인트 점프 확인
3. 작업 3 완료 후: 화면에서 흐름 전체 확인 (mock 모드)
4. 작업 4는 코드와 독립적이므로 병행 가능. 완료 후 Studio 지침 입력란에 반영하고 테스트 대화로 파서 형식(코드블록, J 번호)을 확인
5. 작업 5로 마무리하고 수용 시험을 모두 통과시킨다
