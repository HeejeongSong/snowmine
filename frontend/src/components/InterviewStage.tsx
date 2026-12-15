import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  StepForward,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import { MarkdownMessage } from './MarkdownMessage';
import { useMirrorCamera } from '../hooks/useMirrorCamera';
import { TTS_RATE_OPTIONS, useTTS } from '../hooks/useTTS';
import { MAX_RECORDING_SEC, RecordedAudioResult, useVoiceRecorder } from '../hooks/useVoiceRecorder';
import type {
  ChatMessage,
  ExperienceEntry,
  InterviewState,
  JobAnalysis,
  JobPosting,
  VoiceMetrics,
  VoiceMetricsAggregate,
  VoiceSample,
} from '../types';
import {
  aggregateVoiceMetrics,
  buildVoiceMetricsAggregate,
  clearVoiceMetricsStore,
  getStoredVoiceMetrics,
  saveQuestionVoiceMetric,
} from '../utils/voiceMetricsStore';

interface InterviewStageProps {
  botMode: 'Mock' | 'API';
  studentId?: string;
  ensureConsent: () => Promise<boolean>;
  onGoToJobStep?: () => void;
  onInterviewComplete: () => void;
  onOpenDocAttach?: () => void;
}

interface LiveVoiceDisplay {
  round: '1R' | '2R';
  questionId: string;
  transcript: string;
  durationSec: number;
  metrics: VoiceMetrics;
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

  // Round 2 (Q4~Q8) — realistic interview answers grounded in verified facts
  if (q === 4 && f === 0) {
    return (
      fallback2R ||
      '음... 네, 그 해커톤에서 어... 저희 팀이 다 같이 정말 열심히 밤을 새우면서 만들었고요. 약간 처음에는 챗봇이 답변을 잘 못했는데, 그니까 제가 PDF 문서를 많이 정리하고 팀원들이랑 프롬프트를 계속 고쳐서 어... 결과적으로 되게 정확도가 많이 올라가서 최우수상을 받게 되었습니다. 음... 정확한 퍼센트는 지금 기억이 잘 안 나는데 체감상 훨씬 좋아졌습니다.'
    );
  }
  if (q === 4 && f === 1) {
    return '120건 전체 텍스트 추출은 팀원과 함께 파이썬 스크립트로 돌렸고, 그중 표가 깨져서 날짜가 밀린 30건은 제가 직접 열어 수작업으로 정리했습니다. 다만 무박 2일 본선 일정이라 오답 25개를 수정한 뒤 데모 시연에서 정상 응답을 확인하는 수준으로 마쳤고, 전·후 정답률을 별도 표로 집계해 두지는 못했습니다.';
  }
  if (q === 4 && f >= 2) {
    return '맞습니다. 백엔드 구현과 배포를 맡은 팀원들의 기여가 컸고, 제 전처리만으로 수상했다고 보기는 어렵습니다. 다만 심사 질의응답에서 실제 학사 일정 질문에 오답이 줄어든 데모 시연이 좋은 반응을 얻었고, 제가 담당한 표 깨짐 문서 정비와 오답 25건 분류가 그 기반이 되었다고 생각합니다.';
  }
  if (q === 5 && f === 0) {
    return '대규모 서비스 로그를 다룬 실무 프로젝트는 아직 없습니다. 다만 학교 수업과 AWS 부트캠프에서 샘플 CSV 로그를 SQL로 집계·조회해 보았고, 해커톤에서는 PDF 텍스트 정제와 예외 문서 분류를 파이썬과 수작업으로 병행했습니다.';
  }
  if (q === 5 && f === 1) {
    return '해커톤 공지 데이터에서는 신청 마감일이나 대상 학년처럼 핵심 필드가 누락되거나 표 셀이 밀린 문서를 우선 예외 대상으로 분류했습니다. 그런 문서는 자동 추출 결과만 믿지 않고 원문 PDF와 대조해 형식을 맞춘 뒤 다시 넣었습니다.';
  }
  if (q === 5 && f >= 2) {
    return '최종 발표 슬라이드와 정리한 오답 목록은 보관하고 있지만, 당시 팀 저장소에서 제가 수정한 전처리 스크립트 커밋 내역은 따로 정리해 두지 않아 지금 바로 보여드리기는 어렵습니다. 향후 개인 작업 이력을 GitHub에 체계적으로 정리할 계획입니다.';
  }
  if (q === 6 && f === 0) {
    return '네, 2026년 1월 3주(36시간) 집중 교육에서 강사 가이드에 따라 S3, Lambda, Athena를 연결해 샘플 CSV를 SQL로 조회하는 실습을 완주했고, 아직 수료 이후 개인 프로젝트에 독립적으로 구축해 본 경험은 없습니다.';
  }
  if (q === 6 && f === 1) {
    return '일반 RDB는 서버를 상시 띄우고 테이블에 데이터를 적재해야 하지만, S3와 Athena 조합은 별도 DB 서버를 운영하지 않고도 객체 스토리지에 쌓인 대용량 로그를 필요할 때 SQL로 바로 조회할 수 있다는 점이 달랐습니다.';
  }
  if (q === 6 && f >= 2) {
    return '데이터 양이 커졌을 때 파티셔닝과 컬럼 기반 포맷을 어떻게 설계해야 쿼리 비용과 속도를 줄일 수 있는지 아직 실전 경험이 부족합니다. 다만 실습 때도 과금을 막으려고 리소스 정리 체크리스트를 만들어 관리했던 만큼, 실무에서는 팀의 기존 쿼리 패턴과 비용 기준부터 빠르게 익히겠습니다.';
  }
  if (q === 7 && f === 0) {
    return '콘텐츠 규모는 작았지만, 학부생 42명 설문으로 문제를 정의하고 게시 1주일 뒤 조회수와 저장 수를 노션에 기록해 제목과 첫 장 구성을 바꾼 뒤 반응을 확인한 흐름 자체가 가설 검증 습관이라고 생각합니다.';
  }
  if (q === 7 && f === 1) {
    return '솔직히 과제 시즌이라는 시기 변수까지 완전히 분리해서 통제하지는 못했습니다. 다만 같은 기간에 올린 일반 행사 홍보 글은 평균 180회 수준에 머물렀던 반면, 오류 해결 시리즈 3편은 평균 430회와 높은 저장 수를 기록해 주제와 첫 장 구성의 영향이 컸다고 판단했습니다.';
  }
  if (q === 7 && f >= 2) {
    return '표본이 3편으로 작고 시기 변수가 섞여 있기 때문에, 실무 보고라면 확정된 인과로 결론 내리지 않고 탐색적 관찰 결과와 한계를 먼저 밝히겠습니다. 그다음 충분한 모수와 대조군을 둔 정식 A/B 테스트를 후속 제안하는 방식으로 보고하겠습니다.';
  }
  if (q === 8 && f === 0) {
    return '가장 부족한 부분은 실제 대규모 서비스 로그를 SQL과 Python으로 끝까지 정제하고, 통제된 조건에서 지표를 검증해 본 실전 경험입니다. 입사 후 첫 3개월 동안은 팀의 기존 데이터 스키마와 지표 정의서를 먼저 익히고, 작은 분석 요청부터 쿼리 리뷰를 받으며 정확도와 속도를 끌어올리겠습니다.';
  }
  return '해커톤에서 다뤘던 텍스트 정제 과정과 공개 데이터셋을 활용해 SQL·Pandas 전처리부터 지표 비교까지 재현 가능한 분석 노트북을 직접 정리해 보고, 부족한 쿼리 최적화와 실험 설계 기초를 보완할 계획입니다.';
}

