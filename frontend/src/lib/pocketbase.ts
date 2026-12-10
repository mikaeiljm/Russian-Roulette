import PocketBase from 'pocketbase';

const address = import.meta.env.VITE_POCKETBASE_URL || 'http://127.0.0.1:8090';
export const pb = new PocketBase(address);

export type RoomPlayer = { id: string; username?: string };
export type Account = { id: string; username: string; coins: number };
export type GameState = {
  currentPlayer: string;
  firstPlayer: string;
  fired: number[];
  remaining: number;
  winner: string | null;
  loser: string | null;
  lastShot: { chamber: number; live: boolean } | null;
  stateVersion: number;
  disconnectedPlayer: string | null;
  reconnectExpiresAt: string | null;
  reconnectSecondsRemaining: number;
  disconnectForfeit: boolean;
  finishReason: string | null;
};
export type Room = {
  id: string;
  name: string;
  visibility: 'public' | 'private';
  status: 'waiting' | 'full' | 'in_progress' | 'finished';
  owner: string;
  players: RoomPlayer[];
  maxPlayers: number;
  game?: GameState;
};
export type ReconnectionState = {
  status: 'none' | 'active' | 'reconnect' | 'opponent-disconnected' | 'finished';
  roomId?: string;
  reconnectExpiresAt?: string;
  reconnectSecondsRemaining?: number;
  result?: { winner: string; loser: string; winnerUsername: string; loserUsername: string };
};

function roomRequest<T>(path: string, method = 'GET', body?: Record<string, string>): Promise<T> {
  // React Strict Mode mounts effects twice in development. These requests must
  // not cancel one another through PocketBase's default duplicate-key handling.
  return pb.send<T>(path, { method, requestKey: null, ...(body ? { body } : {}) });
}

export const roomApi = {
  account: () => roomRequest<Account>('/api/account'),
  reconnection: () => roomRequest<ReconnectionState>('/api/account/reconnection'),
  listPublic: () => roomRequest<Room[]>('/api/room-lobby'),
  createPublic: (name: string) => roomRequest<Room>('/api/rooms', 'POST', { name, visibility: 'public' }),
  join: (roomId: string) => roomRequest<Room>('/api/rooms/join', 'POST', { roomId }),
  get: (roomId: string) => roomRequest<Room>(`/api/rooms/${encodeURIComponent(roomId)}`),
  leave: (roomId: string) => roomRequest<Room | { deleted: true }>(`/api/rooms/${encodeURIComponent(roomId)}/leave`, 'POST', {}),
  reconnect: (roomId: string) => roomRequest<Room>(`/api/rooms/${encodeURIComponent(roomId)}/reconnect`, 'POST', {}),
  shoot: (roomId: string, requestId: string) => roomRequest<Room>(`/api/rooms/${encodeURIComponent(roomId)}/shoot`, 'POST', { requestId }),
};
