import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Local-only mirror self-view webcam hook.
 * Strictly preview-only: no canvas capture, no frame analysis, no recording, no upload.
 */
export function useMirrorCamera() {
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState('');

  const streamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const stop = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setIsActive(false);
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    setError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError('이 브라우저에서는 웹캠 거울 모드를 지원하지 않습니다.');
      return false;
    }
    if (streamRef.current) {
      setIsActive(true);
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 360, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
      }
      setIsActive(true);
      return true;
    } catch (err) {
      const domErr = err as { name?: string };
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        setError('카메라 권한이 거부되었습니다. 거울 모드 없이도 면접을 진행할 수 있습니다.');
      } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        setError('연결된 카메라 장치를 찾을 수 없습니다. 거울 모드 없이 면접을 진행합니다.');
      } else {
        setError('카메라를 시작할 수 없습니다. 거울 모드 없이 면접을 진행할 수 있습니다.');
      }
      setIsActive(false);
      return false;
    }
  }, []);

  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  return {
    isActive,
    error,
    clearError: () => setError(''),
    start,
    stop,
    attachVideo,
  };
}
