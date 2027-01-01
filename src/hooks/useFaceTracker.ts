import { useCallback, useEffect, useRef, useState } from 'react';
import { NEUTRAL_TRACKING_STATE } from '../data/presets';
import {
  CalibrationStatus,
  TrackingCalibration,
  TrackingResolution,
  TrackingSettings,
  TrackingSource,
  TrackingState,
} from '../types/vtuber';

const RESOLUTION_MAP: Record<TrackingResolution, { width: number; height: number }> = {
  '240p': { width: 320, height: 240 },
  '360p': { width: 480, height: 360 },
  '480p': { width: 640, height: 480 },
};

const CALIBRATION_STORAGE_KEY = 'kirovt_tracking_calibration_v1';

const NEUTRAL_CALIBRATION: TrackingCalibration = {
  yawOffset: 0,
  pitchOffset: 0,
  rollOffset: 0,
  posXOffset: 0,
  posYOffset: 0,
  gazeXOffset: 0,
  gazeYOffset: 0,
  smileOffset: 0,
  jawOpenOffset: 0.02,
  lipGapOffset: 0.02,
  mouthRangeScale: 1,
  isCalibrated: false,
  isMouthRangeCalibrated: false,
};

function loadStoredCalibration(): TrackingCalibration {
  try {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...NEUTRAL_CALIBRATION };
    const parsed = JSON.parse(raw) as Partial<TrackingCalibration> | null;
    if (!parsed || typeof parsed !== 'object') return { ...NEUTRAL_CALIBRATION };

    const num = (v: unknown, def: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : def;

    return {
      yawOffset: num(parsed.yawOffset, NEUTRAL_CALIBRATION.yawOffset),
      pitchOffset: num(parsed.pitchOffset, NEUTRAL_CALIBRATION.pitchOffset),
      rollOffset: num(parsed.rollOffset, NEUTRAL_CALIBRATION.rollOffset),
      posXOffset: num(parsed.posXOffset, NEUTRAL_CALIBRATION.posXOffset),
      posYOffset: num(parsed.posYOffset, NEUTRAL_CALIBRATION.posYOffset),
      gazeXOffset: num(parsed.gazeXOffset, NEUTRAL_CALIBRATION.gazeXOffset),
      gazeYOffset: num(parsed.gazeYOffset, NEUTRAL_CALIBRATION.gazeYOffset),
      smileOffset: num(parsed.smileOffset, NEUTRAL_CALIBRATION.smileOffset),
      jawOpenOffset: clamp(num(parsed.jawOpenOffset, NEUTRAL_CALIBRATION.jawOpenOffset), 0, 0.35),
      lipGapOffset: clamp(num(parsed.lipGapOffset, NEUTRAL_CALIBRATION.lipGapOffset), 0, 0.35),
      mouthRangeScale: clamp(
        num(parsed.mouthRangeScale, NEUTRAL_CALIBRATION.mouthRangeScale),
        0.55,
        2.8
      ),
      isCalibrated: Boolean(parsed.isCalibrated),
      isMouthRangeCalibrated: Boolean(parsed.isMouthRangeCalibrated),
    };
  } catch {
    return { ...NEUTRAL_CALIBRATION };
  }
}

function saveStoredCalibration(cal: TrackingCalibration) {
  try {
    localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(cal));
  } catch {
    // ignore quota errors
  }
}

interface RawFaceSample {
  yaw: number;
  pitch: number;
  roll: number;
  posX: number;
  posY: number;
  gazeX: number;
  gazeY: number;
  smile: number;
  jawOpen: number;
  lipGap: number;
  mouthSignal: number;
}

