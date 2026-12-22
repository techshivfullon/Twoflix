import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type CallStatus =
  | 'idle'
  | 'incoming'
  | 'calling'
  | 'connecting'
  | 'connected';

function cleanOptionalEnv(value: string | undefined): string {
  if (!value) return '';
  let cleaned = value.trim().replace(/^["']|["']$/g, '').trim();
  const mdMatch = cleaned.match(/^\[[^\]]*\]\(([^)\s]+)\)$/i);
  if (mdMatch) cleaned = mdMatch[1].trim();
  return cleaned;
}

function buildRtcConfiguration(): {
  config: RTCConfiguration;
  hasTurn: boolean;
} {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrlRaw = cleanOptionalEnv(import.meta.env.VITE_TURN_URL);
  const turnUsername = cleanOptionalEnv(import.meta.env.VITE_TURN_USERNAME);
  const turnCredential = cleanOptionalEnv(import.meta.env.VITE_TURN_CREDENTIAL);

  let hasTurn = false;
  if (turnUrlRaw) {
    const urls = turnUrlRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);

    if (urls.length > 0) {
      const turnServer: RTCIceServer = {
        urls: urls.length === 1 ? urls[0] : urls,
      };
      if (turnUsername) turnServer.username = turnUsername;
      if (turnCredential) turnServer.credential = turnCredential;
      iceServers.push(turnServer);
      hasTurn = true;
    }
  }

  return {
    config: {
      iceServers,
      iceCandidatePoolSize: 6,
    },
    hasTurn,
  };
}

interface UseWebRTCCallOptions {
  channelRef: MutableRefObject<RealtimeChannel | null>;
  userId: string | undefined;
  username: string;
  onNotify?: (message: string) => void;
}

export interface WebRTCCallState {
  status: CallStatus;
  callerName: string | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  iceStateLabel: string;
  hasTurn: boolean;
  error: string | null;
  startCall: () => Promise<void>;
  joinCall: () => Promise<void>;
  retryConnection: () => void;
  endCall: () => void;
  toggleMic: () => void;
  toggleCamera: () => void;
  dismissError: () => void;
  handleCallStartSignal: (payload: {
    senderId: string;
    senderName?: string;
  }) => void;
  handleReadySignal: (payload: {
    senderId: string;
    senderName?: string;
  }) => Promise<void>;
  handleOfferSignal: (payload: {
    senderId: string;
    senderName?: string;
    sdp: RTCSessionDescriptionInit;
  }) => Promise<void>;
  handleAnswerSignal: (payload: {
    senderId: string;
    sdp: RTCSessionDescriptionInit;
  }) => Promise<void>;
  handleIceCandidateSignal: (payload: {
    senderId: string;
    candidate: RTCIceCandidateInit;
  }) => Promise<void>;
  handleCallEndSignal: (payload: { senderId: string }) => void;
}

function getFriendlyMediaError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: string }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Camera or microphone permission was denied. Allow access in your browser settings to start the call.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera or microphone was detected on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Your camera or microphone is already in use by another app or tab.';
    }
  }
  return 'Could not access your camera or microphone. Please check device permissions and try again.';
}

