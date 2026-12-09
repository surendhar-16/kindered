import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CloudRain,
  Copy,
  Droplets,
  Flame,
  Pause,
  Play,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  PondCanvas,
  type BreathingPatternId,
  type PondCanvasHandle,
} from './game/PondCanvas';
import {
  pondAudio,
  SOUND_SCALES,
  type SoundMixerState,
  type SoundScaleId,
} from './audio/pondAudio';
import { StillwaterLogo } from './components/StillwaterLogo';
import { usePondSocket } from './net/usePondSocket';
import {
  DEFAULT_NAMES,
  SPIRIT_PALETTE,
  STAGE_NAMES,
  type EmoteKind,
} from './shared/types';

type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED';
type RoomMode = 'public' | 'private';
type WellnessPromptKind =
  | 'WATER_INITIAL'
  | 'WATER_AUTO'
  | 'WATER_MANUAL'
  | 'BREATHE_AUTO'
  | 'BREATHE_MANUAL'
  | null;

const BREATH_PATTERNS: { id: BreathingPatternId; label: string; detail: string }[] = [
  { id: 'box', label: '4-4-4 Box', detail: 'Everyday balance' },
  { id: '478', label: '4-7-8 Unwind', detail: 'Deep anxiety & sleep relief' },
  { id: 'coherent', label: '5-5 Calm', detail: 'Steady heart rhythm' },
];

const WISH_PRESETS = [
  'Letting go of today’s rush',
  'Breathing in stillness',
  'Wishing everyone peace',
];

const FIRST_BREATHE_SEC = 5 * 60; // 5 minutes after starting
const REPEAT_BREATHE_SEC = 10 * 60; // every 10 minutes thereafter
const WATER_INTERVAL_SEC = 30 * 60; // every 30 minutes

