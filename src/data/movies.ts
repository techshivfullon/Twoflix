import heroCinemaImg from '../assets/hero-cinema.jpg';
import midnightSeoulImg from '../assets/film-midnight-seoul.jpg';
import paperLanternsImg from '../assets/film-paper-lanterns.jpg';
import lastFerryImg from '../assets/film-last-ferry.jpg';
import rainOnGlassImg from '../assets/film-rain-on-glass.jpg';
import sundayLettersImg from '../assets/film-sunday-letters.jpg';
import amberStationImg from '../assets/film-amber-station.jpg';
import type { FilmGenre, Movie } from '../types';

export const HERO_IMAGE_URL = heroCinemaImg;

export const GENRES: Array<'All' | FilmGenre> = [
  'All',
  'Romance',
  'Drama',
  'Indie',
  'Mystery',
  'Comfort',
];

export const MOVIES: Movie[] = [
  {
    id: 'midnight-in-seoul',
    title: 'Midnight in Seoul',
    year: 2024,
    durationMinutes: 108,
    runtimeLabel: '1h 48m',
    genre: 'Romance',
    secondaryGenre: 'Indie',
    mood: 'Rainy neon longing · Late-night warmth',
    moodTags: ['rainy', 'neon', 'cozy', 'yearning', 'late night', 'rooftop', 'music'],
    rating: 'PG-13',
    director: 'Hana Park',
    tagline: 'One shared playlist. Two rainy rooftops.',
    synopsis:
      'After a missed train across town, a sound engineer and an illustrator spend a storm-lit night trading songs over earbuds while the neon skyline flickers below.',
    imageUrl: midnightSeoulImg,
    fallbackGradient: 'from-pink-950 via-purple-950 to-[#0d0814]',
    paletteAccent: '#f472b6',
    noteForCouples: 'Best paired with warm tea and lights dimmed low.',
  },
  {
    id: 'paper-lanterns',
    title: 'Paper Lanterns',
    year: 2023,
    durationMinutes: 102,
    runtimeLabel: '1h 42m',
    genre: 'Comfort',
    secondaryGenre: 'Romance',
    mood: 'Soft dusk serenity · Hopeful & tender',
    moodTags: ['calm', 'tender', 'hopeful', 'soft', 'dreamy', 'dusk', 'gentle'],
    rating: 'PG',
    director: 'Min-ji Cho',
    tagline: 'Every wish drifts toward the same horizon.',
    synopsis:
      'Two childhood pen pals reunite at a quiet lakeside lantern festival, discovering that the letters they kept tucked in shoeboxes still know the way back to each other.',
    imageUrl: paperLanternsImg,
    fallbackGradient: 'from-indigo-950 via-rose-950 to-[#0d0814]',
    paletteAccent: '#f5b79c',
    noteForCouples: 'A comforting pick when you just want something gentle.',
  },
  {
    id: 'the-last-ferry',
    title: 'The Last Ferry',
    year: 2025,
    durationMinutes: 116,
    runtimeLabel: '1h 56m',
    genre: 'Drama',
    secondaryGenre: 'Mystery',
    mood: 'Poetic twilight · Quiet conversations',
    moodTags: ['poetic', 'quiet', 'twilight', 'ocean', 'deep', 'emotional', 'slow burn'],
    rating: 'PG-13',
    director: 'Clara Moreau',
    tagline: 'Forty minutes between two harbors is enough to say everything.',
    synopsis:
      'On the final evening crossing to an island town, strangers trading window seats unravel a half-forgotten promise written inside a library paperback.',
    imageUrl: lastFerryImg,
    fallbackGradient: 'from-violet-950 via-slate-900 to-[#0b0711]',
    paletteAccent: '#c084fc',
    noteForCouples: 'Expect pause-and-talk moments halfway through.',
  },
  {
    id: 'rain-on-glass',
    title: 'Rain on Glass',
    year: 2024,
    durationMinutes: 94,
    runtimeLabel: '1h 34m',
    genre: 'Indie',
    secondaryGenre: 'Romance',
    mood: 'Nostalgic bokeh · Intimate & bittersweet',
    moodTags: ['nostalgic', 'rainy', 'bittersweet', 'train', 'intimate', 'aesthetic'],
    rating: 'PG-13',
    director: 'Theo Laurent',
    tagline: 'Blur the city lights and keep only the voice beside you.',
    synopsis:
      'Filmed entirely between dusk and dawn aboard an overnight sleeper train, two travelers write postcards they never plan to mail until the final station.',
    imageUrl: rainOnGlassImg,
    fallbackGradient: 'from-rose-950 via-amber-950/60 to-[#0e0812]',
    paletteAccent: '#fb7185',
    noteForCouples: 'Feels like a quiet Sunday night call in cinema form.',
  },
  {
    id: 'sunday-letters',
    title: 'Sunday Letters',
    year: 2022,
    durationMinutes: 111,
    runtimeLabel: '1h 51m',
    genre: 'Romance',
    secondaryGenre: 'Comfort',
    mood: 'Candlelit & warm · Long-distance devotion',
    moodTags: ['long distance', 'warm', 'letters', 'sweet', 'romantic', 'cozy', 'vintage'],
    rating: 'PG',
    director: 'Elena Rossi',
    tagline: 'Measured in stamps, time zones, and folded ribbon.',
    synopsis:
      'Across a year living in Lisbon and Montreal, a photographer and a bookbinder build an accidental archive of ordinary Sundays that turns distance into ritual.',
    imageUrl: sundayLettersImg,
    fallbackGradient: 'from-pink-900/70 via-stone-900 to-[#0d0814]',
    paletteAccent: '#f9a8d4',
    noteForCouples: 'Our signature pick for anniversaries and care-package nights.',
  },
  {
    id: 'amber-station',
    title: 'Amber Station',
    year: 2025,
    durationMinutes: 122,
    runtimeLabel: '2h 02m',
    genre: 'Mystery',
    secondaryGenre: 'Drama',
    mood: 'Misty blue hour · Cinematic suspense',
    moodTags: ['mystery', 'mist', 'blue hour', 'europe', 'dramatic', 'atmospheric'],
    rating: 'PG-13',
    director: 'Lukas Lindner',
    tagline: 'Some departures leave a glow on the tracks for years.',
    synopsis:
      'When an antique wristwatch is left on a foggy platform, a night-shift stationmaster follows its engravings through old timetables and a love story frozen in 1998.',
    imageUrl: amberStationImg,
    fallbackGradient: 'from-slate-900 via-pink-950/70 to-[#09060c]',
    paletteAccent: '#e879f9',
    noteForCouples: 'Great when you both want a slow-burn mystery to solve together.',
  },
];

export function getMovieById(movieId: string): Movie | undefined {
  return MOVIES.find((movie) => movie.id === movieId);
}
