import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, getUrlModeOverride, setStoredToken } from './api/client';
import { ApiDocumentAttachModal } from './components/ApiDocumentAttachModal';
import { ConsentModal } from './components/ConsentModal';
import { DemoCheckpointBar } from './components/DemoCheckpointBar';
import { DocumentEditorModal } from './components/DocumentEditorModal';
import { FactTracePanel } from './components/FactTracePanel';
import { FeedbackDashboard } from './components/FeedbackDashboard';
import { InterviewStage } from './components/InterviewStage';
import { LoginPage } from './components/LoginPage';
import { ResumeChoiceModal } from './components/ResumeChoiceModal';
import { SchoolSyncPanel } from './components/SchoolSyncPanel';
import { SnowwisePanel } from './components/SnowwisePanel';
import type { InterviewState, SessionInfo, UserProgress } from './types';

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentStep, setCurrentStep] = useState(1);
  const [loadingStep, setLoadingStep] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [editorModal, setEditorModal] = useState<{
    filename: string;
    hintPoint?: string;
  } | null>(null);
  const [docAttachModal, setDocAttachModal] = useState<{
    open: boolean;
    step?: 1 | 2 | 3 | 4;
  }>({ open: false });

  // Requirement 8-3: Consent state
  const [consentGiven, setConsentGiven] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const consentResolverRef = useRef<((allowed: boolean) => void) | null>(null);

  // Requirement 8-4: Resume / Start Fresh modal state
  const [resumePromptData, setResumePromptData] = useState<{
    progress: UserProgress;
    interviewState: InterviewState | null;
    files: string[];
  } | null>(null);

  const hydrateFromServer = useCallback(async (token: string, showResumeModal: boolean) => {
    const me = await api.getMe();
    setSession({ ...me, token });
    setConsentGiven(Boolean(me.progress?.consent_given));
    const savedStep = me.progress?.current_step || 1;
    setCurrentStep(savedStep);
    if (showResumeModal && me.has_saved_progress && me.progress) {
      setResumePromptData({
        progress: me.progress,
        interviewState: me.interview_state || null,
        files: me.files || [],
      });
    }
  }, []);

  useEffect(() => {
    const check = async () => {
      const token = getStoredToken();
      if (!token) {
        setCheckingAuth(false);
        return;
      }
      try {
        await hydrateFromServer(token, true);
      } catch {
        setStoredToken('');
        setSession(null);
      } finally {
        setCheckingAuth(false);
      }
    };
    check();
  }, [hydrateFromServer]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [currentStep]);

  const handleLoginSuccess = async (newSession: SessionInfo) => {
    setSession(newSession);
    try {
      await hydrateFromServer(newSession.token, true);
    } catch {
      setCurrentStep(1);
    }
  };

  // Requirement 8-3: Prompt consent before first chatbot call; block if declined
  const ensureConsent = useCallback(async (): Promise<boolean> => {
    if (consentGiven) return true;
    return new Promise<boolean>((resolve) => {
      consentResolverRef.current = resolve;
      setConsentModalOpen(true);
    });
  }, [consentGiven]);

  const handleConsentApprove = async () => {
    await api.saveConsent(true);
    setConsentGiven(true);
    setConsentModalOpen(false);
    consentResolverRef.current?.(true);
    consentResolverRef.current = null;
  };

  const handleConsentDecline = () => {
    setConsentModalOpen(false);
    consentResolverRef.current?.(false);
    consentResolverRef.current = null;
  };

  const handleSelectStep = async (step: number) => {
    setLoadingStep(true);
    try {
      await api.loadCheckpoint(step);
      setCurrentStep(step);
      setRefreshKey((k) => k + 1);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setSession(null);
    setConsentGiven(false);
    setResumePromptData(null);
    setCurrentStep(1);
  };

  const handleReset = async () => {
    await api.resetProgress();
    setConsentGiven(false);
    setResumePromptData(null);
    setCurrentStep(1);
    setRefreshKey((k) => k + 1);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        세션 확인 중...
      </div>
    );
  }

  // Requirement 3: Block all other views until logged in
  if (!session) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const urlMode = getUrlModeOverride();
  const isApiMode =
    urlMode !== 'mock' &&
    (urlMode === 'api' || Object.values(session.bot_modes).includes('API'));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <DemoCheckpointBar
        currentStep={currentStep}
        studentId={session.student_id}
        studentName={session.student_name}
        botModes={session.bot_modes}
        isApiMode={isApiMode}
        consentGiven={consentGiven}
        loadingStep={loadingStep}
        onSelectStep={handleSelectStep}
        onOpenConsent={() => setConsentModalOpen(true)}
        onOpenDocAttach={isApiMode ? () => setDocAttachModal({ open: true }) : undefined}
        onLogout={handleLogout}
        onReset={handleReset}
      />

      <main className="flex-1 pb-10">
        {currentStep === 1 && (
          <SchoolSyncPanel
            key={`step1-${refreshKey}`}
            botMode={session.bot_modes.experience}
            ensureConsent={ensureConsent}
            onGoNext={() => handleSelectStep(2)}
            onDocumentsChanged={() => setRefreshKey((k) => k + 1)}
            onOpenDocAttach={isApiMode ? () => setDocAttachModal({ open: true, step: 1 }) : undefined}
          />
        )}

        {currentStep === 2 && (
          <SnowwisePanel
            key={`step2-${refreshKey}`}
            botMode={session.bot_modes.cover_letter}
            ensureConsent={ensureConsent}
            onJobSelected={() => setRefreshKey((k) => k + 1)}
            onGoNext={() => handleSelectStep(3)}
            onOpenDocAttach={isApiMode ? () => setDocAttachModal({ open: true, step: 2 }) : undefined}
          />
        )}

        {currentStep === 3 && (
          <FactTracePanel
            key={`step3-${refreshKey}`}
            botMode={session.bot_modes.cover_letter}
            ensureConsent={ensureConsent}
            onGoToJobStep={() => handleSelectStep(2)}
            onGoNext={() => handleSelectStep(4)}
            onDocumentsChanged={() => setRefreshKey((k) => k + 1)}
            onOpenDocAttach={isApiMode ? () => setDocAttachModal({ open: true, step: 3 }) : undefined}
          />
        )}

        {currentStep === 4 && (
          <InterviewStage
            key={`step4-${refreshKey}`}
            botMode={session.bot_modes.interview}
            studentId={session.student_id}
            ensureConsent={ensureConsent}
            onGoToJobStep={() => handleSelectStep(2)}
            onInterviewComplete={() => handleSelectStep(5)}
            onOpenDocAttach={isApiMode ? () => setDocAttachModal({ open: true, step: 4 }) : undefined}
          />
        )}

        {currentStep === 5 && (
          <FeedbackDashboard
            key={`step5-${refreshKey}`}
            onOpenDocumentEditor={(filename, hintPoint) =>
              setEditorModal({ filename, hintPoint })
            }
          />
        )}
      </main>

      {editorModal && (
        <DocumentEditorModal
          filename={editorModal.filename}
          hintPoint={editorModal.hintPoint}
          onClose={() => setEditorModal(null)}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {isApiMode && docAttachModal.open && (
        <ApiDocumentAttachModal
          focusStep={docAttachModal.step}
          onClose={() => setDocAttachModal({ open: false })}
          onDocumentsUpdated={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {consentModalOpen && (
        <ConsentModal
          onApprove={handleConsentApprove}
          onDecline={handleConsentDecline}
        />
      )}

      {resumePromptData && (
        <ResumeChoiceModal
          studentName={session.student_name}
          studentId={session.student_id}
          progress={resumePromptData.progress}
          interviewState={resumePromptData.interviewState}
          files={resumePromptData.files}
          onResume={() => {
            setCurrentStep(resumePromptData.progress.current_step || 1);
            setResumePromptData(null);
            setRefreshKey((k) => k + 1);
          }}
          onStartFresh={async () => {
            await handleReset();
          }}
        />
      )}
    </div>
  );
}

export default App;