function randomRoomCode(): string {
  const words = ['MIST', 'LOTUS', 'REED', 'CALM', 'DEW', 'MOSS', 'COVE', 'RAIN'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${word}${num}`;
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function getInitialPrefs() {
  let savedName = '';
  let savedColor = SPIRIT_PALETTE[0].color;
  let savedMinutes = 0;
  let savedWater = 0;
  try {
    savedName = localStorage.getItem('stillwater_name') || '';
    const c = localStorage.getItem('stillwater_color');
    if (c && SPIRIT_PALETTE.some((p) => p.color === c)) {
      savedColor = c;
    }
    const storedDay = localStorage.getItem('stillwater_calm_day');
    if (storedDay === getTodayKey()) {
      savedMinutes = Number(localStorage.getItem('stillwater_calm_mins') || '0') || 0;
      savedWater = Number(localStorage.getItem('stillwater_water_cups') || '0') || 0;
    }
  } catch {
    // Ignore storage unavailability
  }
  if (!savedName) {
    savedName = DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
  }
  return { savedName, savedColor, savedMinutes, savedWater };
}

function formatSeconds(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const canvasRef = useRef<PondCanvasHandle | null>(null);
  const {
    connectionState,
    hud,
    localPlayerId,
    joinRoom,
    leaveRoom,
    sendMove,
    sendRipple,
    sendCurrent,
    sendEmote,
    sendWish,
  } = usePondSocket(canvasRef);

  const [prefs] = useState(getInitialPrefs);
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [playerName, setPlayerName] = useState<string>(prefs.savedName);
  const [playerColor, setPlayerColor] = useState<string>(prefs.savedColor);
  const [roomMode, setRoomMode] = useState<RoomMode>('public');
  const [privateCode, setPrivateCode] = useState<string>(() => randomRoomCode());
  const [muted, setMuted] = useState<boolean>(false);
  const [showBreathingGuide, setShowBreathingGuide] = useState<boolean>(false);
  const [breathingPattern, setBreathingPattern] = useState<BreathingPatternId>('box');
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);

  // Everyday Sound Mixer, Rain, Wish Lantern, Calm Session Timer, & Wellness Reminders
  const [mixer, setMixer] = useState<SoundMixerState>(() => pondAudio.getMixer());
  const [showSoundDrawer, setShowSoundDrawer] = useState<boolean>(false);
  const [showWishSheet, setShowWishSheet] = useState<boolean>(false);
  const [wishText, setWishText] = useState<string>('');
  const [selectedTimerMins, setSelectedTimerMins] = useState<number | null>(null);
  const [sessionRemainingSec, setSessionRemainingSec] = useState<number | null>(null);
  const [calmMinutesToday, setCalmMinutesToday] = useState<number>(prefs.savedMinutes);
  const [waterCupsToday, setWaterCupsToday] = useState<number>(prefs.savedWater);

  // Auto & manual hydration / breathing reminders
  const [wellnessPrompt, setWellnessPrompt] = useState<WellnessPromptKind>(null);
  const [nextBreatheSec, setNextBreatheSec] = useState<number>(FIRST_BREATHE_SEC);
  const [nextWaterSec, setNextWaterSec] = useState<number>(WATER_INTERVAL_SEC);
  const [prevBreathingRingState, setPrevBreathingRingState] = useState<boolean>(false);

  // Check URL ?room= parameter on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom) {
      const cleaned = urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (cleaned && cleaned !== 'POND') {
        setRoomMode('private');
        setPrivateCode(cleaned);
      }
    }
  }, []);

  // Track quiet everyday calm minutes while actively playing
  useEffect(() => {
    if (gameState !== 'PLAYING' || wellnessPrompt !== null) return;
    const interval = window.setInterval(() => {
      setCalmMinutesToday((prev) => {
        const next = prev + 1;
        try {
          localStorage.setItem('stillwater_calm_day', getTodayKey());
          localStorage.setItem('stillwater_calm_mins', String(next));
        } catch {
          // Ignore
        }
        return next;
      });
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [gameState, wellnessPrompt]);

  // Wellness auto-call countdowns: 5m first breathe -> 10m repeat breathe, and 30m water
  useEffect(() => {
    if (gameState !== 'PLAYING' || wellnessPrompt !== null) return;
    const tick = window.setInterval(() => {
      setNextBreatheSec((prev) => {
        if (prev <= 1) {
          setPrevBreathingRingState(showBreathingGuide);
          setShowBreathingGuide(true);
          setShowSoundDrawer(false);
          setShowWishSheet(false);
          setWellnessPrompt('BREATHE_AUTO');
          pondAudio.unlock();
          pondAudio.playSessionBell();
          return REPEAT_BREATHE_SEC;
        }
        return prev - 1;
      });

      setNextWaterSec((prev) => {
        if (prev <= 1) {
          setShowSoundDrawer(false);
          setShowWishSheet(false);
          setWellnessPrompt('WATER_AUTO');
          pondAudio.unlock();
          pondAudio.playWishLantern();
          return WATER_INTERVAL_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [gameState, showBreathingGuide, wellnessPrompt]);

  // Optional gentle session countdown timer
  useEffect(() => {
    if (sessionRemainingSec === null || gameState !== 'PLAYING' || wellnessPrompt !== null) return;
    if (sessionRemainingSec <= 0) {
      setSessionRemainingSec(null);
      setSelectedTimerMins(null);
      canvasRef.current?.triggerSessionComplete();
      return;
    }
    const timer = window.setTimeout(() => {
      setSessionRemainingSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sessionRemainingSec, gameState, wellnessPrompt]);

  const updateAudioMixer = useCallback((patch: Partial<SoundMixerState>) => {
    pondAudio.unlock();
    pondAudio.updateMixer(patch);
    setMixer(pondAudio.getMixer());
  }, []);

  const handleToggleRain = useCallback(() => {
    pondAudio.unlock();
    const nextRain = mixer.rain > 0.1 ? 0 : 0.65;
    updateAudioMixer({ rain: nextRain });
  }, [mixer.rain, updateAudioMixer]);

  const handleToggleMute = useCallback(() => {
    pondAudio.unlock();
    setMuted((prev) => {
      const next = !prev;
      pondAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleStartGame = useCallback(() => {
    pondAudio.unlock();
    const cleanName = playerName.trim().slice(0, 16) || 'Willow';
    const targetRoom =
      roomMode === 'public'
        ? 'POND'
        : privateCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || randomRoomCode();

    if (roomMode === 'private') {
      setPrivateCode(targetRoom);
    }

    try {
      localStorage.setItem('stillwater_name', cleanName);
      localStorage.setItem('stillwater_color', playerColor);
    } catch {
      // Ignore storage errors
    }

    const nextUrl = new URL(window.location.href);
    if (targetRoom === 'POND') {
      nextUrl.searchParams.delete('room');
    } else {
      nextUrl.searchParams.set('room', targetRoom);
    }
    window.history.replaceState({}, '', nextUrl.toString());

    joinRoom(targetRoom, cleanName, playerColor);
    setNextBreatheSec(FIRST_BREATHE_SEC);
    setNextWaterSec(WATER_INTERVAL_SEC);
    // Initial Drink Water check-in before starting active play
    setWellnessPrompt('WATER_INITIAL');
    setGameState('PLAYING');
  }, [joinRoom, playerColor, playerName, privateCode, roomMode]);

  const handleConfirmWater = useCallback(() => {
    pondAudio.unlock();
    pondAudio.playChime();
    setWaterCupsToday((prev) => {
      const next = prev + 1;
      try {
        localStorage.setItem('stillwater_calm_day', getTodayKey());
        localStorage.setItem('stillwater_water_cups', String(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (wellnessPrompt === 'WATER_INITIAL') {
      setNextBreatheSec(FIRST_BREATHE_SEC);
    }
    setNextWaterSec(WATER_INTERVAL_SEC);
    setWellnessPrompt(null);
  }, [wellnessPrompt]);

  const handleCompleteBreatheBreak = useCallback(() => {
    pondAudio.unlock();
    pondAudio.playChime();
    setShowBreathingGuide(prevBreathingRingState);
    setNextBreatheSec(REPEAT_BREATHE_SEC);
    setWellnessPrompt(null);
  }, [prevBreathingRingState]);

  const handleTriggerManualWater = useCallback(() => {
    pondAudio.unlock();
    pondAudio.playWishLantern();
    setShowSoundDrawer(false);
    setShowWishSheet(false);
    setWellnessPrompt('WATER_MANUAL');
  }, []);

  const handleTriggerManualBreathe = useCallback(() => {
    pondAudio.unlock();
    pondAudio.playSessionBell();
    setPrevBreathingRingState(showBreathingGuide);
    setShowBreathingGuide(true);
    setShowSoundDrawer(false);
    setShowWishSheet(false);
    setWellnessPrompt('BREATHE_MANUAL');
  }, [showBreathingGuide]);

  const handleLeavePond = useCallback(() => {
    leaveRoom();
    setShowBreathingGuide(false);
    setShowSoundDrawer(false);
    setShowWishSheet(false);
    setWellnessPrompt(null);
    setSessionRemainingSec(null);
    setSelectedTimerMins(null);
    setGameState('TITLE_MENU');
  }, [leaveRoom]);

  const handleCopyInvite = useCallback(async () => {
    const url = new URL(window.location.href);
    if (hud.roomCode && hud.roomCode !== 'POND') {
      url.searchParams.set('room', hud.roomCode);
    } else {
      url.searchParams.delete('room');
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }, [hud.roomCode]);

  const handleEmoteButton = useCallback((kind: EmoteKind) => {
    canvasRef.current?.triggerLocalEmote(kind);
  }, []);

  const handleReleaseWish = useCallback(
    (textToSend?: string) => {
      const clean = (textToSend ?? wishText).replace(/\s+/g, ' ').trim().slice(0, 64);
      if (!clean) return;
      canvasRef.current?.triggerLocalWish(clean);
      setWishText('');
      setShowWishSheet(false);
    },
    [wishText]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const inInput =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      if (gameState === 'TITLE_MENU') {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleStartGame();
        } else if (e.key === ' ' && !inInput) {
          e.preventDefault();
          handleStartGame();
        }
        return;
      }

      if (wellnessPrompt) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (wellnessPrompt === 'BREATHE_AUTO' || wellnessPrompt === 'BREATHE_MANUAL') {
            handleCompleteBreatheBreak();
          } else {
            handleConfirmWater();
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (showWishSheet) {
          setShowWishSheet(false);
        } else if (showSoundDrawer) {
          setShowSoundDrawer(false);
        } else {
          setGameState((prev) => (prev === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
        }
        return;
      }

      if (!inInput && gameState === 'PLAYING') {
        const lower = e.key.toLowerCase();
        if (lower === 'b') {
          e.preventDefault();
          setShowBreathingGuide((prev) => !prev);
        } else if (lower === 'r') {
          e.preventDefault();
          handleToggleRain();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    handleCompleteBreatheBreak,
    handleConfirmWater,
    handleStartGame,
    handleToggleRain,
    showSoundDrawer,
    showWishSheet,
    wellnessPrompt,
  ]);

  const activePlayersCount = Math.max(1, hud.players.length);
  const isCanvasPaused = gameState === 'PAUSED' || wellnessPrompt !== null;
  const isWaterPrompt =
    wellnessPrompt === 'WATER_INITIAL' ||
    wellnessPrompt === 'WATER_AUTO' ||
    wellnessPrompt === 'WATER_MANUAL';
  const isBreathePrompt =
    wellnessPrompt === 'BREATHE_AUTO' || wellnessPrompt === 'BREATHE_MANUAL';

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#0D262B] text-[#F2EFE9]">
      {/* Isolated 60fps 3D-Parallax Pond Canvas */}
      <PondCanvas
        ref={canvasRef}
        active={gameState !== 'TITLE_MENU'}
        paused={isCanvasPaused}
        showBreathingGuide={showBreathingGuide}
        breathingPattern={breathingPattern}
        rainIntensity={muted ? 0 : mixer.rain}
        localColor={playerColor}
        localName={playerName}
        onMoveSend={sendMove}
        onRippleSend={sendRipple}
        onCurrentSend={sendCurrent}
        onEmoteSend={sendEmote}
        onWishSend={sendWish}
      />

      {/* TITLE SCREEN */}
      {gameState === 'TITLE_MENU' && (
        <div className="relative z-10 flex h-full w-full flex-col justify-between overflow-y-auto px-5 py-6 sm:px-10 sm:py-8 lg:px-14 lg:py-12">
          <div className="flex items-center justify-end shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#F2EFE9]/14 bg-[#102A30]/94 px-4 text-xs font-medium text-[#F2EFE9]/90 transition-colors duration-150 hover:border-[#F2EFE9]/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8A855] whitespace-nowrap shrink-0"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'Sound Off' : 'Sound On'}</span>
            </button>
          </div>

          <div className="my-auto w-full max-w-md py-4">
            <StillwaterLogo />
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#F2EFE9]/82 sm:mt-4 sm:text-[15px]">
              Send gentle ripples across a shared koi pond, bloom lotus & waterlilies, reveal uplifting quotes, and pause gently to drink water and breathe.
            </p>

            <div className="mt-5 rounded-2xl border border-[#F2EFE9]/14 bg-[#102A30]/94 p-5 shadow-2xl sm:mt-6 sm:p-6">
              <div className="space-y-4 sm:space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="spirit-name"
                    className="block text-xs font-medium text-[#F2EFE9]/72"
                  >
                    Your Pond Name
                  </label>
                  <input
                    id="spirit-name"
                    type="text"
                    maxLength={16}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Willow"
                    className="h-11 w-full rounded-xl border border-[#F2EFE9]/16 bg-[#0B1E23] px-3.5 text-sm text-[#F2EFE9] placeholder:text-[#F2EFE9]/35 focus:border-[#E8A855] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#F2EFE9]/72">
                    Ripple Light
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                    {SPIRIT_PALETTE.map((opt) => {
                      const selected = playerColor === opt.color;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPlayerColor(opt.color)}
                          title={opt.label}
                          aria-label={opt.label}
                          aria-pressed={selected}
                          className={`relative h-11 w-11 rounded-full transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-9 sm:w-9 ${
                            selected
                              ? 'scale-110 ring-2 ring-[#F2EFE9] ring-offset-2 ring-offset-[#102A30]'
                              : 'opacity-80 hover:scale-105 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: opt.color }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#F2EFE9]/72">
                    Sanctuary Room
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B1E23] p-1">
                    <button
                      type="button"
                      onClick={() => setRoomMode('public')}
                      className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        roomMode === 'public'
                          ? 'bg-[#1D444B] text-[#F2EFE9]'
                          : 'text-[#F2EFE9]/65 hover:text-[#F2EFE9]'
                      }`}
                    >
                      Shared Pond
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoomMode('private')}
                      className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        roomMode === 'private'
                          ? 'bg-[#1D444B] text-[#F2EFE9]'
                          : 'text-[#F2EFE9]/65 hover:text-[#F2EFE9]'
                      }`}
                    >
                      Private Room
                    </button>
                  </div>

                  {roomMode === 'private' && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={8}
                        value={privateCode}
                        onChange={(e) =>
                          setPrivateCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                        }
                        aria-label="Private room code"
                        placeholder="LOTUS"
                        className="font-mono-tabular h-11 flex-1 rounded-xl border border-[#F2EFE9]/16 bg-[#0B1E23] px-3.5 text-sm tracking-wider text-[#F2EFE9] focus:border-[#E8A855] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setPrivateCode(randomRoomCode())}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#F2EFE9]/16 bg-[#14353C] px-3.5 text-xs font-medium text-[#F2EFE9]/85 transition-colors hover:bg-[#1A434C] whitespace-nowrap shrink-0"
                        title="Generate new room code"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>New</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleStartGame}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#E8A855] px-6 text-sm font-semibold text-[#112428] transition-transform duration-150 hover:bg-[#F0B66A] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2EFE9] whitespace-nowrap shrink-0"
                >
                  Enter Pond
                </button>
              </div>
            </div>
          </div>

          <div className="shrink-0 pt-2">
            <p className="hidden text-xs text-[#F2EFE9]/62 sm:block">
              Click or Space Ripple · Drag Current · WASD Glide · B Breathe · R Rain · Esc Menu
            </p>
            <p className="text-xs text-[#F2EFE9]/62 sm:hidden">
              Tap Pond Ripple · Drag Current · Release a Wish Lantern
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE PLAY HUD */}
      {gameState !== 'TITLE_MENU' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5 md:p-6">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-2 sm:gap-4">
            {/* Top-left quiet telemetry */}
            <div className="pointer-events-auto min-w-0 rounded-xl border border-[#F2EFE9]/12 bg-[#0E262B]/90 px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="flex items-center gap-1.5 text-xs text-[#F2EFE9]/88 sm:gap-2">
                <span className="truncate font-medium text-[#F2EFE9]">
                  {STAGE_NAMES[hud.stage]}
                </span>
                <span aria-hidden="true" className="text-[#F2EFE9]/35">·</span>
                <span className="hidden font-mono-tabular text-[#F2EFE9]/75 sm:inline">
                  Room {hud.roomCode}
                </span>
                <span aria-hidden="true" className="hidden text-[#F2EFE9]/35 sm:inline">·</span>
                <span className="tabular-nums text-[#F2EFE9]/75 whitespace-nowrap">
                  {activePlayersCount} Online
                </span>
                {sessionRemainingSec !== null && (
                  <>
                    <span aria-hidden="true" className="text-[#F2EFE9]/35">·</span>
                    <span className="font-mono-tabular text-[#7CC6B8] whitespace-nowrap">
                      {formatSeconds(sessionRemainingSec)}
                    </span>
                  </>
                )}
                {connectionState === 'reconnecting' && (
                  <>
                    <span aria-hidden="true" className="text-[#F2EFE9]/35">·</span>
                    <span className="text-[#E8A855] whitespace-nowrap">Reconnecting…</span>
                  </>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#F2EFE9]/65 tabular-nums sm:mt-1 sm:gap-2.5 sm:text-xs">
                <span>Harmony {hud.harmony}</span>
                <span aria-hidden="true" className="text-[#F2EFE9]/30">·</span>
                <span>Lanterns {hud.lanternsLitCount}</span>
                <span aria-hidden="true" className="hidden text-[#F2EFE9]/30 sm:inline">·</span>
                <span className="hidden sm:inline">Flowers {hud.blossomsOpenedCount}</span>
              </div>
            </div>

            {/* Top-right controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleTriggerManualWater}
                aria-label="Drink water break"
                title="Drink Water Reminder"
                className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#F2EFE9]/14 bg-[#0E262B]/90 px-2.5 text-xs font-medium text-[#A8C7FA] transition-colors duration-150 hover:border-[#F2EFE9]/28 whitespace-nowrap shrink-0 sm:min-h-[40px] sm:min-w-[44px] sm:px-3"
              >
                <Droplets className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden lg:inline text-[#F2EFE9]/88">Drink Water</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowWishSheet(false);
                  setShowSoundDrawer((v) => !v);
                }}
                aria-expanded={showSoundDrawer}
                aria-label="Open calm mixer and wellness tools"
                className={`inline-flex min-h-[44px] min-w-[40px] items-center justify-center gap-2 rounded-xl border px-2.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 sm:min-h-[40px] sm:min-w-[44px] sm:px-3.5 ${
                  showSoundDrawer
                    ? 'border-[#E8A855]/60 bg-[#1B4249] text-[#F2EFE9]'
                    : 'border-[#F2EFE9]/14 bg-[#0E262B]/90 text-[#F2EFE9]/88 hover:border-[#F2EFE9]/28'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Calm Tools</span>
              </button>

              <button
                type="button"
                onClick={handleCopyInvite}
                aria-label="Copy invite link"
                className="hidden min-h-[40px] items-center gap-2 rounded-xl border border-[#F2EFE9]/14 bg-[#0E262B]/90 px-3.5 text-xs font-medium text-[#F2EFE9]/88 transition-colors duration-150 hover:border-[#F2EFE9]/28 whitespace-nowrap shrink-0 md:inline-flex"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-[#7CC6B8]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedInvite ? 'Copied' : 'Invite'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center rounded-xl border border-[#F2EFE9]/14 bg-[#0E262B]/90 text-[#F2EFE9]/88 transition-colors duration-150 hover:border-[#F2EFE9]/28 shrink-0 sm:min-h-[40px] sm:min-w-[40px]"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSoundDrawer(false);
                  setShowWishSheet(false);
                  setGameState((prev) => (prev === 'PAUSED' ? 'PLAYING' : 'PAUSED'));
                }}
                aria-label="Open Sanctuary menu"
                className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center gap-2 rounded-xl border border-[#F2EFE9]/14 bg-[#0E262B]/90 px-2.5 text-xs font-medium text-[#F2EFE9]/88 transition-colors duration-150 hover:border-[#F2EFE9]/28 whitespace-nowrap shrink-0 sm:min-h-[40px] sm:min-w-[44px] sm:px-3.5"
              >
                <Pause className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Menu</span>
              </button>
            </div>
          </div>

          {/* CALM TOOLS & WELLNESS REMINDERS DRAWER */}
          {showSoundDrawer && gameState === 'PLAYING' && wellnessPrompt === null && (
            <div className="pointer-events-auto fixed inset-x-3 bottom-20 z-20 max-h-[65vh] overflow-y-auto rounded-2xl border border-[#F2EFE9]/16 bg-[#0F272C]/96 p-5 shadow-2xl sm:inset-x-auto sm:right-6 sm:top-20 sm:bottom-auto sm:w-84">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-normal text-[#F2EFE9]">
                  Calm Soundscape & Wellness
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSoundDrawer(false)}
                  aria-label="Close calm tools"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#F2EFE9]/70 hover:bg-[#193F46] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Manual Wellness Breaks + Auto-Reminder Countdown */}
              <div className="mt-4 rounded-xl border border-[#F2EFE9]/10 bg-[#0B1E23] p-3">
                <div className="flex items-center justify-between text-[11px] text-[#F2EFE9]/65 tabular-nums">
                  <span>Next Breathe · {formatSeconds(nextBreatheSec)}</span>
                  <span>Next Water · {formatSeconds(nextWaterSec)}</span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleTriggerManualBreathe}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#163B42] px-2.5 text-xs font-medium text-[#7CC6B8] transition-colors hover:bg-[#1E4B54] whitespace-nowrap"
                  >
                    <Wind className="h-3.5 w-3.5" />
                    <span>Breathe Break</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerManualWater}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#163B42] px-2.5 text-xs font-medium text-[#A8C7FA] transition-colors hover:bg-[#1E4B54] whitespace-nowrap"
                  >
                    <Droplets className="h-3.5 w-3.5" />
                    <span>Drink Water</span>
                  </button>
                </div>
              </div>

              {/* Ambient Mixer Sliders */}
              <div className="mt-4 space-y-3.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-[#F2EFE9]/80">
                    <span>Ripple Chimes</span>
                    <span className="tabular-nums text-[#F2EFE9]/55">
                      {Math.round(mixer.chimes * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(mixer.chimes * 100)}
                    onChange={(e) => updateAudioMixer({ chimes: Number(e.target.value) / 100 })}
                    className="h-2 w-full cursor-pointer accent-[#E8A855]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-[#F2EFE9]/80">
                    <span>Rain on Water</span>
                    <span className="tabular-nums text-[#F2EFE9]/55">
                      {Math.round(mixer.rain * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(mixer.rain * 100)}
                    onChange={(e) => updateAudioMixer({ rain: Number(e.target.value) / 100 })}
                    className="h-2 w-full cursor-pointer accent-[#7CC6B8]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-[#F2EFE9]/80">
                    <span>Garden Breeze</span>
                    <span className="tabular-nums text-[#F2EFE9]/55">
                      {Math.round(mixer.breeze * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(mixer.breeze * 100)}
                    onChange={(e) => updateAudioMixer({ breeze: Number(e.target.value) / 100 })}
                    className="h-2 w-full cursor-pointer accent-[#A8C7FA]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-[#F2EFE9]/80">
                    <span>Singing Bowl Drone</span>
                    <span className="tabular-nums text-[#F2EFE9]/55">
                      {Math.round(mixer.bowl * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(mixer.bowl * 100)}
                    onChange={(e) => updateAudioMixer({ bowl: Number(e.target.value) / 100 })}
                    className="h-2 w-full cursor-pointer accent-[#D4B4E8]"
                  />
                </div>
              </div>

              {/* Musical Scale Selector */}
              <div className="mt-5">
                <div className="text-xs font-medium text-[#F2EFE9]/70">Musical Mood</div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {SOUND_SCALES.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => updateAudioMixer({ scale: sc.id as SoundScaleId })}
                      className={`min-h-[38px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        mixer.scale === sc.id
                          ? 'bg-[#1D4850] text-[#E8A855]'
                          : 'bg-[#0B1E23] text-[#F2EFE9]/72 hover:text-white'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Breathing Rhythm Selector */}
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#F2EFE9]/70">Breathing Pattern</span>
                  <button
                    type="button"
                    onClick={() => setShowBreathingGuide((v) => !v)}
                    className="text-xs font-medium text-[#7CC6B8] hover:underline"
                  >
                    {showBreathingGuide ? 'Hide Ring' : 'Show Ring'}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {BREATH_PATTERNS.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => {
                        setBreathingPattern(bp.id);
                        setShowBreathingGuide(true);
                      }}
                      title={bp.detail}
                      className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        breathingPattern === bp.id && showBreathingGuide
                          ? 'bg-[#1D4850] text-[#7CC6B8]'
                          : 'bg-[#0B1E23] text-[#F2EFE9]/72 hover:text-white'
                      }`}
                    >
                      {bp.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Everyday Calm Session Timer */}
              <div className="mt-5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#F2EFE9]/70">
                  <Timer className="h-3.5 w-3.5" />
                  <span>Unwind Timer (Gentle Bell)</span>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Off', mins: null },
                    { label: '5m', mins: 5 },
                    { label: '10m', mins: 10 },
                    { label: '15m', mins: 15 },
                  ].map((opt) => {
                    const isActive =
                      opt.mins === null
                        ? sessionRemainingSec === null
                        : sessionRemainingSec !== null && selectedTimerMins === opt.mins;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setSelectedTimerMins(opt.mins);
                          setSessionRemainingSec(opt.mins ? opt.mins * 60 : null);
                        }}
                        className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-[#1D4850] text-[#E8A855]'
                            : 'bg-[#0B1E23] text-[#F2EFE9]/72 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* RELEASE A WORRY / WISH LANTERN SHEET */}
          {showWishSheet && gameState === 'PLAYING' && wellnessPrompt === null && (
            <div className="pointer-events-auto fixed inset-x-3 bottom-20 z-20 mx-auto max-w-md rounded-2xl border border-[#F2EFE9]/16 bg-[#0F272C]/96 p-5 shadow-2xl sm:bottom-22">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-normal text-[#F2EFE9]">
                    Release a Floating Lantern
                  </h3>
                  <p className="mt-0.5 text-xs text-[#F2EFE9]/65">
                    Write a worry to let go, or send a calm wish across the pond.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWishSheet(false)}
                  aria-label="Close wish sheet"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#F2EFE9]/70 hover:bg-[#193F46] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {WISH_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleReleaseWish(preset)}
                    className="min-h-[34px] rounded-lg border border-[#F2EFE9]/12 bg-[#14343B] px-2.5 text-xs text-[#F2EFE9]/82 transition-colors hover:border-[#E8A855]/50 hover:text-white"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleReleaseWish();
                }}
                className="mt-3 flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={64}
                  value={wishText}
                  onChange={(e) => setWishText(e.target.value)}
                  placeholder="Type a short thought to release..."
                  autoFocus
                  className="h-11 flex-1 rounded-xl border border-[#F2EFE9]/16 bg-[#0B1E23] px-3.5 text-sm text-[#F2EFE9] placeholder:text-[#F2EFE9]/35 focus:border-[#E8A855] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!wishText.trim()}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#E8A855] px-4 text-xs font-semibold text-[#112428] transition-colors hover:bg-[#F0B66A] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Release</span>
                </button>
              </form>
            </div>
          )}

          {/* Bottom Thumb-Zone Action Dock */}
          {gameState === 'PLAYING' && wellnessPrompt === null && (
            <div className="flex justify-center pb-[env(safe-area-inset-bottom)]">
              <div className="pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl border border-[#F2EFE9]/12 bg-[#0E262B]/92 p-1 sm:gap-1.5 sm:p-1.5">
                <button
                  type="button"
                  onClick={() => handleEmoteButton('chime')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#F2EFE9]/88 transition-colors hover:bg-[#173B42] whitespace-nowrap shrink-0 sm:min-h-[38px] sm:px-3"
                >
                  <Sparkles className="h-4 w-4 text-[#E8A855] sm:h-3.5 sm:w-3.5" />
                  <span>Chime</span>
                  <span className="hidden text-[11px] text-[#F2EFE9]/45 sm:inline">1</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleEmoteButton('wave')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#F2EFE9]/88 transition-colors hover:bg-[#173B42] whitespace-nowrap shrink-0 sm:min-h-[38px] sm:px-3"
                >
                  <Waves className="h-4 w-4 text-[#7CC6B8] sm:h-3.5 sm:w-3.5" />
                  <span>Wave</span>
                  <span className="hidden text-[11px] text-[#F2EFE9]/45 sm:inline">2</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleRain}
                  aria-pressed={mixer.rain > 0.1}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[38px] sm:px-3 ${
                    mixer.rain > 0.1
                      ? 'bg-[#1A474E] text-[#F2EFE9]'
                      : 'text-[#F2EFE9]/88 hover:bg-[#173B42]'
                  }`}
                >
                  <CloudRain className="h-4 w-4 text-[#A8C7FA] sm:h-3.5 sm:w-3.5" />
                  <span>Rain</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSoundDrawer(false);
                    setShowWishSheet((v) => !v);
                  }}
                  aria-pressed={showWishSheet}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[38px] sm:px-3 ${
                    showWishSheet
                      ? 'bg-[#1A474E] text-[#E8A855]'
                      : 'text-[#F2EFE9]/88 hover:bg-[#173B42]'
                  }`}
                >
                  <Flame className="h-4 w-4 text-[#E8A855] sm:h-3.5 sm:w-3.5" />
                  <span>Wish</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerManualBreathe}
                  aria-pressed={showBreathingGuide}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[38px] sm:px-3 ${
                    showBreathingGuide
                      ? 'bg-[#1A474E] text-[#7CC6B8]'
                      : 'text-[#F2EFE9]/88 hover:bg-[#173B42]'
                  }`}
                >
                  <Wind className="h-4 w-4 text-[#7CC6B8] sm:h-3.5 sm:w-3.5" />
                  <span>Breathe</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* HYDRATION CHECK-IN MODAL (Initial Entry, 30m Auto-Call, or Manual Call) */}
      {isWaterPrompt && gameState !== 'TITLE_MENU' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#061317]/72 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#A8C7FA]/25 bg-[#102A30] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#163C47] text-[#A8C7FA]">
              <Droplets className="h-6 w-6" />
            </div>
            <h2 className="font-display mt-4 text-2xl font-normal text-[#F2EFE9]">
              {wellnessPrompt === 'WATER_INITIAL'
                ? 'Drink a Glass of Water'
                : 'Hydration Pause'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#F2EFE9]/78">
              {wellnessPrompt === 'WATER_INITIAL'
                ? 'Take a slow sip of water before you begin. Once you have had a drink, step into the pond.'
                : 'It has been a quiet stretch. Pause for a moment, drink some water, and let your shoulders relax.'}
            </p>
            <p className="mt-3 text-xs text-[#A8C7FA]/85 tabular-nums">
              Water today · {waterCupsToday} {waterCupsToday === 1 ? 'glass' : 'glasses'}
            </p>
            <button
              type="button"
              onClick={handleConfirmWater}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#A8C7FA] px-5 text-sm font-semibold text-[#0B1E23] transition-colors hover:bg-[#BDD5FB] whitespace-nowrap"
            >
              <Check className="h-4 w-4" />
              <span>
                {wellnessPrompt === 'WATER_INITIAL'
                  ? 'I Drank Water · Enter Pond'
                  : 'I Drank Water · Resume'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* GUIDED BREATHE BREAK CARD (5m first, 10m repeat, or manual — keeps center Breathing Ring visible!) */}
      {isBreathePrompt && gameState !== 'TITLE_MENU' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-[#7CC6B8]/30 bg-[#0F272C]/96 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-normal text-[#F2EFE9]">
                  {wellnessPrompt === 'BREATHE_AUTO'
                    ? 'Time for a Calm Breath'
                    : 'Guided Breathing Pause'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#F2EFE9]/75">
                  The pond is gently paused. Follow the ring above for a few slow breaths before returning.
                </p>
              </div>
              <Wind className="h-5 w-5 shrink-0 text-[#7CC6B8]" />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5">
              {BREATH_PATTERNS.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  onClick={() => setBreathingPattern(bp.id)}
                  className={`min-h-[36px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    breathingPattern === bp.id
                      ? 'bg-[#1D4850] text-[#7CC6B8]'
                      : 'bg-[#0B1E23] text-[#F2EFE9]/72 hover:text-white'
                  }`}
                >
                  {bp.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCompleteBreatheBreak}
              className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#7CC6B8] px-5 text-sm font-semibold text-[#0B1E23] transition-colors hover:bg-[#93D4C8] whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>I Feel Calmer · Resume Pond</span>
            </button>
          </div>
        </div>
      )}

      {/* PAUSE / SANCTUARY MENU MODAL */}
      {gameState === 'PAUSED' && wellnessPrompt === null && (
        <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#061317]/72 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#F2EFE9]/16 bg-[#102A30] p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-normal text-[#F2EFE9]">
                  Sanctuary Menu
                </h2>
                <p className="mt-1 text-xs text-[#F2EFE9]/68">
                  {STAGE_NAMES[hud.stage]} · Room {hud.roomCode} · {calmMinutesToday}m calm · {waterCupsToday} water
                </p>
              </div>
              <StillwaterLogo compact />
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-[#F2EFE9]/10 bg-[#0B1E23] p-4">
              <div>
                <div className="text-xs text-[#F2EFE9]/60">Harmony</div>
                <div className="mt-0.5 text-lg font-semibold text-[#F2EFE9] tabular-nums">
                  {hud.harmony}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#F2EFE9]/60">Lanterns Lit</div>
                <div className="mt-0.5 text-lg font-semibold text-[#E8A855] tabular-nums">
                  {hud.lanternsLitCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#F2EFE9]/60">Flowers Opened</div>
                <div className="mt-0.5 text-lg font-semibold text-[#E58D7A] tabular-nums">
                  {hud.blossomsOpenedCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#F2EFE9]/60">Shared Resonances</div>
                <div className="mt-0.5 text-lg font-semibold text-[#7CC6B8] tabular-nums">
                  {hud.resonancesCount}
                </div>
              </div>
            </div>

            {/* Manual Wellness Triggers inside Menu */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setGameState('PLAYING');
                  handleTriggerManualBreathe();
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#7CC6B8]/25 bg-[#12333A] px-3 text-xs font-medium text-[#7CC6B8] transition-colors hover:bg-[#19444D] whitespace-nowrap"
              >
                <Wind className="h-3.5 w-3.5" />
                <span>Breathe Break</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGameState('PLAYING');
                  handleTriggerManualWater();
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#A8C7FA]/25 bg-[#12333A] px-3 text-xs font-medium text-[#A8C7FA] transition-colors hover:bg-[#19444D] whitespace-nowrap"
              >
                <Droplets className="h-3.5 w-3.5" />
                <span>Drink Water</span>
              </button>
            </div>

            <div className="mt-5">
              <div className="text-xs font-medium text-[#F2EFE9]/65">
                Present in Pond ({activePlayersCount})
              </div>
              <div className="mt-2 max-h-24 space-y-1.5 overflow-y-auto pr-1">
                {hud.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between text-xs text-[#F2EFE9]/88"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate">
                        {p.name}
                        {p.id === localPlayerId ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-[#F2EFE9]/55 tabular-nums whitespace-nowrap">
                      {p.ripplesCreated} ripples
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#F2EFE9]/16 bg-[#14353C] px-4 text-xs font-medium text-[#F2EFE9] transition-colors hover:bg-[#1B464F] whitespace-nowrap"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-[#7CC6B8]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedInvite ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#F2EFE9]/16 bg-[#14353C] px-4 text-xs font-medium text-[#F2EFE9] transition-colors hover:bg-[#1B464F] whitespace-nowrap"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{muted ? 'Unmute' : 'Mute'}</span>
              </button>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={handleLeavePond}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[#F2EFE9]/16 bg-transparent px-4 text-sm font-medium text-[#F2EFE9]/82 transition-colors hover:bg-[#F2EFE9]/8 whitespace-nowrap"
              >
                Leave Pond
              </button>
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#E8A855] px-4 text-sm font-semibold text-[#112428] transition-colors hover:bg-[#F0B66A] whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                <span>Resume</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
