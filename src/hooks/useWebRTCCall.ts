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
  return value.trim().replace(/^["']|["']$/g, '').trim();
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
      iceCandidatePoolSize: 4,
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
  error: string | null;
  startCall: () => Promise<void>;
  joinCall: () => Promise<void>;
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
      return 'Your camera or microphone is already in use by another app.';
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
  const [status, setStatus] = useState<CallStatus>('idle');
  const [callerName, setCallerName] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const statusRef = useRef<CallStatus>('idle');
  const isInitiatorRef = useRef<boolean>(false);
  const remoteUserIdRef = useRef<string | null>(null);

  statusRef.current = status;

  const cleanupMediaAndConnection = useCallback(() => {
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

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    pendingCandidatesRef.current = [];
    remoteUserIdRef.current = null;
    isInitiatorRef.current = false;

    setLocalStream(null);
    setRemoteStream(null);
    setMicEnabled(true);
    setCameraEnabled(true);
  }, []);

  // Ensure tracks & peer connection are always torn down when leaving the room
  useEffect(() => {
    return () => {
      cleanupMediaAndConnection();
    };
  }, [cleanupMediaAndConnection]);

  const sendSignal = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      channelRef.current?.send({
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
        audio: true,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMicEnabled(true);
      setCameraEnabled(true);
      setError(null);
      return stream;
    } catch (err) {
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

      const { config, hasTurn } = buildRtcConfiguration();
      console.info('[TwoFlix WebRTC] Creating RTCPeerConnection', {
        iceServerCount: config.iceServers?.length ?? 0,
        turnConfigured: hasTurn,
      });

      const pc = new RTCPeerConnection(config);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        console.info('[TwoFlix WebRTC] Remote track received:', event.track.kind);
        const [incoming] = event.streams;
        if (incoming) {
          setRemoteStream(incoming);
        } else {
          setRemoteStream((prev) => {
            const next = prev ? new MediaStream(prev.getTracks()) : new MediaStream();
            next.addTrack(event.track);
            return next;
          });
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && userId) {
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
        console.info('[TwoFlix WebRTC] iceConnectionState:', iceState);

        if (iceState === 'connected' || iceState === 'completed') {
          setStatus('connected');
          setError(null);
        } else if (iceState === 'checking') {
          setStatus('connecting');
        } else if (iceState === 'failed') {
          setError(
            hasTurn
              ? 'Peer connection failed. Please hang up and try rejoining.'
              : 'Direct connection failed across networks. A TURN relay server (VITE_TURN_URL) may be needed for strict NATs or mobile networks.'
          );
        } else if (iceState === 'disconnected') {
          console.warn('[TwoFlix WebRTC] ICE disconnected; waiting for recovery…');
        }
      };

      pc.onconnectionstatechange = () => {
        const connState = pc.connectionState;
        console.info('[TwoFlix WebRTC] connectionState:', connState);

        if (connState === 'connected') {
          setStatus('connected');
          setError(null);
        } else if (connState === 'connecting') {
          setStatus('connecting');
        } else if (connState === 'failed') {
          setError(
            hasTurn
              ? 'Connection failed. Check your network and try rejoining the call.'
              : 'Connection failed across networks. Configure a TURN server (VITE_TURN_URL) to relay media through strict firewalls.'
          );
        } else if (connState === 'closed') {
          setRemoteStream(null);
        }
      };

      return pc;
    },
    [sendSignal, userId]
  );

  const createAndSendOffer = useCallback(
    async (stream: MediaStream) => {
      if (!userId) return;
      const pc = ensurePeerConnection(stream);
      setStatus('connecting');

      try {
        const offer = await pc.createOffer();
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
    [ensurePeerConnection, sendSignal, userId, username]
  );

  // Initiator starts the call, acquires media, and waits for partner's `rtc-ready` before creating offer
  const startCall = useCallback(async () => {
    if (!userId) return;
    setError(null);

    const stream = await acquireLocalMedia();
    if (!stream) return;

    isInitiatorRef.current = true;
    setCallerName(null);
    setStatus('calling');
    console.info('[TwoFlix WebRTC] Initiator sending rtc-call-start');
    sendSignal('rtc-call-start', {
      senderId: userId,
      senderName: username,
    });
  }, [acquireLocalMedia, sendSignal, userId, username]);

  // Joiner acquires media, prepares PC listeners, and broadcasts `rtc-ready` so initiator creates the offer
  const joinCall = useCallback(async () => {
    if (!userId) return;
    setError(null);

    const stream = await acquireLocalMedia();
    if (!stream) return;

    isInitiatorRef.current = false;
    pendingCandidatesRef.current = [];
    ensurePeerConnection(stream);
    setStatus('connecting');
    console.info('[TwoFlix WebRTC] Joiner sending rtc-ready');
    sendSignal('rtc-ready', {
      senderId: userId,
      senderName: username,
    });
  }, [acquireLocalMedia, ensurePeerConnection, sendSignal, userId, username]);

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
  }, [cleanupMediaAndConnection, sendSignal, userId]);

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

      // Simultaneous call tie-breaker: higher userId acts as offerer
      if (statusRef.current === 'calling' && localStreamRef.current) {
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
    [createAndSendOffer, onNotify, userId]
  );

  // Only after receiving `rtc-ready` does the initiator create and send the `rtc-offer`
  const handleReadySignal = useCallback(
    async (payload: { senderId: string; senderName?: string }) => {
      if (!userId || payload.senderId === userId) return;
      remoteUserIdRef.current = payload.senderId;
      if (payload.senderName) setCallerName(payload.senderName);
      console.info('[TwoFlix WebRTC] Received rtc-ready; creating offer…');

      const stream = localStreamRef.current;
      if (!stream || statusRef.current === 'idle' || statusRef.current === 'incoming') {
        console.warn('[TwoFlix WebRTC] Ignoring rtc-ready because initiator is not in call');
        return;
      }

      // Fresh peer connection if a previous attempt was in a failed/closed state
      if (
        pcRef.current &&
        (pcRef.current.connectionState === 'failed' ||
          pcRef.current.connectionState === 'closed')
      ) {
        pcRef.current.close();
        pcRef.current = null;
        pendingCandidatesRef.current = [];
      }

      isInitiatorRef.current = true;
      await createAndSendOffer(stream);
    },
    [createAndSendOffer, userId]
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

      // Only answer if the user has already clicked Join/Start and granted media
      const stream = localStreamRef.current;
      if (!stream || statusRef.current === 'idle' || statusRef.current === 'incoming') {
        setStatus('incoming');
        return;
      }

      try {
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
    [ensurePeerConnection, flushPendingCandidates, sendSignal, userId]
  );

  const handleAnswerSignal = useCallback(
    async (payload: { senderId: string; sdp: RTCSessionDescriptionInit }) => {
      if (!userId || payload.senderId === userId) return;
      const pc = pcRef.current;
      if (!pc) return;

      console.info('[TwoFlix WebRTC] Received rtc-answer');
      try {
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
    [cleanupMediaAndConnection, onNotify, userId]
  );

  const dismissError = useCallback(() => setError(null), []);

  return {
    status,
    callerName,
    localStream,
    remoteStream,
    micEnabled,
    cameraEnabled,
    error,
    startCall,
    joinCall,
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
