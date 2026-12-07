import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Flame,
  Mic,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  StepForward,
  User,
  Volume2,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import type {
  ChatMessage,
  ExperienceEntry,
  InterviewState,
  JobPosting,
  VoiceSample,
} from '../types';

interface InterviewStageProps {
  botMode: 'Mock' | 'API';
  ensureConsent: () => Promise<boolean>;
  onInterviewComplete: () => void;
}

/**
 * Fact-grounded sample answers per question & follow-up turn for step-by-step demo playback.
 * Strictly based on student_profile.json, demo_experience_notes.md, and demo_voice_transcript_sample*.json.
 * Never fabricates unverified accuracy percentages or achievements.
 */
function getDemoAnswerForState(
  state: InterviewState | null,
  fallback1R?: string,
  fallback2R?: string
): string {
  if (!state) return fallback1R || '';
  const { round, question_no: q, followup_count: f } = state;

  if (round === 1) {
    if (q === 1 && f === 0) {
      return (
        fallback1R ||
        '음... 네, 처음에는 다른 서포터즈 활동처럼 학교 행사 후기를 주로 썼는데요. 어... 주변 비전공자 친구들이 과제할 때 파이썬 시각화 오류에서 자주 막힌다는 이야기를 듣고, 학부생 42명에게 설문을 받아 자주 겪는 오류 5가지를 시리즈로 제작했습니다.'
      );
    }
    if (q === 1 && f >= 1) {
      return '게시 1주일 뒤 조회수와 저장 수를 노션 표에 기록해 보면서, 추상적인 제목 대신 오류 메시지나 그래프 이름을 첫 장에 바로 배치하는 방식으로 구성을 바꿨습니다. 그 결과 시리즈 3편 평균 조회수가 기존 일반 홍보 글(약 180회) 대비 2.4배인 430회로 올라갔습니다.';
    }
    if (q === 2 && f === 0) {
      return '4인 팀에서 백엔드 API와 배포는 다른 팀원 2명이 맡았고, 저는 학사 공지 PDF에 표와 이미지가 많아 챗봇이 엉뚱한 날짜를 답하는 문제를 해결해야 한다고 판단해 데이터 수집과 전처리 역할을 맡았습니다.';
    }
    if (q === 2 && f >= 1) {
      return '오답 질문 25개를 유형별로 표에 정리해 백엔드 팀원들과 공유했고, 자주 틀리는 일정·공지 관련 프롬프트 문구부터 우선순위를 정해 함께 수정했습니다.';
    }
    if (q === 3 && f === 0) {
      return '데이터 분석 직무에 지원하려면 로컬 환경뿐 아니라 클라우드에서 데이터를 조회하는 흐름을 이해해야 한다고 생각해 2026년 1월 3주(36시간) AWS 부트캠프에 참여했습니다. 강사 가이드에 따라 S3, Lambda, Athena로 샘플 CSV 로그를 SQL로 조회하는 원리를 배웠습니다.';
    }
    return '실습 중 과금이 생길 수 있다는 안내를 듣고, 실습이 끝날 때마다 리소스 삭제 체크리스트를 직접 정리해 확인했습니다. 실무에서도 비용과 리소스를 꼼꼼히 점검하는 습관으로 이어가고 싶습니다.';
  }

  // Round 2 (Q4~Q8)
  if (q === 4 && f === 0) {
    return (
      fallback2R ||
      '음... 네, 그 해커톤에서 어... 저희 팀이 다 같이 정말 열심히 밤을 새우면서 만들었고요. 약간 처음에는 챗봇이 답변을 잘 못했는데, 그니까 제가 PDF 문서를 많이 정리하고 팀원들이랑 프롬프트를 계속 고쳐서 어... 결과적으로 되게 정확도가 많이 올라가서 최우수상을 받게 되었습니다. 음... 정확한 퍼센트는 지금 기억이 잘 안 나는데 체감상 훨씬 좋아졌습니다.'
    );
  }
  if (q === 4 && f === 1) {
    return '솔직히 말씀드리면 120건 중 표 깨짐이 심한 30건은 수작업으로 정리했고, 직접 작성한 Python 코드의 정확한 비중과 전·후 정답률 수치 기록은 현재 따로 보관하지 못했습니다.';
  }
  if (q === 4 && f >= 2) {
    return '확인된 수치가 없는데도 자소서에 "응답 정확도가 크게 향상되어 최우수상을 받았다"고 인과로 연결해 쓴 점이 부족했습니다. 인과를 빼고 제가 직접 한 전처리·오답 25개 분류 사실과 수상 사실을 분리해 수정하겠습니다.';
  }
  if (q === 5 && f === 0) {
    return '학교 수업과 AWS 부트캠프에서 샘플 CSV 로그를 SQL로 조회해 보았고, 해커톤에서 PDF 텍스트 정제를 일부 파이썬으로 다루었습니다. 다만 실제 대규모 서비스 로그를 SQL과 Pandas로 정제한 프로젝트는 아직 부족합니다.';
  }
  if (q === 5 && f >= 1) {
    return '해커톤에서는 표가 깨지거나 날짜가 누락된 문서를 예외 케이스로 분류해 수작업 정리 대상으로 분리했습니다. 해당 개인 커밋 내역은 현재 [확인 필요] 상태라 추후 정리해 보완하겠습니다.';
  }
  if (q === 6 && f === 0) {
    return '맞습니다. 2026년 1월 3주(36시간) 집중 교육에서 강사 가이드에 따라 S3, Lambda, Athena를 연결해 샘플 CSV를 SQL로 조회하는 실습을 완주했고, 아직 수료 이후 개인 프로젝트에 독립적으로 적용해 본 사례는 없습니다.';
  }
  if (q === 6 && f >= 1) {
    return 'S3에 저장된 파일을 별도 DB 서버 없이 Athena로 SQL 조회할 수 있는 서버리스 구조를 이해했습니다. 이력서에도 실무 구축이 아니라 3주 교육 실습 수료 수준임을 분명히 적겠습니다.';
  }
  if (q === 7 && f === 0) {
    return '서포터즈에서 학부생 42명 설문으로 가설을 세우고, 게시 1주일 뒤 조회수와 저장 수를 노션으로 추적하며 제목과 첫 장 구성을 개선해 시리즈 3편 평균 조회수 430회를 확인한 습관이 실험 설계와 닮아 있다고 생각합니다.';
  }
  if (q === 7 && f >= 1) {
    return '시리즈 3편이라는 작은 표본이었고 과제 시즌 같은 시기 변수까지 통제하지는 못했습니다. 실무에서는 표본 크기와 외부 변수 한계를 먼저 명시하고 실험을 설계하겠습니다.';
  }
  if (q === 8 && f === 0) {
    return '자소서 1문단의 "그 결과 응답 정확도가 크게 향상되어 28개 팀 중 최우수상을 받았습니다" 문장입니다. 확인되지 않은 정확도 향상 인과를 빼고 사실만 나열하도록 바로 고치겠습니다.';
  }
  return '해커톤 당시 작성한 Python 스크립트와 GitHub 커밋, 오답 25건 테스트 기록이 남아 있는지 원본 자료부터 확인하겠습니다.';
}

