import { useState, type ReactNode } from 'react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { CreateRoomModal } from './CreateRoomModal';
import { JoinRoomModal } from './JoinRoomModal';
import type { Movie } from '../types';

export interface LayoutOutletProps {
  openCreateRoom: (movie?: Movie | null) => void;
  openJoinRoom: () => void;
}

export function Layout({
  children,
  hideFooter = false,
}: {
  children: (actions: LayoutOutletProps) => ReactNode;
  hideFooter?: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);

  const openCreateRoom = (movie?: Movie | null) => {
    setSelectedMovie(movie ?? null);
    setCreateOpen(true);
  };

  const openJoinRoom = () => setJoinOpen(true);

  return (
    <div className="relative min-h-screen flex flex-col">
      {/* Subtle decorative ambient blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10" aria-hidden="true">
        <div className="absolute -top-40 left-1/4 h-[420px] w-[420px] rounded-full bg-pink-600/12 blur-[120px]" />
        <div className="absolute top-[38%] -right-32 h-[380px] w-[380px] rounded-full bg-purple-700/12 blur-[120px]" />
      </div>

      <Navbar
        onOpenCreateRoom={() => openCreateRoom(null)}
        onOpenJoinRoom={openJoinRoom}
      />

      <main className="flex-1 min-w-0 w-full">{children({ openCreateRoom, openJoinRoom })}</main>

      {!hideFooter && <Footer />}

      <CreateRoomModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        initialMovie={selectedMovie}
      />
      <JoinRoomModal open={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  );
}
