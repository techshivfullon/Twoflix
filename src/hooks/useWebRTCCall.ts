import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type CallStatus =
  | 'idle'
  | 'incoming'
  | 'calling'
  | 'connecting'
  | 'connected';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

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
  const remoteUserIdRef = useRef<string | null>(null);

  statusRef.current = status;

  const cleanupMediaAndConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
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
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (stream: MediaStream): RTCPeerConnection => {
      if (pcRef.current) return pcRef.current;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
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

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setStatus('connected');
          setError(null);
        } else if (state === 'connecting') {
          setStatus('connecting');
        } else if (state === 'failed') {
          setError('Connection failed. Check your network and try rejoining the call.');
        } else if (state === 'closed') {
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
        sendSignal('rtc-offer', {
          senderId: userId,
          senderName: username,
          sdp: pc.localDescription?.toJSON() ?? offer,
        });
      } catch {
        setError('Could not start the WebRTC connection. Please try again.');
      }
    },
    [ensurePeerConnection, sendSignal, userId, username]
  );

  const startCall = useCallback(async () => {
    if (!userId) return;
    setError(null);

    const stream = await acquireLocalMedia();
    if (!stream) return;

    setCallerName(null);
    setStatus('calling');
    sendSignal('rtc-call-start', {
      senderId: userId,
      senderName: username,
    });
  }, [acquireLocalMedia, sendSignal, userId, username]);

  const joinCall = useCallback(async () => {
    if (!userId) return;
    setError(null);

    const stream = await acquireLocalMedia();
    if (!stream) return;

    await createAndSendOffer(stream);
  }, [acquireLocalMedia, createAndSendOffer, userId]);

  const endCall = useCallback(() => {
    const wasActive = statusRef.current !== 'idle';
    cleanupMediaAndConnection();
    setCallerName(null);
    setStatus('idle');
    setError(null);
    if (wasActive && userId) {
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

      // Simultaneous call tie-breaker: higher userId sends the offer
      if (statusRef.current === 'calling' && localStreamRef.current) {
        if (userId > payload.senderId) {
          createAndSendOffer(localStreamRef.current);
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

  const handleOfferSignal = useCallback(
    async (payload: {
      senderId: string;
      senderName?: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      if (!userId || payload.senderId === userId) return;
      remoteUserIdRef.current = payload.senderId;
      if (payload.senderName) setCallerName(payload.senderName);

      // Only auto-answer if the user is already inside the call (calling/connecting)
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
        sendSignal('rtc-answer', {
          senderId: userId,
          sdp: pc.localDescription?.toJSON() ?? answer,
        });
      } catch {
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

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingCandidates(pc);
      } catch {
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
        } catch {
          // Ignore stale ICE candidate
        }
      } else {
        pendingCandidatesRef.current.push(payload.candidate);
      }
    },
    [userId]
  );

  const handleCallEndSignal = useCallback(
    (payload: { senderId: string }) => {
      if (!userId || payload.senderId === userId) return;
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
    handleOfferSignal,
    handleAnswerSignal,
    handleIceCandidateSignal,
    handleCallEndSignal,
  };
}
