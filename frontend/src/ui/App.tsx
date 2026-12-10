import { useEffect, useState } from 'react';
import { AuthDialog, type AuthMode } from '../auth/AuthDialog';
import { useAuth } from '../auth/AuthProvider';
import { navigate, usePathname } from '../app/navigation';
import { RoomLobby } from './RoomLobby';
import { RoomPage } from './RoomPage';
import { roomApi } from '../lib/pocketbase';

export default function App() {
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [accountMenu, setAccountMenu] = useState(false);
  const { user, ready, logout } = useAuth();
  const [coins, setCoins] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => { if (user) void roomApi.account().then(a => { if (active) setCoins(a.coins); }).catch(() => { if (active) setCoins(null); }); };
    load();
    document.addEventListener('visibilitychange', load);
    return () => { active = false; document.removeEventListener('visibilitychange', load); };
  }, [user]);
  const pathname = usePathname();
  const isLobby = pathname === '/rooms';
  const roomMatch = pathname.match(/^\/rooms\/([^/]+)$/);
  const isRoom = Boolean(roomMatch);

  async function goHome() {
    if (roomMatch) {
      try { await roomApi.leave(decodeURIComponent(roomMatch[1])); }
      catch { /* The PocketBase realtime close hook remains the fallback for a lost request. */ }
    }
    navigate('/');
  }

  useEffect(() => {
    if (!ready) return;
    if (!user && (isLobby || isRoom)) navigate('/');
    if (!['/', '/rooms'].includes(pathname) && !isRoom) navigate('/');
  }, [ready, user, isLobby, isRoom, pathname]);

  useEffect(() => {
    if (!ready || !user || pathname !== '/') return;
    void roomApi.reconnection().then(async state => {
      if (state.status === 'reconnect' || state.status === 'finished') navigate('/rooms');
      else if (state.roomId && state.status === 'active') {
        // Landing on Home means the player left the room. Record that with the
        // same server transition as the Leave button before showing the lobby.
        await roomApi.leave(state.roomId);
        navigate('/rooms');
      } else if (state.roomId && state.status === 'opponent-disconnected') navigate(`/rooms/${state.roomId}`);
    }).catch(() => {});
  }, [ready, user, pathname]);

  if (!ready || ((isLobby || isRoom) && !user)) {
    return <main className="site-shell session-check" aria-live="polite">Checking your session…</main>;
  }

  return <main className="site-shell">
    <header className="site-header">
      <a className="wordmark" href="/" onClick={(event) => { event.preventDefault(); void goHome(); }} aria-label="Last Chamber home">LAST CHAMBER</a>
      <nav className="main-nav" aria-label="Main navigation">
        {isLobby ? <a href="/" onClick={(event) => { event.preventDefault(); navigate('/'); }}>Home</a> : <a href="#how-to-play">How to play</a>}
      </nav>
      <div className="header-actions">
        {user ? <div className="account-wrap">
          <button className="account-button" onClick={() => setAccountMenu(!accountMenu)} aria-expanded={accountMenu}>{user.username}</button>
          {accountMenu && <div className="account-menu"><span>Signed in as {user.email}</span><button onClick={() => { logout(); setAccountMenu(false); navigate('/'); }}>Log out</button></div>}
        </div> : <>
          <button className="button button-login" onClick={() => setAuthMode('login')}>Login</button>
          <button className="button button-create" onClick={() => setAuthMode('register')}>Create Account</button>
        </>}
      </div>
    </header>

    {isLobby && user ? <RoomLobby /> : isRoom && user && roomMatch ? <RoomPage roomId={decodeURIComponent(roomMatch[1])} /> : <>
      <section className="intro" id="home">
        <div className="intro-copy">
          <p className="eyebrow">A TWO PLAYER GAME OF CHANCE</p>
          <h1>Seven chambers.<br /><span>One real bullet.</span></h1>
          <p className="lead">Face another player in a turn-based game of Russian Roulette. The rules are simple, the outcome is decided by chance.</p>
          <div className="intro-actions">
            {user ? <button className="button button-create button-large" onClick={() => navigate('/rooms')}>Open Room Lobby</button> : <>
              <button className="button button-create button-large" onClick={() => setAuthMode('register')}>Create Account</button>
              <button className="button button-login button-large" onClick={() => setAuthMode('login')}>Login</button>
            </>}
          </div>
          <p className="credit-note">{user ? `Balance: ${coins === null ? 'Loading balance…' : `${coins.toLocaleString()} virtual coins`}` : 'Virtual credits only. No deposits or cash prizes.'}</p>
        </div>
        <div className="rules-summary" aria-label="Game summary">
          <div><span>PLAYERS</span><strong>2</strong></div>
          <div><span>ENTRY PER PLAYER</span><strong>100 credits</strong></div>
          <div><span>CHAMBERS</span><strong>7</strong></div>
          <div><span>WINNER'S SHARE</span><strong>90% of the pool</strong></div>
        </div>
      </section>

      <section className="tutorial" id="how-to-play">
        <div className="tutorial-heading">
          <p className="eyebrow">HOW TO PLAY</p>
          <h2>Know the rules<br />before you take a turn.</h2>
          <p>Every match follows the same clear sequence.</p>
        </div>
        <ol className="steps">
          <li><span className="step-number">01</span><div><h3>Enter a match</h3><p>Two players join. Each pays a 100 credit entry fee, forming a 200 credit prize pool.</p></div></li>
          <li><span className="step-number">02</span><div><h3>Take turns</h3><p>The revolver has seven chambers. One contains a real bullet; the other six are empty. Players take turns shooting one chamber at a time.</p></div></li>
          <li><span className="step-number">03</span><div><h3>Reach the result</h3><p>The first player to hit the real bullet loses. The other player wins 90% of the total prize pool.</p></div></li>
        </ol>
      </section>
    </>}

    {!isLobby && !isRoom && <footer className="site-footer"><a className="wordmark" href="/">LAST CHAMBER</a><p>Virtual credits only. Play responsibly.</p><a href="#how-to-play">Game rules</a></footer>}
    {authMode && <AuthDialog mode={authMode} close={() => setAuthMode(null)} />}
  </main>;
}
