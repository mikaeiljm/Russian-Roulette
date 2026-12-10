import { useCallback, useEffect, useRef, useState } from 'react';
import { navigate } from '../app/navigation';
import { pb, roomApi, type Room } from '../lib/pocketbase';
import { useAuth } from '../auth/AuthProvider';
import { Cylinder } from './Cylinder';
import { RejoinNotice } from './RejoinNotice';

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { message?: string } }).response;
    if (response?.message) return response.message;
  }
  return 'The room request could not be completed. Please try again.';
}

let shotRequestSequence = 0;
function createShotRequestId(): string {
  const secureId = globalThis.crypto?.randomUUID?.();
  if (secureId) return secureId;
  // The key provides request deduplication only; it never affects game randomness.
  return `shot-${Date.now().toString(36)}-${(++shotRequestSequence).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function RoomPage({ roomId }: { roomId: string }) {
  const { user } = useAuth();
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const leaveRequested = useRef(false);

  const acceptRoomState = useCallback((incoming: Room) => {
    setRoom(current => {
      if (!current || current.id !== incoming.id) return incoming;
      const rank: Record<Room['status'], number> = { waiting: 0, full: 1, in_progress: 2, finished: 3 };
      if (rank[incoming.status] < rank[current.status]) return current;
      if ((incoming.game?.stateVersion ?? 0) < (current.game?.stateVersion ?? 0)) return current;
      if ((incoming.game?.fired.length ?? 0) < (current.game?.fired.length ?? 0)) return current;
      return incoming;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const current = await roomApi.get(roomId);
      acceptRoomState(current);
      setSecondsLeft(current.game?.reconnectSecondsRemaining ?? 0);
      setError('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, [acceptRoomState, roomId]);

  useEffect(() => {
    let active = true;
    let unsubscribeRoom: (() => void) | null = null;
    let unsubscribeConnect: (() => void) | null = null;
    // When the lobby already established PocketBase Realtime, this page won't
    // receive a replay of the initial PB_CONNECT event. Preserve that fact so
    // a later SSE reconnect can still be distinguished from a page reload.
    let hasConnectedOnce = pb.realtime.isConnected;
    setLoading(true);
    setError('');

    pb.realtime.subscribe('PB_CONNECT', () => {
      if (!active) return;
      // The first event is the initial SSE connection. Later events mean an
      // established page recovered its realtime connection; resume a server
      // disconnect automatically unless this page explicitly left the match.
      if (!hasConnectedOnce) { hasConnectedOnce = true; void refresh(); return; }
      void (async () => {
        try {
          const current = await roomApi.get(roomId);
          acceptRoomState(current);
          setSecondsLeft(current.game?.reconnectSecondsRemaining ?? 0);
          if (!leaveRequested.current && current.status === 'in_progress' && current.game?.disconnectedPlayer === user?.id) {
            const resumed = await roomApi.reconnect(roomId);
            acceptRoomState(resumed);
          }
        } catch { void refresh(); }
      })();
    }, { requestKey: null })
      .then(stop => { if (active) unsubscribeConnect = stop; else void stop(); })
      .catch(() => {});
    pb.realtime.subscribe(`rooms/${roomId}`, () => {
      if (active) void refresh();
    }, { requestKey: null }).then((stop) => {
      if (active) unsubscribeRoom = stop;
      else void stop();
    }).catch(() => {
      // The authenticated room fetch remains useful when realtime is unavailable.
    });
    void refresh();

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      if (unsubscribeRoom) void unsubscribeRoom();
      if (unsubscribeConnect) void unsubscribeConnect();
    };
  }, [acceptRoomState, roomId, refresh, user?.id]);

  useEffect(() => {
    const game = room?.game;
    if (room?.status !== 'in_progress') return;
    setSecondsLeft(game?.disconnectedPlayer ? game.reconnectSecondsRemaining ?? 0 : 0);
    const timer = window.setInterval(() => {
      setSecondsLeft(value => Math.max(0, value - 1));
      // Realtime is the fast path. This fetch recovers missed updates and gets
      // an authoritative server-calculated countdown without using client time.
      void refresh();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [room?.status, room?.game?.disconnectedPlayer, room?.game?.reconnectExpiresAt, refresh]);

  useEffect(() => {
    if (room?.status !== 'finished' || room.game?.finishReason !== 'disconnect') return;
    if (room.game.winner === user?.id) {
      const timer = window.setTimeout(() => navigate('/rooms'), 1800);
      return () => window.clearTimeout(timer);
    }
    if (room.game.loser === user?.id) navigate('/rooms');
  }, [room, user?.id]);

  async function leaveRoom() {
    if (!window.confirm(room?.status === 'in_progress' ? 'Leave now? You will have 15 seconds to return before the match is forfeited.' : 'Leave this room?')) return;
    leaveRequested.current = room?.status === 'in_progress';
    setBusy(true); setError('');
    try {
      const result = await roomApi.leave(roomId);
      // An active match is paused for this player, not exited. Keep the current
      // match page mounted so the return option appears immediately from the
      // authoritative response (the lobby recovery request is intentionally
      // not needed to discover the deadline).
      if ('game' in result && result.status === 'in_progress' && result.game?.disconnectedPlayer === user?.id) {
        acceptRoomState(result);
        setSecondsLeft(result.game?.reconnectSecondsRemaining ?? 0);
      } else {
        navigate('/rooms');
      }
    } catch (cause) {
      leaveRequested.current = false;
      setError(errorText(cause));
    } finally { setBusy(false); }
  }

  async function shoot() {
    setBusy(true); setError('');
    try { acceptRoomState(await roomApi.shoot(roomId, createShotRequestId())); }
    catch (cause) { setError(errorText(cause)); await refresh(); }
    finally { setBusy(false); }
  }

  async function reconnectMatch() {
    setBusy(true); setError('');
    try {
      leaveRequested.current = false;
      const current = await roomApi.reconnect(roomId);
      acceptRoomState(current);
      if (current.status === 'finished') navigate('/rooms');
    }
    catch (cause) { setError(errorText(cause)); await refresh(); }
    finally { setBusy(false); }
  }

  const winnerName = room?.players.find(player => player.id === room.game?.winner)?.username || 'The other player';
  const loserName = room?.players.find(player => player.id === room.game?.loser)?.username || 'The other player';

  return <section className="lobby-page room-page" aria-labelledby="room-title">
    <div className="room-page-actions">
      <button className="text-button" type="button" onClick={() => void leaveRoom()} disabled={busy}>Leave room</button>
    </div>
    {loading && !room && <p className="lobby-state" aria-live="polite">Loading room…</p>}
    {error && <p className="lobby-error" role="alert">{error}</p>}
    {room && <>
      <p className="eyebrow">PUBLIC ROOM</p>
      <h1 id="room-title">{room.name}</h1>
      <p className="lead">{room.status === 'waiting' ? 'Waiting for another player.' : room.status === 'in_progress' ? 'Both players are in the game.' : `Room status: ${room.status.replace('_', ' ')}.`}</p>
      <div className={`roulette-table${room.status === 'in_progress' ? ' game-active' : ''}`}>
        {room.players.map((player, index) => <div className={`game-seat game-seat-${index === 0 ? 'top' : 'bottom'}`} key={player.id}>
          <span className="seat-label">PLAYER {index + 1}{player.id === room.owner ? ' · HOST' : ''}</span>
          <strong className="seat-name">{player.username?.trim() || `Player ${index + 1}`}</strong>
        </div>)}
        {room.players.length < 2 && <div className="game-seat game-seat-bottom empty-seat"><span className="seat-label">PLAYER 2</span><strong className="seat-name">Waiting for a player</strong></div>}
        <div className="table-center">
          <p className="table-status">{room.status === 'in_progress' ? 'GAME IN PROGRESS' : 'OPEN TABLE'}</p>
          {room.status === 'in_progress' && room.game?.disconnectedPlayer === user?.id && <RejoinNotice secondsLeft={secondsLeft} busy={busy} onRejoin={() => void reconnectMatch()} />}
          {room.status === 'in_progress' && room.game?.disconnectedPlayer && room.game.disconnectedPlayer !== user?.id && <div className="lobby-notice" role="status">
            <p>Your opponent disconnected. Reconnection time remaining: {secondsLeft} seconds.</p>
          </div>}
          {room.status !== 'waiting' && <>
            <Cylinder fired={room.game?.fired ?? []} />
            <p className="table-caption">{room.status === 'finished' ? (room.game?.finishReason === 'disconnect' ? `${loserName} disconnected and forfeited.` : `${loserName} fired the live chamber.`) : room.game?.currentPlayer === user?.id ? 'Your turn' : `${room.players.find(p => p.id === room.game?.currentPlayer)?.username ?? 'Opponent'}’s turn`} · {room.game?.remaining ?? 7} chambers remain</p>
            {room.status === 'in_progress' && !room.game?.disconnectedPlayer && room.game?.currentPlayer === user?.id && <button className="button button-create" type="button" disabled={busy} onClick={() => void shoot()}>{busy ? 'Firing…' : 'Fire'}</button>}
            {room.status === 'finished' && <div className="match-result"><strong>Match over: {winnerName} wins</strong><span>{loserName} loses. {winnerName} receives 180 coins.</span></div>}
          </>}
        </div>
      </div>
      {room.status === 'waiting' && <p className="lobby-state">Room state syncs through PocketBase Realtime while this page is open.</p>}
    </>}
  </section>;
}
