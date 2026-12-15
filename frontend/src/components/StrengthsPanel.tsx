import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import { MarkdownMessage } from './MarkdownMessage';

interface StrengthsPanelProps {
  botMode: 'Mock' | 'API';
  gateBlocked?: boolean;
  ensureConsent: () => Promise<boolean>;
  onGoToCoverLetterTab: () => void;
  onDocumentsChanged: () => void;
}

export const StrengthsPanel: React.FC<StrengthsPanelProps> = ({
  botMode,
  gateBlocked = false,
  ensureConsent,
  onGoToCoverLetterTab,
  onDocumentsChanged,
}) => {
  const [strengthsMd, setStrengthsMd] = useState('');
  const [proposalText, setProposalText] = useState('');
  const [resumeGuideText, setResumeGuideText] = useState('');
  const [pendingStrengthsDoc, setPendingStrengthsDoc] = useState<string | null>(null);
  const [streamingMode, setStreamingMode] = useState<'propose' | 'confirm' | null>(null);
  const [approving, setApproving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const streaming = streamingMode !== null;

  useEffect(() => {
    const load = async () => {
      try {
        const filesRes = await api.listWorkspaceFiles();
        if (filesRes.files['strengths.md']) {
          setStrengthsMd(filesRes.files['strengths.md']);
        }
      } catch {
        // ignore
      }
    };
    load();
  }, []);

  const runCoachA = async (userMessage: string, mode: 'propose' | 'confirm') => {
    const allowed = await ensureConsent();
    if (!allowed) {
      setError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }
    setError('');
    setNotice('');
    setStreamingMode(mode);
    if (mode === 'propose') {
      setProposalText('');
    } else {
      setResumeGuideText('');
    }

    let acc = '';
    await streamChat(
      {
        bot_type: 'cover_letter',
        sub_mode: 'coach_a',
        message: userMessage,
      },
      {
        onDelta: (chunk) => {
          acc += chunk;
          if (mode === 'propose') {
            setProposalText(acc);
          } else {
            setResumeGuideText(acc);
          }
        },
        onDone: (payload) => {
          setStreamingMode(null);
          if (payload.pending_approval?.filename === 'strengths.md') {
            setPendingStrengthsDoc(payload.pending_approval.content);
          }
        },
        onError: (msg) => {
          setStreamingMode(null);
          setError(msg);
        },
      }
    );
  };

  const handleApproveStrengths = async () => {
    if (!pendingStrengthsDoc) return;
    setApproving(true);
    setError('');
    try {
      const res = await api.approveDoc('strengths.md', pendingStrengthsDoc);
      setStrengthsMd(res.content);
      setPendingStrengthsDoc(null);
      setNotice(
        res.archived_previous
          ? `strengths.md가 확정 저장되었습니다. (기존 파일 백업: archive/${res.archived_previous})`
          : 'strengths.md가 확정 저장되었습니다.'
      );
      onDocumentsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '강점 저장 실패');
    } finally {
      setApproving(false);
    }
  };

  const hasStep1 = Boolean(proposalText);
  const hasStep2 = Boolean(resumeGuideText);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                강점 분석 &amp; 이력서 개선안 (실습 A)
              </h3>
              {strengthsMd && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  강점 확정됨
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              경험 원장에서 근거 기반 강점 2개를 먼저 도출하고, 선택한 공고 역량과 비교해 이력서 개선안까지 정리합니다.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToCoverLetterTab}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm transition-colors"
        >
          <span>자소서 작성 (실습 B)로 이동</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="p-5 space-y-5">
        {/* Intuitive 2-Step Action Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={streaming || gateBlocked}
            onClick={() =>
              runCoachA(
                'experience_notes.md를 바탕으로 근거 경험 번호(E01, E02 등)가 포함된 강점 후보 2개를 제안해 주세요.',
                'propose'
              )
            }
            className={`group text-left p-4 rounded-xl border transition-all disabled:opacity-50 flex items-center justify-between gap-3 ${
              hasStep1
                ? 'bg-indigo-50/70 border-indigo-300 hover:bg-indigo-50'
                : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
            }`}
          >
            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold flex items-center gap-1.5 ${
                  hasStep1 ? 'text-indigo-900' : 'text-white'
                }`}
              >
                {streamingMode === 'propose' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : hasStep1 ? (
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>1단계 · 강점 후보 2개 분석하기</span>
              </div>
              <p
                className={`text-[11px] ${
                  hasStep1 ? 'text-indigo-700' : 'text-indigo-100'
                }`}
              >
                {streamingMode === 'propose'
                  ? '경험 원장을 분석하고 있습니다...'
                  : '경험 원장(E01·E02 등)에서 사실 근거가 있는 강점 2개를 추출합니다.'}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                hasStep1
                  ? 'bg-white border border-indigo-200 text-indigo-700'
                  : 'bg-white/20 text-white'
              }`}
            >
              {hasStep1 ? '다시 분석' : '실행'}
            </span>
          </button>

          <button
            type="button"
            disabled={streaming || gateBlocked || (!proposalText && !strengthsMd)}
            onClick={() =>
              runCoachA(
                '제안해 준 강점 후보 2개를 확정합니다. strengths.md 양식으로 정리하고 승인된 공고 역량(job_analysis.md) 기준 역량 갭 표와 resume.md 개선안을 제시해 주세요.',
                'confirm'
              )
            }
            className={`group text-left p-4 rounded-xl border transition-all disabled:opacity-40 flex items-center justify-between gap-3 ${
              hasStep2
                ? 'bg-blue-50/70 border-blue-300 hover:bg-blue-50'
                : hasStep1 || strengthsMd
                ? 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800 shadow-sm'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}
          >
            <div className="space-y-0.5">
              <div
                className={`text-xs font-bold flex items-center gap-1.5 ${
                  hasStep2
                    ? 'text-blue-900'
                    : hasStep1 || strengthsMd
                    ? 'text-white'
                    : 'text-slate-500'
                }`}
              >
                {streamingMode === 'confirm' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>2단계 · 강점 확정 · 역량 갭 표 &amp; 이력서 개선안 받기</span>
              </div>
              <p
                className={`text-[11px] ${
                  hasStep2
                    ? 'text-blue-700'
                    : hasStep1 || strengthsMd
                    ? 'text-blue-100'
                    : 'text-slate-400'
                }`}
              >
                {streamingMode === 'confirm'
                  ? '공고 역량 갭 표와 이력서 개선안을 생성하고 있습니다...'
                  : '1단계 강점을 바탕으로 공고 역량 갭과 resume.md 개선안을 도출합니다.'}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                hasStep2
                  ? 'bg-white border border-blue-200 text-blue-700'
                  : hasStep1 || strengthsMd
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 text-slate-500'
              }`}
            >
              {hasStep2 ? '다시 받기' : '실행'}
            </span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Approval Banner for strengths.md */}
        {pendingStrengthsDoc && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-bold text-sm text-amber-950">
                  강점 분석 초안(`strengths.md`)이 준비되었습니다
                </div>
                <p className="text-amber-900">
                  아래 내용을 확인한 뒤 승인하면 `strengths.md`로 저장되고 바로 <strong>자소서 작성(실습 B)</strong> 단계로 넘어갑니다.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={approving}
                  onClick={handleApproveStrengths}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{approving ? '저장 중...' : '승인 저장 & 실습 B로 이동'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingStrengthsDoc(null)}
                  className="px-3 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                >
                  보류
                </button>
              </div>
            </div>
            <details className="rounded-lg bg-white/80 border border-amber-200 p-2.5">
              <summary className="cursor-pointer font-semibold text-amber-900">
                저장될 strengths.md 내용 미리보기
              </summary>
              <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-700 leading-relaxed">
                {pendingStrengthsDoc}
              </pre>
            </details>
          </div>
        )}

        {/* Results Area: Side-by-side when both steps are present, full-width when only Step 1 */}
        {proposalText || resumeGuideText ? (
          <div
            className={`grid grid-cols-1 gap-4 ${
              proposalText && resumeGuideText ? 'lg:grid-cols-2' : ''
            }`}
          >
            {proposalText && (
              <div className="space-y-3">
                {/* Preset highlight cards only in Mock mode where content is deterministic */}
                {botMode === 'Mock' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-indigo-900">강점 후보 1</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                          근거: E01
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900">
                        입력 데이터 품질 점검 및 오류 케이스 구조화
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        공지 PDF 120건 수집·표 깨짐 30건 정비, 오답 25개 분류 및 프롬프트 수정
                        (Python 코드 범위·정확도 수치는 [확인 필요])
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-blue-900">강점 후보 2</span>
                        <span className="px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-bold">
                          근거: E02
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900">
                        사용자 반응 데이터 기반 콘텐츠 기획·개선
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        학부생 42명 설문 기반 시각화 오류 5종 가이드 제작, 노션 트래킹으로 시리즈
                        3편 평균 조회수 430회(기존 약 180회 대비 2.4배)
                      </p>
                    </div>
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed text-slate-800">
                  <div className="flex items-center gap-1.5 font-bold text-indigo-700 mb-2">
                    <Bot className="w-4 h-4" />
                    <span>1단계 결과 · 강점 후보 제안</span>
                  </div>
                  <MarkdownMessage content={proposalText} />
                </div>
              </div>
            )}

            {resumeGuideText && (
              <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs leading-relaxed text-slate-800">
                <div className="flex items-center gap-1.5 font-bold text-emerald-900 mb-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>2단계 결과 · 공고 역량 갭 표 &amp; 이력서 개선안</span>
                </div>
                <MarkdownMessage content={resumeGuideText} />
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                <strong>강점 후보 2개 분석</strong> 실행
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-300 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                <strong>역량 갭 표 · 이력서 개선안</strong> 확인
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-300 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                <strong>승인 저장</strong> 후 자소서 작성(실습 B) 진행
              </span>
            </div>
          </div>
        )}

        {/* Collapsible Saved strengths.md (only shown when already saved, never an empty black box) */}
        {strengthsMd && (
          <details className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs">
            <summary className="cursor-pointer font-bold text-slate-700 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>저장된 strengths.md 원문 보기</span>
            </summary>
            <pre className="mt-3 p-3.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {strengthsMd}
            </pre>
          </details>
        )}
      </div>
    </section>
  );
};