export function useWebRTCCall({
  channelRef,
  userId,
  username,
  onNotify,
}: UseWebRTCCallOptions): WebRTCCallState {
  const [status, setStatusState] = useState<CallStatus>('idle');
  const [callerName, setCallerName] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [iceStateLabel, setIceStateLabel] = useState<string>('new');
  const [hasTurn, setHasTurn] = useState<boolean>(
    () => buildRtcConfiguration().hasTurn
  );
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const statusRef = useRef<CallStatus>('idle');
  const isInitiatorRef = useRef<boolean>(false);
  const remoteUserIdRef = useRef<string | null>(null);
  const readyRetryTimerRef = useRef<number | null>(null);
  const callStartRetryTimerRef = useRef<number | null>(null);

  // Always update statusRef synchronously so fast Realtime events never see stale state
  const setStatus = useCallback((next: CallStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const clearRetryTimers = useCallback(() => {
    if (readyRetryTimerRef.current) {
      window.clearInterval(readyRetryTimerRef.current);
      readyRetryTimerRef.current = null;
    }
    if (callStartRetryTimerRef.current) {
      window.clearInterval(callStartRetryTimerRef.current);
      callStartRetryTimerRef.current = null;
    }
  }, []);

  const closePeerConnectionOnly = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onicegatheringstatechange = null;
      try {
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }
    remoteStreamRef.current = null;
    setRemoteStream(null);
    pendingCandidatesRef.current = [];
    setIceStateLabel('new');
  }, []);

  const cleanupMediaAndConnection = useCallback(() => {
    clearRetryTimers();
    closePeerConnectionOnly();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    remoteUserIdRef.current = null;
    isInitiatorRef.current = false;

    setLocalStream(null);
    setMicEnabled(true);
    setCameraEnabled(true);
  }, [clearRetryTimers, closePeerConnectionOnly]);

  // Ensure tracks & peer connection are always torn down when leaving the room
  useEffect(() => {
    return () => {
      cleanupMediaAndConnection();
    };
  }, [cleanupMediaAndConnection]);

  const sendSignal = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      const channel = channelRef.current;
      if (!channel) {
        console.warn(`[TwoFlix WebRTC] Cannot send ${event}: Realtime channel missing`);
        return;
      }
      channel.send({
        type: 'broadcast',
        event,
        payload,
      });
    },
    [channelRef]
  );

  const acquireLocalMedia = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current) return localStreamRef.current;

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Video calls require a modern browser with camera/microphone support over HTTPS.');
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicEnabled(true);
      setCameraEnabled(true);
      setError(null);
      return stream;
    } catch (err) {
      // Fallback: try audio-only if camera is unavailable/busy (still lets you see partner!)
      if (
        err &&
        typeof err === 'object' &&
        'name' in err &&
        ['NotFoundError', 'DevicesNotFoundError', 'NotReadableError', 'TrackStartError'].includes(
          String((err as { name: string }).name)
        )
      ) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          localStreamRef.current = audioOnly;
          setLocalStream(audioOnly);
          setMicEnabled(true);
          setCameraEnabled(false);
          setError('Camera unavailable — joined with microphone only. You can still see your partner.');
          return audioOnly;
        } catch {
          // fall through to main friendly error
        }
      }

      setError(getFriendlyMediaError(err));
      return null;
    }
  }, []);

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];
    if (queued.length > 0) {
      console.info(`[TwoFlix WebRTC] Flushing ${queued.length} queued ICE candidate(s)`);
    }
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[TwoFlix WebRTC] Failed to add queued ICE candidate:', err);
      }
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (stream: MediaStream): RTCPeerConnection => {
      if (pcRef.current) return pcRef.current;

      const { config, hasTurn: turnActive } = buildRtcConfiguration();
      setHasTurn(turnActive);
      console.info('[TwoFlix WebRTC] Creating RTCPeerConnection', {
        iceServerCount: config.iceServers?.length ?? 0,
        turnConfigured: turnActive,
      });

      const pc = new RTCPeerConnection(config);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      // Persistent remote stream ref; clone into a new MediaStream each ontrack so React always re-renders
      remoteStreamRef.current = new MediaStream();

      pc.ontrack = (event) => {
        console.info('[TwoFlix WebRTC] Remote track received:', {
          kind: event.track.kind,
          readyState: event.track.readyState,
          muted: event.track.muted,
        });

        const targetStream = remoteStreamRef.current ?? new MediaStream();
        remoteStreamRef.current = targetStream;

        const existingIds = new Set(targetStream.getTracks().map((t) => t.id));
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!existingIds.has(track.id)) {
              targetStream.addTrack(track);
              existingIds.add(track.id);
            }
          });
        }
        if (!existingIds.has(event.track.id)) {
          targetStream.addTrack(event.track);
        }

        // Fresh MediaStream wrapper forces <video> effect + React render when the video track arrives after audio
        const cloned = new MediaStream(targetStream.getTracks());
        setRemoteStream(cloned);

        event.track.onunmute = () => {
          console.info('[TwoFlix WebRTC] Remote track unmuted:', event.track.kind);
          if (remoteStreamRef.current) {
            setRemoteStream(new MediaStream(remoteStreamRef.current.getTracks()));
          }
        };
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && userId) {
          console.info('[TwoFlix WebRTC] Local ICE candidate type:', event.candidate.type);
          sendSignal('rtc-ice-candidate', {
            senderId: userId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onicegatheringstatechange = () => {
        console.info('[TwoFlix WebRTC] iceGatheringState:', pc.iceGatheringState);
      };

      pc.oniceconnectionstatechange = () => {
        const iceState = pc.iceConnectionState;
        setIceStateLabel(iceState);
        console.info('[TwoFlix WebRTC] iceConnectionState:', iceState);

        if (iceState === 'connected' || iceState === 'completed') {
          clearRetryTimers();
          setStatus('connected');
          setError(null);
        } else if (iceState === 'checking') {
          if (statusRef.current !== 'idle') setStatus('connecting');
        } else if (iceState === 'failed') {
          setError(
            turnActive
              ? 'Connection stalled between networks. Tap Retry below to renegotiate.'
              : 'Direct connection failed across networks. Configure a TURN server (VITE_TURN_URL) or tap Retry.'
          );
        } else if (iceState === 'disconnected') {
          console.warn('[TwoFlix WebRTC] ICE disconnected; waiting for recovery…');
        }
      };

      pc.onconnectionstatechange = () => {
        const connState = pc.connectionState;
        console.info('[TwoFlix WebRTC] connectionState:', connState);

        if (connState === 'connected') {
          clearRetryTimers();
          setStatus('connected');
          setError(null);
        } else if (connState === 'connecting') {
          if (statusRef.current !== 'idle') setStatus('connecting');
        } else if (connState === 'failed') {
          setError(
            turnActive
              ? 'Connection failed. Tap Retry to reconnect.'
              : 'Connection failed across networks. Configure a TURN server (VITE_TURN_URL) for strict firewalls.'
          );
        } else if (connState === 'closed') {
          remoteStreamRef.current = null;
          setRemoteStream(null);
        }
      };

      return pc;
    },
    [clearRetryTimers, sendSignal, setStatus, userId]
  );

  const createAndSendOffer = useCallback(
    async (stream: MediaStream) => {
      if (!userId) return;
      // Reset any stale peer connection before creating a fresh offer
      if (pcRef.current) {
        closePeerConnectionOnly();
      }
      const pc = ensurePeerConnection(stream);
      setStatus('connecting');

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        console.info('[TwoFlix WebRTC] Sending rtc-offer');
        sendSignal('rtc-offer', {
          senderId: userId,
          senderName: username,
          sdp: pc.localDescription?.toJSON() ?? offer,
        });
      } catch (err) {
        console.warn('[TwoFlix WebRTC] Error creating/sending offer:', err);
        setError('Could not start the WebRTC connection. Please try again.');
      }
    },
    [closePeerConnectionOnly, ensurePeerConnection, sendSignal, setStatus, userId, username]
  );

  // Initiator starts the call and repeats rtc-call-start briefly if partner is still loading
  const startCall = useCallback(async () => {
    if (!userId) return;
    setError(null);
    clearRetryTimers();

    const stream = await acquireLocalMedia();
    if (!stream) return;

    isInitiatorRef.current = true;
    setCallerName(null);
    setStatus('calling');

    const emitStart = () => {
      sendSignal('rtc-call-start', {
        senderId: userId,
        senderName: username,
      });
    };

    console.info('[TwoFlix WebRTC] Initiator sending rtc-call-start');
    emitStart();

    // Gently re-ping up to 3 times while waiting so a partner who refreshes still sees "Join Call"
    let attempts = 0;
    callStartRetryTimerRef.current = window.setInterval(() => {
      attempts += 1;
      if (statusRef.current !== 'calling' || attempts >= 4) {
        if (callStartRetryTimerRef.current) {
          window.clearInterval(callStartRetryTimerRef.current);
          callStartRetryTimerRef.current = null;
        }
        return;
      }
      emitStart();
    }, 3500);
  }, [acquireLocalMedia, clearRetryTimers, sendSignal, setStatus, userId, username]);

  // Joiner acquires media, prepares PC, and broadcasts rtc-ready (re-pinging once if offer is delayed)
  const joinCall = useCallback(async () => {
    if (!userId) return;
    setError(null);
    clearRetryTimers();

    const stream = await acquireLocalMedia();
    if (!stream) return;

    isInitiatorRef.current = false;
    closePeerConnectionOnly();
    ensurePeerConnection(stream);
    setStatus('connecting');

    const emitReady = () => {
      console.info('[TwoFlix WebRTC] Joiner sending rtc-ready');
      sendSignal('rtc-ready', {
        senderId: userId,
        senderName: username,
      });
    };

    emitReady();

    // If offer hasn't arrived within 3s, re-emit rtc-ready up to 2 more times
    let retries = 0;
    readyRetryTimerRef.current = window.setInterval(() => {
      retries += 1;
      if (
        !pcRef.current ||
        pcRef.current.remoteDescription ||
        statusRef.current !== 'connecting' ||
        retries >= 3
      ) {
        if (readyRetryTimerRef.current) {
          window.clearInterval(readyRetryTimerRef.current);
          readyRetryTimerRef.current = null;
        }
        return;
      }
      emitReady();
    }, 3000);
  }, [
    acquireLocalMedia,
    clearRetryTimers,
    closePeerConnectionOnly,
    ensurePeerConnection,
    sendSignal,
    setStatus,
    userId,
    username,
  ]);

  const retryConnection = useCallback(() => {
    if (!userId || !localStreamRef.current) return;
    setError(null);
    clearRetryTimers();

    if (isInitiatorRef.current) {
      createAndSendOffer(localStreamRef.current);
    } else {
      closePeerConnectionOnly();
      ensurePeerConnection(localStreamRef.current);
      setStatus('connecting');
      sendSignal('rtc-ready', {
        senderId: userId,
        senderName: username,
      });
    }
  }, [
    clearRetryTimers,
    closePeerConnectionOnly,
    createAndSendOffer,
    ensurePeerConnection,
    sendSignal,
    setStatus,
    userId,
    username,
  ]);

  const endCall = useCallback(() => {
    const wasActive = statusRef.current !== 'idle';
    cleanupMediaAndConnection();
    setCallerName(null);
    setStatus('idle');
    setError(null);
    if (wasActive && userId) {
      console.info('[TwoFlix WebRTC] Sending rtc-call-end');
      sendSignal('rtc-call-end', { senderId: userId });
    }
  }, [cleanupMediaAndConnection, sendSignal, setStatus, userId]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const tracks = stream.getAudioTracks();
    const nextEnabled = !tracks.some((t) => t.enabled);
    tracks.forEach((t) => {
      t.enabled = nextEnabled;
    });
    setMicEnabled(nextEnabled);
  }, []);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const tracks = stream.getVideoTracks();
    if (tracks.length === 0) return;
    const nextEnabled = !tracks.some((t) => t.enabled);
    tracks.forEach((t) => {
      t.enabled = nextEnabled;
    });
    setCameraEnabled(nextEnabled);
  }, []);

  const handleCallStartSignal = useCallback(
    (payload: { senderId: string; senderName?: string }) => {
      if (!userId || payload.senderId === userId) return;
      remoteUserIdRef.current = payload.senderId;
      const name = payload.senderName || 'Your partner';
      setCallerName(name);
      console.info('[TwoFlix WebRTC] Received rtc-call-start from', name);

      // Simultaneous call tie-breaker: higher userId sends the offer
      if (statusRef.current === 'calling' && localStreamRef.current) {
        clearRetryTimers();
        if (userId > payload.senderId) {
          isInitiatorRef.current = true;
          createAndSendOffer(localStreamRef.current);
        } else {
          isInitiatorRef.current = false;
        }
        return;
      }

      if (statusRef.current === 'idle') {
        setStatus('incoming');
        onNotify?.(`${name} started a video call`);
      }
    },
    [clearRetryTimers, createAndSendOffer, onNotify, setStatus, userId]
  );

  // Only after receiving rtc-ready does the initiator create and send the rtc-offer
  const handleReadySignal = useCallback(
    async (payload: { senderId: string; senderName?: string }) => {
      if (!userId || payload.senderId === userId) return;
      remoteUserIdRef.current = payload.senderId;
      if (payload.senderName) setCallerName(payload.senderName);
      console.info('[TwoFlix WebRTC] Received rtc-ready; creating offer…');

      clearRetryTimers();

      const stream = localStreamRef.current;
      if (!stream || statusRef.current === 'idle' || statusRef.current === 'incoming') {
        console.warn('[TwoFlix WebRTC] Ignoring rtc-ready because local user is not in call');
        return;
      }

      isInitiatorRef.current = true;
      await createAndSendOffer(stream);
    },
    [clearRetryTimers, createAndSendOffer, userId]
  );

  const handleOfferSignal = useCallback(
    async (payload: {
      senderId: string;
      senderName?: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      if (!userId || payload.senderId === userId) return;
      remoteUserIdRef.current = payload.senderId;
      if (payload.senderName) setCallerName(payload.senderName);
      console.info('[TwoFlix WebRTC] Received rtc-offer');

      clearRetryTimers();

      const stream = localStreamRef.current;
      if (!stream || statusRef.current === 'idle' || statusRef.current === 'incoming') {
        setStatus('incoming');
        return;
      }

      try {
        // Recreate PC cleanly if a previous offer left it in a non-stable state
        if (
          pcRef.current &&
          pcRef.current.signalingState !== 'stable' &&
          pcRef.current.signalingState !== 'have-remote-offer'
        ) {
          closePeerConnectionOnly();
        }
        const pc = ensurePeerConnection(stream);
        setStatus('connecting');
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingCandidates(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        console.info('[TwoFlix WebRTC] Sending rtc-answer');
        sendSignal('rtc-answer', {
          senderId: userId,
          sdp: pc.localDescription?.toJSON() ?? answer,
        });
      } catch (err) {
        console.warn('[TwoFlix WebRTC] Error handling rtc-offer:', err);
        setError('Could not complete the incoming call handshake.');
      }
    },
    [
      clearRetryTimers,
      closePeerConnectionOnly,
      ensurePeerConnection,
      flushPendingCandidates,
      sendSignal,
      setStatus,
      userId,
    ]
  );

  const handleAnswerSignal = useCallback(
    async (payload: { senderId: string; sdp: RTCSessionDescriptionInit }) => {
      if (!userId || payload.senderId === userId) return;
      const pc = pcRef.current;
      if (!pc) return;

      console.info('[TwoFlix WebRTC] Received rtc-answer');
      try {
        if (pc.signalingState !== 'have-local-offer') {
          console.warn(
            '[TwoFlix WebRTC] Skipping answer; unexpected signalingState:',
            pc.signalingState
          );
          return;
        }
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingCandidates(pc);
      } catch (err) {
        console.warn('[TwoFlix WebRTC] Error handling rtc-answer:', err);
        setError('Could not establish peer connection.');
      }
    },
    [flushPendingCandidates, userId]
  );

  const handleIceCandidateSignal = useCallback(
    async (payload: { senderId: string; candidate: RTCIceCandidateInit }) => {
      if (!userId || payload.senderId === userId || !payload.candidate) return;
      const pc = pcRef.current;

      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch (err) {
          console.warn('[TwoFlix WebRTC] Failed to add ICE candidate:', err);
        }
      } else {
        pendingCandidatesRef.current.push(payload.candidate);
        console.info(
          `[TwoFlix WebRTC] Queued ICE candidate (total queued: ${pendingCandidatesRef.current.length})`
        );
      }
    },
    [userId]
  );

  const handleCallEndSignal = useCallback(
    (payload: { senderId: string }) => {
      if (!userId || payload.senderId === userId) return;
      console.info('[TwoFlix WebRTC] Received rtc-call-end');
      if (statusRef.current !== 'idle') {
        onNotify?.('Partner ended the video call.');
      }
      cleanupMediaAndConnection();
      setCallerName(null);
      setStatus('idle');
      setError(null);
    },
    [cleanupMediaAndConnection, onNotify, setStatus, userId]
  );

  const dismissError = useCallback(() => setError(null), []);

  return {
    status,
    callerName,
    localStream,
    remoteStream,
    micEnabled,
    cameraEnabled,
    iceStateLabel,
    hasTurn,
    error,
    startCall,
    joinCall,
    retryConnection,
    endCall,
    toggleMic,
    toggleCamera,
    dismissError,
    handleCallStartSignal,
    handleReadySignal,
    handleOfferSignal,
    handleAnswerSignal,
    handleIceCandidateSignal,
    handleCallEndSignal,
  };
}
