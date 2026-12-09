export type PondStage = 0 | 1 | 2 | 3;

export const STAGE_NAMES: Record<PondStage, string> = {
  0: 'Dawn Mist',
  1: 'Blossom Drift',
  2: 'Lantern Dusk',
  3: 'Starlit Stillness',
};

export interface SpiritPaletteOption {
  id: string;
  label: string;
  color: string;
}

export const SPIRIT_PALETTE: SpiritPaletteOption[] = [
  { id: 'amber', label: 'Lantern Amber', color: '#E8A855' },
  { id: 'coral', label: 'Lotus Coral', color: '#E58D7A' },
  { id: 'seafoam', label: 'Jade Mist', color: '#7CC6B8' },
  { id: 'moon', label: 'Moonlight', color: '#A8C7FA' },
  { id: 'wisteria', label: 'Wisteria', color: '#D4B4E8' },
  { id: 'moss', label: 'Spring Moss', color: '#B8D98C' },
];

export const DEFAULT_NAMES = [
  'Willow',
  'Pebble',
  'Breeze',
  'Reed',
  'Misty',
  'Cedar',
  'Kestrel',
  'Brook',
];

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  ripplesCreated: number;
  lanternsLit: number;
  blossomsOpened: number;
}

export type FlowerKind = 'lotus' | 'waterlily' | 'cherry_blossom' | 'jasmine' | 'iris';

export interface LotusEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bloom: number; // 0 to 1
  petalHue: number; // 0: coral, 1: ivory-gold, 2: pale-lilac
  kind: FlowerKind;
  rotation: number;
  size: number;
  cooldown: number; // seconds remaining before gently reseeding
  contributors: string[];
}

export interface LanternEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  charge: number; // 0 to 1
  lit: boolean;
  litTimer: number; // counts up once lit, then drifts off and respawns gently
  noteIndex: number;
  contributors: string[]; // player names
  contributorIds: string[]; // player ids
}

export type KoiVariant =
  | 'kohaku'
  | 'gold'
  | 'indigo'
  | 'calico'
  | 'pearl'
  | 'emerald'
  | 'sunburst'
  | 'moonstone';

export const UPLIFTING_QUOTES = [
  'You are the best',
  'You can do anything',
  'Everyday is your day',
  'You are the winner',
  'Be positive',
  'Stay strong',
  'Life is about living happily',
  'Peace begins with a smile',
  'Everything will work out beautifully',
  'You are enough just as you are',
  'Good things are coming your way',
  'Breathe in calm, breathe out worry',
  'Your kindness makes the world brighter',
  'Take it slow and enjoy today',
  'You shine brighter than you know',
  'Happiness grows where gratitude lives',
  'Let today be gentle with you',
  'Every step forward matters',
  'You are calm, capable, and strong',
  'Joy is waiting in the little things',
  'Trust your journey and keep smiling',
  'May your heart feel light today',
  'You deserve peace and quiet joy',
  'Small moments of calm heal the soul',
  'Let go of yesterday and welcome today',
  'Your smile brings warmth to others',
  'Brighter mornings are always ahead',
  'You are growing stronger every day',
  'Choose joy, even in tiny moments',
  'A peaceful mind creates a happy life',
  'You are deeply appreciated',
  'Nothing can dim your inner light',
  'Slow down and let your spirit rest',
  'Hope blooms wherever you are',
  'Today is full of gentle possibilities',
  'Be proud of how far you have come',
  'Calmness is your quiet superpower',
  'You carry sunshine wherever you go',
  'Let peace fill every corner of your mind',
  'Better days are unfolding right now',
  'You are worthy of love and rest',
  'Every breath is a fresh beginning',
  'Your presence makes today special',
  'Stay hopeful, kind, and cheerful',
  'Gentle waters always find their calm',
  'Celebrate the small wins today',
  'Your heart knows the way to peace',
  'Let laughter and lightness find you',
  'You are surrounded by quiet grace',
  'Keep believing in your own magic',
  'A grateful heart attracts pure joy',
  'Rest is just as sacred as effort',
  'You bring harmony wherever you step',
  'Today holds a sweet surprise for you',
  'Smile softly—you are doing great',
  'Live lightly, love deeply, stay peaceful',
] as const;

export interface KoiEntity {
  id: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  size: number;
  variant: KoiVariant;
}

export interface RoomSnapshot {
  roomCode: string;
  isPublic: boolean;
  harmony: number;
  lanternsLitCount: number;
  blossomsOpenedCount: number;
  resonancesCount: number;
  stage: PondStage;
  players: PlayerState[];
  lotuses: LotusEntity[];
  lanterns: LanternEntity[];
  kois: KoiEntity[];
}

export interface RippleBroadcast {
  id: string;
  localNonce?: string;
  playerId: string;
  playerName: string;
  color: string;
  x: number;
  y: number;
  strength: number;
  noteIndex: number;
  resonance?: {
    x: number;
    y: number;
    partnerNames: string[];
  };
  bloomedLotusIds: string[];
  litLanternIds: string[];
  quote?: string;
}

export type EmoteKind = 'chime' | 'breathe' | 'wave';

export interface EmoteBroadcast {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  kind: EmoteKind;
  x: number;
  y: number;
}

export interface WishBroadcast {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  text: string;
  x: number;
  y: number;
}

export type ClientToServerMessage =
  | {
      type: 'join';
      roomCode: string;
      name: string;
      color: string;
    }
  | {
      type: 'move';
      x: number;
      y: number;
    }
  | {
      type: 'ripple';
      localNonce: string;
      x: number;
      y: number;
      strength: number;
      noteIndex: number;
    }
  | {
      type: 'current';
      x: number;
      y: number;
      dx: number;
      dy: number;
    }
  | {
      type: 'emote';
      kind: EmoteKind;
      x: number;
      y: number;
    }
  | {
      type: 'wish';
      text: string;
      x: number;
      y: number;
    };

export type ServerToClientMessage =
  | {
      type: 'init';
      playerId: string;
      serverTime: number;
      room: RoomSnapshot;
    }
  | {
      type: 'state';
      serverTime: number;
      room: RoomSnapshot;
    }
  | {
      type: 'player:joined';
      player: PlayerState;
    }
  | {
      type: 'player:left';
      playerId: string;
    }
  | {
      type: 'player:moved';
      playerId: string;
      x: number;
      y: number;
    }
  | {
      type: 'ripple:created';
      ripple: RippleBroadcast;
    }
  | {
      type: 'current:applied';
      playerId: string;
      color: string;
      x: number;
      y: number;
      dx: number;
      dy: number;
    }
  | {
      type: 'emote:triggered';
      emote: EmoteBroadcast;
    }
  | {
      type: 'wish:released';
      wish: WishBroadcast;
    };