export const InterviewStage: React.FC<InterviewStageProps> = ({
  botMode,
  ensureConsent,
  onInterviewComplete,
}) => {
  const [job, setJob] = useState<JobPosting | null>(null);
  const [experiences, setExperiences] = useState<ExperienceEntry[]>([]);
  const [interviewState, setInterviewState] = useState<InterviewState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Pre-interview setup fields
  const [targetRole, setTargetRole] = useState('');
  const [selectedReqs, setSelectedReqs] = useState<string[]>([]);
  const [hardestExp, setHardestExp] = useState('');

  // Chat & voice mock UI state
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [voiceSample, setVoiceSample] = useState<VoiceSample | null>(null);
  const [isSpeakingMock, setIsSpeakingMock] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const loadAll = async () => {
    try {
      const [jobsRes, histRes, parsedRes] = await Promise.all([
        api.getJobs(),
        api.getChatHistory('interview'),
        api.getParsedCoverLetter(),
      ]);
      const chosenId = jobsRes.selected_job_id || '1081';
      const chosenJob =
        jobsRes.jobs.find((j) => j.job_id === chosenId) || jobsRes.jobs[0] || null;
      setJob(chosenJob);
      setExperiences(parsedRes.experiences || []);
      setMessages(histRes.messages || []);
      setInterviewState(histRes.interview_state);

      if (histRes.interview_state?.setup) {
        setTargetRole(histRes.interview_state.setup.target_role);
        setSelectedReqs(histRes.interview_state.setup.key_requirements);
        setHardestExp(histRes.interview_state.setup.hardest_experience);
      } else if (chosenJob) {
        setTargetRole(chosenJob.detail.role || chosenJob.position);
        const allReqs = [
          ...chosenJob.detail.qualifications,
          ...chosenJob.detail.preferred,
        ];
        setSelectedReqs(allReqs.slice(0, 2));
        if (parsedRes.experiences?.length) {
          setHardestExp(`${parsedRes.experiences[0].id} ${parsedRes.experiences[0].title}`);
        } else {
          setHardestExp('E01 교내 생성형 AI 캠퍼스 서비스 해커톤 최우수상 (RAG 학사 챗봇)');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '면접 정보를 불러오지 못했습니다.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (messages.length > 0 && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, streaming]);

  const requirementOptions = job
    ? [...job.detail.qualifications, ...job.detail.preferred]
    : [];

  const toggleRequirement = (req: string) => {
    if (selectedReqs.includes(req)) {
      setSelectedReqs(selectedReqs.filter((r) => r !== req));
    } else if (selectedReqs.length < 2) {
      setSelectedReqs([...selectedReqs, req]);
    } else {
      setSelectedReqs([selectedReqs[1], req]);
    }
  };

  const handleResetToRound1Setup = async () => {
    setError('');
    try {
      const res = await api.resetInterview();
      setInterviewState(res.interview_state);
      setMessages([]);
      setVoiceSample(null);
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '면접 초기화 실패');
    }
  };

  const sendInterviewTurn = async (
    text: string,
    action?: string,
    attachVoiceMetrics?: VoiceSample | null
  ) => {
    const allowed = await ensureConsent();
    if (!allowed) {
      setError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }

    setError('');
    setStreaming(true);

    // Immediately switch UI theme & header when starting Round 1 or Round 2
    if (action === 'start_round1') {
      setInterviewState((prev) =>
        prev
          ? { ...prev, status: 'round1', round: 1, question_no: 1, followup_count: 0 }
          : prev
      );
    } else if (action === 'next_round') {
      setInterviewState((prev) =>
        prev
          ? { ...prev, status: 'round2', round: 2, question_no: 4, followup_count: 0 }
          : prev
      );
      setVoiceSample(null);
    }

    const displayUserMsg =
      text.trim() ||
      (action === 'start_round1'
        ? ''
        : action === 'next_round'
        ? '다음'
        : action === 'lower_intensity'
        ? '강도를 낮춰 주세요'
        : action === 'end_interview'
        ? '종료'
        : '');

    // On start_round1, show ONLY the interviewer's opening Q1 bubble so conversation starts cleanly turn by turn
    if (action === 'start_round1') {
      setMessages([{ role: 'assistant', content: '' }]);
    } else {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: displayUserMsg },
        { role: 'assistant', content: '' },
      ]);
    }
    setInput('');

    await streamChat(
      {
        bot_type: 'interview',
        message:
          displayUserMsg ||
          '면접 설정을 마쳤습니다. 1라운드를 바로 시작해 주세요.',
        action,
        voice_metrics: attachVoiceMetrics?.voice_metrics,
      },
      {
        onMeta: (meta) => {
          if (meta.interview_state) setInterviewState(meta.interview_state);
        },
        onDelta: (chunk) => {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { ...last, content: last.content + chunk };
            }
            return copy;
          });
        },
        onDone: (payload) => {
          setStreaming(false);
          if (payload.interview_state) {
            setInterviewState(payload.interview_state);
          }
        },
        onError: (msg) => {
          setStreaming(false);
          setError(msg);
          setMessages((prev) => prev.slice(0, -1));
        },
      }
    );
  };

  const handleStartFromSetup = async () => {
    if (!targetRole.trim() || selectedReqs.length !== 2 || !hardestExp.trim()) {
      setError(
        '지원 직무(한 줄), 중요 요건 2개, 설명하기 가장 어려운 경험 1개를 모두 선택해 주세요.'
      );
      return;
    }
    setError('');
    try {
      const res = await api.setupInterview({
        target_role: targetRole.trim(),
        key_requirements: selectedReqs,
        hardest_experience: hardestExp.trim(),
      });
      setInterviewState(res.interview_state);
      setMessages([]);
      setVoiceSample(null);
      // Always start at Round 1 immediately after setup (only Q1 appears first!)
      await sendInterviewTurn('', 'start_round1');
    } catch (err) {
      setError(err instanceof Error ? err.message : '면접 설정 저장 실패');
    }
  };

  const handleMockRecordClick = async () => {
    const roundNo: 1 | 2 = interviewState?.round === 2 ? 2 : 1;
    try {
      const sample = await api.getVoiceSample(roundNo);
      setVoiceSample(sample);
      // Use question-matched fact-grounded demo answer so every turn feels realistic
      const contextualAnswer = getDemoAnswerForState(
        interviewState,
        roundNo === 1 ? sample.raw_transcript_verbatim : undefined,
        roundNo === 2 ? sample.raw_transcript_verbatim : undefined
      );
      setInput(contextualAnswer);
    } catch (err) {
      setError(err instanceof Error ? err.message : '샘플 음성 데이터를 불러오지 못했습니다.');
    }
  };

  // One-click step-by-step turn progression for smooth demo recording
  const handleStepNextTurn = async () => {
    if (streaming || !interviewState) return;
    if (interviewState.status === 'round1_done') {
      await sendInterviewTurn('다음', 'next_round');
      return;
    }
    const roundNo: 1 | 2 = interviewState.round === 2 ? 2 : 1;
    let sampleToAttach = voiceSample;
    if (!sampleToAttach || sampleToAttach.round !== roundNo) {
      try {
        sampleToAttach = await api.getVoiceSample(roundNo);
        setVoiceSample(sampleToAttach);
      } catch {
        // proceed without voice sample if fetch fails
      }
    }
    const answerText =
      input.trim() ||
      getDemoAnswerForState(
        interviewState,
        roundNo === 1 ? sampleToAttach?.raw_transcript_verbatim : undefined,
        roundNo === 2 ? sampleToAttach?.raw_transcript_verbatim : undefined
      );
    await sendInterviewTurn(answerText, undefined, sampleToAttach);
  };

  const handleMockPlayTts = () => {
    setIsSpeakingMock((v) => !v);
    if (!isSpeakingMock) {
      setTimeout(() => setIsSpeakingMock(false), 2500);
    }
  };

  const status = interviewState?.status || 'not_started';
  const isSetupView = status === 'not_started' || status === 'setup_done';
  const isRound2 =
    interviewState?.round === 2 && status !== 'not_started' && status !== 'setup_done';

  // Pre-Interview Setup Screen (always shown first before Round 1 starts)
  if (isSetupView) {
    return (
      <div className="max-w-5xl mx-auto p-4 space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 bg-blue-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">모의면접 사전 설정 (1라운드부터 시작)</h2>
              <p className="text-xs text-blue-200 mt-0.5">
                공고 요약을 확인하고 3가지 항목을 선택하면 1라운드(친절한 인사 면접관 Q1) 첫 질문부터 한 턴씩 진행됩니다.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                botMode === 'API'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                  : 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
              }`}
            >
              면접 챗봇: {botMode}
            </span>
          </div>

          <div className="p-6 space-y-6">
            {job && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-900">
                    선택 공고 요약: {job.company} — {job.position}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    {job.source_type === 'image'
                      ? '포스터 텍스트 샘플 데이터'
                      : 'SNOWISE 샘플 데이터'}
                  </span>
                </div>
                <p className="text-slate-600">
                  <strong>담당 업무:</strong> {job.detail.responsibilities.join(' / ')}
                </p>
                <p className="text-slate-600">
                  <strong>전형 절차:</strong> {job.detail.process}
                </p>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1.5">
                1. 지원 직무 (한 줄)
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="예: 주니어 데이터 분석가 (신입)"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-bold text-slate-800">
                  2. 공고에서 가장 중요하다고 보는 요건 2개 선택
                </label>
                <span
                  className={`text-xs font-bold ${
                    selectedReqs.length === 2 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {selectedReqs.length} / 2 선택됨
                </span>
              </div>
              <div className="space-y-2">
                {requirementOptions.map((req, idx) => {
                  const checked = selectedReqs.includes(req);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleRequirement(req)}
                      className={`w-full text-left p-3 rounded-xl border text-xs transition-all flex items-start gap-2.5 ${
                        checked
                          ? 'bg-blue-50 border-blue-600 text-blue-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          checked ? 'text-blue-600' : 'text-slate-300'
                        }`}
                      />
                      <span>{req}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-2">
                3. 면접에서 설명하기 가장 어려울 것 같은 경험 1개 선택
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(experiences.length > 0
                  ? experiences.map((e) => `${e.id} ${e.title}`)
                  : [
                      'E01 교내 생성형 AI 캠퍼스 서비스 해커톤 최우수상 (RAG 학사 챗봇)',
                      'E02 SSStar SW/AI 콘텐츠 서포터즈 2기 활동',
                      'E03 AWS 클라우드 아키텍처 및 데이터 파이프라인 부트캠프',
                    ]
                ).map((label) => {
                  const active = hardestExp === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setHardestExp(label)}
                      className={`p-3 rounded-xl border text-left text-xs transition-all ${
                        active
                          ? 'bg-indigo-50 border-indigo-600 text-indigo-950 font-bold ring-1 ring-indigo-300'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-2 flex items-center justify-between flex-wrap gap-3 border-t border-slate-100">
              <div className="text-xs text-slate-500">
                ※ 시간 제한 없이 문항 수(1R 3문항 → 2R 5문항)로만 한 턴씩 진행됩니다.
              </div>
              <button
                type="button"
                disabled={streaming}
                onClick={handleStartFromSetup}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-sm shadow-sm"
              >
                <span>1라운드 인사 면접 시작하기</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Active Interview Screen (Round 1 Blue / Round 2 Dark-Red)
  const qNum = interviewState?.question_no || 1;
  const followupCount = interviewState?.followup_count || 0;
  const maxFollowups = isRound2 ? 2 : 1;

  return (
    <div
      className={`min-h-[calc(100vh-110px)] transition-colors duration-300 ${
        isRound2 ? 'bg-slate-950 text-slate-100' : 'bg-blue-50/50 text-slate-900'
      }`}
    >
      <div className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Main Interview Chat Area */}
        <div className="lg:col-span-8 flex flex-col">
          <div
            className={`rounded-2xl border shadow-lg overflow-hidden flex flex-col ${
              isRound2
                ? 'bg-slate-900 border-red-900/60'
                : 'bg-white border-blue-200'
            }`}
          >
            {/* Round Header */}
            <div
              className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${
                isRound2
                  ? 'bg-gradient-to-r from-slate-900 via-red-950 to-slate-900 border-b border-red-900/60'
                  : 'bg-gradient-to-r from-blue-700 to-sky-600 text-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    isRound2
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                      : 'bg-white/20 text-white'
                  }`}
                >
                  {isRound2 ? <Flame className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-bold text-sm sm:text-base text-white">
                      {isRound2
                        ? '2라운드 · 실무 면접관 (건조·팩트 검증)'
                        : '1라운드 · 인사 면접관 (친절·경험 맥락)'}
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        botMode === 'API'
                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                          : 'bg-white/20 text-white'
                      }`}
                    >
                      {botMode}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-white/85 mt-0.5 flex-wrap">
                    <span>
                      진행:{' '}
                      <strong>
                        {isRound2
                          ? `Q${qNum}/8 (실무 ${Math.max(1, qNum - 3)}/5)`
                          : `Q${qNum}/3`}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      꼬리질문: <strong>{followupCount}/{maxFollowups}</strong>
                    </span>
                    <span>·</span>
                    <span>강도: {interviewState?.intensity}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleMockPlayTts}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    isRound2
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                  }`}
                  title="면접관 음성 재생 UI (실제 TTS 미구현 — 향후 연동)"
                >
                  {isSpeakingMock ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isSpeakingMock ? '재생 중(UI)' : '음성 재생'}</span>
                  <span className="text-[10px] opacity-75">(향후 연동)</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetToRound1Setup}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    isRound2
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                  }`}
                  title="설정을 다시 하고 1라운드부터 새로 시작합니다"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>1R부터 다시 시작</span>
                </button>
              </div>
            </div>

            {/* Chat Messages (revealed one turn at a time) */}
            <div
              ref={chatScrollRef}
              className={`p-5 h-[430px] overflow-y-auto space-y-4 ${
                isRound2 ? 'bg-slate-950/60' : 'bg-slate-50/50'
              }`}
            >
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'assistant' && (
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isRound2
                          ? 'bg-red-900/60 text-red-300 border border-red-700/50'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
                      m.role === 'user'
                        ? isRound2
                          ? 'bg-red-700 text-white'
                          : 'bg-blue-700 text-white'
                        : isRound2
                        ? 'bg-slate-800 border border-slate-700 text-slate-100'
                        : 'bg-white border border-blue-100 text-slate-800 shadow-sm'
                    }`}
                  >
                    {m.content || (streaming ? '...' : '')}
                  </div>
                  {m.role === 'user' && (
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isRound2 ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {error && (
              <div className="mx-4 my-2 p-3 rounded-xl bg-red-950/90 border border-red-500 text-xs text-red-100 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-300" />
                <span>{error}</span>
              </div>
            )}

            {/* Round 1 Done -> Start Round 2 Banner */}
            {status === 'round1_done' && (
              <div className="mx-4 my-3 p-4 rounded-xl bg-gradient-to-r from-slate-900 to-red-950 text-white border border-red-700/60 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm">1라운드 인사 면접이 완료되었습니다!</div>
                  <p className="text-xs text-red-200 mt-0.5">
                    버튼을 누르면 2라운드 실무 면접관(Q4~Q8)으로 전환됩니다.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={streaming}
                  onClick={() => sendInterviewTurn('다음', 'next_round')}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Flame className="w-4 h-4" />
                  <span>2라운드 시작</span>
                </button>
              </div>
            )}

            {/* Completed Banner */}
            {status === 'completed' && (
              <div className="mx-4 my-3 p-4 rounded-xl bg-emerald-900/90 text-white flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold">
                  모의면접이 종료되어 `interview_log.md`와 `interview_feedback.md`가 생성되었습니다.
                </div>
                <button
                  type="button"
                  onClick={onInterviewComplete}
                  className="px-4 py-2 rounded-xl bg-white text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>5. 최종 리포트 보기</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Input + Step-by-step Demo Controls */}
            <div
              className={`p-4 border-t space-y-3 ${
                isRound2 ? 'bg-slate-900 border-slate-800' : 'bg-white border-blue-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={streaming || status === 'completed' || status === 'round1_done'}
                  onClick={handleMockRecordClick}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors shrink-0 disabled:opacity-40 ${
                    isRound2
                      ? 'bg-red-950/60 border-red-700 text-red-200 hover:bg-red-900/60'
                      : 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                  }`}
                  title="녹음(샘플): 현재 질문에 맞는 샘플 답변을 입력창에 채우고 말버릇 분석을 표시합니다"
                >
                  <Mic className="w-4 h-4" />
                  <span>녹음</span>
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && status !== 'round1_done') {
                      e.preventDefault();
                      if (input.trim()) sendInterviewTurn(input, undefined, voiceSample);
                    }
                  }}
                  disabled={streaming || status === 'completed' || status === 'round1_done'}
                  placeholder={
                    status === 'round1_done'
                      ? '위의 [2라운드 시작] 버튼을 눌러 주세요'
                      : '직접 답변 입력 후 전송하거나, [다음 대화 진행] 버튼을 클릭해 한 턴씩 진행하세요...'
                  }
                  className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm outline-none ${
                    isRound2
                      ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-400 focus:border-red-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                  }`}
                />

                <button
                  type="button"
                  disabled={
                    streaming ||
                    status === 'completed' ||
                    status === 'round1_done' ||
                    !input.trim()
                  }
                  onClick={() => sendInterviewTurn(input, undefined, voiceSample)}
                  className={`p-2.5 rounded-xl text-white disabled:opacity-40 ${
                    isRound2 ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-700 hover:bg-blue-800'
                  }`}
                  title="입력한 답변 전송"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {/* Click-by-click demo step button */}
                <button
                  type="button"
                  disabled={streaming || status === 'completed'}
                  onClick={handleStepNextTurn}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm disabled:opacity-40 transition-colors ${
                    isRound2
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  <StepForward className="w-4 h-4" />
                  <span>
                    {status === 'round1_done'
                      ? '2라운드 시작 (실무 면접관)'
                      : '다음 대화 한 턴 진행'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={streaming || status === 'completed'}
                    onClick={() => sendInterviewTurn('강도를 낮춰 주세요', 'lower_intensity')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      isRound2
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>강도 낮추기</span>
                  </button>
                  <button
                    type="button"
                    disabled={streaming || status === 'completed'}
                    onClick={() => sendInterviewTurn('종료', 'end_interview')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>면접 종료</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Voice Sample & Filler Analysis UI + Current Setup Summary */}
        <div className="lg:col-span-4 space-y-4">
          <section
            className={`rounded-2xl border p-4 space-y-3 ${
              isRound2
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-blue-200 text-slate-900 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-rose-500" />
                음성 발화 · 말버릇 분석
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-500 text-[10px] font-bold">
                샘플 데이터
              </span>
            </div>

            {!voiceSample ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-400/40 text-center space-y-2">
                <p className="text-xs opacity-75 leading-relaxed">
                  실제 STT/TTS는 미구현이며 UI 모양과 샘플 분석을 제공합니다. 좌측의{' '}
                  <strong>[녹음 (샘플)]</strong> 또는 <strong>[다음 대화 한 턴 진행]</strong>을
                  누르면 현재 <strong>{isRound2 ? '2라운드' : '1라운드'}</strong> 샘플 답변과
                  말버릇 분석 결과가 표시됩니다.
                </p>
                <button
                  type="button"
                  onClick={handleMockRecordClick}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    isRound2
                      ? 'bg-red-700 hover:bg-red-800 text-white'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isRound2 ? '2라운드' : '1라운드'} 샘플 답변 불러오기</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-medium text-amber-500">
                  {voiceSample.notice}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div
                    className={`p-2.5 rounded-xl ${
                      isRound2 ? 'bg-slate-800' : 'bg-slate-50 border border-slate-200'
                    }`}
                  >
                    <div className="text-[10px] opacity-70">발화 속도</div>
                    <div className="font-bold text-sm mt-0.5">
                      {voiceSample.voice_metrics.speech_rate_spm}
                    </div>
                    <div className="text-[10px] opacity-70">음절/분</div>
                  </div>
                  <div
                    className={`p-2.5 rounded-xl ${
                      isRound2 ? 'bg-slate-800' : 'bg-slate-50 border border-slate-200'
                    }`}
                  >
                    <div className="text-[10px] opacity-70">총 말버릇</div>
                    <div className="font-bold text-sm text-rose-500 mt-0.5">
                      {voiceSample.voice_metrics.total_fillers}회
                    </div>
                    <div className="text-[10px] opacity-70">간투사</div>
                  </div>
                  <div
                    className={`p-2.5 rounded-xl ${
                      isRound2 ? 'bg-slate-800' : 'bg-slate-50 border border-slate-200'
                    }`}
                  >
                    <div className="text-[10px] opacity-70">긴 침묵</div>
                    <div className="font-bold text-sm mt-0.5">
                      {voiceSample.voice_metrics.long_pauses_count}회
                    </div>
                    <div className="text-[10px] opacity-70">2초 이상</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold opacity-80">
                    말버릇 빈도 ({voiceSample.round}라운드 샘플)
                  </div>
                  {Object.entries(voiceSample.voice_metrics.filler_counts).map(([word, count]) => (
                    <div key={word} className="flex items-center gap-2 text-[11px]">
                      <span className="w-12 font-semibold">"{word}"</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-500/20 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{ width: `${Math.min(100, count * 35)}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-bold">{count}회</span>
                    </div>
                  ))}
                </div>

                <div
                  className={`p-3 rounded-xl text-[11px] leading-relaxed ${
                    isRound2 ? 'bg-slate-800 text-slate-200' : 'bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="font-bold mb-1">샘플 전사 원문</div>
                  <p>{voiceSample.raw_transcript_verbatim}</p>
                </div>
              </div>
            )}
          </section>

          {interviewState?.setup && (
            <section
              className={`rounded-2xl border p-4 space-y-2 text-xs ${
                isRound2
                  ? 'bg-slate-900 border-slate-800 text-slate-200'
                  : 'bg-white border-blue-200 text-slate-700 shadow-sm'
              }`}
            >
              <h3 className="font-bold text-xs uppercase tracking-wider opacity-80">
                현재 면접 설정
              </h3>
              <div>
                <span className="opacity-70">지원 직무:</span>{' '}
                <strong>{interviewState.setup.target_role}</strong>
              </div>
              <div>
                <span className="opacity-70">핵심 요건 2개:</span>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {interviewState.setup.key_requirements.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
              <div>
                <span className="opacity-70">가장 어려운 경험:</span>{' '}
                <strong>{interviewState.setup.hardest_experience}</strong>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
