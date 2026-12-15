import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const TTS_RATE_STORAGE_KEY = 'snowmine_tts_rate';
export const TTS_RATE_OPTIONS = [0.9, 1.0, 1.15, 1.25, 1.4] as const;

function loadSavedRate(): number {
  if (typeof window === 'undefined') return 1.15;
  try {
    const raw = window.localStorage.getItem(TTS_RATE_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 0.75 && parsed <= 1.5) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return 1.15;
}

function stripMarkdownForSpeech(raw: string): string {
  return (raw || '')
    .replace(/```[\s\S]*?```/g, ' ') // Skip fenced markdown codeblocks
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[Q\d+(?:\/\d+)?\]/gi, '')
    .replace(/([가-힣])\s*\([A-Za-z][A-Za-z0-9\s.,/&+\-]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoSpeechChunks(text: string, maxLen = 140): string[] {
  const cleaned = stripMarkdownForSpeech(text);
  if (!cleaned) return [];

  // Split by sentence-ending punctuation or newlines so Chrome desktop never hits the 15s cutoff bug
  const rawSentences = cleaned
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= maxLen) {
      chunks.push(sentence);
      continue;
    }
    // Further split very long sentences by comma or whitespace
    let remaining = sentence;
    while (remaining.length > maxLen) {
      let cut = remaining.lastIndexOf(',', maxLen);
      if (cut < maxLen * 0.4) {
        cut = remaining.lastIndexOf(' ', maxLen);
      }
      if (cut <= 0) cut = maxLen;
      chunks.push(remaining.slice(0, cut + 1).trim());
      remaining = remaining.slice(cut + 1).trim();
    }
    if (remaining) chunks.push(remaining);
  }
  return chunks;
}

function pickBestKoreanVoice(
  voices: SpeechSynthesisVoice[],
  round: 1 | 2
): { voice: SpeechSynthesisVoice | null; isMatchedGender: boolean } {
  const koVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ko'));
  if (koVoices.length === 0) return { voice: null, isMatchedGender: false };

  const maleKeywords = ['injoon', 'hyunsu', 'bongjin', 'gookmin', 'male', '남성'];
  const femaleKeywords = ['sunhi', 'yuna', 'heami', 'jimin', 'seohyeon', 'soonbok', 'yujin', 'female', '여성'];

  const isMale = (v: SpeechSynthesisVoice) =>
    maleKeywords.some((k) => v.name.toLowerCase().includes(k));
  const isFemale = (v: SpeechSynthesisVoice) =>
    femaleKeywords.some((k) => v.name.toLowerCase().includes(k));

  const score = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let s = 0;
    if (round === 2) {
      if (isMale(v)) s += 100;
      else if (isFemale(v)) s -= 30;
    } else {
      if (isFemale(v)) s += 100;
      else if (isMale(v)) s -= 30;
    }
    if (name.includes('natural')) s += 50;
    if (name.includes('online')) s += 30;
    if (name.includes('google')) s += 25;
    if (v.lang.toLowerCase() === 'ko-kr') s += 5;
    return s;
  };

  const best = [...koVoices].sort((a, b) => score(b) - score(a))[0];
  const matched = round === 2 ? isMale(best) : isFemale(best);
  return { voice: best, isMatchedGender: matched };
}

