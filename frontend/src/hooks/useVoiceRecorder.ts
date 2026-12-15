import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_RECORDING_SEC = 90;

export interface RecordedAudioResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  clientDurationSec: number;
  clientLongPausesCount: number;
}

interface UseVoiceRecorderOptions {
  onRecordingComplete?: (result: RecordedAudioResult) => void;
}

function pickSupportedMime(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'audio/webm', extension: 'webm' };
  }
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4', extension: 'mp4' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export function useVoiceRecorder(options: UseVoiceRecorderOptions = {}) {
  const { onRecordingComplete } = options;
  const onCompleteRef = useRef(onRecordingComplete);
  onCompleteRef.current = onRecordingComplete;

  const [isRecording, setIsRecording] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [remainingSec, setRemainingSec] = useState(MAX_RECORDING_SEC);
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<number | null>(null);
  const rmsTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  // Silence tracking via Web Audio API RMS
  const hasSpokenRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);
  const silenceCountedRef = useRef(false);
  const longPausesCountRef = useRef(0);
  const cancelledRef = useRef(false);

  const cleanupResources = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (rmsTimerRef.current !== null) {
      window.clearInterval(rmsTimerRef.current);
      rmsTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {
        // ignore close errors
      });
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRemainingSec(MAX_RECORDING_SEC);
  }, []);

  const stopRecording = useCallback(() => {
    cancelledRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupResources();
    }
  }, [cleanupResources]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupResources();
    }
  }, [cleanupResources]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    setError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError('이 브라우저에서는 마이크 녹음을 지원하지 않습니다. 텍스트로 답변을 입력해 주세요.');
      return false;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('이 브라우저에서는 MediaRecorder를 지원하지 않습니다. 텍스트로 답변을 입력해 주세요.');
      return false;
    }

    cleanupResources();
    cancelledRef.current = false;
    setIsStarting(true);

    try {
      const micPromise = navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const timeoutPromise = new Promise<never>((_, reject) => {
        window.setTimeout(() => {
          const err = new Error('MIC_TIMEOUT');
          err.name = 'TimeoutError';
          reject(err);
        }, 6000);
      });
      const stream = await Promise.race([micPromise, timeoutPromise]);
      setIsStarting(false);
      streamRef.current = stream;

      const { mimeType, extension } = pickSupportedMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      hasSpokenRef.current = false;
      silenceStartRef.current = null;
      silenceCountedRef.current = false;
      longPausesCountRef.current = 0;

      // Setup Web Audio API RMS silence detector (2.0s+ silence between utterances)
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 2048;
          source.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          const SILENCE_RMS_THRESHOLD = 0.015;
          const LONG_PAUSE_MS = 2000;

          rmsTimerRef.current = window.setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i += 1) {
              sumSq += buf[i] * buf[i];
            }
            const rms = Math.sqrt(sumSq / buf.length);
            const now = Date.now();

            if (rms >= SILENCE_RMS_THRESHOLD) {
              hasSpokenRef.current = true;
              silenceStartRef.current = null;
              silenceCountedRef.current = false;
            } else if (hasSpokenRef.current) {
              if (silenceStartRef.current === null) {
                silenceStartRef.current = now;
              } else if (!silenceCountedRef.current && now - silenceStartRef.current >= LONG_PAUSE_MS) {
                longPausesCountRef.current += 1;
                silenceCountedRef.current = true;
              }
            }
          }, 150);
        }
      } catch {
        // Proceed with recording even if Web Audio RMS fails
      }

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const durationSec = Math.max(0.1, (Date.now() - startedAtRef.current) / 1000);
        const pausesCount = longPausesCountRef.current;
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const finalBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupResources();

        if (!wasCancelled && finalBlob.size > 0) {
          onCompleteRef.current?.({
            blob: finalBlob,
            mimeType: finalMime,
            extension,
            clientDurationSec: Math.round(durationSec * 10) / 10,
            clientLongPausesCount: pausesCount,
          });
        }
      };

      recorder.onerror = () => {
        setError('녹음 중 오류가 발생했습니다. 텍스트로 답변을 입력하거나 다시 시도해 주세요.');
        cleanupResources();
      };

      recorder.start(250);
      setIsRecording(true);
      setRemainingSec(MAX_RECORDING_SEC);

      countdownTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        const left = Math.max(0, MAX_RECORDING_SEC - elapsed);
        setRemainingSec(left);
        if (left <= 0) {
          stopRecording();
        }
      }, 250);

      return true;
    } catch (err) {
      setIsStarting(false);
      cleanupResources();
      const domErr = err as { name?: string; message?: string };
      if (domErr?.name === 'TimeoutError') {
        setError(
          '마이크 권한 응답이 없습니다. IDE 내장 브라우저 탭에서는 마이크 권한이 차단될 수 있으니, 일반 Chrome/Edge 브라우저에서 http://127.0.0.1:5173/API 를 열어 사용해 주세요.'
        );
      } else if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        setError('마이크 권한이 거부되었습니다. 브라우저 주소창 왼쪽 아이콘에서 마이크를 허용하거나 Chrome/Edge에서 열어 주세요.');
      } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        setError('연결된 마이크 장치를 찾을 수 없습니다. Windows 소리 설정을 확인하거나 텍스트로 답변을 입력해 주세요.');
      } else if (domErr?.name === 'NotReadableError') {
        setError('마이크가 다른 프로그램에서 사용 중입니다. 다른 앱을 닫고 다시 시도해 주세요.');
      } else {
        setError(
          `마이크를 시작할 수 없습니다 (${domErr?.name || '오류'}). Chrome/Edge 브라우저에서 열어 보시거나 텍스트로 입력해 주세요.`
        );
      }
      return false;
    }
  }, [cleanupResources, stopRecording]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    isRecording,
    isStarting,
    remainingSec,
    error,
    clearError: () => setError(''),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
