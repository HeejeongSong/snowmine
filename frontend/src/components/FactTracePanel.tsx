import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  FileCheck2,
  FileSearch,
  FileWarning,
  Link2,
  Lock,
  MessageSquare,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import type {
  ChatMessage,
  ExperienceEntry,
  JobAnalysis,
  JobPosting,
  ParsedCoverLetter,
} from '../types';
import { MarkdownMessage } from './MarkdownMessage';
import { StrengthsPanel } from './StrengthsPanel';

interface FactTracePanelProps {
  botMode: 'Mock' | 'API';
  ensureConsent: () => Promise<boolean>;
  onGoToJobStep: () => void;
  onGoNext: () => void;
  onDocumentsChanged: () => void;
  onOpenDocAttach?: () => void;
}

type CoverStageId = 'input' | 'interpret' | 'material' | 'questions' | 'outline' | 'draft';

const COVER_STAGES: Array<{ id: CoverStageId; label: string }> = [
  { id: 'input', label: '1. 문항 입력' },
  { id: 'interpret', label: '2. 문항 해석' },
  { id: 'material', label: '3. 소재 선택' },
  { id: 'questions', label: '4. 소재 질문' },
  { id: 'outline', label: '5. 개요 확인' },
  { id: 'draft', label: '6. 초안 작성' },
];

const DEFAULT_PROMPT_QUESTION =
  '지원 직무와 관련하여 본인의 강점을 잘 보여준 경험과, 그 과정에서 본인이 직접 해결한 문제를 구체적으로 작성해 주세요. (800자 이내)';

