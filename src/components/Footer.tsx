import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-pink-300/10 bg-[#0a060e]/75">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9e8bac]">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg glow-rose-btn text-white">
            <Heart className="h-3 w-3 fill-current" />
          </span>
          <span className="font-display text-lg font-semibold text-[#fdf6f8]">
            Two<span className="text-pink-300 italic">Flix</span>
          </span>
          <span className="text-[#6f5d7f]">·</span>
          <span>Watch YouTube &amp; Google Drive together.</span>
        </div>

        <div className="flex items-center gap-5">
          <Link to="/" className="hover:text-pink-200 transition-colors">
            Home
          </Link>
          <Link to="/how-it-works" className="hover:text-pink-200 transition-colors">
            How It Works
          </Link>
          <Link to="/dashboard" className="hover:text-pink-200 transition-colors">
            Dashboard
          </Link>
          <Link to="/profile" className="hover:text-pink-200 transition-colors">
            Profile
          </Link>
        </div>
      </div>
    </footer>
  );
}