export const InterviewStage: React.FC<InterviewStageProps> = ({
  botMode,
  studentId = 'default',
  ensureConsent,
  onGoToJobStep,
  onInterviewComplete,
  onOpenDocAttach,
}) => {
  const [job, setJob] = useState<JobPosting | null>(null);
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | null>(null);
  const [experiences, setExperiences] = useState<ExperienceEntry[]>([]);
  const [interviewState, setInterviewState] = useState<InterviewState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Pre-interview setup fields
  const [targetRole, setTargetRole] = useState('');
  const [selectedReqs, setSelectedReqs] = useState<string[]>([]);
  const [hardestExp, setHardestExp] = useState('');

  // Optional microphone & mirror camera consent toggles (both optional; text works with both off)
  const [micOptIn, setMicOptIn] = useState(true);
  const [cameraOptIn, setCameraOptIn] = useState(false);
  const [mirrorHidden, setMirrorHidden] = useState(false);

  // Chat, STT, and voice UI state
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [sttError, setSttError] = useState('');
  const [transcriptEditNotice, setTranscriptEditNotice] = useState(false);
  const [liveVoice, setLiveVoice] = useState<LiveVoiceDisplay | null>(null);
  const [voiceSample, setVoiceSample] = useState<VoiceSample | null>(null);
  const [storedVoiceCount, setStoredVoiceCount] = useState<number>(0);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const interviewStateRef = useRef<InterviewState | null>(null);
  interviewStateRef.current = interviewState;

  const tts = useTTS();
  const mirrorCamera = useMirrorCamera();

  const refreshStoredCount = useCallback(() => {
    const map = getStoredVoiceMetrics(studentId);
    setStoredVoiceCount(Object.keys(map).length);
  }, [studentId]);

  const handleRecordingComplete = useCallback(
    async (recorded: RecordedAudioResult) => {
      const st = interviewStateRef.current;
      const roundTag: '1R' | '2R' = st?.round === 2 ? '2R' : '1R';
      const qNo = st?.question_no || (roundTag === '2R' ? 4 : 1);
      const questionId = `Q${qNo}`;

      setTranscribing(true);
      setSttError('');
      try {
        const formData = new FormData();
        formData.append('file', recorded.blob, `answer.${recorded.extension}`);
        formData.append('question_id', questionId);
        formData.append('round', roundTag);
        formData.append('client_duration_sec', String(recorded.clientDurationSec));
        formData.append('client_long_pauses_count', String(recorded.clientLongPausesCount));

        const res = await api.transcribeAudio(formData);

        const isSampleRes = res.voice_metrics.is_sample === true;

        // Store raw STT metrics in sessionStorage (overwrites if same question is re-recorded)
        saveQuestionVoiceMetric(studentId, questionId, {
          round: roundTag,
          duration_sec: res.duration_sec,
          speech_rate_spm: res.voice_metrics.speech_rate_spm,
          total_fillers: res.voice_metrics.total_fillers,
          filler_counts: res.voice_metrics.filler_counts,
          long_pauses_count: res.voice_metrics.long_pauses_count,
          is_sample: isSampleRes,
        });
        refreshStoredCount();

        setVoiceSample(null);
        setLiveVoice({
          round: roundTag,
          questionId,
          transcript: res.transcript,
          durationSec: res.duration_sec,
          metrics: { ...res.voice_metrics, is_sample: isSampleRes },
        });
        setInput(res.transcript);
        setTranscriptEditNotice(true);
      } catch (err) {
        setSttError(
          err instanceof Error
            ? err.message
            : '음성을 텍스트로 변환하지 못했습니다. 텍스트로 직접 입력해 주세요.'
        );
      } finally {
        setTranscribing(false);
      }
    },
    [refreshStoredCount, studentId]
  );

  const recorder = useVoiceRecorder({ onRecordingComplete: handleRecordingComplete });

  const loadAll = async () => {
    try {
      const [jobsRes, histRes, parsedRes, jaRes] = await Promise.all([
        api.getJobs(),
        api.getChatHistory('interview'),
        api.getParsedCoverLetter(),
        api.getJobAnalysis(),
      ]);
      const chosenId = jobsRes.selected_job_id;
      const chosenJob = chosenId
        ? jobsRes.jobs.find((j) => j.job_id === chosenId) || null
        : null;
      setJob(chosenJob);
      setJobAnalysis(jaRes);
      setExperiences(parsedRes.experiences || []);
      setMessages(histRes.messages || []);
      setInterviewState(histRes.interview_state);

      if (histRes.interview_state?.setup) {
        setTargetRole(histRes.interview_state.setup.target_role);
        setSelectedReqs(histRes.interview_state.setup.key_requirements);
        setHardestExp(histRes.interview_state.setup.hardest_experience);
      } else if (chosenJob || (jaRes.confirmed && jaRes.items.length > 0)) {
        setTargetRole(chosenJob ? chosenJob.detail.role || chosenJob.position : '첨부 공고 기준 지원 직무');
        const jaOptions =
          jaRes.confirmed && jaRes.items.length > 0
            ? [...jaRes.items]
                .sort((a, b) => {
                  const rank = (w: string) => (w.includes('높') ? 0 : w.includes('보') ? 1 : 2);
                  return rank(a.weight) - rank(b.weight);
                })
                .map((item) => `[${item.id} · ${item.weight}] ${item.name}`)
            : [];
        const fallbackReqs = chosenJob
          ? [...chosenJob.detail.qualifications, ...chosenJob.detail.preferred]
          : [];
        const prioritized = jaOptions.length > 0 ? jaOptions : fallbackReqs;
        setSelectedReqs(prioritized.slice(0, 2));
        if (parsedRes.experiences?.length) {
          setHardestExp(`${parsedRes.experiences[0].id} ${parsedRes.experiences[0].title}`);
        } else {
          setHardestExp('E01 교내 생성형 AI 캠퍼스 서비스 해커톤 최우수상 (RAG 학사 챗봇)');
        }
      }
      refreshStoredCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : '면접 정보를 불러오지 못했습니다.');
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (messages.length > 0 && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, streaming]);

  // Stop media streams immediately when interview reaches completed state
  useEffect(() => {
    if (interviewState?.status === 'completed') {
      recorder.cancelRecording();
      mirrorCamera.stop();
      clearVoiceMetricsStore(studentId);
      setStoredVoiceCount(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewState?.status]);

  const requirementOptions = (() => {
    const jaOptions =
      jobAnalysis?.confirmed && jobAnalysis.items.length > 0
        ? [...jobAnalysis.items]
            .sort((a, b) => {
              const rank = (w: string) => (w.includes('높') ? 0 : w.includes('보') ? 1 : 2);
              return rank(a.weight) - rank(b.weight);
            })
            .map((item) => `[${item.id} · ${item.weight}] ${item.name}`)
        : [];
    const jobReqs = job ? [...job.detail.qualifications, ...job.detail.preferred] : [];
    return [...jaOptions, ...jobReqs];
  })();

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
    setSttError('');
    tts.stop();
    recorder.cancelRecording();
    mirrorCamera.stop();
    clearVoiceMetricsStore(studentId);
    setStoredVoiceCount(0);
    setLiveVoice(null);
    setTranscriptEditNotice(false);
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
    attachVoicePayload?: VoiceMetrics | VoiceMetricsAggregate | null
  ) => {
    const allowed = await ensureConsent();
    if (!allowed) {
      setError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }

    tts.stop();
    setError('');
    setTranscriptEditNotice(false);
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
      setLiveVoice(null);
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

    // If this is the final Q8 answer turn (which auto-completes the interview), attach aggregated voice metrics
    let finalVoicePayload = attachVoicePayload || undefined;
    const st = interviewStateRef.current;
    if (
      !finalVoicePayload &&
      !action &&
      st &&
      st.status === 'round2' &&
      st.question_no >= 8 &&
      st.followup_count >= 2
    ) {
      const peeked = buildVoiceMetricsAggregate(getStoredVoiceMetrics(studentId));
      if (peeked) {
        finalVoicePayload = peeked;
      }
    }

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
        voice_metrics: finalVoicePayload,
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
          const nextState = payload.interview_state || interviewStateRef.current;
          if (payload.interview_state) {
            setInterviewState(payload.interview_state);
          }
          if (nextState?.status === 'completed') {
            recorder.cancelRecording();
            mirrorCamera.stop();
            clearVoiceMetricsStore(studentId);
            setStoredVoiceCount(0);
          } else if (payload.full_text) {
            const speakRound: 1 | 2 = nextState?.round === 2 ? 2 : 1;
            tts.speak(payload.full_text, speakRound);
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

  const handleEndInterview = async () => {
    if (streaming || status === 'completed') return;
    // Immediately stop TTS, mic, and camera LED
    tts.stop();
    recorder.cancelRecording();
    mirrorCamera.stop();

    // Aggregate per-question measured metrics once at interview end and clear sessionStorage
    const aggregated = aggregateVoiceMetrics(studentId, true);
    setStoredVoiceCount(0);

    let payloadToSend: VoiceMetrics | VoiceMetricsAggregate | null = aggregated;
    if (!payloadToSend && voiceSample) {
      // Sample-only demo fallback
      payloadToSend = { ...voiceSample.voice_metrics, is_sample: true };
    }

    await sendInterviewTurn('종료', 'end_interview', payloadToSend);
  };

  const handleStartFromSetup = async () => {
    if (!targetRole.trim() || selectedReqs.length !== 2 || !hardestExp.trim()) {
      setError(
        '지원 직무(한 줄), 중요 요건 2개, 설명하기 가장 어려운 경험 1개를 모두 선택해 주세요.'
      );
      return;
    }
    setError('');
    setSttError('');
    clearVoiceMetricsStore(studentId);
    setStoredVoiceCount(0);
    setLiveVoice(null);
    try {
      const res = await api.setupInterview({
        target_role: targetRole.trim(),
        key_requirements: selectedReqs,
        hardest_experience: hardestExp.trim(),
      });
      setInterviewState(res.interview_state);
      setMessages([]);
      setVoiceSample(null);

      if (cameraOptIn) {
        setMirrorHidden(false);
        await mirrorCamera.start();
      } else {
        mirrorCamera.stop();
      }

      // Always start at Round 1 immediately after setup (only Q1 appears first!)
      await sendInterviewTurn('', 'start_round1');
    } catch (err) {
      setError(err instanceof Error ? err.message : '면접 설정 저장 실패');
    }
  };

  const handleToggleRealRecord = async () => {
    if (transcribing || streaming || recorder.isStarting || status === 'completed' || status === 'round1_done') return;
    if (recorder.isRecording) {
      recorder.stopRecording();
      return;
    }
    // Always stop interviewer TTS immediately before starting recording to prevent feedback/howling
    tts.stop();
    setSttError('');
    recorder.clearError();
    await recorder.startRecording();
  };

  const handleMockRecordClick = async () => {
    const roundNo: 1 | 2 = interviewState?.round === 2 ? 2 : 1;
    try {
      const sample = await api.getVoiceSample(roundNo);
      setLiveVoice(null);
      setVoiceSample(sample);
      setTranscriptEditNotice(false);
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
    let sampleToUse = voiceSample;
    if (!sampleToUse || sampleToUse.round !== roundNo) {
      try {
        sampleToUse = await api.getVoiceSample(roundNo);
        setVoiceSample(sampleToUse);
      } catch {
        // proceed without voice sample if fetch fails
      }
    }
    const answerText =
      input.trim() ||
      getDemoAnswerForState(
        interviewState,
        roundNo === 1 ? sampleToUse?.raw_transcript_verbatim : undefined,
        roundNo === 2 ? sampleToUse?.raw_transcript_verbatim : undefined
      );
    // Attach sample voice_metrics only if this is the final auto-completing Q8 turn
    const isFinalQ8 =
      interviewState.status === 'round2' &&
      interviewState.question_no >= 8 &&
      interviewState.followup_count >= 2;
    await sendInterviewTurn(
      answerText,
      undefined,
      isFinalQ8 && sampleToUse ? { ...sampleToUse.voice_metrics, is_sample: true } : undefined
    );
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
            {botMode === 'API' && onOpenDocAttach && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onOpenDocAttach}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
                  title="면접용 이력서·경험 원장·공고 분석·자소서 파일 첨부"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>면접 문서 첨부</span>
                </button>
              </div>
            )}
          </div>

          <div className="p-6 space-y-6">
            {!job && !jobAnalysis?.confirmed ? (
              <div className="p-5 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                <div className="space-y-1">
                  <div className="font-bold text-sm">선택된 SNOWISE 공고가 없습니다.</div>
                  <p className="text-amber-900">
                    먼저 2단계에서 지원할 공고를 선택하고 공고 역량 분석을 승인한 뒤 모의면접을 시작해 주세요.
                  </p>
                </div>
                {onGoToJobStep && (
                  <button
                    type="button"
                    onClick={onGoToJobStep}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-sm"
                  >
                    <span>2단계 SNOWISE 공고·역량으로 이동</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : job ? (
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
            ) : (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-xs text-emerald-900">
                <div className="font-bold">
                  첨부된 공고 역량 분석(job_analysis.md) 기준으로 면접을 준비합니다 ({jobAnalysis?.items.length || 0}개 역량)
                </div>
                <p className="text-emerald-800">
                  아래 지원 직무와 핵심 요건 2개를 확인한 뒤 1라운드를 바로 시작할 수 있습니다.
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

            {/* Voice (STT/TTS) & Mirror Camera Consent / Guide Card */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  4. 음성(마이크) · 거울 모드(웹캠) 사용 안내 (선택 사항)
                </h3>
                <span className="text-[11px] text-slate-500">
                  모두 꺼도 텍스트로 모의면접을 진행할 수 있습니다
                </span>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-slate-200">
                면접 연습을 위해 마이크와 카메라를 사용할 수 있습니다. 영상은 녹화·분석·서버 전송되지
                않으며 이 화면에서 거울처럼 본인 확인용으로만 사용됩니다. 음성은 글자로 바꾸기 위해
                외부 음성 인식 서비스로 전송되며 변환 직후 즉시 폐기됩니다. 음성 분석 결과는 요약
                수치로만 면접 피드백 리포트에 포함되며 평가에는 반영되지 않습니다.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMicOptIn((v) => !v)}
                  className={`p-3 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-all ${
                    micOptIn
                      ? 'bg-blue-50 border-blue-500 text-blue-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    {micOptIn ? (
                      <Mic className="w-4 h-4 text-blue-600" />
                    ) : (
                      <MicOff className="w-4 h-4 text-slate-400" />
                    )}
                    <span>마이크 음성 녹음 (Whisper STT)</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      micOptIn ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {micOptIn ? '사용' : '꺼짐'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCameraOptIn((v) => !v)}
                  className={`p-3 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-all ${
                    cameraOptIn
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-950'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    {cameraOptIn ? (
                      <Camera className="w-4 h-4 text-indigo-600" />
                    ) : (
                      <CameraOff className="w-4 h-4 text-slate-400" />
                    )}
                    <span>웹캠 거울 모드 (로컬 셀프 뷰 · 분석 없음)</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      cameraOptIn ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {cameraOptIn ? '사용' : '꺼짐'}
                  </span>
                </button>
              </div>

              {cameraOptIn && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 space-y-1.5">
                  <div className="font-bold">거울 모드 셀프 체크 가이드</div>
                  <ul className="space-y-1 list-disc pl-4 text-indigo-900">
                    <li>
                      <strong>시선:</strong> 화면 아래(채팅창)보다 카메라 렌즈 방향을 바라보며 말하기
                    </li>
                    <li>
                      <strong>표정:</strong> 답변 시작과 끝에 굳어지지 않도록 자연스러운 표정 유지하기
                    </li>
                    <li>
                      <strong>태도:</strong> 질문을 들을 때 고개 각도와 끄덕임 스스로 확인하기
                    </li>
                  </ul>
                </div>
              )}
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

  const displayedMetrics: VoiceMetrics | null = liveVoice
    ? liveVoice.metrics
    : voiceSample
    ? voiceSample.voice_metrics
    : null;
  const isDisplayedReal = Boolean(liveVoice && liveVoice.metrics.is_sample === false);

  return (
    <div
      className={`min-h-[calc(100vh-110px)] transition-colors duration-300 ${
        isRound2 ? 'bg-slate-950 text-slate-100' : 'bg-blue-50/50 text-slate-900'
      }`}
    >
      <div className="max-w-[1600px] mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Main Interview Chat Area */}
        <div className="lg:col-span-4 flex flex-col">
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
                {tts.supported && (
                  <>
                    <button
                      type="button"
                      onClick={tts.toggleMuted}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        tts.muted
                          ? isRound2
                            ? 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700'
                            : 'bg-white/10 border-white/25 text-white/80 hover:bg-white/20'
                          : isRound2
                          ? 'bg-red-900/50 border-red-600/60 text-red-100 hover:bg-red-900/70'
                          : 'bg-white/20 border-white/40 text-white hover:bg-white/30'
                      }`}
                      title="면접관 답변 브라우저 음성 자동 읽기 켜기/끄기"
                    >
                      {tts.muted ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      <span>면접관 음성 {tts.muted ? 'OFF' : 'ON'}</span>
                    </button>

                    <label
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                        isRound2
                          ? 'bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-white/15 border-white/30 text-white'
                      }`}
                      title="면접관 음성 재생 속도 (다음 발화부터 적용)"
                    >
                      <span className="opacity-80">속도</span>
                      <select
                        value={tts.rate}
                        onChange={(e) => tts.setRate(Number(e.target.value))}
                        className={`bg-transparent font-bold outline-none cursor-pointer ${
                          isRound2 ? 'text-slate-100' : 'text-white'
                        }`}
                      >
                        {TTS_RATE_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            className="bg-slate-900 text-white"
                          >
                            {opt}x
                          </option>
                        ))}
                      </select>
                    </label>

                    {tts.isSpeaking && (
                      <button
                        type="button"
                        onClick={tts.stop}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/25 border border-amber-300/50 text-amber-100 hover:bg-amber-500/35"
                        title="음성 재생 즉시 중지"
                      >
                        <Square className="w-3 h-3" />
                        <span>읽기 중지</span>
                      </button>
                    )}
                  </>
                )}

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
              {messages.map((m, idx) => {
                const msgRound: 1 | 2 =
                  m.content.includes('2라운드') || /\[Q[4-8]/i.test(m.content)
                    ? 2
                    : m.content.includes('1라운드') || /\[Q[1-3]/i.test(m.content)
                    ? 1
                    : isRound2
                    ? 2
                    : 1;
                return (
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
                    <div className="max-w-[82%] space-y-1">
                      <div
                        className={`rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                          m.role === 'user'
                            ? isRound2
                              ? 'bg-red-700 text-white whitespace-pre-wrap'
                              : 'bg-blue-700 text-white whitespace-pre-wrap'
                            : isRound2
                            ? 'bg-slate-800 border border-slate-700 text-slate-100'
                            : 'bg-white border border-blue-100 text-slate-800 shadow-sm'
                        }`}
                      >
                        {m.role === 'assistant' ? (
                          m.content ? (
                            <MarkdownMessage content={m.content} dark={isRound2} />
                          ) : streaming ? (
                            '...'
                          ) : (
                            ''
                          )
                        ) : (
                          m.content
                        )}
                      </div>
                      {m.role === 'assistant' && m.content && tts.supported && (
                        <div className="flex items-center gap-2 pl-1">
                          <button
                            type="button"
                            onClick={() => tts.speak(m.content, msgRound, true)}
                            className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                              isRound2
                                ? 'text-slate-400 hover:text-slate-200'
                                : 'text-slate-500 hover:text-blue-700'
                            }`}
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>다시 듣기</span>
                          </button>
                        </div>
                      )}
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
                );
              })}
            </div>

            {(error || sttError || recorder.error) && (
              <div className="mx-4 my-2 p-3 rounded-xl bg-red-950/90 border border-red-500 text-xs text-red-100 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-300" />
                <span>{error || sttError || recorder.error}</span>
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

            {/* Input + Real STT Recording + Demo Step Controls */}
            <div
              className={`p-4 border-t space-y-3 ${
                isRound2 ? 'bg-slate-900 border-slate-800' : 'bg-white border-blue-100'
              }`}
            >
              {/* Status banners: transcribing or HITL edit guidance */}
              {transcribing && (
                <div
                  className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                    isRound2
                      ? 'bg-sky-950/70 border border-sky-700/60 text-sky-200'
                      : 'bg-sky-50 border border-sky-200 text-sky-800'
                  }`}
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>음성을 텍스트로 변환 중... (변환 직후 원본 오디오는 즉시 폐기됩니다)</span>
                </div>
              )}

              {transcriptEditNotice && !transcribing && (
                <div
                  className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 ${
                    isRound2
                      ? 'bg-emerald-950/70 border border-emerald-700/60 text-emerald-200'
                      : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span>
                    전사 내용을 확인·수정한 뒤 전송하세요. (전공 용어 등을 수정해도 원문 기준 음성 지표는 유지됩니다.)
                  </span>
                  <button
                    type="button"
                    onClick={() => setTranscriptEditNotice(false)}
                    className="text-[11px] underline shrink-0"
                  >
                    닫기
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    streaming ||
                    transcribing ||
                    recorder.isStarting ||
                    status === 'completed' ||
                    status === 'round1_done'
                  }
                  onClick={handleToggleRealRecord}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors shrink-0 disabled:opacity-40 ${
                    recorder.isRecording
                      ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                      : isRound2
                      ? 'bg-red-950/60 border-red-700 text-red-200 hover:bg-red-900/60'
                      : 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                  }`}
                  title={
                    recorder.isRecording
                      ? '녹음을 마치고 Whisper STT로 텍스트 변환합니다'
                      : `마이크로 직접 답변 녹음 (최대 ${MAX_RECORDING_SEC}초, 시작 시 면접관 음성 자동 중지)`
                  }
                >
                  {recorder.isStarting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>마이크 연결 중...</span>
                    </>
                  ) : recorder.isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      <span>녹음 완료 ({recorder.remainingSec}초)</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>녹음 시작</span>
                    </>
                  )}
                </button>

                {recorder.isRecording && (
                  <button
                    type="button"
                    onClick={recorder.cancelRecording}
                    className={`px-2.5 py-2.5 rounded-xl text-xs font-semibold border shrink-0 ${
                      isRound2
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    취소
                  </button>
                )}

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && status !== 'round1_done') {
                      e.preventDefault();
                      if (input.trim() && !transcribing && !recorder.isRecording) {
                        sendInterviewTurn(input);
                      }
                    }
                  }}
                  disabled={
                    streaming ||
                    transcribing ||
                    recorder.isRecording ||
                    status === 'completed' ||
                    status === 'round1_done'
                  }
                  placeholder={
                    recorder.isRecording
                      ? `녹음 중입니다... (남은 시간 ${recorder.remainingSec}초 · 완료 버튼을 눌러 변환)`
                      : status === 'round1_done'
                      ? '위의 [2라운드 시작] 버튼을 눌러 주세요'
                      : '직접 답변을 입력하거나 [녹음 시작]으로 음성 답변을 전사해 전송하세요...'
                  }
                  className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm outline-none ${
                    isRound2
                      ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-400 focus:border-red-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                  }`}
                />

                <button
                  type="button"
                  disabled={
                    streaming ||
                    transcribing ||
                    recorder.isRecording ||
                    status === 'completed' ||
                    status === 'round1_done' ||
                    !input.trim()
                  }
                  onClick={() => sendInterviewTurn(input)}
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
                  disabled={streaming || transcribing || recorder.isRecording || status === 'completed'}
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
                    disabled={streaming || transcribing || status === 'completed'}
                    onClick={handleEndInterview}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-40"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>면접 종료</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Center Column: Mirror Self-View (aligned with top-center webcam) */}
        <div className="lg:col-span-4 lg:sticky lg:top-4 space-y-4">
          {/* Mirror Self-View Panel (Local Only, Zero AI Analysis) */}
          <section
            className={`rounded-2xl border p-4 space-y-3 ${
              isRound2
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-blue-200 text-slate-900 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-indigo-500" />
                <span>거울 모드 (셀프 뷰)</span>
              </h3>
              <div className="flex items-center gap-1.5">
                {mirrorCamera.isActive && (
                  <button
                    type="button"
                    onClick={() => setMirrorHidden((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${
                      isRound2
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {mirrorHidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{mirrorHidden ? '거울 보이기' : '거울 숨기기'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={status === 'completed'}
                  onClick={() => {
                    if (mirrorCamera.isActive) {
                      mirrorCamera.stop();
                    } else {
                      setMirrorHidden(false);
                      mirrorCamera.start();
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border disabled:opacity-40 ${
                    mirrorCamera.isActive
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-500 hover:bg-rose-500/25'
                      : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {mirrorCamera.isActive ? (
                    <>
                      <CameraOff className="w-3 h-3" />
                      <span>카메라 끄기</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3 h-3" />
                      <span>카메라 켜기</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {mirrorCamera.error && (
              <p className="text-[11px] text-rose-500 leading-relaxed">{mirrorCamera.error}</p>
            )}

            {mirrorCamera.isActive ? (
              mirrorHidden ? (
                <div className="p-3 rounded-xl border border-dashed border-slate-400/40 text-center text-[11px] opacity-75">
                  거울 화면이 접혀 있습니다. [거울 보이기]를 눌러 다시 확인할 수 있습니다.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-indigo-500/40 aspect-video">
                    <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full bg-slate-950/75 text-white text-[10px] font-semibold tracking-wide pointer-events-none whitespace-nowrap">
                      ▲ 카메라 렌즈 바라보기
                    </div>
                    <video
                      ref={mirrorCamera.attachVideo}
                      autoPlay
                      playsInline
                      muted
                      style={{ transform: 'scaleX(-1)' }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <p
                    className={`text-[11px] px-2.5 py-1.5 rounded-lg font-medium ${
                      isRound2
                        ? 'bg-red-950/60 border border-red-800/60 text-red-200'
                        : 'bg-indigo-50 border border-indigo-200 text-indigo-900'
                    }`}
                  >
                    {isRound2
                      ? '압박 질문에도 시선이 아래로 떨어지지 않게 유지해 보세요.'
                      : '편안한 표정으로 눈을 맞추며 말문을 열어보세요.'}
                  </p>
                  <p className="text-[10px] opacity-65">
                    ※ 로컬 미리보기 전용 · 영상은 녹화·분석·서버 전송되지 않습니다.
                  </p>
                </div>
              )
            ) : (
              <p className="text-[11px] opacity-75 leading-relaxed">
                필요할 때 <strong>[카메라 켜기]</strong>를 눌러 좌우 반전 거울 화면으로 시선과 표정을
                스스로 점검할 수 있습니다. (분석·녹화·전송 없음)
              </p>
            )}
          </section>
        </div>

        {/* Right Column: Real/Sample Voice Analysis + Setup Summary */}
        <div className="lg:col-span-4 space-y-4">
          {/* Voice Speech & Filler Analysis Panel (Real STT or Sample) */}
          <section
            className={`rounded-2xl border p-4 space-y-3 ${
              isRound2
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-blue-200 text-slate-900 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-rose-500" />
                <span>음성 발화 · 말버릇 분석</span>
              </h3>
              {isDisplayedReal ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-500 text-[10px] font-bold">
                  실측 (전사 기준, 일부 누락 가능)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-500 text-[10px] font-bold">
                  샘플 데이터
                </span>
              )}
            </div>

            {storedVoiceCount > 0 && (
              <div
                className={`px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between ${
                  isRound2
                    ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-200'
                    : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                }`}
              >
                <span>세션 누적 실측 문항 (면접 종료 시 일괄 집계)</span>
                <strong>{storedVoiceCount}문항</strong>
              </div>
            )}

            {!displayedMetrics ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-400/40 text-center space-y-2.5">
                <p className="text-xs opacity-75 leading-relaxed">
                  좌측의 <strong>[녹음 시작]</strong>으로 직접 답변을 녹음하면 발화 속도·말버릇·긴
                  침묵을 실측합니다. 마이크 없이 시연할 때는 아래 샘플 버튼을 사용할 수 있습니다.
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
                {!isDisplayedReal && voiceSample && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-medium text-amber-500">
                    {voiceSample.notice}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div
                    className={`p-2.5 rounded-xl ${
                      isRound2 ? 'bg-slate-800' : 'bg-slate-50 border border-slate-200'
                    }`}
                  >
                    <div className="text-[10px] opacity-70">발화 속도</div>
                    <div className="font-bold text-sm mt-0.5">
                      {displayedMetrics.speech_rate_spm}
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
                      {displayedMetrics.total_fillers}회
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
                      {displayedMetrics.long_pauses_count}회
                    </div>
                    <div className="text-[10px] opacity-70">2초 이상</div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold opacity-80">
                    {isDisplayedReal && liveVoice
                      ? `말버릇 빈도 (${liveVoice.round} ${liveVoice.questionId} 실측)`
                      : `말버릇 빈도 (${voiceSample?.round || 1}라운드 샘플)`}
                  </div>
                  {Object.keys(displayedMetrics.filler_counts).length === 0 ? (
                    <div className="text-[11px] opacity-70">검출된 말버릇 없음</div>
                  ) : (
                    Object.entries(displayedMetrics.filler_counts).map(([word, count]) => (
                      <div key={word} className="flex items-center gap-2 text-[11px]">
                        <span className="w-14 font-semibold">"{word}"</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-500/20 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-rose-500"
                            style={{ width: `${Math.min(100, count * 35)}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-bold">{count}회</span>
                      </div>
                    ))
                  )}
                </div>

                <div
                  className={`p-3 rounded-xl text-[11px] leading-relaxed ${
                    isRound2 ? 'bg-slate-800 text-slate-200' : 'bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="font-bold mb-1">
                    {isDisplayedReal ? 'STT 전사 원문 (지표 산출 기준)' : '샘플 전사 원문'}
                  </div>
                  <p>
                    {isDisplayedReal && liveVoice
                      ? liveVoice.transcript
                      : voiceSample?.raw_transcript_verbatim}
                  </p>
                </div>

                {!isDisplayedReal && (
                  <button
                    type="button"
                    onClick={handleMockRecordClick}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      isRound2
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{isRound2 ? '2라운드' : '1라운드'} 샘플 다시 불러오기</span>
                  </button>
                )}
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