const EMPTY_RAW_SAMPLE: RawFaceSample = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  posX: 0,
  posY: 0,
  gazeX: 0,
  gazeY: 0,
  smile: 0,
  jawOpen: 0,
  lipGap: 0,
  mouthSignal: 0,
};

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Key landmark indices for lightweight camera preview mesh
const PREVIEW_LANDMARKS = [
  // Face oval contour sample
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
  148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  // Left eye
  33, 160, 158, 133, 153, 144,
  // Right eye
  362, 385, 387, 263, 373, 380,
  // Nose tip
  1, 4,
  // Lips
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 13, 14,
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function getBlendshapeScore(
  categories: { categoryName: string; score: number }[] | undefined,
  name: string
): number {
  if (!categories) return 0;
  for (let i = 0; i < categories.length; i++) {
    if (categories[i].categoryName === name) return categories[i].score;
  }
  return 0;
}

function extractHeadPoseFromMatrix(data: Float32Array | number[]) {
  // 4x4 column-major matrix from MediaPipe FaceLandmarker
  const m00 = data[0];
  const m10 = data[1];
  const m20 = data[2];
  const m21 = data[6];
  const m22 = data[10];

  const sy = Math.sqrt(m00 * m00 + m10 * m10);
  const singular = sy < 1e-6;

  let pitch = 0;
  let yaw = 0;
  let roll = 0;

  if (!singular) {
    pitch = Math.atan2(m21, m22);
    yaw = Math.atan2(-m20, sy);
    roll = Math.atan2(m10, m00);
  } else {
    pitch = Math.atan2(-data[9], data[5]);
    yaw = Math.atan2(-m20, sy);
    roll = 0;
  }

  return { yaw, pitch, roll };
}

const BENIGN_TFLITE_LOG_RE = /^(?:INFO:\s*Created TensorFlow Lite XNNPACK delegate|INFO:\s*Replacing|W0000\s|I0000\s)/;

function isBenignTfliteLog(args: unknown[]): boolean {
  const first = args[0];
  return typeof first === 'string' && BENIGN_TFLITE_LOG_RE.test(first.trim());
}

function runSyncWithTfliteLogFilter<T>(fn: () => T): T {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isBenignTfliteLog(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return fn();
  } finally {
    console.error = origError;
  }
}

async function runAsyncWithTfliteLogFilter<T>(fn: () => Promise<T>): Promise<T> {
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    if (isBenignTfliteLog(args)) {
      console.info(...args);
      return;
    }
    origError.apply(console, args);
  };
  try {
    return await fn();
  } finally {
    console.error = origError;
  }
}

export interface FaceTrackerHandle {
  trackingRef: React.MutableRefObject<TrackingState>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isCameraActive: boolean;
  isAudioActive: boolean;
  isLoadingModel: boolean;
  faceDetected: boolean;
  trackingFps: number;
  audioLevel: number;
  cameraMouthLevel: number;
  calibrationStatus: CalibrationStatus;
  isCalibrated: boolean;
  isMouthCalibrated: boolean;
  errorMessage: string | null;
  activeSource: TrackingSource;
  startTracking: (source: TrackingSource) => Promise<void>;
  stopTracking: () => void;
  calibrateCenter: () => void;
  calibrateMouthOpen: () => void;
  resetCalibration: () => void;
  setManualTarget: (partial: Partial<TrackingState>) => void;
  clearError: () => void;
}

