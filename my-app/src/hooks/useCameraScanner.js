import { useCallback, useEffect, useRef, useState } from "react";
import { createFrameDecoder } from "../lib/qrDecoder.js";

// Live camera scanning. The stream is stopped whenever it isn't needed: after a
// code is found, when the tab is hidden, and when the component unmounts.
//
// status: "idle" | "starting" | "live" | "paused" | "denied" | "nocamera"
//         | "insecure" | "unsupported" | "inuse" | "error"

const SCAN_INTERVAL_MS = 120;

export function cameraSupport() {
  if (typeof window === "undefined") return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return "ok";
}

// Map getUserMedia errors to a status the UI can explain
export function statusForError(err) {
  switch (err?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "nocamera";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "inuse";
    default:
      return "error";
  }
}

export default function useCameraScanner({ onResult }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const sessionRef = useRef(0); // bumps on every start/stop so late callbacks are ignored
  const onResultRef = useRef(onResult);
  const [status, setStatus] = useState(() => {
    const support = cameraSupport();
    return support === "ok" ? "idle" : support;
  });
  const [cameras, setCameras] = useState([]); // [{ deviceId, label }]
  const [deviceId, setDeviceId] = useState("");
  const [engine, setEngine] = useState("");

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const release = useCallback(() => {
    sessionRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const stop = useCallback(
    (nextStatus = "idle") => {
      release();
      setStatus((s) => (cameraSupport() === "ok" ? nextStatus : s));
    },
    [release]
  );

  const scanLoop = useCallback(async (session, decoder) => {
    const video = videoRef.current;
    while (session === sessionRef.current) {
      if (video && video.readyState >= 2 && !video.paused) {
        let text = null;
        try {
          text = await decoder.decode(video);
        } catch {
          text = null;
        }
        if (session !== sessionRef.current) return;
        if (text) {
          release();
          setStatus("idle");
          navigator.vibrate?.(40);
          onResultRef.current?.(text);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, SCAN_INTERVAL_MS));
    }
  }, [release]);

  const start = useCallback(
    async (preferredId = deviceId) => {
      const support = cameraSupport();
      if (support !== "ok") {
        setStatus(support);
        return;
      }
      release();
      const session = sessionRef.current;
      setStatus("starting");

      const video = preferredId
        ? { deviceId: { exact: preferredId } }
        : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } };

      let stream;
      try {
        // Load the decoder at the same time as the permission prompt
        const [s, decoder] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video, audio: false }),
          createFrameDecoder(),
        ]);
        stream = s;
        // Left scan mode or pressed stop while the prompt was open: hang up straight away
        if (session !== sessionRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setEngine(decoder.engine);

        const track = stream.getVideoTracks()[0];
        // Another app took the camera, or it was unplugged
        track?.addEventListener("ended", () => {
          if (session === sessionRef.current) stop("inuse");
        });
        const current = track?.getSettings?.().deviceId ?? "";
        setDeviceId(current);

        const el = videoRef.current;
        if (!el) {
          release();
          return;
        }
        el.srcObject = stream;
        el.muted = true;
        el.setAttribute("playsinline", "");
        await el.play();
        if (session !== sessionRef.current) return;
        setStatus("live");

        // Labels are only available once permission is granted
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const videos = devices
          .filter((d) => d.kind === "videoinput")
          .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
        if (session === sessionRef.current) setCameras(videos);

        scanLoop(session, decoder);
      } catch (err) {
        if (session !== sessionRef.current) return;
        stream?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        // A saved camera that disappeared: retry with whichever camera there is
        if (preferredId && (err?.name === "OverconstrainedError" || err?.name === "NotFoundError")) {
          setDeviceId("");
          start("");
          return;
        }
        const next = statusForError(err);
        // Expected states (blocked, missing, busy) are explained on screen; log only surprises
        if (next === "error") console.error(err);
        setStatus(next);
      }
    },
    [deviceId, release, scanLoop, stop]
  );

  const switchCamera = useCallback(() => {
    if (cameras.length < 2) return;
    const index = cameras.findIndex((c) => c.deviceId === deviceId);
    const next = cameras[(index + 1) % cameras.length];
    start(next.deviceId);
  }, [cameras, deviceId, start]);

  // Stop when the tab is hidden; the person resumes with a button
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && streamRef.current) stop("paused");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [stop]);

  // Leaving scan mode always turns the camera off
  useEffect(() => release, [release]);

  // Where the browser says so, know up front whether the camera is allowed or blocked
  const [permission, setPermission] = useState("unknown"); // "granted" | "denied" | "prompt" | "unknown"
  useEffect(() => {
    if (cameraSupport() !== "ok" || !navigator.permissions?.query) return undefined;
    let cancelled = false;
    let watched = null;
    const update = () => {
      if (cancelled || !watched) return;
      setPermission(watched.state);
      if (watched.state === "denied") setStatus((s) => (s === "idle" ? "denied" : s));
      if (watched.state !== "denied") setStatus((s) => (s === "denied" ? "idle" : s));
    };
    navigator.permissions
      .query({ name: "camera" })
      .then((result) => {
        watched = result;
        update();
        result.addEventListener?.("change", update);
      })
      .catch(() => {}); // Firefox and older Safari don't know the "camera" permission
    return () => {
      cancelled = true;
      watched?.removeEventListener?.("change", update);
    };
  }, []);

  return { videoRef, status, start, stop, switchCamera, cameras, deviceId, engine, permission };
}
