import { supabase } from './supabase';
import { formatDurationFromSeconds } from './video';
import type { RoomChatMessage, VideoType, WatchRoomRecord } from '../types';

export { formatDurationFromSeconds };

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  return Array.from(
    { length: 6 },
    () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
  ).join('');
}

export function normalizeRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const pathMatch = trimmed.match(/\/room\/([a-zA-Z0-9-]+)/i);
  const candidate = pathMatch ? pathMatch[1] : trimmed;

  return candidate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function formatRoomCode(code: string): string {
  const clean = normalizeRoomCode(code);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

export function getInviteUrl(roomCode: string): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://twoflix.app';
  return `${origin}/room/${normalizeRoomCode(roomCode)}`;
}

function friendlyDbError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('relation "public.rooms"') || lower.includes('could not find the table')) {
    return 'The rooms table has not been created yet. Run the updated supabase/schema.sql in your Supabase SQL Editor.';
  }
  if (lower.includes('relation "public.room_messages"')) {
    return 'The room_messages table has not been created yet. Run the updated supabase/schema.sql in your Supabase SQL Editor.';
  }
  if (lower.includes('row-level security')) {
    return 'Permission denied by Row Level Security. Only the room host can update or delete this room.';
  }
  return message;
}

export async function createRoom(params: {
  hostId: string;
  title?: string;
  videoUrl?: string;
  videoType?: VideoType;
}): Promise<{ room: WatchRoomRecord | null; error?: string }> {
  if (!supabase) {
    return {
      room: null,
      error: 'Supabase is not configured. Check your .env file and restart the dev server.',
    };
  }

  // Try up to 4 times in the rare event of a 6-char code collision
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = generateRoomCode();
    const { data, error } = await supabase
      .from('rooms')
      .insert({
        code,
        host_id: params.hostId,
        title: (params.title ?? 'Our Screening').trim().slice(0, 80) || 'Our Screening',
        video_url: params.videoUrl?.trim() ?? '',
        video_type: params.videoType ?? 'youtube',
        is_playing: false,
        current_time_sec: 0,
      })
      .select(
        'id, code, host_id, title, video_url, video_type, is_playing, current_time_sec, created_at, updated_at'
      )
      .single();

    if (!error && data) {
      return { room: data as WatchRoomRecord };
    }

    if (error?.code === '23505') {
      continue; // retry with new code
    }

    return { room: null, error: friendlyDbError(error?.message ?? 'Could not create room.') };
  }

  return { room: null, error: 'Could not generate a unique room code. Please try again.' };
}

export async function fetchRoomByCode(rawCode: string): Promise<{
  room: WatchRoomRecord | null;
  error?: string;
}> {
  if (!supabase) {
    return { room: null, error: 'Supabase is not configured.' };
  }

  const code = normalizeRoomCode(rawCode);
  if (code.length !== 6) {
    return { room: null, error: 'Room codes must be 6 letters or numbers.' };
  }

  const { data, error } = await supabase
    .from('rooms')
    .select(
      'id, code, host_id, title, video_url, video_type, is_playing, current_time_sec, created_at, updated_at'
    )
    .eq('code', code)
    .maybeSingle();

  if (error) {
    return { room: null, error: friendlyDbError(error.message) };
  }

  if (!data) {
    return { room: null, error: `No active room found with code ${code}.` };
  }

  return { room: data as WatchRoomRecord };
}

export async function fetchMyRooms(hostId: string): Promise<{
  rooms: WatchRoomRecord[];
  error?: string;
}> {
  if (!supabase) return { rooms: [], error: 'Supabase is not configured.' };

  const { data, error } = await supabase
    .from('rooms')
    .select(
      'id, code, host_id, title, video_url, video_type, is_playing, current_time_sec, created_at, updated_at'
    )
    .eq('host_id', hostId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    return { rooms: [], error: friendlyDbError(error.message) };
  }

  return { rooms: (data ?? []) as WatchRoomRecord[] };
}

export async function updateRoomVideo(params: {
  roomId: string;
  videoUrl: string;
  videoType: VideoType;
}): Promise<{ room: WatchRoomRecord | null; error?: string }> {
  if (!supabase) return { room: null, error: 'Supabase is not configured.' };

  const { data, error } = await supabase
    .from('rooms')
    .update({
      video_url: params.videoUrl,
      video_type: params.videoType,
      is_playing: false,
      current_time_sec: 0,
    })
    .eq('id', params.roomId)
    .select(
      'id, code, host_id, title, video_url, video_type, is_playing, current_time_sec, created_at, updated_at'
    )
    .single();

  if (error) {
    return { room: null, error: friendlyDbError(error.message) };
  }

  return { room: data as WatchRoomRecord };
}

export async function updateRoomPlayback(params: {
  roomId: string;
  isPlaying: boolean;
  currentTimeSec: number;
}): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('rooms')
    .update({
      is_playing: params.isPlaying,
      current_time_sec: Math.max(0, Number(params.currentTimeSec.toFixed(2))),
    })
    .eq('id', params.roomId);
}

export async function deleteRoom(roomId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const { error } = await supabase.from('rooms').delete().eq('id', roomId);
  if (error) return { error: friendlyDbError(error.message) };
  return {};
}

export async function fetchRoomMessages(roomId: string): Promise<{
  messages: RoomChatMessage[];
  error?: string;
}> {
  if (!supabase) return { messages: [], error: 'Supabase is not configured.' };

  const { data, error } = await supabase
    .from('room_messages')
    .select('id, room_id, sender_id, sender_name, body, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    return { messages: [], error: friendlyDbError(error.message) };
  }

  return { messages: (data ?? []) as RoomChatMessage[] };
}

export async function sendRoomMessage(params: {
  roomId: string;
  senderId: string;
  senderName: string;
  body: string;
}): Promise<{ message: RoomChatMessage | null; error?: string }> {
  if (!supabase) return { message: null, error: 'Supabase is not configured.' };

  const trimmed = params.body.trim().slice(0, 500);
  if (!trimmed) return { message: null, error: 'Message cannot be empty.' };

  const { data, error } = await supabase
    .from('room_messages')
    .insert({
      room_id: params.roomId,
      sender_id: params.senderId,
      sender_name: params.senderName.trim().slice(0, 40) || 'Viewer',
      body: trimmed,
    })
    .select('id, room_id, sender_id, sender_name, body, created_at')
    .single();

  if (error) {
    return { message: null, error: friendlyDbError(error.message) };
  }

  return { message: data as RoomChatMessage };
}
