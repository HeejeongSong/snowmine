import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  FileCode2,
  HelpCircle,
  Mic,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api/client';
import type { InterviewReport, InterviewState, VoiceSample } from '../types';

interface FeedbackDashboardProps {
  onOpenDocumentEditor: (filename: string, hintPoint?: string) => void;
}

export const FeedbackDashboard: React.FC<FeedbackDashboardProps> = ({
  onOpenDocumentEditor,
}) => {
  const [interviewState, setInterviewState] = useState<InterviewState | null>(null);
  const [logMd, setLogMd] = useState('');
  const [feedbackMd, setFeedbackMd] = useState('');
  const [voiceSample2R, setVoiceSample2R] = useState<VoiceSample | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [rawTab, setRawTab] = useState<'feedback' | 'log'>('feedback');

  useEffect(() => {
    const load = async () => {
      const [meRes, filesRes, v2] = await Promise.all([
        api.getMe(),
        api.listWorkspaceFiles(),
        api.getVoiceSample(2),
      ]);
      setInterviewState(meRes.interview_state || null);
      setLogMd(filesRes.files['interview_log.md'] || '');
      setFeedbackMd(filesRes.files['interview_feedback.md'] || '');
      setVoiceSample2R(v2);
    };
    load();
  }, []);

  const report: InterviewReport | null = interviewState?.parsed_feedback || null;
  const structured = report?.structured || null;
  const parseFailed = report !== null && !report.parse_success;

  // Use recorded sample metrics from interview if available, else 2R sample for chart preview
  const voiceMetrics =
    interviewState?.voice_metrics_log && interviewState.voice_metrics_log.length > 0
      ? interviewState.voice_metrics_log[interviewState.voice_metrics_log.length - 1]
      : voiceSample2R?.voice_metrics || null;

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h2 className="font-bold text-slate-900 text-base">
            최종 모의면접 입체 피드백 리포트
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            모의면접 챗봇이 출력한 `interview_log.md`와 `interview_feedback.md`를 파싱해 시각화했습니다.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowRaw((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>{showRaw ? '대시보드 보기' : 'MD 원문 보기'}</span>
          </button>
          {feedbackMd && (
            <button
              type="button"
              onClick={() => downloadFile('interview_feedback.md', feedbackMd)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>피드백 MD 다운로드</span>
            </button>
          )}
          {logMd && (
            <button
              type="button"
              onClick={() => downloadFile('interview_log.md', logMd)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>면접 기록 다운로드</span>
            </button>
          )}
        </div>
      </div>

      {/* Fallback Raw View when parsing failed */}
      {parseFailed && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <AlertTriangle className="w-5 h-5" />
            <span>면접 결과 코드블록 파싱에 실패하여 챗봇 원문을 그대로 표시합니다.</span>
          </div>
          <pre className="p-4 rounded-xl bg-white border border-amber-200 text-xs whitespace-pre-wrap font-mono text-slate-800 overflow-x-auto">
            {report?.raw_output || interviewState?.raw_final_output}
          </pre>
        </div>
      )}

      {/* Raw Markdown Toggle View */}
      {showRaw && !parseFailed ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRawTab('feedback')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                rawTab === 'feedback' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              interview_feedback.md
            </button>
            <button
              type="button"
              onClick={() => setRawTab('log')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                rawTab === 'log' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              interview_log.md
            </button>
          </div>
          <pre className="p-5 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed whitespace-pre-wrap overflow-x-auto">
            {rawTab === 'feedback'
              ? feedbackMd || '// interview_feedback.md 파일이 아직 생성되지 않았습니다.'
              : logMd || '// interview_log.md 파일이 아직 생성되지 않았습니다.'}
          </pre>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card 1: Weak Answers Diagnosis */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <span>2라운드 약점 진단 카드 (약한 순)</span>
              </h3>
              <span className="text-xs text-slate-500">
                {structured?.weak_cards.length || 0}건
              </span>
            </div>

            {structured && structured.weak_cards.length > 0 ? (
              <div className="space-y-3">
                {structured.weak_cards.map((card, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {card.q_no && (
                        <span className="px-2 py-0.5 rounded bg-rose-700 text-white text-[11px] font-bold">
                          {card.q_no}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-[11px] font-bold">
                        {card.weakness_type}
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">
                      <strong>진단:</strong> {card.diagnosis}
                    </p>
                    {card.evidence && (
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        <strong>근거:</strong> {card.evidence}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                아직 분석된 약점 카드가 없습니다. 4단계에서 모의면접을 종료하거나 체크포인트를 로드해 주세요.
              </p>
            )}

            {/* Round 1 Good Points */}
            {structured && structured.r1_good.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  1라운드(인사)에서 잘 설명한 부분
                </h4>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {structured.r1_good.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Card 2: Filler Word Frequency Bar Chart (Sample Data) */}
          <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-indigo-600" />
                <span>음성 말버릇 빈도 분석</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                샘플 데이터
              </span>
            </div>

            {voiceMetrics ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500">발화 속도</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {voiceMetrics.speech_rate_spm}
                    </div>
                    <div className="text-[10px] text-slate-500">음절/분</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="text-[11px] text-rose-700">총 말버릇</div>
                    <div className="text-base font-bold text-rose-700 mt-0.5">
                      {voiceMetrics.total_fillers}회
                    </div>
                    <div className="text-[10px] text-rose-600">간투사 합계</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500">긴 침묵</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {voiceMetrics.long_pauses_count}회
                    </div>
                    <div className="text-[10px] text-slate-500">2초 이상</div>
                  </div>
                </div>

                {/* Horizontal Bar Chart */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    말버릇 단어별 빈도 막대 차트
                  </div>
                  {Object.entries(voiceMetrics.filler_counts).map(([word, count]) => {
                    const maxVal = Math.max(...Object.values(voiceMetrics.filler_counts), 1);
                    const pct = Math.round((count / maxVal) * 100);
                    return (
                      <div key={word} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-bold text-slate-800">"{word}"</span>
                          <span className="font-semibold text-indigo-700">{count}회</span>
                        </div>
                        <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-rose-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {voiceSample2R && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="font-bold text-slate-800 flex items-center gap-1">
                      <Mic className="w-3.5 h-3.5 text-rose-500" />
                      <span>샘플 발화 원문 ({voiceMetrics.speech_rate_status})</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {voiceSample2R.raw_transcript_verbatim}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">음성 샘플 데이터가 없습니다.</p>
            )}
          </section>

          {/* Card 3: Document Revision Shortcuts (Closed-Loop) */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-emerald-600" />
                <span>이력서·자소서·경험 원장 수정 위치 바로가기</span>
              </h3>
              <span className="text-[11px] text-slate-500">
                AI가 대신 고치지 않고 학생이 직접 수정합니다
              </span>
            </div>

            {structured && structured.edit_candidates.length > 0 ? (
              <div className="space-y-2.5">
                {structured.edit_candidates.map((cand, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-mono text-[11px] font-bold">
                          {cand.file}
                        </span>
                        <span className="font-bold text-slate-900">{cand.location}</span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{cand.point}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenDocumentEditor(cand.file, cand.point)}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>문서 열어 수정하기</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">문서 수정 후보가 없습니다.</p>
            )}
          </section>

          {/* Card 4: Retry Questions + Needs Verification */}
          <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2 mb-2.5">
                <HelpCircle className="w-5 h-5 text-blue-600" />
                <span>다시 답해 볼 핵심 질문 3개</span>
              </h3>
              <ol className="space-y-2 text-xs text-slate-800 list-decimal pl-4">
                {(structured?.retry_questions || []).map((q, i) => (
                  <li key={i} className="leading-relaxed">
                    {q}
                  </li>
                ))}
              </ol>
            </div>

            {structured && structured.needs_verification.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <h4 className="text-xs font-bold text-orange-800 mb-2">
                  추가 확인이 필요한 사실
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {structured.needs_verification.map((v, i) => (
                    <li
                      key={i}
                      className="p-2 rounded-lg bg-orange-50 border border-orange-200 leading-relaxed"
                    >
                      {v}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              이 피드백은 AI의 의견입니다. 항목마다 내 원본 기록과 대조해서 판단하세요.
            </p>
          </section>
        </div>
      )}
    </div>
  );
};
