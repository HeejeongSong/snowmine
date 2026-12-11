import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  FileText,
  Sparkles,
} from 'lucide-react';
import { api, streamChat } from '../api/client';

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
  const [streaming, setStreaming] = useState(false);
  const [approving, setApproving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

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
    setStreaming(true);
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
          setStreaming(false);
          if (payload.pending_approval?.filename === 'strengths.md') {
            setPendingStrengthsDoc(payload.pending_approval.content);
          }
        },
        onError: (msg) => {
          setStreaming(false);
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
          : 'strengths.md가 확정 저장되었습니다. 아래 지원 직무 맞춤 이력서 개선안을 확인하세요.'
      );
      onDocumentsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : '강점 저장 실패');
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Coach A Interactive Strengths Analysis */}
      <div className="lg:col-span-7 space-y-4">
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-indigo-600" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  작성 코치 실습 A — 강점 분석 &amp; 이력서 개선안
                </h3>
                <p className="text-[11px] text-slate-500">
                  `experience_notes.md`에서 근거 번호 기반 강점 후보 2개를 찾고, 학생 확정 후
                  `strengths.md` 저장 및 지원 직무 맞춤 이력서 개선안을 제시합니다.
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                botMode === 'API'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-sky-50 text-sky-700 border-sky-200'
              }`}
            >
              {botMode}
            </span>
          </div>

          <div className="p-5 space-y-4">
            {/* Step buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={streaming || gateBlocked}
                onClick={() =>
                  runCoachA(
                    'experience_notes.md를 바탕으로 근거 경험 번호(E01, E02 등)가 포함된 강점 후보 2개를 제안해 주세요.',
                    'propose'
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                <span>1. 강점 후보 2개 분석하기</span>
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
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-bold shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>2. 강점 확정 · 역량 갭 표 &amp; 이력서 개선안 받기</span>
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

            {/* Structured Strength Candidate Cards */}
            {proposalText && (
              <div className="space-y-3">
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

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs whitespace-pre-wrap leading-relaxed text-slate-800">
                  <div className="flex items-center gap-1.5 font-bold text-indigo-700 mb-2">
                    <Bot className="w-4 h-4" />
                    <span>작성 코치 강점 후보 제안</span>
                  </div>
                  {proposalText}
                </div>
              </div>
            )}

            {/* Approval Banner for strengths.md */}
            {pendingStrengthsDoc && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-2.5">
                <div className="font-bold text-amber-950">
                  `strengths.md` 초안이 생성되었습니다. 승인 후에만 저장됩니다.
                </div>
                <p className="text-amber-900">
                  승인하면 `workspace/strengths.md`로 저장되며 기존 파일은 `archive/`에 자동
                  백업됩니다.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={approving}
                    onClick={handleApproveStrengths}
                    className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                  >
                    {approving ? '저장 중...' : '승인 및 strengths.md 저장'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingStrengthsDoc(null)}
                    className="px-3 py-2 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold"
                  >
                    보류
                  </button>
                </div>
              </div>
            )}

            {/* Resume Improvement Guide */}
            {resumeGuideText && (
              <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs whitespace-pre-wrap leading-relaxed text-slate-800">
                <div className="font-bold text-emerald-900 mb-2">
                  지원 직무 맞춤 `resume.md` 개선안 (원본 사실 유지 · E03 실습 수준 준수)
                </div>
                {resumeGuideText}
              </div>
            )}

            {!proposalText && !resumeGuideText && (
              <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500 space-y-2">
                <p>
                  먼저 <strong>[1. 강점 후보 2개 분석하기]</strong> 버튼을 눌러 `experience_notes.md`
                  기반 강점 후보 2개와 근거 경험 번호를 확인해 보세요.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right: Saved strengths.md viewer + Next Tab CTA */}
      <div className="lg:col-span-5 flex flex-col space-y-4">
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm flex-1 flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>저장된 strengths.md</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                strengthsMd
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {strengthsMd ? '확정 저장됨' : '미저장'}
            </span>
          </div>

          <div className="p-4 flex-1 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap min-h-[260px]">
            {strengthsMd ||
              '// 강점 후보 2개를 확정하고 [승인 및 strengths.md 저장]을 완료하면 여기에 표시됩니다.'}
          </div>

          <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
            <button
              type="button"
              onClick={onGoToCoverLetterTab}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm"
            >
              <span>자소서 작성 · 팩트 추적 (실습 B) 탭으로 이동</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
