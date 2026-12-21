import { Link } from 'react-router-dom';
import {
  Sparkles,
  Link2,
  Play,
  MessageCircleHeart,
  Video,
  ShieldCheck,
  Database,
  ArrowRight,
  Radio,
} from 'lucide-react';
import { HERO_IMAGE_URL, MOVIES } from '../data/movies';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import type { Movie } from '../types';

interface HowItWorksPageProps {
  onCreateRoom: (movie?: Movie | null) => void;
  onJoinRoom: () => void;
}

const FEATURES = [
  {
    icon: Play,
    title: 'YouTube Live Sync',
    status: 'Live (Supabase Realtime)' as const,
    description:
      'Paste any YouTube watch, youtu.be, or embed URL inside your room. Play, pause, and seek events broadcast in real time via Supabase Realtime and persist for late joiners.',
  },
  {
    icon: MessageCircleHeart,
    title: 'Live Room Chat & Reactions',
    status: 'Live (Supabase Realtime)' as const,
    description:
      'Send persistent messages saved in public.room_messages and float heart or sparkle reactions live across both partners’ screens.',
  },
  {
    icon: Video,
    title: 'Google Drive Video Embeds',
    status: 'Manual Timestamp Sync' as const,
    description:
      'Paste a Drive share link (set to “Anyone with the link can view”). Because Drive iframes block cross-origin control, hosts can send manual timestamp hints so you stay in step.',
  },
  {
    icon: Link2,
    title: '6-Character Room Invites',
    status: 'Live (Supabase DB + RLS)' as const,
    description:
      'Every room has a unique 6-character code stored in public.rooms. Unauthenticated partners clicking /room/:code sign in and return straight to the room.',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Create your account',
    description:
      'Register with your username, email, and password. Supabase Auth handles session persistence, email verification, and secure password recovery.',
    image: MOVIES[4].imageUrl,
  },
  {
    number: '02',
    title: 'Pick a film for the mood',
    description:
      'Search TwoFlix by feeling—rainy, nostalgic, cozy, slow burn—save picks to your watchlist, and launch a private screening room directly from the film.',
    image: MOVIES[0].imageUrl,
  },
  {
    number: '03',
    title: 'Send your invite code',
    description:
      'Copy the short room code or full URL and share it with your partner. Protected route guards prompt unauthenticated visitors to sign in first.',
    image: MOVIES[3].imageUrl,
  },
  {
    number: '04',
    title: 'Press play together',
    description:
      'Keep your side-by-side preview open, send floating reactions, and chat in the quiet dark theme designed for late-night calls.',
    image: MOVIES[1].imageUrl,
  },
];

