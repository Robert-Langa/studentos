import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiSynthesizeSpeech,
  apiTranscribeAudio,
  type GeminiVoiceName,
} from '../lib/apiClient';

export const VOICE_PRESETS: Array<{ id: GeminiVoiceName; label: string; tone: string }> = [
  { id: 'Kore', label: 'Kore', tone: 'Balanced & Clear' },
  { id: 'Puck', label: 'Puck', tone: 'Warm & Conversational' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & Steady' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Crisp & Direct' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Bright & Calm' },
];

const VOICE_STORAGE_KEY = 'studentos_voice_preset';
const AUTOSPEAK_STORAGE_KEY = 'studentos_voice_autospeak';

function pickSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionForMime(mime: string): string {
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

function base64ToWavBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function useVoiceAssistant(options?: {
  onError?: (message: string) => void;
}) {
  const [voiceName, setVoiceNameState] = useState<GeminiVoiceName>(() => {
    try {
      const saved = localStorage.getItem(VOICE_STORAGE_KEY);
      if (saved && VOICE_PRESETS.some((v) => v.id === saved)) {
        return saved as GeminiVoiceName;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'Kore';
  });

  const [autoSpeak, setAutoSpeakState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTOSPEAK_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());
  const onTranscriptReadyRef = useRef<((transcript: string) => void) | null>(null);
  const isUnmountedRef = useRef(false);

  const setVoiceName = useCallback((next: GeminiVoiceName) => {
    setVoiceNameState(next);
    // Clear cached URLs so next Listen uses newly selected voice
    audioUrlCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
    audioUrlCacheRef.current.clear();
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setAutoSpeak = useCallback((next: boolean) => {
    setAutoSpeakState(next);
    try {
      localStorage.setItem(AUTOSPEAK_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingMessageId(null);
  }, []);

  const releaseStream = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      releaseStream();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      audioUrlCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
      audioUrlCacheRef.current.clear();
    };
  }, [releaseStream]);

  const startRecording = useCallback(
    async (onTranscriptReady: (transcript: string) => void) => {
      if (isRecording || isTranscribing) return;
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        options?.onError?.('Microphone recording is not supported in this browser.');
        return;
      }

      stopPlayback();
      onTranscriptReadyRef.current = onTranscriptReady;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const mimeType = pickSupportedRecorderMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        chunksRef.current = [];
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };

        recorder.onstop = async () => {
          releaseStream();
          if (isUnmountedRef.current) return;

          setIsRecording(false);
          setRecordingSeconds(0);

          const finalMime = recorder.mimeType || mimeType || 'audio/webm';
          const audioBlob = new Blob(chunksRef.current, { type: finalMime });
          chunksRef.current = [];

          if (audioBlob.size < 256) {
            options?.onError?.('Recording was too short. Hold or speak clearly before stopping.');
            return;
          }

          setIsTranscribing(true);
          try {
            const transcript = await apiTranscribeAudio(
              audioBlob,
              `voice-query.${extensionForMime(finalMime)}`
            );
            if (!isUnmountedRef.current) {
              if (!transcript) {
                options?.onError?.('No clear speech was detected. Please try speaking again.');
              } else {
                onTranscriptReadyRef.current?.(transcript);
              }
            }
          } catch (err) {
            if (!isUnmountedRef.current) {
              options?.onError?.(
                err instanceof Error ? err.message : 'Unable to transcribe audio recording.'
              );
            }
          } finally {
            if (!isUnmountedRef.current) {
              setIsTranscribing(false);
            }
          }
        };

        recorder.onerror = () => {
          releaseStream();
          setIsRecording(false);
          setRecordingSeconds(0);
          options?.onError?.('Microphone recording encountered an unexpected error.');
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        setIsRecording(true);
        setRecordingSeconds(0);

        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => {
            if (prev >= 119) {
              // Auto-stop at 2 minutes to keep payload bounded
              if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
                mediaRecorderRef.current.stop();
              }
              return prev;
            }
            return prev + 1;
          });
        }, 1000);
      } catch (err) {
        releaseStream();
        const raw = err instanceof Error ? err.message : String(err);
        if (raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('denied')) {
          options?.onError?.(
            'Microphone access was denied. Enable microphone permission in your browser settings to use voice input.'
          );
        } else {
          options?.onError?.('Could not access your microphone. Please check your audio device.');
        }
      }
    },
    [isRecording, isTranscribing, options, releaseStream, stopPlayback]
  );

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const speakMessage = useCallback(
    async (messageId: string, text: string) => {
      if (!text.trim()) return;

      // Toggle off if already playing this message
      if (playingMessageId === messageId) {
        stopPlayback();
        return;
      }

      stopPlayback();

      const cacheKey = `${voiceName}:${messageId}:${text.slice(0, 64)}`;
      let audioUrl = audioUrlCacheRef.current.get(cacheKey);

      if (!audioUrl) {
        setLoadingAudioId(messageId);
        try {
          const { audioBase64, mimeType } = await apiSynthesizeSpeech(text, voiceName);
          if (isUnmountedRef.current) return;
          audioUrl = base64ToWavBlobUrl(audioBase64, mimeType);
          audioUrlCacheRef.current.set(cacheKey, audioUrl);
        } catch (err) {
          if (!isUnmountedRef.current) {
            options?.onError?.(
              err instanceof Error ? err.message : 'Unable to generate spoken audio.'
            );
          }
          setLoadingAudioId(null);
          return;
        } finally {
          if (!isUnmountedRef.current) {
            setLoadingAudioId((curr) => (curr === messageId ? null : curr));
          }
        }
      }

      if (isUnmountedRef.current || !audioUrl) return;

      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      setPlayingMessageId(messageId);

      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        if (!isUnmountedRef.current) {
          setPlayingMessageId((curr) => (curr === messageId ? null : curr));
        }
      };

      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        if (!isUnmountedRef.current) {
          setPlayingMessageId((curr) => (curr === messageId ? null : curr));
          options?.onError?.('Audio playback failed in this browser.');
        }
      };

      try {
        await audio.play();
      } catch {
        // Browser autoplay policy blocked unprompted playback; clear playing state quietly
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        if (!isUnmountedRef.current) {
          setPlayingMessageId(null);
        }
      }
    },
    [options, playingMessageId, stopPlayback, voiceName]
  );

  return {
    voiceName,
    setVoiceName,
    autoSpeak,
    setAutoSpeak,
    isRecording,
    recordingSeconds,
    isTranscribing,
    playingMessageId,
    loadingAudioId,
    startRecording,
    stopRecording,
    speakMessage,
    stopPlayback,
  };
}
