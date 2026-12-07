import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import type { JobPosting } from '../types';
import { SnowwiseModal } from './SnowwiseModal';

interface SnowwisePanelProps {
  onJobSelected: (job: JobPosting) => void;
  onGoNext: () => void;
}

export const SnowwisePanel: React.FC<SnowwisePanelProps> = ({
  onJobSelected,
  onGoNext,
}) => {
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [summaryRevealed, setSummaryRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState('');

  useEffect(() => {
    const load = async () => {
      const res = await api.getJobs();
      setJobs(res.jobs);
      // Do not auto-reveal everything before clicking; keep step-by-step demo flow clean.
      if (res.selected_job_id) {
        const found = res.jobs.find((j) => j.job_id === res.selected_job_id) || null;
        if (found) {
          setSelectedJob(found);
        }
      }
    };
    load();
  }, []);

  const handlePickFromModal = async (job: JobPosting) => {
    setModalOpen(false);
    setSelectedJob(job);
    setSummaryRevealed(false); // Reveal summary only when user clicks analyze button!
    setSavedBanner('');
    setSaving(true);
    try {
      const res = await api.selectJob(job.job_id);
      onJobSelected(res.job);
      setSavedBanner(
        `'${job.company} — ${job.position}' 공고를 선택했습니다. 아래에서 [공고 요건 요약 확인] 버튼을 눌러 주세요.`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-5">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Briefcase className="w-5 h-5 text-blue-700" />
          <h2 className="font-bold text-slate-900 text-base">SNOWISE 채용 공고 선택</h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
            샘플 데이터
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800">
            SNOWISE · 포스터 인식 향후 연동
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b56a8] hover:bg-[#094587] text-white text-xs font-bold shadow-sm"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>SNOWISE 채용공고 팝업 열기</span>
          </button>

          {selectedJob && summaryRevealed && (
            <button
              type="button"
              disabled={saving}
              onClick={onGoNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-sm"
            >
              <span>이 공고로 모의면접 설정하기</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {savedBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Step 1: Before selecting a job, invite user to open the SNOWWISE popup */}
      {!selectedJob ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Briefcase className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-slate-900">
              교내 SNOWISE 채용공고 목록에서 지원할 공고를 선택해 주세요
            </h3>
            <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              아래 버튼을 클릭하면 SNOWISE 채용공고 게시판 팝업이 열립니다. 공고 하나를 선택하면
              포스터 이미지 확인 → 6개 핵심 요건 분석 → 모의면접 설정 순으로 단계별로 진행됩니다.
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
        /* Step 2: Job selected -> show poster/header first, then reveal 6-item summary on button click */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                <Building2 className="w-4 h-4 text-blue-700" />
                <span className="font-semibold text-slate-700">{selectedJob.company}</span>
                <span>·</span>
                <span>{selectedJob.employment_type}</span>
                <span>·</span>
                <span>{selectedJob.location}</span>
                <span>·</span>
                <span>마감 {selectedJob.deadline}</span>
              </div>
              <h3 className="text-lg font-bold text-slate-900">{selectedJob.position}</h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
              >
                다른 공고 고르기
              </button>
              {!summaryRevealed && (
                <button
                  type="button"
                  onClick={() => setSummaryRevealed(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {selectedJob.poster_url
                      ? '포스터 요건 분석 결과 보기 (샘플)'
                      : '공고 6개 핵심 요건 요약 보기'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div
            className={`grid grid-cols-1 ${
              selectedJob.poster_url ? 'xl:grid-cols-2' : ''
            } gap-6 items-start`}
          >
            {/* Poster preview if image-based */}
            {selectedJob.poster_url && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    선택한 공고 원본 포스터 이미지
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    포스터 인식: 샘플 데이터 (향후 연동)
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
                  ※ 챗봇에는 이미지 대신 정리된 텍스트(`detail`) 내용을 전송합니다.
                </p>
              </div>
            )}

            {/* Step 3: 6-item extracted summary (revealed upon click!) */}
            {!summaryRevealed ? (
              <div className="p-8 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 text-center space-y-3">
                <FileSearch className="w-9 h-9 text-indigo-600 mx-auto" />
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-slate-900">
                    공고 요건 6개 항목 분석 대기 중
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    아래 버튼을 누르면 직무 · 담당 업무 · 자격 요건 · 우대 사항 · 제출 서류 · 전형
                    절차가 구조화되어 표시됩니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryRevealed(true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {selectedJob.poster_url
                      ? '포스터 요건 분석하기 (샘플 데이터)'
                      : '공고 요건 6개 항목 추출하기'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-900 text-sm">
                    추출된 공고 핵심 요건 (6개 항목)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    분석 완료 (챗봇 전달 텍스트)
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
                  {selectedJob.job_id === '1081' && (
                    <p className="mt-1.5 text-[11px] text-indigo-700 bg-indigo-50 px-2.5 py-1.5 rounded-lg border border-indigo-100">
                      Tip: AWS(S3, Athena) 우대 사항은 `E03` 부트캠프(3주 실습 수료)와 연결되지만,
                      실습 수준을 넘어 과장하지 않도록 면접에서 검증합니다.
                    </p>
                  )}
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

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={onGoNext}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm"
                  >
                    <span>4단계 모의면접 설정으로 이동</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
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
