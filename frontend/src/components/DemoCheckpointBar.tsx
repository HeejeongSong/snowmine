import React from 'react';
import {
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileSearch,
  LogOut,
  MessageSquareCode,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { BotModes } from '../types';
import { getUrlModeOverride } from '../api/client';

interface DemoCheckpointBarProps {
  currentStep: number;
  studentId: string;
  studentName: string;
  botModes: BotModes;
  isApiMode?: boolean;
  consentGiven: boolean;
  loadingStep: boolean;
  onSelectStep: (step: number) => void;
  onOpenConsent: () => void;
  onOpenDocAttach?: () => void;
  onLogout: () => void;
  onReset: () => void;
}

const STEPS = [
  { id: 1, label: '1. 학사연동·이력서', icon: Database },
  { id: 2, label: '2. SNOWISE 공고·역량', icon: Briefcase },
  { id: 3, label: '3. 팩트추적 자소서', icon: FileSearch },
  { id: 4, label: '4. 모의면접', icon: MessageSquareCode },
  { id: 5, label: '5. 최종 리포트', icon: ClipboardCheck },
];

export const DemoCheckpointBar: React.FC<DemoCheckpointBarProps> = ({
  currentStep,
  studentId,
  studentName,
  botModes,
  isApiMode = false,
  consentGiven,
  loadingStep,
  onSelectStep,
  onOpenConsent,
  onOpenDocAttach,
  onLogout,
  onReset,
}) => {
  const urlMode = getUrlModeOverride();

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-sm">
      {/* Top thin utility & demo badge bar */}
      <div className="bg-slate-900 text-slate-100 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <img
              src="/images/img-emblem01.png"
              alt="숙명여자대학교 엠블럼"
              className="w-7 h-7 rounded-full bg-white p-0.5 object-contain shadow-sm shrink-0"
            />
            <span className="font-extrabold text-sm text-white tracking-wider">SNOWMINE</span>
          </div>
          <div className="inline-flex items-center rounded-md bg-slate-800 border border-slate-700 p-0.5 text-[11px]">
            <a
              href="/mock"
              className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                urlMode === 'mock'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="스크립트 기반 자동 Mock 데모 모드 (/mock)"
            >
              Mock (/mock)
            </a>
            <a
              href="/API"
              className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                urlMode === 'api'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="실제 Mindlogic API 연동 모드 (/API)"
            >
              API (/API)
            </a>
          </div>
          <span className="hidden md:inline text-slate-400">|</span>
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-300">
            챗봇 상태:
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
              경험 <strong className={botModes.experience === 'API' ? 'text-emerald-400' : 'text-sky-300'}>{botModes.experience}</strong>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
              자소서 <strong className={botModes.cover_letter === 'API' ? 'text-emerald-400' : 'text-sky-300'}>{botModes.cover_letter}</strong>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
              면접 <strong className={botModes.interview === 'API' ? 'text-emerald-400' : 'text-sky-300'}>{botModes.interview}</strong>
            </span>
          </span>
        </div>

        <div className="flex items-center gap-3">
          {isApiMode && onOpenDocAttach && (
            <button
              type="button"
              onClick={onOpenDocAttach}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-sm transition-colors"
              title="실제 API 챗봇 테스트용 문서 파일(.md/.txt) 첨부"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>문서 첨부 (API)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenConsent}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
              consentGiven
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/30'
            }`}
            title="AI 챗봇 자료 전송 동의 상태 확인"
          >
            {consentGiven ? '전송 동의됨' : '전송 미동의'}
          </button>
          <span className="text-slate-300">
            <strong className="text-white">{studentName}</strong> ({studentId})
          </span>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
            title="저장된 파일과 대화를 초기화하고 처음부터 시작"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>초기화</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 text-slate-300 hover:text-red-300 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>로그아웃</span>
          </button>
        </div>
      </div>

      {/* 5-step DemoCheckpointBar */}
      <nav className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-1 overflow-x-auto">
        <div className="flex items-center gap-1 sm:gap-1.5">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          const isActive = currentStep === step.id;
          const isPast = currentStep > step.id;
          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                disabled={loadingStep}
                onClick={() => onSelectStep(step.id)}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                  isActive
                    ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                    : isPast
                    ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isPast ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                ) : (
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{step.label}</span>
              </button>
              {index < STEPS.length - 1 && (
                <span className="text-slate-300 text-xs select-none">→</span>
              )}
            </React.Fragment>
          );
        })}
        </div>
      </nav>
    </header>
  );
};
