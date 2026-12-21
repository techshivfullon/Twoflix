import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, ArrowRight, Lock } from 'lucide-react';
import { Modal } from './Modal';
import { Input } from './Input';
import { Button } from './Button';
import { fetchRoomByCode, normalizeRoomCode } from '../lib/rooms';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

interface JoinRoomModalProps {
  open: boolean;
  onClose: () => void;
}

export function JoinRoomModal({ open, onClose }: JoinRoomModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const code = normalizeRoomCode(value);
    if (code.length !== 6) {
      setError('Enter a 6-character room code or paste a /room/CODE invite link.');
      return;
    }

    setError('');

    if (!user) {
      onClose();
      showToast({
        variant: 'info',
        title: 'Sign in to join',
        message: `You'll head straight into room ${code} after signing in.`,
      });
      navigate(`/login?next=${encodeURIComponent(`/room/${code}`)}&reason=auth-required`);
      return;
    }

    setChecking(true);
    const { room, error: dbError } = await fetchRoomByCode(code);
    setChecking(false);

    if (dbError || !room) {
      setError(dbError ?? `Room ${code} was not found.`);
      return;
    }

    setValue('');
    onClose();
    navigate(`/room/${room.code}`);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setError('');
        onClose();
      }}
      title="Join Room with Code"
      subtitle="Enter the 6-character code or paste the invite link your partner shared."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Room code or invite link"
          placeholder="e.g. K7M9PX or https://.../room/K7M9PX"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError('');
          }}
          error={error}
          leftIcon={<Link2 className="h-4 w-4" />}
          autoFocus
        />

        {!user && (
          <div className="flex items-start gap-2.5 rounded-xl border border-pink-300/20 bg-pink-950/25 p-3 text-xs text-pink-100">
            <Lock className="h-4 w-4 shrink-0 text-pink-300 mt-0.5" />
            <p>Private rooms require sign-in. We’ll bring you right back after login.</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={checking}
            icon={<ArrowRight className="h-4 w-4" />}
          >
            Join Room
          </Button>
        </div>
      </form>
    </Modal>
  );
}
