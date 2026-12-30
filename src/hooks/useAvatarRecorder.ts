import { useCallback, useRef, useState } from 'react';

export function useAvatarRecorder(canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const takeSnapshot = useCallback(
    (name: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const url = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `taktikin-${name.toLowerCase()}-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch {
        setRecordError('Gagal menyimpan gambar dari kanvas.');
      }
    },
    [canvasRef]
  );

  const toggleRecording = useCallback(
    (name: string) => {
      if (isRecording && recorderRef.current) {
        recorderRef.current.stop();
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas || typeof canvas.captureStream !== 'function') {
        setRecordError('Perekaman video tidak didukung pada browser ini.');
        return;
      }

      setRecordError(null);
      try {
        const stream = canvas.captureStream(30);
        const preferredTypes = [
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
          'video/mp4',
        ];
        const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          if (timerRef.current) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          setIsRecording(false);
          setRecordingSeconds(0);
          if (chunksRef.current.length > 0) {
            const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
            const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `taktikin-${name.toLowerCase()}-${Date.now()}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          }
        };

        recorder.start(200);
        recorderRef.current = recorder;
        setIsRecording(true);
        setRecordingSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
      } catch {
        setRecordError('Tidak dapat memulai perekaman klip pada perangkat ini.');
        setIsRecording(false);
      }
    },
    [canvasRef, isRecording]
  );

  return {
    isRecording,
    recordingSeconds,
    recordError,
    takeSnapshot,
    toggleRecording,
  };
}