export const FactTracePanel: React.FC<FactTracePanelProps> = ({
  botMode,
  ensureConsent,
  onGoToJobStep,
  onGoNext,
  onDocumentsChanged,
  onOpenDocAttach,
}) => {
  // Requirement 8-5: Strengths Analysis (Coach A) tab comes BEFORE Cover Letter (Coach B)
  const [activeTab, setActiveTab] = useState<'strengths' | 'cover_letter'>('strengths');
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | null>(null);

  // Requirement 8-1: 6-step cover letter guided conversation state
  const [stage, setStage] = useState<CoverStageId>('input');
  const [questionInput, setQuestionInput] = useState(DEFAULT_PROMPT_QUESTION);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>(['E01', 'E02']);
  const [outlineConfirmed, setOutlineConfirmed] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingExpDoc, setPendingExpDoc] = useState<string | null>(null);
  const [approvingExp, setApprovingExp] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Fact-trace & editor state
  const [aiDraftText, setAiDraftText] = useState('');
  const [finalDraftText, setFinalDraftText] = useState('');
  const [editorText, setEditorText] = useState('');
  const [parsed, setParsed] = useState<ParsedCoverLetter | null>(null);
  const [experiences, setExperiences] = useState<ExperienceEntry[]>([]);
  const [selectedExpIds, setSelectedExpIds] = useState<string[]>([]);
  const [selectedSentenceIdx, setSelectedSentenceIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      const [parsedRes, meRes, histRes, jobsRes, jaRes] = await Promise.all([
        api.getParsedCoverLetter(),
        api.getMe(),
        api.getChatHistory('cover_letter'),
        api.getJobs(),
        api.getJobAnalysis(),
      ]);
      setAiDraftText(parsedRes.ai_draft);
      setFinalDraftText(parsedRes.final_draft);
      setEditorText(parsedRes.final_draft || parsedRes.ai_draft || '');
      setParsed(parsedRes.parsed);
      setExperiences(parsedRes.experiences);
      setChatMessages(histRes.messages || []);
      setJobAnalysis(jaRes);
      if (jobsRes.selected_job_id) {
        const found = jobsRes.jobs.find((j) => j.job_id === jobsRes.selected_job_id) || null;
        setSelectedJob(found);
      } else {
        setSelectedJob(null);
      }

      const p = meRes.progress;
      if (p) {
        if (p.cover_letter_stage) {
          setStage(p.cover_letter_stage as CoverStageId);
        }
        if (p.cover_letter_question) {
          setQuestionInput(p.cover_letter_question);
        }
        if (p.selected_materials?.length) {
          setSelectedMaterials(p.selected_materials);
        }
        setOutlineConfirmed(Boolean(p.outline_confirmed));
        // If user already confirmed strengths or started cover letter flow, default to cover_letter tab when returning
        if (p.strengths_confirmed || p.cover_letter_stage !== 'input') {
          setActiveTab('cover_letter');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '자소서 데이터를 불러오지 못했습니다.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [activeTab]);

  useEffect(() => {
    if (chatMessages.length > 0 && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, streaming]);

  const sendCoachB = async (targetStage: CoverStageId, messageText: string) => {
    // Hard frontend guardrail: never request draft before outline confirmation
    if (targetStage === 'draft' && !outlineConfirmed) {
      setChatError('먼저 5단계에서 개요를 검토하고 [개요 확인(승인)] 버튼을 눌러 주세요.');
      return;
    }

    const allowed = await ensureConsent();
    if (!allowed) {
      setChatError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }

    setChatError('');
    setStreaming(true);

    // Persist step metadata in SQLite (Step 3 = Cover Letter)
    await api.updateStep({
      current_step: 3,
      cover_letter_stage: targetStage,
      cover_letter_question: questionInput,
      selected_materials: selectedMaterials,
      outline_confirmed: outlineConfirmed,
    });

    setChatMessages((prev) => [
      ...prev,
      { role: 'user', content: messageText },
      { role: 'assistant', content: '' },
    ]);
    setChatInput('');

    await streamChat(
      {
        bot_type: 'cover_letter',
        sub_mode: 'coach_b',
        cover_letter_step: targetStage,
        message: messageText,
      },
      {
        onDelta: (chunk) => {
          setChatMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { ...last, content: last.content + chunk };
            }
            return copy;
          });
        },
        onDone: async (payload) => {
          setStreaming(false);
          const nextSt = (payload.progress?.cover_letter_stage || targetStage) as CoverStageId;
          setStage(nextSt);
          if (payload.pending_approval?.filename === 'experience_notes.md') {
            setPendingExpDoc(payload.pending_approval.content);
          }
          if (payload.meta?.saved_ai_draft || payload.meta?.draft_generated) {
            const refreshed = await api.getParsedCoverLetter();
            setAiDraftText(refreshed.ai_draft);
            setEditorText(refreshed.ai_draft);
            setParsed(refreshed.parsed);
            setExperiences(refreshed.experiences);
            setNotice('확정된 개요를 바탕으로 초안(cover_letter_ai_draft.md)과 문장별 근거 표를 생성했습니다.');
          }
        },
        onError: (msg) => {
          setStreaming(false);
          setChatError(msg);
          setChatMessages((prev) => prev.slice(0, -1));
        },
      }
    );
  };

  const handleConfirmOutline = async () => {
    setOutlineConfirmed(true);
    setChatError('');
    await api.updateStep({
      current_step: 3,
      cover_letter_stage: 'outline',
      outline_confirmed: true,
    });
    setNotice('개요를 확인(승인)했습니다. 이제 [6. 초안 작성하기] 버튼을 누를 수 있습니다.');
  };

  const handleApproveExperience = async () => {
    if (!pendingExpDoc) return;
    setApprovingExp(true);
    setChatError('');
    try {
      const res = await api.approveDoc('experience_notes.md', pendingExpDoc);
      setPendingExpDoc(null);
      const refreshed = await api.getParsedCoverLetter();
      setExperiences(refreshed.experiences);
      setNotice(
        res.archived_previous
          ? `experience_notes.md 갱신 승인 저장 완료 (기존 파일 백업: archive/${res.archived_previous})`
          : 'experience_notes.md 갱신본이 승인 저장되었습니다.'
      );
      onDocumentsChanged();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '경험 기록 승인 저장 실패');
    } finally {
      setApprovingExp(false);
    }
  };

  const toggleMaterial = (id: string) => {
    setSelectedMaterials((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Interactive fact-trace & editor helpers
  const bodyOnly = useMemo(() => {
    const idx = editorText.indexOf('\n---\n## AI 피드백');
    if (idx !== -1) return editorText.slice(0, idx).trim();
    const idx2 = editorText.indexOf('## AI 피드백');
    if (idx2 !== -1) return editorText.slice(0, idx2).trim();
    return editorText.trim();
  }, [editorText]);

  const hasFeedbackBlock = useMemo(() => editorText.includes('## AI 피드백'), [editorText]);
  const charCountWithSpaces = bodyOnly.length;
  const charCountNoSpaces = bodyOnly.replace(/\s+/g, '').length;

  const sentences = useMemo(() => {
    if (!bodyOnly) return [];
    return bodyOnly
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [bodyOnly]);

  const matchEvidenceForSentence = (sentence: string) => {
    if (!parsed) return null;
    for (const row of parsed.evidence_rows) {
      const prefix = row.sentence_start.replace(/\.\.\.$/, '').trim();
      if (prefix && sentence.includes(prefix.slice(0, Math.min(prefix.length, 14)))) {
        return row;
      }
    }
    return null;
  };

  const isUnverifiedCausalSentence = (sentence: string) => {
    if (!parsed) return false;
    return parsed.unverified_causal.some((c) => {
      const q = (c.quote || '').trim();
      return q.length >= 6 && sentence.includes(q.slice(0, Math.min(q.length, 18)));
    });
  };

  const handleSentenceClick = (sentence: string, idx: number) => {
    setSelectedSentenceIdx(idx);
    const matched = matchEvidenceForSentence(sentence);
    if (matched && matched.experience_ids.length > 0) {
      setSelectedExpIds(matched.experience_ids);
    } else if (sentence.includes('해커톤') || sentence.includes('PDF') || sentence.includes('오답')) {
      setSelectedExpIds(['E01']);
    } else if (sentence.includes('서포터즈') || sentence.includes('설문') || sentence.includes('조회수')) {
      setSelectedExpIds(['E02']);
    } else if (sentence.includes('AWS')) {
      setSelectedExpIds(['E03']);
    } else {
      setSelectedExpIds([]);
    }
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const filename = hasFeedbackBlock ? 'cover_letter_ai_draft.md' : 'cover_letter_draft.md';
      const res = await api.saveWorkspaceFile(filename, editorText, true);
      setNotice(
        res.archived_previous
          ? `${filename} 저장 완료 (기존 파일 백업: archive/${res.archived_previous})`
          : `${filename} 저장 완료`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFeedbackAndFinalize = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.finalizeCoverLetter(editorText);
      setEditorText(res.content);
      setFinalDraftText(res.content);
      setNotice(
        'AI 피드백 블록을 삭제하고 최종본(cover_letter_draft.md)으로 확정 저장했습니다. 모의면접에는 이 최종본이 전달됩니다.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '최종본 확정 실패');
    } finally {
      setSaving(false);
    }
  };

  const stageIndex = COVER_STAGES.findIndex((s) => s.id === stage);

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-4">
      {/* Top Sub-Tabs: Strengths Analysis (Coach A) BEFORE Cover Letter (Coach B) */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('strengths')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              activeTab === 'strengths'
                ? 'bg-indigo-700 text-white border-indigo-700 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>강점 분석 (실습 A)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cover_letter')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              activeTab === 'cover_letter'
                ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <FileSearch className="w-4 h-4" />
            <span>자소서 작성 · 팩트 추적 (실습 B)</span>
          </button>

          {botMode === 'API' && onOpenDocAttach && (
            <button
              type="button"
              onClick={onOpenDocAttach}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
              title="이력서·경험 원장·공고 분석 문서 파일 첨부"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>경험·역량 첨부</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onGoNext}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
        >
          <span>4단계 모의면접으로 이동</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Selected Job Chip & Competency Summary OR Gate/Stale Banner */}
      {!jobAnalysis?.selected_job_id || !jobAnalysis.confirmed ? (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-sm">
                {!jobAnalysis?.selected_job_id
                  ? '먼저 2단계에서 지원할 SNOWISE 공고를 선택해 주세요.'
                  : jobAnalysis.cover_letter_stale
                  ? '공고가 변경되었습니다. 새 공고 기준으로 역량 분석을 다시 승인해 주세요.'
                  : '선택한 공고의 역량 분석(job_analysis.md)이 아직 승인되지 않았습니다.'}
              </div>
              <p className="text-amber-900">
                공고 선택 및 역량 분석 승인이 완료되어야 강점 분석(실습 A)과 자소서 코칭(실습 B) 챗봇을 호출할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToJobStep}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm shrink-0"
          >
            <span>2단계 SNOWISE 공고·역량으로 이동</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-indigo-200 px-4 py-3 shadow-sm space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-700 text-white font-bold text-[11px]">
                선택 공고 {selectedJob?.job_id || jobAnalysis.selected_job_id}
              </span>
              <strong className="text-slate-900">
                {selectedJob
                  ? `${selectedJob.company} — ${selectedJob.position}`
                  : '승인된 공고 기준'}
              </strong>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                역량 분석 승인됨 ({jobAnalysis.items.length}개)
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToJobStep}
              className="text-[11px] font-semibold text-indigo-700 hover:underline"
            >
              공고·역량 분석 보기/변경
            </button>
          </div>
          {jobAnalysis.items.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {jobAnalysis.items.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-800"
                  title={item.evidence}
                >
                  <strong className="font-mono text-indigo-700">{item.id}</strong>
                  <span>{item.name}</span>
                  <span
                    className={`text-[10px] font-bold ${
                      item.weight.includes('높') ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  >
                    ({item.weight})
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Strengths Analysis (Coach A) */}
      {activeTab === 'strengths' ? (
        <StrengthsPanel
          botMode={botMode}
          gateBlocked={!jobAnalysis?.confirmed}
          ensureConsent={ensureConsent}
          onGoToCoverLetterTab={() => setActiveTab('cover_letter')}
          onDocumentsChanged={onDocumentsChanged}
        />
      ) : (
        /* Tab 2: Cover Letter 6-Step Flow + Fact-Trace Verification */
        <div className="space-y-4">
          {/* Requirement 8-1: 6-Step Guided Cover Letter Conversation */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700" />
                <h3 className="font-bold text-slate-900 text-sm">
                  자소서 6단계 대화 흐름 (개요 확인 전 초안 작성 차단)
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                초안: <code className="px-1 bg-slate-100 rounded">cover_letter_ai_draft.md</code> ·
                최종본:{' '}
                <code
                  className={`px-1 rounded ${
                    finalDraftText
                      ? 'bg-emerald-100 text-emerald-800 font-bold'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {finalDraftText ? 'cover_letter_draft.md (확정됨)' : '미확정'}
                </code>
              </span>
            </div>

            {/* 6-step Progress Pills */}
            <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto bg-white">
              {COVER_STAGES.map((st, idx) => {
                const isCurrent = st.id === stage;
                const isDone = idx < stageIndex || (st.id === 'outline' && outlineConfirmed);
                const isDraftLocked = st.id === 'draft' && !outlineConfirmed;
                return (
                  <React.Fragment key={st.id}>
                    <button
                      type="button"
                      disabled={isDraftLocked}
                      onClick={() => setStage(st.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap border transition-colors ${
                        isCurrent
                          ? 'bg-blue-700 text-white border-blue-700'
                          : isDone
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : isDraftLocked
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isDraftLocked && <Lock className="w-3 h-3" />}
                      <span>{st.label}</span>
                    </button>
                    {idx < COVER_STAGES.length - 1 && (
                      <span className="text-slate-300 text-xs">→</span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
              {/* Left: Step Controls */}
              <div className="lg:col-span-5 p-4 space-y-3 text-xs bg-slate-50/40">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    지원 자소서 문항
                  </label>
                  <textarea
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    rows={2}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:border-blue-500"
                  />
                </div>

                {/* Material selector */}
                <div>
                  <div className="font-bold text-slate-700 mb-1.5">소재 선택 (경험 원장)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {['E01', 'E02', 'E03'].map((eid) => {
                      const active = selectedMaterials.includes(eid);
                      return (
                        <button
                          key={eid}
                          type="button"
                          onClick={() => toggleMaterial(eid)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {eid} {eid === 'E01' ? '해커톤' : eid === 'E02' ? 'SSStar 서포터즈' : 'AWS 부트캠프'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step-by-step Action Buttons */}
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={streaming || !questionInput.trim()}
                      onClick={() => sendCoachB('interpret', `문항: ${questionInput}`)}
                      className="px-3 py-2 rounded-lg bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 font-bold disabled:opacity-40"
                    >
                      1~2. 문항 해석 받기
                    </button>
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() =>
                        sendCoachB(
                          'material',
                          '문항 해석을 확인했습니다. 경험 원장에서 맞는 소재 후보를 제안해 주세요.'
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 font-bold disabled:opacity-40"
                    >
                      3. 소재 후보 제안
                    </button>
                    <button
                      type="button"
                      disabled={streaming || selectedMaterials.length === 0}
                      onClick={() =>
                        sendCoachB(
                          'questions',
                          `소재로 ${selectedMaterials.join(', ')}를 선택했습니다. 소재 질문을 시작해 주세요.`
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 font-bold disabled:opacity-40"
                    >
                      4. 소재 질문 받기
                    </button>
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() =>
                        sendCoachB(
                          'outline',
                          '소재 확인을 마쳤습니다. 문항에 맞는 글의 뼈대와 개요를 보여 주세요.'
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-white hover:bg-blue-50 border border-blue-300 text-blue-800 font-bold disabled:opacity-40"
                    >
                      5. 개요 생성 요청
                    </button>
                  </div>

                  {/* Outline Confirmation Gate */}
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-950">
                        5단계 필수 확인: 개요 승인
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          outlineConfirmed
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-200 text-amber-900'
                        }`}
                      >
                        {outlineConfirmed ? '개요 확인 완료' : '미확인 (초안 잠김)'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={streaming}
                        onClick={handleConfirmOutline}
                        className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                      >
                        개요 확인(승인)
                      </button>
                      <button
                        type="button"
                        disabled={streaming || !outlineConfirmed}
                        onClick={() =>
                          sendCoachB(
                            'draft',
                            '개요를 확인했습니다. 확정된 개요대로 자소서 초안(cover_letter_ai_draft.md)을 작성해 주세요.'
                          )
                        }
                        className="flex-1 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold inline-flex items-center justify-center gap-1"
                        title={
                          outlineConfirmed
                            ? '확정된 개요대로 초안 생성'
                            : '개요를 먼저 확인해야 초안을 작성할 수 있습니다'
                        }
                      >
                        {!outlineConfirmed && <Lock className="w-3.5 h-3.5" />}
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>6. 초안 작성</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Coach B Conversation Log */}
              <div className="lg:col-span-7 flex flex-col">
                <div ref={chatScrollRef} className="p-4 h-60 overflow-y-auto space-y-3 bg-white">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-center text-xs text-slate-400">
                      좌측의 1~6단계 버튼을 순서대로 클릭하거나 아래에 직접 입력해 작성 코치와
                      대화하세요.
                    </div>
                  ) : (
                    chatMessages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        {m.role === 'assistant' && (
                          <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                            <Bot className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div
                          className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                            m.role === 'user'
                              ? 'bg-blue-700 text-white whitespace-pre-wrap'
                              : 'bg-slate-50 border border-slate-200 text-slate-800'
                          }`}
                        >
                          {m.role === 'assistant' ? (
                            m.content ? (
                              <MarkdownMessage content={m.content} />
                            ) : streaming ? (
                              '...'
                            ) : (
                              ''
                            )
                          ) : (
                            m.content
                          )}
                        </div>
                        {m.role === 'user' && (
                          <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                            <User className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {chatError && (
                  <div className="mx-4 my-1.5 p-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{chatError}</span>
                  </div>
                )}

                {pendingExpDoc && (
                  <div className="mx-4 my-2 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-2">
                    <div className="font-bold text-amber-900">
                      경험 원장(`experience_notes.md`) 갱신본이 제안되었습니다.
                    </div>
                    <p className="text-amber-800">
                      승인 시 기존 파일은 `archive/` 폴더에 자동 백업되고 우측 경험 카드 목록이 즉시 갱신됩니다.
                    </p>
                    <details className="rounded-lg bg-white/80 border border-amber-200 p-2">
                      <summary className="cursor-pointer font-semibold text-amber-900">
                        갱신될 experience_notes.md 미리보기
                      </summary>
                      <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[11px] text-slate-700 font-mono">
                        {pendingExpDoc}
                      </pre>
                    </details>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={approvingExp}
                        onClick={handleApproveExperience}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                      >
                        {approvingExp ? '저장 중...' : '백업 후 experience_notes.md 갱신 승인'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingExpDoc(null)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-medium"
                      >
                        보류
                      </button>
                    </div>
                  </div>
                )}

                <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && chatInput.trim()) {
                        e.preventDefault();
                        sendCoachB(stage === 'draft' && !outlineConfirmed ? 'outline' : stage, chatInput);
                      }
                    }}
                    disabled={streaming}
                    placeholder="소재 질문 답변이나 추가 요청을 입력해 주세요..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={streaming || !chatInput.trim()}
                    onClick={() =>
                      sendCoachB(
                        stage === 'draft' && !outlineConfirmed ? 'outline' : stage,
                        chatInput
                      )
                    }
                    className="p-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Split View: Interactive Sentence Fact-Trace + Editor (Phase 1 core) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-4">
              <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-blue-600" />
                    문장을 클릭하면 연결된 원본 경험(E01·E02)이 우측에 하이라이트됩니다
                  </span>
                </div>
                <div className="p-4 leading-7 text-sm text-slate-800 space-y-1">
                  {sentences.length === 0 ? (
                    <p className="text-xs text-slate-400">자소서 본문이 비어 있습니다.</p>
                  ) : (
                    <p className="leading-8">
                      {sentences.map((s, idx) => {
                        const isCausal = isUnverifiedCausalSentence(s);
                        const isSelected = selectedSentenceIdx === idx;
                        return (
                          <span
                            key={idx}
                            onClick={() => handleSentenceClick(s, idx)}
                            className={`cursor-pointer rounded px-1 py-0.5 mr-1 transition-all inline ${
                              isSelected
                                ? 'bg-blue-200/80 text-blue-950 ring-2 ring-blue-500'
                                : isCausal
                                ? 'bg-amber-100/90 border-b-2 border-amber-500 hover:bg-amber-200/80'
                                : 'hover:bg-blue-50'
                            }`}
                            title="클릭하여 원본 경험 근거 확인"
                          >
                            {s}
                            {isCausal && (
                              <span className="ml-1 inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-400 text-amber-950 align-middle">
                                인과 미확인
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </p>
                  )}
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    자소서 편집기 (학생이 직접 다듬기)
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                      공백 포함 <strong className="text-blue-700">{charCountWithSpaces}</strong>자
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                      공백 제외 <strong className="text-indigo-700">{charCountNoSpaces}</strong>자
                    </span>
                  </div>
                </div>

                <textarea
                  value={editorText}
                  onChange={(e) => setEditorText(e.target.value)}
                  rows={12}
                  className="w-full p-4 text-xs font-mono leading-relaxed text-slate-800 outline-none resize-y focus:bg-blue-50/10"
                  placeholder="자기소개서 초안을 작성하거나 편집하세요..."
                />

                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>현재 내용 저장 (archive 백업)</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving || !editorText.trim()}
                    onClick={handleDeleteFeedbackAndFinalize}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
                  >
                    {hasFeedbackBlock ? (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>AI 피드백 블록 원클릭 삭제 &amp; 최종본 확정</span>
                      </>
                    ) : (
                      <>
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>최종본(cover_letter_draft.md) 확정 저장</span>
                      </>
                    )}
                  </button>
                </div>
              </section>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  팩트 검증 경고 (
                  {(parsed?.unverified_causal.length || 0) +
                    (parsed?.needs_verification.length || 0)}
                  건)
                </h3>

                {parsed && parsed.unverified_causal.length > 0 && (
                  <div className="space-y-2">
                    {parsed.unverified_causal.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 font-bold text-[11px]">
                            인과 미확인
                          </span>
                          {item.quote && (
                            <span className="font-semibold text-amber-950">"{item.quote}"</span>
                          )}
                        </div>
                        <p className="text-amber-900 leading-relaxed">{item.reason}</p>
                        {item.action && (
                          <p className="text-amber-800 font-medium">
                            → 보완 가이드: {item.action}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {parsed && parsed.needs_verification.length > 0 && (
                  <div className="space-y-1.5">
                    {parsed.needs_verification.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-orange-50 border border-orange-200 text-xs flex items-start gap-2"
                      >
                        <span className="px-2 py-0.5 rounded-full bg-orange-500 text-white font-bold text-[10px] shrink-0 mt-0.5">
                          확인 필요
                        </span>
                        <span className="text-orange-950 leading-relaxed">
                          {item.replace('[확인 필요]', '').trim()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {parsed && parsed.evidence_rows.length > 0 && (
                <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    문장별 근거 매핑 ({parsed.evidence_rows.length}문장)
                  </h3>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {parsed.evidence_rows.map((row, idx) => {
                      const isActive =
                        row.experience_ids.some((id) => selectedExpIds.includes(id)) &&
                        selectedExpIds.length > 0;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedExpIds(row.experience_ids)}
                          className={`w-full text-left p-2.5 rounded-xl border text-xs transition-all ${
                            isActive
                              ? 'bg-blue-50 border-blue-400 shadow-sm'
                              : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="font-semibold text-slate-900 truncate">
                              "{row.sentence_start}..."
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-600 shrink-0">
                              {row.category}
                            </span>
                          </div>
                          <div className="text-[11px] text-blue-800 font-medium flex items-center gap-1.5 flex-wrap">
                            <span>근거: {row.evidence}</span>
                            {row.experience_ids.map((eid) => (
                              <span
                                key={eid}
                                className="px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px] font-bold"
                              >
                                {eid}
                              </span>
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <FileWarning className="w-4 h-4 text-indigo-600" />
                    원본 경험 원장 (experience_notes.md)
                  </h3>
                  {selectedExpIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExpIds([]);
                        setSelectedSentenceIdx(null);
                      }}
                      className="text-[11px] text-blue-600 hover:underline font-medium"
                    >
                      하이라이트 해제 ({selectedExpIds.join(', ')})
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {experiences.map((exp) => {
                    const highlighted = selectedExpIds.includes(exp.id);
                    return (
                      <div
                        key={exp.id}
                        className={`p-3 rounded-xl border transition-all text-xs ${
                          highlighted
                            ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-300 shadow-md'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                highlighted
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-800 text-white'
                              }`}
                            >
                              {exp.id}
                            </span>
                            <span>{exp.title}</span>
                          </div>
                          {exp.needs_check ? (
                            <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                              확인 필요
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              확인 완료
                            </span>
                          )}
                        </div>
                        <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-700 leading-relaxed">
                          {exp.body}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          {!aiDraftText && !finalDraftText && (
            <div className="text-center text-xs text-slate-500 py-2">
              위의 6단계 대화 흐름에서 개요를 확인한 뒤 [6. 초안 작성]을 누르면 초안이 생성됩니다.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
