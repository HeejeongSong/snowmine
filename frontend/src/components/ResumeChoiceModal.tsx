import React, { useState } from 'react';
import { Clock, Play, RotateCcw } from 'lucide-react';
import type { InterviewState, UserProgress } from '../types';

interface ResumeChoiceModalProps {
  studentName: string;
  studentId: string;
  progress: UserProgress;
  interviewState: InterviewState | null;
  files: string[];
  onResume: () => void;
  onStartFresh: () => Promise<void>;
}

const STEP_NAMES: Record<number, string> = {
  1: '1. 학사연동·이력서',
  2: '2. SNOWISE 공고·역량',
  3: '3. 팩트추적 자소서',
  4: '4. 모의면접',
  5: '5. 최종 리포트',
};

const COVER_STAGE_NAMES: Record<string, string> = {
  input: '문항 입력',
  interpret: '문항 해석',
  material: '소재 선택',
  questions: '소재 질문',
  outline: '개요 확인',
  draft: '초안 작성',
};

export const ResumeChoiceModal: React.FC<ResumeChoiceModalProps> = ({
  studentName,
  studentId,
  progress,
  interviewState,
  files,
  onResume,
  onStartFresh,
}) => {
  const [resetting, setResetting] = useState(false);

  const handleFresh = async () => {
    setResetting(true);
    try {
      await onStartFresh();
    } finally {
      setResetting(false);
    }
  };

  const ivStatus = interviewState?.status || 'not_started';
  const ivLabel =
    ivStatus === 'round1'
      ? `1라운드 진행 중 (Q${interviewState?.question_no || 1}/3)`
      : ivStatus === 'round1_done'
      ? '1라운드 완료 (2라운드 대기)'
      : ivStatus === 'round2'
      ? `2라운드 진행 중 (Q${interviewState?.question_no || 4}/8)`
      : ivStatus === 'completed'
      ? '면접 완료 (최종 리포트 생성됨)'
      : '시작 전';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 bg-blue-900 text-white">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="w-5 h-5 text-sky-300" />
            <h3 className="font-bold text-base">이전 진행 기록이 있습니다</h3>
          </div>
          <p className="text-xs text-blue-200">
            {studentName} ({studentId}) 님의 작성 단계·대화 이력·면접 진행 상태가 SQLite에 저장되어
            있습니다.
          </p>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-500">마지막 단계</span>
              <strong className="text-blue-800">
                {STEP_NAMES[progress.current_step] || `${progress.current_step}단계`}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">자소서 작성 단계</span>
              <strong className="text-slate-800">
                {COVER_STAGE_NAMES[progress.cover_letter_stage] || progress.cover_letter_stage}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">모의면접 진행 상태</span>
              <strong className="text-slate-800">{ivLabel}</strong>
            </div>
            {files.length > 0 && (
              <div className="pt-2 border-t border-slate-200">
                <span className="text-slate-500 block mb-1">저장된 문서 ({files.length}건)</span>
                <div className="flex flex-wrap gap-1">
                  {files.map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onResume}
              disabled={resetting}
              className="py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Play className="w-4 h-4" />
              <span>이어하기</span>
            </button>
            <button
              type="button"
              onClick={handleFresh}
              disabled={resetting}
              className="py-3 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-sm inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{resetting ? '초기화 중...' : '처음부터'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
