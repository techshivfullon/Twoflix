export type FilmGenre =
  | 'Romance'
  | 'Drama'
  | 'Indie'
  | 'Sci-Fi'
  | 'Mystery'
  | 'Comfort';

export type VideoType = 'youtube' | 'drive';

export interface Movie {
  id: string;
  title: string;
  year: number;
  durationMinutes: number;
  runtimeLabel: string;
  genre: FilmGenre;
  secondaryGenre: FilmGenre;
  mood: string;
  moodTags: string[];
  rating: string;
  director: string;
  synopsis: string;
  tagline: string;
  imageUrl: string;
  fallbackGradient: string;
  paletteAccent: string;
  noteForCouples: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  created_at: string;
}

export interface WatchRoomRecord {
  id: string;
  code: string;
  host_id: string;
  title: string;
  video_url: string;
  video_type: VideoType;
  is_playing: boolean;
  current_time_sec: number;
  created_at: string;
  updated_at?: string;
}

export interface RoomChatMessage {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
}

export interface RoomPresenceUser {
  userId: string;
  username: string;
  isHost: boolean;
  onlineAt: string;
}

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  message?: string;
}
