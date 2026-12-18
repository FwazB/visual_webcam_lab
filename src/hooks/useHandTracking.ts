"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { MEDIAPIPE_WASM_URL, onVideoReady } from "@/lib/mediapipe";

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface HandDetection {
  /** Raw model coordinates from the unmirrored input video. */
  landmarks: NormalizedLandmark[];
  /** MediaPipe handedness classification for the unmirrored input video. */
  label: string;
  /** Handedness classification score, not finger-position or contact confidence. */
  score: number;
}

const MAX_OBSERVATION_AGE_MS = 250;

export function useHandTracking(videoRef: React.RefObject<HTMLVideoElement | null>) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [delegate, setDelegate] = useState<"GPU" | "CPU">("GPU");
  const [attempt, setAttempt] = useState(0);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const handsRef = useRef<HandDetection[]>([]);
  /** Observation time before inference on performance.now(); -Infinity when unavailable. */
  const handsUpdatedAtRef = useRef(-Infinity);

  useEffect(() => {
    let cancelled = false;
    let detector: HandLandmarker | null = null;

    const release = () => {
      const owned = detector;
      detector = null;
      if (handLandmarkerRef.current === owned) {
        handLandmarkerRef.current = null;
        handsRef.current = [];
        handsUpdatedAtRef.current = -Infinity;
      }
      try {
        owned?.close();
      } catch {
        // A lost GPU context may already have disposed its resources.
      }
    };

    async function init() {
      try {
        const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
        if (cancelled) return;
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        if (cancelled) return;

        detector = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate,
          },
          runningMode: "VIDEO",
          numHands: 2,
          // A curled fretting hand can hide the palm. Keep the separate
          // landmark presence and tracking checks at their default thresholds.
          minHandDetectionConfidence: 0.35,
        });
        if (cancelled) {
          release();
          return;
        }

        handLandmarkerRef.current = detector;
        setIsLoading(false);
      } catch {
        release();
        if (cancelled) return;
        // GPU support can disappear independently of camera access. Try the
        // CPU once, then expose a retry instead of entering an endless loop.
        if (delegate === "GPU") { setDelegate("CPU"); return; }
        setError("Hand tracking could not start. Retry hand tracking; audio practice still works.");
        setIsLoading(false);
      }
    }

    const stopWaiting = onVideoReady(videoRef.current, init);

    return () => {
      cancelled = true;
      stopWaiting?.();
      release();
    };
  }, [videoRef, delegate, attempt]);

  useEffect(() => {
    if (isLoading || error) return;
    let rafId = 0;
    let stopped = false;
    let lastVideo: HTMLVideoElement | null = null;
    let lastSource: HTMLVideoElement["srcObject"] = null;
    let lastVideoTime = -Infinity;
    let presentedTime = -Infinity;
    let frameCallback: number | null = null;
    let misses = 0;

    function cancelFrame() {
      if (frameCallback !== null) lastVideo?.cancelVideoFrameCallback(frameCallback);
      frameCallback = null;
      presentedTime = -Infinity;
    }

    function clearHands() {
      if (handsRef.current.length) handsRef.current = [];
      handsUpdatedAtRef.current = -Infinity;
      misses = 0;
    }

    function detect() {
      if (stopped) return;
      const video = videoRef.current;
      const handLandmarker = handLandmarkerRef.current;
      const now = performance.now();
      const source = video?.srcObject ?? null;
      if (video !== lastVideo || source !== lastSource) {
        cancelFrame();
        clearHands();
        lastVideo = video;
        lastSource = source;
        lastVideoTime = -Infinity;
      }
      // On a live stream currentTime can advance between decoded frames.
      // Keep RAF for immediate expiry and track changes even if decoding stalls.
      if (video && typeof video.requestVideoFrameCallback === "function") {
        if (frameCallback === null) {
          frameCallback = video.requestVideoFrameCallback((_, frame) => {
            presentedTime = frame.mediaTime;
            frameCallback = null;
          });
        }
      } else presentedTime = video?.currentTime ?? -Infinity;
      const sourceStopped = source && "getVideoTracks" in source
        && !source.getVideoTracks().some((track) => track.readyState === "live" && track.enabled && !track.muted);
      if (!video || !handLandmarker || video.readyState < 2 || video.paused || video.ended
        || !video.videoWidth || !video.videoHeight || !Number.isFinite(video.currentTime) || sourceStopped) {
        presentedTime = -Infinity;
        clearHands();
      } else if (Number.isFinite(presentedTime) && presentedTime !== lastVideoTime) {
        lastVideoTime = presentedTime;
        try {
          // A slow synchronous model must not make an old frame appear fresh.
          const observedAt = performance.now();
          // After three misses try a sideways palm on the next frame only.
          // MediaPipe maps back to sensor coordinates. Never run a second pass.
          const sideways = misses === 3;
          const result = handLandmarker.detectForVideo(video, observedAt, { rotationDegrees: sideways ? 90 : 0 });
          misses = result.landmarks.length || sideways ? 0 : misses + 1;
          handsRef.current = result.landmarks.map((landmarks, i) => ({
            landmarks,
            label: result.handedness?.[i]?.[0]?.categoryName ?? "Unknown",
            score: result.handedness?.[i]?.[0]?.score ?? 0,
          }));
          handsUpdatedAtRef.current = observedAt;
        } catch {
          clearHands();
          stopped = true;
          if (delegate === "GPU") {
            setIsLoading(true);
            setDelegate("CPU");
          } else setError("Hand tracking stopped. Retry hand tracking; audio practice still works.");
          return;
        }
      } else if (now - handsUpdatedAtRef.current > MAX_OBSERVATION_AGE_MS) {
        clearHands();
      }
      rafId = requestAnimationFrame(detect);
    }

    rafId = requestAnimationFrame(detect);
    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      cancelFrame();
      clearHands();
    };
  }, [isLoading, error, videoRef, delegate]);

  const retry = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setDelegate("GPU");
    setAttempt(previous => previous + 1);
  }, []);

  return { handsRef, handsUpdatedAtRef, isLoading, error, retry };
}
