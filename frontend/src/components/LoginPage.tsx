import React, { useState } from 'react';
import { Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { api, getUrlModeOverride } from '../api/client';
import type { SessionInfo } from '../types';

interface LoginPageProps {
  onLoginSuccess: (session: SessionInfo) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [studentId, setStudentId] = useState('2456789');
  const [password, setPassword] = useState('demo-pass-2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const urlMode = getUrlModeOverride();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!studentId.trim()) {
      setError('학번을 입력해 주세요.');
      return;
    }
    setLoading(true);
    try {
      const session = await api.login(studentId.trim(), password);
      // Clear password from component state immediately
      setPassword('');
      onLoginSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-blue-900 text-white px-6 py-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-11 h-11 rounded-full bg-white p-0.5 flex items-center justify-center shadow-sm shrink-0">
              <img
                src="/images/img-emblem01.png"
                alt="숙명여자대학교 엠블럼"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-xs text-sky-100 font-semibold tracking-wide">
                <span className="text-rose-300 font-extrabold">Mine</span> My Potential. Make It{' '}
                <span className="text-rose-300 font-extrabold">Mine</span>.
              </p>
              <h1 className="text-2xl font-extrabold tracking-wider leading-tight">
                SNOWMINE
              </h1>
            </div>
          </div>
          <p className="text-xs text-blue-100 leading-relaxed mt-2.5">
            숨겨진 경험을 꺼내 <strong className="text-white font-semibold">내 강점</strong>으로.
            <br />
            학사 연동 · 팩트 추적 자소서 · 실전 모의면접까지 한 번에 완성합니다.
          </p>
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-blue-950/60 border border-blue-700/60 px-3 py-1.5 text-[11px]">
            <span className="text-blue-100">
              실행 모드:{' '}
              <strong className={urlMode === 'api' ? 'text-emerald-300' : 'text-sky-300'}>
                {urlMode === 'mock'
                  ? 'Mock 데모 (/mock)'
                  : urlMode === 'api'
                  ? '실제 API 연동 (/API)'
                  : '.env 자동 감지 (/)'}
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <a
                href="/mock"
                className={`px-2 py-0.5 rounded font-semibold ${
                  urlMode === 'mock'
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-blue-800/80 text-blue-100 hover:bg-blue-700'
                }`}
              >
                /mock
              </a>
              <a
                href="/API"
                className={`px-2 py-0.5 rounded font-semibold ${
                  urlMode === 'api'
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-blue-800/80 text-blue-100 hover:bg-blue-700'
                }`}
              >
                /API
              </a>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label
              htmlFor="student-id"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              학번
            </label>
            <div className="relative">
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="student-id"
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="학번 입력 (예: 2456789)"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm font-medium"
                autoComplete="username"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              비밀번호
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
                autoComplete="current-password"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              SSO 미연동 로컬 데모용 Mock 로그인이며, 비밀번호는 저장하거나 기록하지 않습니다.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold text-sm shadow-sm transition-colors"
          >
            {loading ? '로그인 중...' : '로그인'}
          </button>

          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
            <p>
              • 데모 기본 계정: <span className="font-semibold text-slate-700">2456789 (김스노우 · 인공지능공학부)</span>
            </p>
            <p>• 로그인 완료 후에만 학사 연동·자소서·모의면접 화면에 접근할 수 있습니다.</p>
          </div>
        </form>

        {/* Bottom University Horizontal Slogan Logo inside the single white card */}
        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-center">
          <img
            src="/images/img-slogan-horizontal04.png"
            alt="세상을 바꾸는 부드러운 힘 숙명여자대학교"
            className="h-9 w-auto object-contain"
          />
        </div>
      </div>
    </div>
  );
};
