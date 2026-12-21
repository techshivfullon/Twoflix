import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Link2, Lock, Sparkles } from 'lucide-react';
import { Modal } from './Modal';
import { Input } from './Input';
import { Button } from './Button';
import { StatusBanner } from './SupabaseNotice';
import { createRoom } from '../lib/rooms';
import { parseVideoUrl } from '../lib/video';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Movie } from '../types';

interface CreateRoomModalProps {
  open: boolean;
  onClose: () => void;
  initialMovie?: Movie | null;
}

export function CreateRoomModal({
  open,
  onClose,
  initialMovie,
}: CreateRoomModalProps) {
  const navigate = useNavigate();
  const { user, isConfigured } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('Our Movie Night');
  const [videoUrl, setVideoUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(initialMovie ? `${initialMovie.title} Night` : 'Our Movie Night');
      setVideoUrl('');
      setUrlError('');
      setSubmitError('');
    }
  }, [open, initialMovie]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setUrlError('');
    setSubmitError('');

    let parsedType: 'youtube' | 'drive' = 'youtube';
    let normalizedUrl = '';

    if (videoUrl.trim()) {
      const check = parseVideoUrl(videoUrl);
      if (!check.video) {
        setUrlError(check.error ?? 'Invalid video link.');
        return;
      }
      parsedType = check.video.type;
      normalizedUrl = check.video.normalizedUrl;
    }

    if (!user) {
      onClose();
      showToast({
        variant: 'info',
        title: 'Sign in required',
        message: 'Sign in to create a live Supabase watch room.',
      });
      navigate('/login?next=/dashboard&reason=auth-required');
      return;
    }

    if (!isConfigured) {
      setSubmitError('Supabase is not configured. Check your .env file.');
      return;
    }

    setCreating(true);
    const { room, error } = await createRoom({
      hostId: user.id,
      title,
      videoUrl: normalizedUrl,
      videoType: parsedType,
    });
    setCreating(false);

    if (error || !room) {
      setSubmitError(error ?? 'Could not create room.');
      return;
    }

    onClose();
    showToast({
      variant: 'success',
      title: `Room ${room.code} created`,
      message: 'Share the code or invite link with your partner.',
    });
    navigate(`/room/${room.code}`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Room"
      subtitle="Start a private room and paste a YouTube or Google Drive link now—or add it inside."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && <StatusBanner tone="error" message={submitError} />}

        <Input
          label="Room name"
          placeholder="Sunday Night Screening"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          leftIcon={<Sparkles className="h-4 w-4" />}
          maxLength={80}
        />

        <Input
          label="YouTube or Google Drive link (optional)"
          placeholder="https://youtu.be/... or https://drive.google.com/file/d/..."
          value={videoUrl}
          onChange={(event) => {
            setVideoUrl(event.target.value);
            if (urlError) setUrlError('');
          }}
          error={urlError}
          hint="For Google Drive videos, set sharing to 'Anyone with the link can view'."
          leftIcon={<Link2 className="h-4 w-4" />}
        />

        {!user && (
          <div className="flex items-start gap-2.5 rounded-xl border border-pink-300/20 bg-pink-950/25 p-3 text-xs text-pink-100">
            <Lock className="h-4 w-4 shrink-0 text-pink-300 mt-0.5" />
            <p>You’ll be asked to sign in first so only you can host and control this room.</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={creating}
            icon={<ArrowRight className="h-4 w-4" />}
          >
            {user ? 'Create & Enter' : 'Sign In to Create'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
