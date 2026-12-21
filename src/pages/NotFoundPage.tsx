import { Link } from 'react-router-dom';
import { Film, ArrowLeft } from 'lucide-react';
import { Button } from '../components/Button';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center space-y-6">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl surface-glass text-pink-300">
        <Film className="h-8 w-8" />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-300">
          404 · Scene Missing
        </p>
        <h1 className="font-display text-5xl font-semibold text-[#fdf6f8]">
          This screening doesn’t exist
        </h1>
        <p className="text-sm text-[#b8a9c4] leading-relaxed">
          The link may have drifted out of orbit. Head back home to discover a film or create a new room.
        </p>
      </div>
      <Link to="/" className="inline-block">
        <Button icon={<ArrowLeft className="h-4 w-4" />}>Back to TwoFlix</Button>
      </Link>
    </div>
  );
}
