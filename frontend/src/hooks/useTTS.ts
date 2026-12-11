import { useCallback, useEffect, useRef, useState } from 'react';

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

export function useTTS() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const generationRef = useRef(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      generationRef.current += 1;
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  const stop = useCallback(() => {
    generationRef.current += 1;
    if (supported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [supported]);

  const speak = useCallback(
    (text: string, round: 1 | 2 = 1, forceEvenIfMuted = false) => {
      if (!supported) return;
      if (mutedRef.current && !forceEvenIfMuted) return;

      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) return;

      generationRef.current += 1;
      const myGen = generationRef.current;
      window.speechSynthesis.cancel();

      const voices =
        voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices();
      const koVoice =
        voices.find((v) => v.lang.toLowerCase() === 'ko-kr') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('ko')) ||
        null;

      // Round-specific tone: 1R friendly HR vs 2R dry technical interviewer
      const rate = round === 2 ? 1.08 : 1.0;
      const pitch = round === 2 ? 0.92 : 1.05;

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
        utter.rate = rate;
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
    [supported]
  );

  const toggleMuted = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        generationRef.current += 1;
        if (supported) window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
      return next;
    });
  }, [supported]);

  return {
    supported,
    muted,
    setMuted,
    toggleMuted,
    isSpeaking,
    speak,
    stop,
  };
}
