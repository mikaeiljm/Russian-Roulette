import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { pb, roomApi, type ReconnectionState, type Room } from '../lib/pocketbase';
import { navigate } from '../app/navigation';
import { useAuth } from '../auth/AuthProvider';
import { RejoinNotice } from './RejoinNotice';

function errorText(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { message?: string } }).response;
    if (response?.message) return response.message;
  }
  return 'Could not reach the room service. Please try again.';
}

export function RoomLobby() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [coins, setCoins] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState('');
  const [reconnection, setReconnection] = useState<ReconnectionState | null>(null);
  const [countdown, setCountdown] = useState(0);

  const refreshBalance = useCallback(async () => {
    try { setCoins((await roomApi.account()).coins); setBalanceError(''); }
    catch { setBalanceError('Balance unavailable'); }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setRooms(await roomApi.listPublic()); }
    catch (cause) { setError(errorText(cause)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); void refreshBalance(); }, [refresh, refreshBalance]);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    pb.collection('rooms').subscribe('*', () => { if (active) void refresh(); }, { requestKey: null })
      .then(stop => { if (active) unsubscribe = stop; else void stop(); })
      .catch(() => {});
    return () => { active = false; if (unsubscribe) void unsubscribe(); };
  }, [refresh]);
  useEffect(() => {
    if (selectedRoom && !rooms.some(room => room.id === selectedRoom)) setSelectedRoom(null);
  }, [rooms, selectedRoom]);
  const refreshReconnection = useCallback(async () => {
    try {
      const state = await roomApi.reconnection();
      if (state.status === 'active' && state.roomId) {
        // Returning to the lobby from an active table starts the server grace
        // period, including browser-history navigation that bypassed Leave.
        const left = await roomApi.leave(state.roomId);
        if ('game' in left && left.status === 'in_progress' && left.game?.disconnectedPlayer === user?.id) {
          const recovery: ReconnectionState = {
            status: 'reconnect', roomId: left.id,
            reconnectExpiresAt: left.game?.reconnectExpiresAt ?? undefined,
            reconnectSecondsRemaining: left.game?.reconnectSecondsRemaining,
          };
          setReconnection(recovery);
          setCountdown(recovery.reconnectSecondsRemaining ?? 0);
          return;
        }
        const latest = await roomApi.reconnection();
        setReconnection(latest);
        setCountdown(latest.reconnectSecondsRemaining ?? 0);
        return;
      }
      setReconnection(state);
      setCountdown(state.reconnectSecondsRemaining ?? 0);
      if (state.roomId && state.status === 'opponent-disconnected') navigate(`/rooms/${state.roomId}`);
    } catch { /* The lobby remains usable if the optional recovery check is unavailable. */ }
  }, [user?.id]);
  useEffect(() => { void refreshReconnection(); }, [refreshReconnection]);
  useEffect(() => {
    if (reconnection?.status !== 'reconnect') return;
    const timer = window.setInterval(() => { setCountdown(value => Math.max(0, value - 1)); void refreshReconnection(); }, 1000);
    return () => window.clearInterval(timer);
  }, [reconnection?.status, reconnection?.reconnectExpiresAt, refreshReconnection]);
  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') { void refresh(); void refreshBalance(); } };
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, [refresh, refreshBalance]);

  async function createRoom(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const room = await roomApi.createPublic(name.trim());
      navigate(`/rooms/${room.id}`);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function joinRoom(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const room = rooms.find(candidate => candidate.id === selectedRoom);
    if (!room || room.status !== 'waiting' || room.players.length >= room.maxPlayers) return;
    setBusy(true); setError('');
    try {
      const joinedRoom = await roomApi.join(room.id);
      void refreshBalance();
      navigate(`/rooms/${joinedRoom.id}`);
    } catch (cause) {
      const message = errorText(cause);
      await refresh();
      setError(message);
    }
    finally { setBusy(false); }
  }

  const selectedRoomData = rooms.find(room => room.id === selectedRoom);
  const selectedRoomJoinable = Boolean(selectedRoomData && selectedRoomData.status === 'waiting' && selectedRoomData.players.length < selectedRoomData.maxPlayers);

  async function returnToMatch() {
    if (!reconnection?.roomId) return;
    setBusy(true); setError('');
    try {
      const current = await roomApi.reconnect(reconnection.roomId);
      if (current.status === 'finished') {
        setReconnection(await roomApi.reconnection());
        return;
      }
      navigate(`/rooms/${reconnection.roomId}`);
    } catch (cause) { setError(errorText(cause)); void refreshReconnection(); }
    finally { setBusy(false); }
  }

  if (reconnection?.status === 'reconnect' && reconnection.roomId) return <section className="lobby-page reconnect-page" aria-labelledby="lobby-title">
    <p className="eyebrow">MATCH PAUSED</p>
    <h1 id="lobby-title">Return to your match.</h1>
    {error && <p className="lobby-error" role="alert">{error}</p>}
    <RejoinNotice secondsLeft={countdown} busy={busy} onRejoin={() => void returnToMatch()} />
  </section>;

  return <section className="lobby-page" aria-labelledby="lobby-title">
    {reconnection?.status === 'finished' && <div className="lobby-notice match-result-notice" role="status">
      <strong>Final match result</strong>
      {reconnection.result?.winnerUsername?.trim() && reconnection.result.loserUsername?.trim()
        ? <p>{reconnection.result.winnerUsername.trim()} wins! {reconnection.result.loserUsername.trim()} loses.</p>
        : <p>The match has ended. Its player names could not be loaded.</p>}
    </div>}
    <div className="lobby-heading">
      <div>
        <p className="eyebrow">ROOM LOBBY</p>
        <h1 id="lobby-title">Choose a room.</h1>
        <p className="lead">Welcome, {user?.username}. Join an open public room or create one.</p>
      </div>
      <div><p className="lead">Balance: {coins === null ? (balanceError || 'Loading…') : `${coins.toLocaleString()} virtual coins`}</p><button className="button button-login" type="button" onClick={() => { void refresh(); void refreshBalance(); }} disabled={loading || busy}>Refresh</button></div>
    </div>

    <form className="create-room-form" onSubmit={createRoom}>
      <label htmlFor="room-name">Create a public room</label>
      <input id="room-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={48} required placeholder="Room name" />
      <button className="button button-create" type="submit" disabled={busy || !name.trim()}>{busy ? 'Please wait…' : 'Create Room'}</button>
    </form>

    {error && <p className="lobby-error" role="alert">{error}</p>}
    {notice && <p className="lobby-notice" role="status">{notice}</p>}
    {loading ? <p className="lobby-state" aria-live="polite">Loading public rooms…</p> : rooms.length === 0 ?
      <p className="lobby-state">No public rooms are available. Create one to get started.</p> :
      <div className="sample-rooms" role="group" aria-label="Public rooms">
        {rooms.map((room) => {
          const selected = selectedRoom === room.id;
          return <button className={`sample-room${selected ? ' selected' : ''}`} type="button" key={room.id} disabled={busy}
            aria-pressed={selected} onClick={() => { setSelectedRoom(selected ? null : room.id); setError(''); }}>
            <span className="sample-room-main"><strong>{room.name}</strong><span>Hosted by {room.players.find((player) => player.id === room.owner)?.username ?? 'player'}</span></span>
            <span className="sample-room-meta"><span>{room.players.length} / {room.maxPlayers} players</span><span>{room.status === 'waiting' ? 'Waiting' : room.status === 'full' ? 'Full' : 'In progress'}</span><span>{selected && !selectedRoomJoinable ? 'Not joinable' : 'Public'}</span></span>
          </button>;
        })}
      </div>}

    <div className="lobby-actions">
      <p>Joining deducts 100 virtual coins from each player.</p>
      <button className="button button-login join-room-button" type="button" disabled={!selectedRoomJoinable || busy || loading} onClick={(event) => void joinRoom(event)}>{busy ? 'Joining…' : 'Join Room'}</button>
    </div>
  </section>;
}
