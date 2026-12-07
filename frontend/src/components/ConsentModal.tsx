import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, X, XCircle } from 'lucide-react';

interface ConsentModalProps {
  onApprove: () => Promise<void>;
  onDecline: () => void;
}

export const ConsentModal: React.FC<ConsentModalProps> = ({
  onApprove,
  onDecline,
}) => {
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    if (!checked) return;
    setSubmitting(true);
    try {
      await onApprove();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="font-bold text-base">AI 챗봇 자료 전송 동의</h3>
          </div>
          <button
            type="button"
            onClick={onDecline}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-300"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            첫 AI 챗봇 호출 전, 어떤 항목이 AI 챗봇에 전달되고 어떤 항목이 제외(마스킹)되는지
            확인해 주세요. <strong>동의하지 않으면 챗봇 호출이 진행되지 않습니다.</strong>
          </p>

          {/* Items SENT */}
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
            <div className="font-bold text-blue-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-blue-700" />
              <span>AI 챗봇에 전송하는 항목</span>
            </div>
            <ul className="list-disc pl-5 text-slate-800 space-y-1">
              <li>
                <strong>기본 학적 정보</strong>: 이름(호칭용), 학과(연계전공), 학년
              </li>
              <li>
                <strong>교내 활동 기록</strong>: 장학 이력, 수상 내역, 비교과 수료사항, 봉사 활동
              </li>
              <li>
                <strong>작성 문서</strong>: 경험 내용(`experience_notes.md`), 강점·자소서 본문,
                선택한 공고 텍스트 요약
              </li>
            </ul>
          </div>

          {/* Items NOT SENT */}
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
            <div className="font-bold text-emerald-900 flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-emerald-700" />
              <span>AI 챗봇에 전송하지 않는 항목 (미연동 · 자동 마스킹 차단)</span>
            </div>
            <ul className="list-disc pl-5 text-emerald-950 space-y-1">
              <li>
                <strong>성적(평점)</strong> → 개인정보 최소화 원칙에 따라 학사 연동 및 AI 전송에서 제외
              </li>
              <li>
                <strong>전화번호</strong> → API 전송 전 <code className="px-1 bg-white rounded">[연락처 비공개]</code>로 자동 마스킹
              </li>
              <li>
                <strong>이메일 주소</strong> → API 전송 전 <code className="px-1 bg-white rounded">[이메일 비공개]</code>로 자동 마스킹
              </li>
              <li>로그인 비밀번호 및 주민등록번호·상세 주소 등 민감정보 일체 미수집·미전송</li>
            </ul>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 rounded text-blue-700"
            />
            <span className="text-slate-800 font-semibold leading-relaxed">
              위 전송 항목과 비전송(마스킹) 항목을 확인했으며, AI 챗봇 호출을 위한 자료 전송에
              동의합니다.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onDecline}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
              <span>동의하지 않음 (호출 차단)</span>
            </button>
            <button
              type="button"
              disabled={!checked || submitting}
              onClick={handleConfirm}
              className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white font-bold shadow-sm"
            >
              {submitting ? '저장 중...' : '동의하고 챗봇 계속 진행'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