export function HowItWorksPage({
  onCreateRoom,
  onJoinRoom,
}: HowItWorksPageProps) {
  return (
    <div className="space-y-24 pb-16">
      {/* Header Banner */}
      <section className="relative -mt-18 pt-32 pb-20 overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={HERO_IMAGE_URL}
            alt="Warm cinematic apartment background"
            className="h-full w-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#09060b]/85 via-[#0d0813]/92 to-[#09060b]" />
        </div>

        <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 text-center space-y-6 animate-fade-up">
          <Badge tone="rose" pulse>
            How TwoFlix Works
          </Badge>
          <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-semibold text-[#fdf6f8] leading-[1.02]">
            Designed like a quiet room,{' '}
            <span className="text-gradient-rose italic font-medium">
              not a noisy feed.
            </span>
          </h1>
          <p className="mx-auto max-w-2xl text-base sm:text-lg text-[#cbbcd6] leading-relaxed">
            Every surface, glow, and transition is crafted for two people watching miles apart—with total honesty about which features are live today and which are room previews.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              size="lg"
              icon={<Sparkles className="h-4.5 w-4.5" />}
              onClick={() => onCreateRoom(null)}
            >
              Create a Private Room
            </Button>
            <Button
              size="lg"
              variant="secondary"
              icon={<Link2 className="h-4.5 w-4.5" />}
              onClick={onJoinRoom}
            >
              Join with Code
            </Button>
          </div>
        </div>
      </section>

      {/* Feature Pillars */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-300">
              Inside Every Screening
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-semibold text-white">
              What awaits when you press play
            </h2>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            const isPreview = feature.status.includes('Manual');
            return (
              <div
                key={feature.title}
                className="surface-card surface-card-hover rounded-3xl p-7 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/15 border border-pink-300/25 text-pink-200">
                    <Icon className="h-5.5 w-5.5" />
                  </div>
                  <Badge tone={isPreview ? 'preview' : 'live'}>
                    {isPreview && <Radio className="h-3 w-3" />}
                    {feature.status}
                  </Badge>
                </div>
                <h3 className="font-display text-3xl font-semibold text-[#fdf6f8]">
                  {feature.title}
                </h3>
                <p className="text-sm text-[#c4b4cf] leading-relaxed">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Step-by-step Movie Night Flow */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-300">
            Step by Step
          </p>
          <h2 className="font-display text-4xl sm:text-5xl font-semibold text-white">
            Your movie-night ritual in four beats
          </h2>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="surface-card overflow-hidden rounded-3xl flex flex-col sm:flex-row"
            >
              <div className="relative sm:w-48 h-44 sm:h-auto shrink-0 overflow-hidden">
                <img
                  src={step.image}
                  alt={step.title}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-r from-[#160f1d]/80 to-transparent" />
                <span className="absolute top-3 left-3 font-display text-3xl font-bold text-pink-100 drop-shadow">
                  {step.number}
                </span>
              </div>
              <div className="p-6 flex flex-col justify-center space-y-2">
                <h3 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                  {step.title}
                </h3>
                <p className="text-sm text-[#c4b4cf] leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live vs Preview Transparency + Auth Setup */}
      <section
        id="auth-setup"
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 scroll-mt-24"
      >
        <div className="surface-glass rounded-[2rem] p-8 sm:p-10 lg:p-12 grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-4">
            <Badge tone="live">Live Architecture</Badge>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
              Real Authentication &amp; Owner-Only Security
            </h2>
            <p className="text-sm text-[#c4b4cf] leading-relaxed">
              TwoFlix uses <code className="text-pink-200">@supabase/supabase-js</code> directly—no mock sessions, no fake logins, and no secret keys in client code.
            </p>
            <ul className="space-y-3 text-sm text-[#d9cce3]">
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="h-4.5 w-4.5 text-emerald-300 shrink-0 mt-0.5" />
                <span>
                  Email/password signup, email confirmation messages, login, session persistence across refreshes, sign-out, and password recovery.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Database className="h-4.5 w-4.5 text-emerald-300 shrink-0 mt-0.5" />
                <span>
                  Private <code className="text-pink-200">public.profiles</code> table (<code className="text-pink-200">id</code>, <code className="text-pink-200">email</code>, <code className="text-pink-200">username</code>, <code className="text-pink-200">created_at</code>) enforced by owner-only RLS policies in{' '}
                  <code className="text-pink-200">supabase/schema.sql</code>.
                </span>
              </li>
            </ul>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link to="/signup">
                <Button icon={<ArrowRight className="h-4 w-4" />}>
                  Create Your Account
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary">Sign In</Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <Badge tone="preview">Quick .env Setup</Badge>
            <div className="rounded-2xl border border-white/10 bg-[#0c0711] p-5 space-y-3 font-mono text-xs text-[#d6c8e0] overflow-x-auto">
              <p className="text-pink-300"># 1. Copy .env.example → .env</p>
              <p>VITE_SUPABASE_URL=https://your-project-ref.supabase.co</p>
              <p>VITE_SUPABASE_ANON_KEY=your-supabase-anon-key</p>
              <p className="text-pink-300 pt-2"># 2. Run SQL migration in Supabase SQL Editor</p>
              <p>supabase/schema.sql</p>
              <p className="text-pink-300 pt-2"># 3. Restart Vite dev server</p>
              <p>npm run dev</p>
            </div>
            <p className="text-xs text-[#a594b4] leading-relaxed">
              Watch-room playback, partner video, and chat messages are clearly badged{' '}
              <span className="text-amber-200">Preview / Simulated</span> so you always know what runs locally vs. against Supabase.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
