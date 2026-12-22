import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useRoomGuard } from '../contexts/RoomGuardContext';
import { Button } from './Button';

interface NavbarProps {
  onOpenCreateRoom: () => void;
  onOpenJoinRoom: () => void;
}

export function Navbar({ onOpenCreateRoom, onOpenJoinRoom }: NavbarProps) {
  const { user, profile, signOut } = useAuth();
  const { showToast } = useToast();
  const { requestLeaveAction } = useRoomGuard();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSignOut = () => {
    requestLeaveAction(async () => {
      const result = await signOut();
      if (result.success) {
        showToast({
          variant: 'info',
          title: 'Signed out',
          message: 'See you next movie night.',
        });
        navigate('/');
      } else {
        showToast({ variant: 'error', title: 'Sign out failed', message: result.error });
      }
    });
  };

  const displayName = profile?.username || user?.email?.split('@')[0] || 'Profile';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'text-pink-100 bg-pink-500/15'
        : 'text-[#cbbcd6] hover:text-white hover:bg-white/6'
    }`;

  return (
    <header
      className={`sticky top-0 z-30 transition-all duration-300 ${
        scrolled
          ? 'bg-[#0b070f]/90 backdrop-blur-xl border-b border-pink-300/12'
          : 'bg-gradient-to-b from-[#09060b]/85 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
          <span className="flex h-8.5 w-8.5 items-center justify-center rounded-xl glow-rose-btn text-white transition-transform group-hover:scale-105">
            <Heart className="h-4 w-4 fill-current" />
          </span>
          <span className="font-display text-2xl font-semibold tracking-tight text-[#fdf6f8]">
            Two<span className="text-pink-300 italic">Flix</span>
          </span>
        </Link>

        {/* Minimal Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          {user && (
            <>
              <NavLink to="/dashboard" className={navLinkClass}>
                Dashboard
              </NavLink>
              <NavLink to="/profile" className={navLinkClass}>
                Profile
              </NavLink>
            </>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          {user ? (
            <>
              <span className="text-xs text-[#b8a9c4] pr-1 max-w-[120px] truncate">
                {displayName}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={<LogOut className="h-3.5 w-3.5" />}
                onClick={handleSignOut}
              >
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign In
                </Button>
              </Link>
              <Link to="/signup">
                <Button size="sm">Get Started</Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-[#160e1d]/80 text-[#fdf6f8] cursor-pointer"
        >
          {mobileOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-b border-pink-300/15 bg-[#0e0914]/96 backdrop-blur-2xl animate-fade-up">
          <div className="mx-auto max-w-6xl px-4 py-4 space-y-3">
            <nav className="flex flex-col gap-1">
              <NavLink to="/" end className={navLinkClass}>
                Home
              </NavLink>
              {user && (
                <>
                  <NavLink to="/dashboard" className={navLinkClass}>
                    Dashboard
                  </NavLink>
                  <NavLink to="/profile" className={navLinkClass}>
                    Profile
                  </NavLink>
                </>
              )}
            </nav>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8">
              <Button size="sm" onClick={onOpenCreateRoom} fullWidth>
                Create Room
              </Button>
              <Button variant="secondary" size="sm" onClick={onOpenJoinRoom} fullWidth>
                Join Code
              </Button>
            </div>

            {user ? (
              <Button
                variant="danger"
                size="sm"
                fullWidth
                icon={<LogOut className="h-3.5 w-3.5" />}
                onClick={handleSignOut}
              >
                Sign Out
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link to="/login">
                  <Button variant="outline" size="sm" fullWidth>
                    Sign In
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button size="sm" fullWidth>
                    Get Started
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
