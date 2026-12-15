import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileSearch,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api, streamChat } from '../api/client';
import type { JobAnalysis, JobPosting } from '../types';
import { SnowwiseModal } from './SnowwiseModal';

interface SnowwisePanelProps {
  botMode: 'Mock' | 'API';
  ensureConsent: () => Promise<boolean>;
  onJobSelected: (job: JobPosting) => void;
  onGoNext: () => void;
  onOpenDocAttach?: () => void;
}

function weightBadgeClass(weight: string): string {
  if (weight.includes('높')) {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (weight.includes('낮')) {
    return 'bg-slate-100 text-slate-600 border-slate-200';
  }
  return 'bg-amber-100 text-amber-800 border-amber-200';
}

export const SnowwisePanel: React.FC<SnowwisePanelProps> = ({
  botMode,
  ensureConsent,
  onJobSelected,
  onGoNext,
  onOpenDocAttach,
}) => {
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState('');

  // Competency analysis streaming & approval card state (P0 + P2 editable approval)
  const [analyzing, setAnalyzing] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [pendingAnalysisDoc, setPendingAnalysisDoc] = useState<string | null>(null);
  const [editingPending, setEditingPending] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');

  const loadState = useCallback(async () => {
    try {
      const [jobsRes, jaRes] = await Promise.all([api.getJobs(), api.getJobAnalysis()]);
      setJobs(jobsRes.jobs);
      setJobAnalysis(jaRes);
      if (jobsRes.selected_job_id) {
        const found = jobsRes.jobs.find((j) => j.job_id === jobsRes.selected_job_id) || null;
        setSelectedJob(found);
      } else {
        setSelectedJob(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '공고 정보를 불러오지 못했습니다.');
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handlePickFromModal = async (job: JobPosting) => {
    setModalOpen(false);
    setSelectedJob(job);
    setSavedBanner('');
    setError('');
    setPendingAnalysisDoc(null);
    setEditingPending(false);
    setStreamPreview('');
    setSaving(true);
    try {
      const res = await api.selectJob(job.job_id);
      const jaRes = await api.getJobAnalysis();
      setJobAnalysis(jaRes);
      onJobSelected(res.job);
      setSavedBanner(
        `'${job.company} — ${job.position}' 공고를 선택했습니다. 아래 [역량 분석 실행] 버튼을 눌러 공고 역량 분석(job_analysis.md)을 승인해 주세요.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '공고 선택에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunJobAnalysis = async () => {
    if (!selectedJob || analyzing) return;
    const allowed = await ensureConsent();
    if (!allowed) {
      setError('전송 동의가 완료되지 않아 챗봇을 호출하지 않았습니다.');
      return;
    }
    setError('');
    setSavedBanner('');
    setPendingAnalysisDoc(null);
    setEditingPending(false);
    setStreamPreview('');
    setAnalyzing(true);

    let acc = '';
    await streamChat(
      {
        bot_type: 'cover_letter',
        sub_mode: 'job',
        message: `선택한 공고(${selectedJob.job_id} ${selectedJob.company} — ${selectedJob.position})의 핵심 역량을 공고 원문 근거만으로 분석해 주세요.`,
      },
      {
        onDelta: (chunk) => {
          acc += chunk;
          setStreamPreview(acc);
        },
        onDone: (payload) => {
          setAnalyzing(false);
          if (payload.pending_approval?.filename === 'job_analysis.md') {
            setPendingAnalysisDoc(payload.pending_approval.content);
          } else if (payload.full_text) {
            // Fallback: allow student to review/edit raw text even if codeblock fence was omitted
            setPendingAnalysisDoc(payload.full_text);
          }
        },
        onError: (msg) => {
          setAnalyzing(false);
          setError(msg);
        },
      }
    );
  };

  const handleApproveJobAnalysis = async () => {
    if (!pendingAnalysisDoc || approving) return;
    setApproving(true);
    setError('');
    try {
      const res = await api.approveDoc('job_analysis.md', pendingAnalysisDoc);
      setPendingAnalysisDoc(null);
      setEditingPending(false);
      setStreamPreview('');
      const refreshed = await api.getJobAnalysis();
      setJobAnalysis(refreshed);
      setSavedBanner(
        res.archived_previous
          ? `공고 역량 분석(job_analysis.md)이 승인 저장되었습니다 (기존 파일 백업: archive/${res.archived_previous}). 이제 3단계 자소서로 이동할 수 있습니다.`
          : '공고 역량 분석(job_analysis.md)이 승인 저장되었습니다. 이제 3단계 자소서로 이동할 수 있습니다.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '공고 역량 분석 승인 저장에 실패했습니다.');
    } finally {
      setApproving(false);
    }
  };

  const isAnalysisConfirmed = Boolean(
    selectedJob && jobAnalysis?.confirmed && jobAnalysis.job_id === selectedJob.job_id
  );

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-5">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Briefcase className="w-5 h-5 text-blue-700" />
          <h2 className="font-bold text-slate-900 text-base">
            2. SNOWISE 채용 공고 선택 및 공고 역량 분석
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
            샘플 공고
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {botMode === 'API' && onOpenDocAttach && (
            <button
              type="button"
              onClick={onOpenDocAttach}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
              title="공고 원문(target.md) 또는 공고 역량 분석(job_analysis.md) 파일 직접 첨부"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>공고·분석 파일 첨부</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b56a8] hover:bg-[#094587] text-white text-xs font-bold shadow-sm"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>SNOWISE 채용공고 팝업 열기</span>
          </button>

          <button
            type="button"
            disabled={saving || !isAnalysisConfirmed}
            onClick={onGoNext}
            title={
              isAnalysisConfirmed
                ? '승인된 공고 역량 분석을 바탕으로 3단계 자소서로 이동합니다'
                : '공고 선택 후 역량 분석(job_analysis.md)을 먼저 승인해 주세요'
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold shadow-sm"
          >
            <span>이 공고로 자소서 작성하기</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Before selecting a job */}
      {!selectedJob ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Briefcase className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-slate-900">
              먼저 지원할 SNOWISE 채용공고를 선택해 주세요
            </h3>
            <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              공고를 선택하고 AI 공고 역량 분석(<code>job_analysis.md</code>)을 승인하면,
              3단계 팩트추적 자소서와 4단계 모의면접이 선택한 공고의 핵심 역량(J01~J06)을
              기준으로 연결됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0b56a8] hover:bg-[#094587] text-white text-sm font-bold shadow-md transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>SNOWISE 채용공고 팝업 열기</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Job Detail & 6-Item Summary Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1 flex-wrap">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  <span className="font-semibold text-slate-700">{selectedJob.company}</span>
                  <span>·</span>
                  <span>공고번호 {selectedJob.job_id}</span>
                  <span>·</span>
                  <span>{selectedJob.employment_type}</span>
                  <span>·</span>
                  <span>{selectedJob.location}</span>
                  <span>·</span>
                  <span>마감 {selectedJob.deadline}</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{selectedJob.position}</h3>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
              >
                다른 공고 고르기
              </button>
            </div>

            <div
              className={`grid grid-cols-1 ${
                selectedJob.poster_url ? 'xl:grid-cols-2' : ''
              } gap-6 items-start`}
            >
              {selectedJob.poster_url && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      선택한 공고 원본 포스터 이미지
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                      포스터 텍스트 샘플 (향후 Vision 연동)
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                    <img
                      src={selectedJob.poster_url}
                      alt={`${selectedJob.company} 채용 포스터`}
                      className="w-full h-auto object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    ※ 챗봇에는 이미지 대신 구조화된 공고 텍스트(<code>&lt;job_posting&gt;</code>)를 전송합니다.
                  </p>
                </div>
              )}

              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-900 text-sm">
                    공고 핵심 요건 (6개 항목 원문)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                    공고 원문 요약
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                  <div className="font-bold text-blue-900 mb-1">1. 직무</div>
                  <div className="text-slate-800">{selectedJob.detail.role}</div>
                </div>

                <div>
                  <div className="font-bold text-slate-900 mb-1.5">2. 담당 업무</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                    {selectedJob.detail.responsibilities.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="font-bold text-slate-900 mb-1.5">3. 자격 요건</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                    {selectedJob.detail.qualifications.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="font-bold text-slate-900 mb-1.5">4. 우대 사항</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                    {selectedJob.detail.preferred.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="font-bold text-slate-900 mb-1">5. 제출 서류</div>
                    <div className="text-slate-700">{selectedJob.detail.documents.join(', ')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="font-bold text-slate-900 mb-1">6. 전형 절차</div>
                    <div className="text-slate-700">{selectedJob.detail.process}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Job Competency Analysis Section (job_analysis.md) */}
          <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 bg-indigo-950 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileSearch className="w-5 h-5 text-sky-300" />
                <div>
                  <h3 className="font-bold text-sm">
                    공고 역량 분석 (<code className="text-sky-200">job_analysis.md</code>)
                  </h3>
                  <p className="text-[11px] text-indigo-200 mt-0.5">
                    공고 원문 문구만 근거로 핵심 역량(J01~J06)·비중·확인 질문을 도출합니다. 승인 후 3단계 자소서로 이동할 수 있습니다.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isAnalysisConfirmed && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold">
                    승인 완료 ({selectedJob.job_id})
                  </span>
                )}
                <button
                  type="button"
                  disabled={analyzing || saving}
                  onClick={handleRunJobAnalysis}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>역량 분석 중...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isAnalysisConfirmed ? '역량 분석 다시 실행' : '역량 분석 실행'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              {/* Streaming preview while running */}
              {analyzing && (
                <div className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs whitespace-pre-wrap max-h-60 overflow-y-auto">
                  {streamPreview || '공고 원문에서 핵심 역량과 근거 문구를 추출하고 있습니다...'}
                </div>
              )}

              {/* Approval Card (with P2 optional inline edit before saving) */}
              {pendingAnalysisDoc && !analyzing && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-amber-950 text-sm">
                      공고 역량 분석(`job_analysis.md`) 초안이 생성되었습니다
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingPending((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{editingPending ? '미리보기 모드' : '항목 직접 수정/제거'}</span>
                    </button>
                  </div>
                  <p className="text-amber-900">
                    공고 원문과 어긋나거나 불필요한 역량 항목이 있으면 직접 수정·제거한 뒤 승인 저장할 수 있습니다.
                  </p>

                  {editingPending ? (
                    <textarea
                      value={pendingAnalysisDoc}
                      onChange={(e) => setPendingAnalysisDoc(e.target.value)}
                      rows={14}
                      className="w-full p-3 rounded-xl bg-white border border-amber-300 font-mono text-[11px] text-slate-800 leading-relaxed focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  ) : (
                    <pre className="p-3.5 rounded-xl bg-white border border-amber-200 max-h-72 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-slate-800 leading-relaxed">
                      {pendingAnalysisDoc}
                    </pre>
                  )}

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={approving}
                      onClick={handleApproveJobAnalysis}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{approving ? '저장 중...' : '승인 및 job_analysis.md 저장'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAnalysisDoc(null);
                        setEditingPending(false);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                    >
                      보류
                    </button>
                  </div>
                </div>
              )}

              {/* Approved Competencies List */}
              {isAnalysisConfirmed && jobAnalysis ? (
                <div className="space-y-4">
                  {jobAnalysis.parse_success && jobAnalysis.items.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {jobAnalysis.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-indigo-700 text-white font-mono text-[11px] font-bold">
                                {item.id}
                              </span>
                              <span className="font-bold text-slate-900">{item.name}</span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${weightBadgeClass(
                                item.weight
                              )}`}
                            >
                              비중: {item.weight}
                            </span>
                          </div>
                          {item.evidence && (
                            <p className="text-[11px] text-slate-700 leading-relaxed">
                              <strong className="text-slate-900">공고 근거:</strong> {item.evidence}
                            </p>
                          )}
                          {item.question && (
                            <p className="text-[11px] text-indigo-800 bg-indigo-50/70 px-2.5 py-1.5 rounded-lg border border-indigo-100">
                              <strong>확인 질문:</strong> {item.question}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                      <div className="font-bold text-amber-900">
                        역량 카드 파싱에 실패하여 승인된 `job_analysis.md` 원문을 그대로 표시합니다.
                      </div>
                      <pre className="p-3 rounded-lg bg-white border border-amber-200 whitespace-pre-wrap font-mono text-[11px] text-slate-800">
                        {jobAnalysis.raw_text}
                      </pre>
                    </div>
                  )}

                  {jobAnalysis.unverified_items.length > 0 && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                      <strong className="text-slate-800">공고에서 확인되지 않은 항목:</strong>{' '}
                      {jobAnalysis.unverified_items.join(' · ')}
                    </div>
                  )}

                  <div className="pt-2 flex justify-end border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onGoNext}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm"
                    >
                      <span>이 공고로 자소서 작성하기</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                !analyzing &&
                !pendingAnalysisDoc && (
                  <div className="p-6 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/30 text-center space-y-2.5">
                    <p className="text-xs text-slate-700 leading-relaxed">
                      아직 이 공고(<strong>{selectedJob.company}</strong>)의 역량 분석이 승인되지
                      않았습니다. <strong>[역량 분석 실행]</strong>을 눌러 공고 역량(J01~J06)을
                      추출하고 승인해 주세요.
                    </p>
                    <button
                      type="button"
                      onClick={handleRunJobAnalysis}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>역량 분석 실행</span>
                    </button>
                  </div>
                )
              )}
            </div>
          </section>
        </div>
      )}

      {/* SNOWWISE Popup Modal */}
      {modalOpen && (
        <SnowwiseModal
          jobs={jobs}
          selectedJobId={selectedJob?.job_id || null}
          onSelect={handlePickFromModal}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
};
