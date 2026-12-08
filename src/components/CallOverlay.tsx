"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  ShieldCheck,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Avatar } from "@/components/BrandAndAvatar";
import { ModalPortal, StyledName } from "@/components/StyledText";
import {
  apiFetch,
  formatDuration,
  playCallConnect,
  playCallEnd,
  playRingBeep,
} from "@/lib/client-utils";
import { stopVibration, triggerVibration } from "@/lib/pwa";
import type { CallDTO, PublicUser } from "@/lib/types";

function buildRtcConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL?.trim();
  const turnUser = process.env.NEXT_PUBLIC_TURN_USERNAME?.trim();
  const turnCred = process.env.NEXT_PUBLIC_TURN_CREDENTIAL?.trim();
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCred ? { credential: turnCred } : {}),
    });
  }
  return {
    iceServers,
    iceCandidatePoolSize: 10,
  };
}

export function CallOverlay({
  call,
  currentUser,
  isIncoming,
  autoAnswer = false,
  onClosed,
}: {
  call: CallDTO;
  currentUser: PublicUser;
  isIncoming: boolean;
  autoAnswer?: boolean;
  onClosed: () => void;
}) {
  const [phase, setPhase] = useState<
    "ringing" | "connecting" | "active" | "reconnecting" | "ended"
  >(call.status === "active" ? "active" : "ringing");
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(call.callType === "video");
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [duration, setDuration] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const lastSignalAtRef = useRef<string | null>(null);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());
  const pollInFlightRef = useRef(false);
  const durationRef = useRef(0);
  const closedRef = useRef(false);
  const startedOutgoingRef = useRef(false);
  const autoAnsweredRef = useRef(false);
  const phaseRef = useRef(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Pause any playing voice note immediately when a call starts
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("mc:voice-play", { detail: { id: "__mc_active_call__" } })
    );
  }, []);

  // Re-attach local & remote MediaStreams cleanly when expanding from minimized view
  useEffect(() => {
    if (minimized) return;
    const localSrc = screenStreamRef.current ?? localStreamRef.current;
    if (localVideoRef.current && localSrc && localVideoRef.current.srcObject !== localSrc) {
      localVideoRef.current.srcObject = localSrc;
      void localVideoRef.current.play().catch(() => {});
    }
    const remoteSrc = remoteStreamRef.current;
    if (remoteVideoRef.current && remoteSrc && remoteVideoRef.current.srcObject !== remoteSrc) {
      remoteVideoRef.current.srcObject = remoteSrc;
      void remoteVideoRef.current.play().catch(() => {});
    }
  }, [minimized, hasLocalVideo, hasRemoteVideo]);

  const peer = call.callerId === currentUser.id ? call.callee : call.caller;
  const displayTitle = peer?.displayName || call.conversationTitle || "Звонок";
  const displaySub = peer?.username
    ? `@${peer.username}`
    : call.callType === "video"
      ? "Видеозвонок"
      : "Аудиозвонок";

  const cleanupMedia = useCallback(() => {
    stopVibration();
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
  }, []);

  const sendSignal = useCallback(
    async (
      signalType: "offer" | "answer" | "ice" | "hangup",
      payload: Record<string, unknown>
    ) => {
      await apiFetch(`/api/calls/${call.id}/signals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signalType, payload }),
      }).catch(() => {});
    },
    [call.id]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription || pendingIceRef.current.length === 0) return;
    const queue = pendingIceRef.current.splice(0, pendingIceRef.current.length);
    for (const cand of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale candidate
      }
    }
  }, []);

  const acquireMedia = useCallback(async (withVideo: boolean): Promise<MediaStream | null> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMediaNotice("Доступ к микрофону/камере недоступен в этом браузере");
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: withVideo
          ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }
          : false,
      });
      localStreamRef.current = stream;
      const vTracks = stream.getVideoTracks();
      setHasLocalVideo(vTracks.length > 0 && withVideo);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }
      setMediaNotice(null);
      return stream;
    } catch {
      if (withVideo) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          localStreamRef.current = audioOnly;
          setCameraOn(false);
          setHasLocalVideo(false);
          setMediaNotice("Камера недоступна — подключён только микрофон");
          return audioOnly;
        } catch {
          // fallback below
        }
      }
      setMediaNotice("Разрешите доступ к микрофону в настройках браузера");
      return null;
    }
  }, []);

  const createPeerConnection = useCallback(
    (stream: MediaStream | null): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === "undefined") return null;
      const pc = new RTCPeerConnection(buildRtcConfig());
      pcRef.current = pc;

      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal("ice", { candidate: ev.candidate.toJSON() });
        }
      };

      pc.ontrack = (ev) => {
        let combined = remoteStreamRef.current;
        if (!combined) {
          combined = ev.streams?.[0] ? new MediaStream(ev.streams[0].getTracks()) : new MediaStream();
          remoteStreamRef.current = combined;
        }
        if (!combined.getTracks().some((t) => t.id === ev.track.id)) {
          combined.addTrack(ev.track);
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = combined;
          void remoteAudioRef.current.play().catch(() => {});
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = combined;
          void remoteVideoRef.current.play().catch(() => {});
        }
        const refreshVideoFlag = () => {
          const vts = combined?.getVideoTracks() ?? [];
          setHasRemoteVideo(vts.some((t) => t.readyState === "live" && t.enabled && !t.muted));
        };
        if (ev.track.kind === "video") {
          setHasRemoteVideo(true);
        } else {
          refreshVideoFlag();
        }
        ev.track.onended = refreshVideoFlag;
        ev.track.onmute = refreshVideoFlag;
        ev.track.onunmute = () => {
          if (ev.track.kind === "video") setHasRemoteVideo(true);
        };
      };

      pc.onconnectionstatechange = () => {
        if (closedRef.current) return;
        const cs = pc.connectionState;
        if (cs === "connected") {
          setPhase("active");
          setMediaNotice(null);
        } else if (cs === "disconnected" && phaseRef.current === "active") {
          setPhase("reconnecting");
        }
      };

      pc.oniceconnectionstatechange = async () => {
        if (closedRef.current) return;
        const st = pc.iceConnectionState;
        if (st === "connected" || st === "completed") {
          setPhase("active");
          setMediaNotice(null);
        } else if (st === "disconnected" && phaseRef.current === "active") {
          setPhase("reconnecting");
        } else if (st === "failed" && !isIncoming) {
          setPhase("reconnecting");
          try {
            pc.restartIce();
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            if (offer.sdp) {
              await sendSignal("offer", { sdp: offer.sdp, type: offer.type });
            }
          } catch {
            // ignore
          }
        }
      };

      return pc;
    },
    [isIncoming, sendSignal]
  );

  const hangup = useCallback(
    async (action: "end" | "decline" = "end") => {
      if (closedRef.current) return;
      closedRef.current = true;
      setPhase("ended");
      playCallEnd();
      cleanupMedia();
      await sendSignal("hangup", { by: currentUser.id });
      await apiFetch(`/api/calls/${call.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, durationSec: durationRef.current }),
      }).catch(() => {});
      window.setTimeout(() => onClosed(), 400);
    },
    [call.id, cleanupMedia, currentUser.id, onClosed, sendSignal]
  );

  const answerCall = useCallback(async () => {
    if (closedRef.current || pcRef.current) return;
    stopVibration();
    setPhase("connecting");
    const stream = await acquireMedia(call.callType === "video");
    if (closedRef.current) {
      stream?.getTracks().forEach((tr) => tr.stop());
      return;
    }
    const pc = createPeerConnection(stream);
    // Reset signal cursor so we replay any offer/ICE that arrived during ringing exactly once
    seenSignalIdsRef.current.clear();
    pendingIceRef.current = [];
    lastSignalAtRef.current = null;

    await apiFetch(`/api/calls/${call.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "answer" }),
    }).catch(() => {});

    if (closedRef.current) return;

    const data = await apiFetch(`/api/calls/${call.id}/signals`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    if (closedRef.current) return;

    if (data?.status === "ended" || data?.status === "declined" || data?.status === "missed") {
      closedRef.current = true;
      setPhase("ended");
      playCallEnd();
      cleanupMedia();
      window.setTimeout(() => onClosed(), 350);
      return;
    }

    if (data?.signals && pc) {
      for (const sig of data.signals) {
        if (sig.id && seenSignalIdsRef.current.has(sig.id)) continue;
        if (sig.id) seenSignalIdsRef.current.add(sig.id);
        lastSignalAtRef.current = sig.createdAt;
        if (sig.signalType === "offer" && sig.payload?.sdp) {
          try {
            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: "offer", sdp: String(sig.payload.sdp) })
            );
            await flushPendingIce(pc);
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            if (ans.sdp) await sendSignal("answer", { sdp: ans.sdp, type: ans.type });
          } catch {
            // ignore
          }
        } else if (sig.signalType === "ice" && sig.payload?.candidate) {
          if (pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(sig.payload.candidate));
            } catch {
              // ignore
            }
          } else {
            pendingIceRef.current.push(sig.payload.candidate);
          }
        }
      }
    }
    if (remoteAudioRef.current) {
      void remoteAudioRef.current.play().catch(() => {});
    }
    playCallConnect();
    setPhase("active");
  }, [
    acquireMedia,
    call.callType,
    call.id,
    cleanupMedia,
    createPeerConnection,
    flushPendingIce,
    onClosed,
    sendSignal,
  ]);

  // Auto-answer if opened directly from push notification "Ответить" button
  useEffect(() => {
    if (!isIncoming || !autoAnswer || autoAnsweredRef.current) return;
    autoAnsweredRef.current = true;
    const t = window.setTimeout(() => {
      void answerCall();
    }, 50);
    return () => window.clearTimeout(t);
  }, [answerCall, autoAnswer, isIncoming]);

  // Outgoing call setup (set startedOutgoingRef inside timer so StrictMode cleanup never cancels offer)
  useEffect(() => {
    if (isIncoming || startedOutgoingRef.current) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      if (cancelled || startedOutgoingRef.current || closedRef.current) return;
      startedOutgoingRef.current = true;
      const stream = await acquireMedia(call.callType === "video");
      if (closedRef.current) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const pc = createPeerConnection(stream);
      if (pc) {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          await pc.setLocalDescription(offer);
          if (offer.sdp) await sendSignal("offer", { sdp: offer.sdp, type: offer.type });
        } catch {
          // ignore
        }
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [acquireMedia, call.callType, createPeerConnection, isIncoming, sendSignal]);

  // Ringing beep + haptic vibration for incoming calls
  useEffect(() => {
    if (phase !== "ringing") {
      stopVibration();
      return;
    }
    playRingBeep();
    if (isIncoming) {
      triggerVibration([400, 200, 400, 200, 600]);
    }
    const id = window.setInterval(() => {
      playRingBeep();
      if (isIncoming) {
        triggerVibration([400, 200, 400, 200, 600]);
      }
    }, 2600);
    return () => {
      window.clearInterval(id);
      stopVibration();
    };
  }, [isIncoming, phase]);

  // Auto-end unanswered outgoing call after 75s
  useEffect(() => {
    if (phase !== "ringing" || isIncoming) return;
    const timeout = window.setTimeout(() => {
      if (!closedRef.current && phaseRef.current === "ringing") {
        void hangup("end");
      }
    }, 75_000);
    return () => window.clearTimeout(timeout);
  }, [hangup, isIncoming, phase]);

  // Active call duration timer
  useEffect(() => {
    if (phase !== "active" && phase !== "reconnecting") return;
    const id = window.setInterval(() => {
      durationRef.current += 1;
      setDuration(durationRef.current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Poll signaling endpoint (prevent overlapping requests)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (closedRef.current || pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      const qs = lastSignalAtRef.current
        ? `?after=${encodeURIComponent(lastSignalAtRef.current)}`
        : "";
      apiFetch(`/api/calls/${call.id}/signals${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(async (data) => {
          if (!data || closedRef.current) return;
          if (
            data.status === "ended" ||
            data.status === "declined" ||
            data.status === "missed"
          ) {
            closedRef.current = true;
            setPhase("ended");
            playCallEnd();
            cleanupMedia();
            window.setTimeout(() => onClosed(), 400);
            return;
          }
          if (data.status === "active" && phaseRef.current === "ringing" && !isIncoming) {
            playCallConnect();
            setPhase("active");
          }
          const signals = Array.isArray(data.signals) ? data.signals : [];
          const pc = pcRef.current;
          for (const sig of signals) {
            if (sig.signalType === "hangup") {
              closedRef.current = true;
              setPhase("ended");
              playCallEnd();
              cleanupMedia();
              window.setTimeout(() => onClosed(), 400);
              return;
            }
            // Do NOT mark offer/ICE as seen before the callee answers and creates PeerConnection
            if (!pc) continue;
            if (sig.id && seenSignalIdsRef.current.has(sig.id)) continue;
            if (sig.id) seenSignalIdsRef.current.add(sig.id);
            lastSignalAtRef.current = sig.createdAt;
            if (sig.signalType === "offer" && sig.payload?.sdp) {
              try {
                const offerCollision = pc.signalingState !== "stable";
                // Polite peer (callee) rolls back on simultaneous renegotiation; caller ignores collision
                if (offerCollision) {
                  if (!isIncoming) continue;
                  await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
                }
                await pc.setRemoteDescription(
                  new RTCSessionDescription({ type: "offer", sdp: String(sig.payload.sdp) })
                );
                await flushPendingIce(pc);
                const ans = await pc.createAnswer();
                await pc.setLocalDescription(ans);
                if (ans.sdp) await sendSignal("answer", { sdp: ans.sdp, type: ans.type });
              } catch {
                // ignore
              }
            } else if (sig.signalType === "answer" && sig.payload?.sdp) {
              try {
                if (pc.signalingState === "have-local-offer") {
                  await pc.setRemoteDescription(
                    new RTCSessionDescription({
                      type: "answer",
                      sdp: String(sig.payload.sdp),
                    })
                  );
                  await flushPendingIce(pc);
                }
                if (phaseRef.current !== "active") {
                  playCallConnect();
                  setPhase("active");
                }
              } catch {
                // ignore
              }
            } else if (sig.signalType === "ice" && sig.payload?.candidate) {
              if (pc.remoteDescription) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(sig.payload.candidate));
                } catch {
                  // ignore
                }
              } else {
                pendingIceRef.current.push(sig.payload.candidate);
              }
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          pollInFlightRef.current = false;
        });
    }, 850);

    return () => window.clearInterval(id);
  }, [call.id, cleanupMedia, flushPendingIce, isIncoming, onClosed, sendSignal]);

  // Notify server cleanly if user closes the tab/PWA mid-call
  useEffect(() => {
    const onPageHide = () => {
      if (closedRef.current) return;
      try {
        void fetch(`/api/calls/${call.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          keepalive: true,
          body: JSON.stringify({
            action: isIncoming && phaseRef.current === "ringing" ? "decline" : "end",
            durationSec: durationRef.current,
          }),
        });
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      cleanupMedia();
    };
  }, [call.id, cleanupMedia, isIncoming]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  }

  async function toggleCamera() {
    const next = !cameraOn;
    setCameraOn(next);
    const existing = localStreamRef.current?.getVideoTracks() ?? [];
    if (existing.length > 0) {
      existing.forEach((t) => {
        t.enabled = next;
      });
      setHasLocalVideo(next);
      return;
    }
    if (next && navigator.mediaDevices?.getUserMedia) {
      try {
        const vs = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
        });
        const vTrack = vs.getVideoTracks()[0];
        if (vTrack) {
          if (!localStreamRef.current) localStreamRef.current = new MediaStream();
          localStreamRef.current.addTrack(vTrack);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
            void localVideoRef.current.play().catch(() => {});
          }
          const pc = pcRef.current;
          if (pc) {
            const sender = pc.getSenders().find((s) => s.track?.kind === "video");
            if (sender) {
              await sender.replaceTrack(vTrack);
            } else {
              pc.addTrack(vTrack, localStreamRef.current);
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              if (offer.sdp) await sendSignal("offer", { sdp: offer.sdp, type: offer.type });
            }
          }
          setHasLocalVideo(true);
        }
      } catch {
        setCameraOn(false);
      }
    }
  }

  async function flipCamera() {
    if (!cameraOn || screenSharing || !navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    try {
      const vs = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
      });
      const newTrack = vs.getVideoTracks()[0];
      if (!newTrack) return;
      const stream = localStreamRef.current ?? new MediaStream();
      const oldTracks = stream.getVideoTracks();
      oldTracks.forEach((t) => {
        stream.removeTrack(t);
        t.stop();
      });
      stream.addTrack(newTrack);
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
      if (sender) await sender.replaceTrack(newTrack).catch(() => {});
      setFacingMode(nextFacing);
    } catch {
      // ignore if single camera device
    }
  }

  async function toggleScreenShare() {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks()?.[0] ?? null;
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
      if (sender) await sender.replaceTrack(camTrack).catch(() => {});
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setHasLocalVideo(Boolean(camTrack && camTrack.enabled));
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) return;
    try {
      const ds = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = ds;
      setScreenSharing(true);
      setHasLocalVideo(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = ds;
      }
      const track = ds.getVideoTracks()[0];
      const pc = pcRef.current;
      if (track && pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(track);
        } else {
          pc.addTrack(track, ds);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (offer.sdp) await sendSignal("offer", { sdp: offer.sdp, type: offer.type });
        }
        track.onended = () => {
          screenStreamRef.current = null;
          setScreenSharing(false);
          const camTrack = localStreamRef.current?.getVideoTracks()?.[0] ?? null;
          const vSender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
          if (vSender) void vSender.replaceTrack(camTrack).catch(() => {});
          if (localVideoRef.current && localStreamRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
            void localVideoRef.current.play().catch(() => {});
          }
          setHasLocalVideo(Boolean(camTrack && camTrack.enabled));
        };
      }
    } catch {
      // cancelled
    }
  }

  const statusLabel =
    phase === "ended"
      ? "Звонок завершён"
      : phase === "reconnecting"
        ? "Переподключение..."
        : phase === "active"
          ? formatDuration(duration)
          : phase === "connecting"
            ? "Подключение..."
            : isIncoming
              ? call.callType === "video"
                ? "Входящий видеозвонок..."
                : "Входящий аудиозвонок..."
              : "Вызов...";

  return (
    <ModalPortal>
      {/* Dedicated audio element (never display:none so iOS/Android WebViews keep audio active) */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        muted={speakerMuted}
        className="fixed w-0 h-0 opacity-0 pointer-events-none"
      />

      {minimized ? (
        <div className="fixed bottom-24 right-4 z-[80] w-72 rounded-2xl mc-liquid-dock border-[#C8FF00]/40 p-3 mc-animate-in">
          <div className="flex items-center gap-3">
            <Avatar
              name={displayTitle}
              src={peer?.avatarUrl}
              color={peer?.avatarColor ?? "#C8FF00"}
              size="md"
            />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                <StyledName text={displayTitle} font={peer?.nameFont} />
              </div>
              <div className="text-[11px] font-mono text-[#C8FF00] tabular-nums">
                {statusLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              title="Развернуть"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                void hangup(isIncoming && phase === "ringing" ? "decline" : "end")
              }
              className="w-8 h-8 rounded-full bg-[#FF4D5E] hover:bg-[#ff6372] text-white flex items-center justify-center cursor-pointer"
              title="Завершить"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="fixed inset-0 z-[80] bg-[#05070B]/95 backdrop-blur-3xl flex flex-col items-center justify-between p-5 sm:p-8 mc-safe-top mc-safe-bottom mc-animate-in">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted
            className={
              hasRemoteVideo
                ? "fixed inset-0 w-full h-full object-cover opacity-95 pointer-events-none transition-opacity duration-200"
                : "fixed w-0 h-0 opacity-0 pointer-events-none"
            }
          />

          <div className="relative z-10 w-full max-w-2xl flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full mc-liquid-dock text-[11px] text-white/85 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C8FF00] shrink-0" />
              {hasRemoteVideo ? (
                <span className="truncate font-medium flex items-center gap-1.5">
                  <StyledName
                    text={displayTitle}
                    font={peer?.nameFont}
                    color={peer?.nameColor}
                    isPremium={peer?.isPremium}
                  />
                  <span className="font-mono text-[#C8FF00] tabular-nums">
                    · {statusLabel}
                  </span>
                </span>
              ) : (
                <span>MC WebRTC · HD P2P</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              className="w-9 h-9 rounded-full mc-liquid-dock hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer shrink-0"
              title="Свернуть"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

          {!hasRemoteVideo ? (
            <div className="relative z-10 flex flex-col items-center text-center my-auto">
              <div className="relative mb-6">
                {phase === "ringing" && (
                  <>
                    <span className="absolute inset-0 rounded-full border-2 border-[#C8FF00]/55 mc-ring-pulse" />
                    <span
                      className="absolute inset-0 rounded-full border border-[#22E58B]/45 mc-ring-pulse"
                      style={{ animationDelay: "0.7s" }}
                    />
                  </>
                )}
                <Avatar
                  name={displayTitle}
                  src={peer?.avatarUrl}
                  color={peer?.avatarColor ?? "#C8FF00"}
                  size="2xl"
                />
              </div>
              <h2 className="mc-font-display text-xl sm:text-2xl font-semibold text-white drop-shadow">
                <StyledName
                  text={displayTitle}
                  font={peer?.nameFont}
                  color={peer?.nameColor}
                  isPremium={peer?.isPremium}
                />
              </h2>
              <p className="text-xs font-mono text-white/50 mt-1">{displaySub}</p>
              <div className="mt-3 px-4 py-1.5 rounded-full mc-liquid-dock text-sm font-mono text-[#C8FF00] tabular-nums">
                {statusLabel}
              </div>
              {mediaNotice && (
                <p className="mt-3 text-xs text-[#FBBF24] bg-[#FBBF24]/10 border border-[#FBBF24]/25 px-3.5 py-1.5 rounded-xl max-w-sm">
                  {mediaNotice}
                </p>
              )}
            </div>
          ) : (
            <div className="relative z-10 my-auto">
              {mediaNotice && (
                <p className="text-xs text-[#FBBF24] bg-black/65 border border-[#FBBF24]/30 px-3.5 py-1.5 rounded-xl max-w-sm text-center">
                  {mediaNotice}
                </p>
              )}
            </div>
          )}

          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={
              hasLocalVideo
                ? `fixed bottom-28 right-5 z-20 w-32 h-44 sm:w-44 sm:h-56 rounded-2xl object-cover border border-white/25 shadow-2xl bg-[#11151D] ${
                    facingMode === "user" && !screenSharing ? "-scale-x-100" : ""
                  }`
                : "fixed w-0 h-0 opacity-0 pointer-events-none"
            }
          />

          <div className="relative z-10 flex items-center justify-center gap-3 sm:gap-4 px-5 py-3 rounded-3xl mc-liquid-dock">
            {isIncoming && phase === "ringing" ? (
              <>
                <button
                  type="button"
                  onClick={() => void hangup("decline")}
                  className="w-15 h-15 rounded-full bg-[#FF4D5E] hover:bg-[#ff6675] text-white flex items-center justify-center shadow-[0_10px_30px_rgba(255,77,94,0.45)] transition-transform active:scale-95 cursor-pointer"
                  title="Отклонить"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => void answerCall()}
                  className="w-15 h-15 rounded-full bg-[#22E58B] hover:bg-[#38f29c] text-[#0A0C0F] flex items-center justify-center shadow-[0_10px_30px_rgba(34,229,139,0.5)] transition-transform active:scale-95 cursor-pointer"
                  title="Ответить"
                >
                  <Phone className="w-6 h-6" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                    muted
                      ? "bg-white text-[#0A0C0F] border-white"
                      : "bg-white/10 hover:bg-white/20 text-white border-white/15"
                  }`}
                  title={muted ? "Включить микрофон" : "Выключить микрофон"}
                >
                  {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                    cameraOn
                      ? "bg-[#C8FF00] text-[#0A0C0F] border-[#C8FF00]"
                      : "bg-white/10 hover:bg-white/20 text-white border-white/15"
                  }`}
                  title={cameraOn ? "Выключить камеру" : "Включить камеру"}
                >
                  {cameraOn ? (
                    <Video className="w-5 h-5" />
                  ) : (
                    <VideoOff className="w-5 h-5" />
                  )}
                </button>

                {cameraOn && !screenSharing && (
                  <button
                    type="button"
                    onClick={() => void flipCamera()}
                    className="sm:hidden w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border bg-white/10 hover:bg-white/20 text-white border-white/15"
                    title="Переключить камеру"
                  >
                    <SwitchCamera className="w-5 h-5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  className={`hidden sm:flex w-12 h-12 rounded-full items-center justify-center transition-all cursor-pointer border ${
                    screenSharing
                      ? "bg-[#38BDF8] text-[#0A0C0F] border-[#38BDF8]"
                      : "bg-white/10 hover:bg-white/20 text-white border-white/15"
                  }`}
                  title="Демонстрация экрана"
                >
                  <MonitorUp className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setSpeakerMuted((v) => !v)}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer border ${
                    speakerMuted
                      ? "bg-white/25 text-white border-white/30"
                      : "bg-white/10 hover:bg-white/20 text-white border-white/15"
                  }`}
                  title={speakerMuted ? "Включить звук" : "Выключить звук"}
                >
                  {speakerMuted ? (
                    <VolumeX className="w-5 h-5" />
                  ) : (
                    <Volume2 className="w-5 h-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void hangup("end")}
                  className="w-13 h-13 rounded-full bg-[#FF4D5E] hover:bg-[#ff6372] text-white flex items-center justify-center shadow-[0_10px_30px_rgba(255,77,94,0.45)] transition-transform active:scale-95 cursor-pointer"
                  title="Завершить звонок"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </ModalPortal>
  );
}