export function useTTS() {
  const speechSynthSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const audioSupported = typeof window !== 'undefined' && typeof Audio !== 'undefined';
  const supported = speechSynthSupported || audioSupported;

  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [rate, setRateState] = useState<number>(loadSavedRate);
  const [engine, setEngine] = useState<'openai' | 'browser' | null>(null);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const generationRef = useRef(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const rateRef = useRef(rate);
  rateRef.current = rate;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cleanupAudio = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!speechSynthSupported) {
      return () => {
        generationRef.current += 1;
        cleanupAudio();
      };
    }
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      generationRef.current += 1;
      cleanupAudio();
      window.speechSynthesis.cancel();
    };
  }, [speechSynthSupported, cleanupAudio]);

  const setRate = useCallback((nextRate: number) => {
    const clamped = Math.max(0.75, Math.min(1.5, Number(nextRate) || 1.15));
    rateRef.current = clamped;
    setRateState(clamped);
    try {
      window.localStorage.setItem(TTS_RATE_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
    // Immediately apply playback speed to currently playing AI audio
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
    }
  }, []);

  const stop = useCallback(() => {
    generationRef.current += 1;
    cleanupAudio();
    if (speechSynthSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [speechSynthSupported, cleanupAudio]);

  const speakWithBrowser = useCallback(
    (text: string, round: 1 | 2, myGen: number) => {
      if (!speechSynthSupported) {
        setIsSpeaking(false);
        return;
      }
      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) {
        setIsSpeaking(false);
        return;
      }

      const voices =
        voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices();
      const { voice: koVoice, isMatchedGender } = pickBestKoreanVoice(voices, round);
      const effectiveRate = rateRef.current;
      // If 2R has no male Korean voice installed in the browser, lower pitch slightly
      const pitch = round === 2 ? (isMatchedGender ? 0.98 : 0.82) : 1.02;

      setEngine('browser');
      setIsSpeaking(true);

      const playNext = (idx: number) => {
        if (generationRef.current !== myGen) return;
        if (idx >= chunks.length) {
          setIsSpeaking(false);
          return;
        }
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        utter.lang = 'ko-KR';
        if (koVoice) utter.voice = koVoice;
        utter.rate = effectiveRate;
        utter.pitch = pitch;

        utter.onend = () => {
          if (generationRef.current !== myGen) return;
          playNext(idx + 1);
        };
        utter.onerror = () => {
          if (generationRef.current !== myGen) return;
          setIsSpeaking(false);
        };

        window.speechSynthesis.speak(utter);
      };

      playNext(0);
    },
    [speechSynthSupported]
  );

  const speak = useCallback(
    (text: string, round: 1 | 2 = 1, forceEvenIfMuted = false) => {
      if (!supported) return;
      if (mutedRef.current && !forceEvenIfMuted) return;

      const cleaned = stripMarkdownForSpeech(text);
      if (!cleaned) return;

      generationRef.current += 1;
      const myGen = generationRef.current;
      cleanupAudio();
      if (speechSynthSupported) {
        window.speechSynthesis.cancel();
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsSpeaking(true);

      const currentRate = rateRef.current;

      api
        .synthesizeSpeech({ text: cleaned, round, speed: currentRate }, controller.signal)
        .then((blob) => {
          if (generationRef.current !== myGen) return;
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audio.playbackRate = rateRef.current;
          audio.defaultPlaybackRate = rateRef.current;
          audioRef.current = audio;
          setEngine('openai');

          audio.onended = () => {
            if (generationRef.current !== myGen) return;
            cleanupAudio();
            setIsSpeaking(false);
          };
          audio.onerror = () => {
            if (generationRef.current !== myGen) return;
            cleanupAudio();
            speakWithBrowser(text, round, myGen);
          };

          return audio.play().catch(() => {
            if (generationRef.current !== myGen) return;
            cleanupAudio();
            speakWithBrowser(text, round, myGen);
          });
        })
        .catch((err) => {
          if (generationRef.current !== myGen) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          // Graceful fallback to browser TTS when API key is not configured or in /mock mode
          speakWithBrowser(text, round, myGen);
        });
    },
    [supported, speechSynthSupported, cleanupAudio, speakWithBrowser]
  );

  const toggleMuted = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        generationRef.current += 1;
        cleanupAudio();
        if (speechSynthSupported) window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
      return next;
    });
  }, [speechSynthSupported, cleanupAudio]);

  return {
    supported,
    muted,
    setMuted,
    toggleMuted,
    isSpeaking,
    rate,
    setRate,
    engine,
    speak,
    stop,
  };
}