export function useFaceTracker(settings: TrackingSettings): FaceTrackerHandle {
  const trackingRef = useRef<TrackingState>({ ...NEUTRAL_TRACKING_STATE });
  const rawFaceRef = useRef<RawFaceSample>({ ...EMPTY_RAW_SAMPLE });
  const hasRawSampleRef = useRef(false);
  const calibrationRef = useRef<TrackingCalibration>(loadStoredCalibration());

  const samplingRef = useRef<{
    mode: 'neutral' | 'mouth_open';
    until: number;
    hardTimeout: number;
    samples: RawFaceSample[];
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarkerRef = useRef<any>(null);
  const rafRef = useRef<number | null>(null);
  const lastDetectTimeRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const fpsCounterRef = useRef({ frames: 0, lastTime: performance.now() });
  const visualMouthRef = useRef(0);

  const [activeSource, setActiveSource] = useState<TrackingSource>('manual');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [trackingFps, setTrackingFps] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [cameraMouthLevel, setCameraMouthLevel] = useState(0);
  const [isCalibrated, setIsCalibrated] = useState(() => calibrationRef.current.isCalibrated);
  const [isMouthCalibrated, setIsMouthCalibrated] = useState(
    () => calibrationRef.current.isMouthRangeCalibrated
  );
  const [calibrationStatus, setCalibrationStatus] = useState<CalibrationStatus>(() =>
    calibrationRef.current.isCalibrated ? 'ready' : 'idle'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeSourceRef = useRef<TrackingSource>('manual');
  activeSourceRef.current = activeSource;

  const lastUiSyncRef = useRef(0);

  const applyNeutralCalibrationFromSamples = useCallback((samples: RawFaceSample[]) => {
    if (samples.length === 0) return;
    const count = samples.length;
    let yaw = 0;
    let pitch = 0;
    let roll = 0;
    let posX = 0;
    let posY = 0;
    let gazeX = 0;
    let gazeY = 0;
    let smile = 0;
    let jawOpen = 0;
    let lipGap = 0;

    for (let i = 0; i < count; i++) {
      const s = samples[i];
      yaw += s.yaw;
      pitch += s.pitch;
      roll += s.roll;
      posX += s.posX;
      posY += s.posY;
      gazeX += s.gazeX;
      gazeY += s.gazeY;
      smile += s.smile;
      jawOpen += s.jawOpen;
      lipGap += s.lipGap;
    }

    const nextCal: TrackingCalibration = {
      ...calibrationRef.current,
      yawOffset: yaw / count,
      pitchOffset: pitch / count,
      rollOffset: roll / count,
      posXOffset: posX / count,
      posYOffset: posY / count,
      gazeXOffset: gazeX / count,
      gazeYOffset: gazeY / count,
      smileOffset: smile / count,
      jawOpenOffset: clamp(jawOpen / count, 0, 0.35),
      lipGapOffset: clamp(lipGap / count, 0, 0.35),
      isCalibrated: true,
    };

    calibrationRef.current = nextCal;
    saveStoredCalibration(nextCal);
    setIsCalibrated(true);
    setCalibrationStatus('ready');
  }, []);

  const applyMouthOpenCalibrationFromSamples = useCallback((samples: RawFaceSample[]) => {
    if (samples.length === 0) {
      setCalibrationStatus(calibrationRef.current.isCalibrated ? 'ready' : 'idle');
      return;
    }

    const signals = samples
      .map((item) => item.mouthSignal)
      .sort((a, b) => b - a);
    const takeCount = Math.max(1, Math.ceil(signals.length * 0.5));
    let peakSum = 0;
    for (let i = 0; i < takeCount; i++) {
      peakSum += signals[i];
    }
    const peakMean = peakSum / takeCount;

    if (peakMean > 0.025) {
      const nextScale = clamp(0.92 / (peakMean * 1.85), 0.55, 2.8);
      const nextCal: TrackingCalibration = {
        ...calibrationRef.current,
        mouthRangeScale: nextScale,
        isCalibrated: true,
        isMouthRangeCalibrated: true,
      };
      calibrationRef.current = nextCal;
      saveStoredCalibration(nextCal);
      setIsCalibrated(true);
      setIsMouthCalibrated(true);
      setCalibrationStatus('ready');
    } else {
      setCalibrationStatus(calibrationRef.current.isCalibrated ? 'ready' : 'idle');
    }
  }, []);

  const cleanupStreams = useCallback(() => {
    samplingRef.current = null;
    visualMouthRef.current = 0;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    audioDataRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsAudioActive(false);
    setFaceDetected(false);
    setTrackingFps(0);
    setAudioLevel(0);
    setCameraMouthLevel(0);
    setCalibrationStatus(calibrationRef.current.isCalibrated ? 'ready' : 'idle');
  }, []);

  const stopTracking = useCallback(() => {
    cleanupStreams();
    setActiveSource('manual');
    setErrorMessage(null);
  }, [cleanupStreams]);

  const computeAudioMouthOpen = useCallback(() => {
    const analyser = analyserRef.current;
    const data = audioDataRef.current;
    if (!analyser || !data) return 0;

    analyser.getByteFrequencyData(data);
    // Focus on human speech frequency band bins
    let sum = 0;
    const start = 2;
    const end = Math.min(data.length, 32);
    for (let i = start; i < end; i++) {
      sum += data[i];
    }
    const avg = sum / ((end - start) * 255);
    const thresh = settingsRef.current.audioThreshold;
    const normalized = avg <= thresh ? 0 : (avg - thresh) / Math.max(0.08, 0.35 - thresh);
    return clamp(normalized * settingsRef.current.mouthSensitivity, 0, 1);
  }, []);

  const runLoop = useCallback(() => {
    const loop = (now: number) => {
      rafRef.current = requestAnimationFrame(loop);

      const s = settingsRef.current;
      const src = activeSourceRef.current;
      const current = trackingRef.current;
      const alpha = clamp(1 - s.smoothing, 0.12, 0.9); // EMA blend factor

      // Audio lip-sync update (cheap, runs every frame)
      let audioMouth = 0;
      if (src === 'audio' || src === 'camera_audio') {
        audioMouth = computeAudioMouthOpen();
        if (src === 'audio') {
          current.mouthOpen += (audioMouth - current.mouthOpen) * Math.max(alpha, 0.45);
        }
      }

      // Camera face tracking throttled to targetFps for Android 8+ battery & smoothness
      const minInterval = 1000 / s.targetFps;
      if (
        (src === 'camera' || src === 'camera_audio') &&
        landmarkerRef.current &&
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        now - lastDetectTimeRef.current >= minInterval
      ) {
        const video = videoRef.current;
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          lastDetectTimeRef.current = now;

          try {
            const result = runSyncWithTfliteLogFilter(() =>
              landmarkerRef.current.detectForVideo(video, now)
            );
            const hasFace = result?.faceLandmarks && result.faceLandmarks.length > 0;

            if (hasFace) {
              const lm = result.faceLandmarks[0];
              const blend = result.faceBlendshapes?.[0]?.categories;
              const cal = calibrationRef.current;
              const mirrorSign = s.mirror ? -1 : 1;

              // Extract head rotation
              let yaw = 0;
              let pitch = 0;
              let roll = 0;

              if (result.facialTransformationMatrixes?.[0]?.data) {
                const pose = extractHeadPoseFromMatrix(
                  result.facialTransformationMatrixes[0].data
                );
                yaw = pose.yaw;
                pitch = pose.pitch;
                roll = pose.roll;
              } else {
                // Lightweight geometric fallback using nose, eyes & chin
                const nose = lm[1];
                const leftEye = lm[33];
                const rightEye = lm[263];
                const midX = (leftEye.x + rightEye.x) * 0.5;
                const midY = (leftEye.y + rightEye.y) * 0.5;
                yaw = (nose.x - midX) * 3.8;
                pitch = (nose.y - midY - 0.06) * 3.2;
                roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
              }

              // Nose center for subtle body/head parallax
              const nose = lm[1];
              const posX = (nose.x - 0.5) * 2;
              const posY = (nose.y - 0.5) * 2;

              // Blendshapes + bilateral eye gaze + geometric inner-lip ratio
              const bLeft = getBlendshapeScore(blend, 'eyeBlinkLeft');
              const bRight = getBlendshapeScore(blend, 'eyeBlinkRight');
              const jawOpen = getBlendshapeScore(blend, 'jawOpen');
              const mouthClose = getBlendshapeScore(blend, 'mouthClose');
              const mouthFunnel = getBlendshapeScore(blend, 'mouthFunnel');
              const smileL = getBlendshapeScore(blend, 'mouthSmileLeft');
              const smileR = getBlendshapeScore(blend, 'mouthSmileRight');
              const frownL = getBlendshapeScore(blend, 'mouthFrownLeft');
              const frownR = getBlendshapeScore(blend, 'mouthFrownRight');
              const pucker = getBlendshapeScore(blend, 'mouthPucker');
              const browInner = getBlendshapeScore(blend, 'browInnerUp');
              const browDownL = getBlendshapeScore(blend, 'browDownLeft');
              const browDownR = getBlendshapeScore(blend, 'browDownRight');

              const lookInL = getBlendshapeScore(blend, 'eyeLookInLeft');
              const lookOutL = getBlendshapeScore(blend, 'eyeLookOutLeft');
              const lookUpL = getBlendshapeScore(blend, 'eyeLookUpLeft');
              const lookDownL = getBlendshapeScore(blend, 'eyeLookDownLeft');
              const lookInR = getBlendshapeScore(blend, 'eyeLookInRight');
              const lookOutR = getBlendshapeScore(blend, 'eyeLookOutRight');
              const lookUpR = getBlendshapeScore(blend, 'eyeLookUpRight');
              const lookDownR = getBlendshapeScore(blend, 'eyeLookDownRight');

              const rawGazeX = (lookOutL - lookInL + (lookInR - lookOutR)) * 0.5;
              const rawGazeY = (lookDownL - lookUpL + (lookDownR - lookUpR)) * 0.5;
              const rawSmile = (smileL + smileR) * 0.85 - (frownL + frownR) * 0.7;

              // Inner-lip geometric ratio normalized by outer eye corners (pitch & distance resilient)
              const upperLip = lm[13];
              const lowerLip = lm[14];
              const leftEyeOuter = lm[33];
              const rightEyeOuter = lm[263];
              let lipGap = 0;
              if (upperLip && lowerLip && leftEyeOuter && rightEyeOuter) {
                const eyeSpan = Math.max(
                  0.04,
                  Math.hypot(rightEyeOuter.x - leftEyeOuter.x, rightEyeOuter.y - leftEyeOuter.y)
                );
                lipGap =
                  Math.hypot(lowerLip.x - upperLip.x, lowerLip.y - upperLip.y) / eyeSpan;
              }

              // Calibrated mouth opening signal (combines blendshape + geometric lip gap minus resting baseline)
              const jawDelta = Math.max(0, jawOpen - cal.jawOpenOffset - mouthClose * 0.28);
              const lipDelta = Math.max(0, lipGap - cal.lipGapOffset) * 2.6;
              const funnelBoost = mouthFunnel * 0.12;
              const rawMouthSignal =
                Math.max(jawDelta * 0.85 + lipDelta * 0.45, lipDelta * 0.95) + funnelBoost;
              const cleanedMouth = rawMouthSignal <= 0.03 ? 0 : rawMouthSignal - 0.03;

              const sample: RawFaceSample = {
                yaw,
                pitch,
                roll,
                posX,
                posY,
                gazeX: rawGazeX,
                gazeY: rawGazeY,
                smile: rawSmile,
                jawOpen,
                lipGap,
                mouthSignal: cleanedMouth,
              };
              rawFaceRef.current = sample;
              hasRawSampleRef.current = true;

              // Handle active multi-frame calibration window
              if (samplingRef.current) {
                samplingRef.current.samples.push(sample);
                if (now >= samplingRef.current.until) {
                  const activeSampling = samplingRef.current;
                  samplingRef.current = null;
                  if (activeSampling.mode === 'neutral') {
                    applyNeutralCalibrationFromSamples(activeSampling.samples);
                  } else {
                    applyMouthOpenCalibrationFromSamples(activeSampling.samples);
                  }
                }
              }

              const activeCal = calibrationRef.current;
              const tYaw = clamp(
                (yaw - activeCal.yawOffset) * 1.65 * s.headSensitivity * mirrorSign,
                -1,
                1
              );
              const tPitch = clamp(
                (pitch - activeCal.pitchOffset) * 1.85 * s.headSensitivity,
                -1,
                1
              );
              const tRoll = clamp(
                (roll - activeCal.rollOffset) * 1.35 * s.headSensitivity * mirrorSign,
                -0.65,
                0.65
              );
              const tPosX = clamp((posX - activeCal.posXOffset) * mirrorSign, -1, 1);
              const tPosY = clamp(posY - activeCal.posYOffset, -1, 1);

              const activeJawDelta = Math.max(
                0,
                jawOpen - activeCal.jawOpenOffset - mouthClose * 0.28
              );
              const activeLipDelta = Math.max(0, lipGap - activeCal.lipGapOffset) * 2.6;
              const activeMouthRaw =
                Math.max(activeJawDelta * 0.85 + activeLipDelta * 0.45, activeLipDelta * 0.95) +
                funnelBoost;
              const activeCleanedMouth = activeMouthRaw <= 0.03 ? 0 : activeMouthRaw - 0.03;

              const visualMouth = clamp(
                activeCleanedMouth *
                  1.85 *
                  (activeCal.mouthRangeScale || 1) *
                  s.mouthSensitivity,
                0,
                1
              );
              visualMouthRef.current = visualMouth;

              const fusedMouth =
                src === 'camera_audio' ? Math.max(visualMouth, audioMouth) : visualMouth;

              const tSmile = clamp(rawSmile - activeCal.smileOffset, -1, 1);
              const tBlinkL = s.mirror
                ? clamp((bRight - 0.16) / 0.55, 0, 1)
                : clamp((bLeft - 0.16) / 0.55, 0, 1);
              const tBlinkR = s.mirror
                ? clamp((bLeft - 0.16) / 0.55, 0, 1)
                : clamp((bRight - 0.16) / 0.55, 0, 1);
              const tBrowL = clamp(browInner * 1.2 - browDownL * 1.1, -1, 1);
              const tBrowR = clamp(browInner * 1.2 - browDownR * 1.1, -1, 1);
              const tGazeX = clamp(
                (rawGazeX - activeCal.gazeXOffset) * 1.9 * mirrorSign,
                -1,
                1
              );
              const tGazeY = clamp((rawGazeY - activeCal.gazeYOffset) * 1.9, -1, 1);

              current.headYaw += (tYaw - current.headYaw) * alpha;
              current.headPitch += (tPitch - current.headPitch) * alpha;
              current.headRoll += (tRoll - current.headRoll) * alpha;
              current.posX += (tPosX - current.posX) * alpha;
              current.posY += (tPosY - current.posY) * alpha;
              current.blinkLeft += (tBlinkL - current.blinkLeft) * Math.max(alpha, 0.55);
              current.blinkRight += (tBlinkR - current.blinkRight) * Math.max(alpha, 0.55);
              current.mouthOpen += (fusedMouth - current.mouthOpen) * Math.max(alpha, 0.55);
              current.mouthSmile += (tSmile - current.mouthSmile) * alpha;
              current.mouthPucker += (pucker - current.mouthPucker) * alpha;
              current.browLeft += (tBrowL - current.browLeft) * alpha;
              current.browRight += (tBrowR - current.browRight) * alpha;
              current.gazeX += (tGazeX - current.gazeX) * alpha;
              current.gazeY += (tGazeY - current.gazeY) * alpha;

              // Draw lightweight landmarks overlay on preview canvas (cleared when hidden for capture privacy)
              const pCanvas = previewCanvasRef.current;
              if (pCanvas) {
                const pctx = pCanvas.getContext('2d');
                if (pctx) {
                  pctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
                  if (s.showCameraPreview && s.showLandmarks) {
                    const accentColor =
                      typeof window !== 'undefined'
                        ? getComputedStyle(document.documentElement)
                            .getPropertyValue('--accent')
                            .trim() || '#FF5C77'
                        : '#FF5C77';
                    pctx.fillStyle = accentColor;
                    for (let i = 0; i < PREVIEW_LANDMARKS.length; i++) {
                      const pt = lm[PREVIEW_LANDMARKS[i]];
                      if (!pt) continue;
                      const px = (s.mirror ? 1 - pt.x : pt.x) * pCanvas.width;
                      const py = pt.y * pCanvas.height;
                      pctx.fillRect(px - 1, py - 1, 2.2, 2.2);
                    }
                  }
                }
              }
            } else {
              visualMouthRef.current = 0;
              if (samplingRef.current && now >= samplingRef.current.hardTimeout) {
                const activeSampling = samplingRef.current;
                samplingRef.current = null;
                if (activeSampling.samples.length > 0) {
                  if (activeSampling.mode === 'neutral') {
                    applyNeutralCalibrationFromSamples(activeSampling.samples);
                  } else {
                    applyMouthOpenCalibrationFromSamples(activeSampling.samples);
                  }
                } else {
                  setCalibrationStatus(calibrationRef.current.isCalibrated ? 'ready' : 'idle');
                }
              }

              // No face visible: clear overlay & keep audio mouth if active
              const pCanvas = previewCanvasRef.current;
              if (pCanvas) {
                const pctx = pCanvas.getContext('2d');
                pctx?.clearRect(0, 0, pCanvas.width, pCanvas.height);
              }
              if (src === 'camera_audio') {
                current.mouthOpen += (audioMouth - current.mouthOpen) * 0.45;
              }
            }

            fpsCounterRef.current.frames += 1;
            if (now - fpsCounterRef.current.lastTime >= 600) {
              const fps = Math.round(
                (fpsCounterRef.current.frames * 1000) / (now - fpsCounterRef.current.lastTime)
              );
              setTrackingFps(fps);
              setFaceDetected(Boolean(hasFace));
              fpsCounterRef.current = { frames: 0, lastTime: now };
            }
          } catch {
            // Silently skip bad video frames on older Android WebViews
          }
        }
      }

      // Throttle live meter UI state updates to ~12 Hz to avoid React re-renders
      if ((src === 'audio' || src === 'camera' || src === 'camera_audio') && now - lastUiSyncRef.current > 85) {
        lastUiSyncRef.current = now;
        if (src === 'audio' || src === 'camera_audio') {
          setAudioLevel(audioMouth);
        }
        if (src === 'camera' || src === 'camera_audio') {
          setCameraMouthLevel(visualMouthRef.current);
        }
      }
    };

    rafRef.current = requestAnimationFrame(loop);
  }, [
    applyMouthOpenCalibrationFromSamples,
    applyNeutralCalibrationFromSamples,
    computeAudioMouthOpen,
  ]);

  const initLandmarker = useCallback(async (delegate: 'CPU' | 'GPU') => {
    return runAsyncWithTfliteLogFilter(async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_CDN);
      try {
        return await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate,
          },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch (err) {
        if (delegate === 'GPU') {
          // Automatic fallback to CPU for Android 8+ devices with limited WebGL2 support
          return await vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'CPU',
            },
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            runningMode: 'VIDEO',
            numFaces: 1,
          });
        }
        throw err;
      }
    });
  }, []);

  const startTracking = useCallback(
    async (source: TrackingSource) => {
      cleanupStreams();
      setErrorMessage(null);

      if (source === 'manual') {
        setActiveSource('manual');
        return;
      }

      const needsCamera = source === 'camera' || source === 'camera_audio';
      const needsAudio = source === 'audio' || source === 'camera_audio';

      try {
        if (needsCamera) {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
              'Perangkat atau browser ini tidak mendukung akses kamera. Gunakan Chrome terbaru atau mode Mikrofon.'
            );
          }

          const res = RESOLUTION_MAP[settingsRef.current.resolution];
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: settingsRef.current.facingMode,
              width: { ideal: res.width },
              height: { ideal: res.height },
              frameRate: { ideal: settingsRef.current.targetFps, max: 60 },
            },
            audio: false,
          });
          mediaStreamRef.current = stream;

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }
          setIsCameraActive(true);

          setIsLoadingModel(true);
          try {
            if (landmarkerRef.current) {
              landmarkerRef.current.close?.();
              landmarkerRef.current = null;
            }
            landmarkerRef.current = await initLandmarker(settingsRef.current.delegate);
          } catch {
            throw new Error(
              'Model pelacakan wajah gagal dimuat (periksa koneksi internet untuk unduhan pertama). Mode Mikrofon tetap dapat digunakan.'
            );
          } finally {
            setIsLoadingModel(false);
          }
        }

        if (needsAudio) {
          try {
            const aStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            audioStreamRef.current = aStream;
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext })
                .webkitAudioContext;
            const ctx = new AudioCtx();
            const srcNode = ctx.createMediaStreamSource(aStream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.55;
            srcNode.connect(analyser);

            audioCtxRef.current = ctx;
            analyserRef.current = analyser;
            audioDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
            setIsAudioActive(true);
          } catch {
            if (source === 'audio') {
              throw new Error('Izin mikrofon ditolak atau tidak tersedia pada perangkat ini.');
            }
          }
        }

        setActiveSource(source);
        activeSourceRef.current = source;
        fpsCounterRef.current = { frames: 0, lastTime: performance.now() };
        runLoop();
      } catch (err) {
        cleanupStreams();
        setActiveSource('manual');
        const msg =
          err instanceof Error
            ? err.message
            : 'Tidak dapat memulai pelacakan. Pastikan izin kamera/mikrofon diaktifkan.';
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setErrorMessage(
            'Izin kamera atau mikrofon ditolak. Aktifkan izin di pengaturan browser untuk menggunakan pelacakan real-time.'
          );
        } else {
          setErrorMessage(msg);
        }
      }
    },
    [cleanupStreams, initLandmarker, runLoop]
  );

  const calibrateCenter = useCallback(() => {
    const src = activeSourceRef.current;
    if ((src === 'camera' || src === 'camera_audio') && landmarkerRef.current) {
      const now = performance.now();
      samplingRef.current = {
        mode: 'neutral',
        until: now + 340,
        hardTimeout: now + 1100,
        samples: hasRawSampleRef.current ? [{ ...rawFaceRef.current }] : [],
      };
      setCalibrationStatus('sampling_neutral');
      return;
    }

    if (hasRawSampleRef.current) {
      applyNeutralCalibrationFromSamples([rawFaceRef.current]);
    }
  }, [applyNeutralCalibrationFromSamples]);

  const calibrateMouthOpen = useCallback(() => {
    const src = activeSourceRef.current;
    if ((src === 'camera' || src === 'camera_audio') && landmarkerRef.current) {
      const now = performance.now();
      samplingRef.current = {
        mode: 'mouth_open',
        until: now + 480,
        hardTimeout: now + 1300,
        samples: [],
      };
      setCalibrationStatus('sampling_mouth_open');
    }
  }, []);

  const resetCalibration = useCallback(() => {
    samplingRef.current = null;
    calibrationRef.current = { ...NEUTRAL_CALIBRATION };
    try {
      localStorage.removeItem(CALIBRATION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setIsCalibrated(false);
    setIsMouthCalibrated(false);
    setCalibrationStatus('idle');
  }, []);

  const setManualTarget = useCallback((partial: Partial<TrackingState>) => {
    Object.assign(trackingRef.current, partial);
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  useEffect(() => {
    return () => {
      cleanupStreams();
      if (landmarkerRef.current) {
        landmarkerRef.current.close?.();
        landmarkerRef.current = null;
      }
    };
  }, [cleanupStreams]);

  return {
    trackingRef,
    videoRef,
    previewCanvasRef,
    isCameraActive,
    isAudioActive,
    isLoadingModel,
    faceDetected,
    trackingFps,
    audioLevel,
    cameraMouthLevel,
    calibrationStatus,
    isCalibrated,
    isMouthCalibrated,
    errorMessage,
    activeSource,
    startTracking,
    stopTracking,
    calibrateCenter,
    calibrateMouthOpen,
    resetCalibration,
    setManualTarget,
    clearError,
  };
}
