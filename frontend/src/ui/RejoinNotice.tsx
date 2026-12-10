type RejoinNoticeProps = {
  secondsLeft: number;
  busy: boolean;
  onRejoin: () => void;
};

export function RejoinNotice({ secondsLeft, busy, onRejoin }: RejoinNoticeProps) {
  return <div className="lobby-notice" role="status">
    <p>You have {secondsLeft} seconds to return to the room, or you lose the match.</p>
    <button className="button button-create" type="button" disabled={busy || secondsLeft === 0} onClick={onRejoin}>
      {busy ? 'Rejoining…' : 'Rejoin'}
    </button>
  </div>;
}
