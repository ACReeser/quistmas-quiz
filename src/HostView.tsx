import React, { useEffect, useState } from 'react';
import './App.css';
import SpecialTeamPicker from './SpecialTeamPicker';
import { activeScoopTeam, nextScoopTeam, questionWinner } from './game/gameState';
import type { HostSnapshot, RemoteAction, SnapshotQuestion } from './remote/protocol';

// The host's phone screen. It renders a HostSnapshot and sends RemoteActions, and never
// works out game logic itself: whatever the TV says is what you see.
//
// Built for a phone held sideways. In portrait a CSS-only overlay asks for a rotation
// (see .host-rotate-overlay); everything keeps running underneath it.

function HostView(props: {
  snapshot: HostSnapshot;
  code: string;
  online: boolean; // false while the TV is out of reach: the connection dot shows it
  onAction: (action: RemoteAction) => void;
  onStartGame: () => void;
  onLeave: () => void;
}) {
  const { snapshot, code, online, onAction, onStartGame, onLeave } = props;
  const question = snapshot.question;
  const fullscreen = useFullscreen();

  return (
    <div className="host-view">
      <header className="host-topbar">
        <span
          className={'host-dot ' + (online ? 'host-dot-on' : 'host-dot-off')}
          role="img"
          aria-label={online ? 'Connected' : 'Reconnecting'}
        />
        <span className="host-code" aria-label="Room code">{code}</span>
        <Scores snapshot={snapshot} />
        {fullscreen.supported && (
          <button type="button" className="host-small-button" onClick={fullscreen.enter}>⛶ Full screen</button>
        )}
        <button type="button" className="host-small-button" onClick={onLeave}>Leave</button>
      </header>

      <main className="host-main">
        {snapshot.status === 'lobby' ? (
          <Lobby snapshot={snapshot} onStartGame={onStartGame} />
        ) : question ? (
          <QuestionPanel snapshot={snapshot} question={question} onAction={onAction} />
        ) : (
          <Board snapshot={snapshot} onAction={onAction} />
        )}
      </main>

      <div className="host-rotate-overlay" role="alert">
        <div className="host-rotate-icon" aria-hidden="true">🔄</div>
        <div>Rotate your phone</div>
        <div className="host-rotate-sub">The host view works sideways.</div>
      </div>
    </div>
  );
}

// ---- Top bar ----

function Scores(props: { snapshot: HostSnapshot }) {
  const { teams, scores, currentTeamTurn } = props.snapshot;
  return (
    <div className="host-scores" aria-label="Scores">
      {teams.map((team, i) => (
        <span key={i} className={'host-score' + (i === currentTeamTurn ? ' host-score-flag' : '')}>
          <span className="host-score-name">{team}</span>
          {' '}
          <b>{scores[i] ?? 0}</b>
          {i === currentTeamTurn && <span title="Has the flag"> 🏁</span>}
        </span>
      ))}
    </div>
  );
}

// ---- Lobby ----

function Lobby(props: { snapshot: HostSnapshot; onStartGame: () => void }) {
  const { snapshot, onStartGame } = props;
  return (
    <div className="host-center">
      <div className="host-big">🎄 You're the host</div>
      <div className="host-lobby-info">
        <div>{snapshot.setTitle}</div>
        <div>{snapshot.flowType === 'buzzer' ? 'Buzzer' : 'Round Robin'} · {snapshot.teams.join(', ')}</div>
      </div>
      <button type="button" className="host-action host-action-primary" onClick={onStartGame}>Start Game</button>
      <div className="host-hint">Or press Begin Game on the TV.</div>
    </div>
  );
}

// ---- Board ----

function Board(props: { snapshot: HostSnapshot; onAction: (action: RemoteAction) => void }) {
  const { snapshot, onAction } = props;
  const [pending, setPending] = useState<{ catI: number; rowI: number } | null>(null);

  // The board changed under an open confirmation (that cell got played, or a question
  // opened some other way): it no longer applies.
  const pendingCell = pending ? snapshot.board[pending.catI]?.cells[pending.rowI] : undefined;
  useEffect(() => {
    if (pending && (pendingCell === undefined || pendingCell.points === null)) setPending(null);
  }, [pending, pendingCell]);

  const rowCount = Math.max(0, ...snapshot.board.map(c => c.cells.length));
  const remaining = snapshot.board.reduce((n, c) => n + c.cells.filter(cell => cell.points !== null).length, 0);

  if (snapshot.board.length === 0 || remaining === 0) {
    return (
      <div className="host-center">
        <div className="host-big">{snapshot.board.length === 0 ? 'Waiting for the board…' : '🎉 That was the last question'}</div>
      </div>
    );
  }

  return (
    <div className="host-board-wrap">
      <div className="host-board" style={{ gridTemplateColumns: `repeat(${snapshot.board.length}, minmax(0, 1fr))` }}>
        {snapshot.board.map((cat, catI) => (
          <div key={'h' + catI} className="host-board-head" title={cat.name}>{cat.name}</div>
        ))}
        {Array.from({ length: rowCount }, (_, rowI) =>
          snapshot.board.map((cat, catI) => {
            const cell = cat.cells[rowI];
            if (!cell || cell.points === null) {
              return <div key={`${catI}-${rowI}`} className="host-cell host-cell-played" aria-hidden="true" />;
            }
            return (
              <button
                key={`${catI}-${rowI}`}
                type="button"
                className={'host-cell' + (cell.special ? ' host-cell-special-' + cell.special.toLowerCase() : '')}
                aria-label={`${cat.name} ${cell.points}${cell.special ? ' ' + cell.special : ''}`}
                onClick={() => setPending({ catI, rowI })}
              >
                {cell.points}
                {cell.special && <span className="host-cell-mark" aria-hidden="true">★</span>}
              </button>
            );
          })
        )}
      </div>

      {pending && pendingCell && pendingCell.points !== null && (
        <div className="host-confirm" role="dialog" aria-label="Open this question?">
          <div className="host-confirm-box">
            <div className="host-confirm-title">
              {snapshot.board[pending.catI].name} for {pendingCell.points}?
            </div>
            {pendingCell.special && (
              <div className={'host-badge host-badge-' + pendingCell.special.toLowerCase()}>{pendingCell.special} square</div>
            )}
            <div className="host-confirm-buttons">
              <button type="button" className="host-action" onClick={() => setPending(null)}>Cancel</button>
              <button
                type="button"
                className="host-action host-action-primary"
                onClick={() => {
                  onAction({ type: 'openQuestion', catI: pending.catI, rowI: pending.rowI });
                  setPending(null);
                }}
              >
                Open question
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Question ----

function QuestionPanel(props: {
  snapshot: HostSnapshot;
  question: SnapshotQuestion;
  onAction: (action: RemoteAction) => void;
}) {
  const { snapshot, question, onAction } = props;
  const { flow } = question;
  const { teams, scores } = snapshot;
  const isBuzzer = snapshot.flowType === 'buzzer';
  const winner = questionWinner(flow, snapshot);
  const points = snapshot.board[flow.categoryI]?.cells[flow.rowI]?.points ?? null;
  const categoryName = snapshot.board[flow.categoryI]?.name ?? '';
  const special = question.special;
  const specialLabel = special
    ? `${special} ${question.specialPoints != null ? (question.specialPoints > 0 ? '+' : '') + question.specialPoints : ''}`.trim()
    : null;

  const send = (action: RemoteAction) => () => onAction(action);
  const closeLabel = winner !== null ? 'Back to Board' : 'No Points - Back';

  return (
    <div className="host-question">
      <section className="host-qa" aria-label="Question and answer">
        <div className="host-qmeta">
          {categoryName}{points !== null && <>{' · '}<span className="host-qpoints">{points}</span></>}
          {specialLabel && <span className={'host-badge host-badge-' + special!.toLowerCase()}>{specialLabel}</span>}
        </div>
        {question.imgSrc && <img className="host-qimg" src={question.imgSrc} alt="" />}
        <div className="host-qtext">{question.text}</div>
        <div className="host-answer">
          <span className="host-answer-label">Answer</span>
          {question.answer}
        </div>
      </section>

      <section className="host-controls" aria-label="Controls">
        {flow.phase === 'special' ? (
          <>
            <div className="host-status">The {special} card is on the TV</div>
            <button type="button" className="host-action" onClick={send({ type: 'dismissSpecial' })}>Skip card</button>
          </>
        ) : isBuzzer ? (
          <>
            <div className="host-status">
              {winner !== null ? `✅ ${teams[winner]}${points !== null ? ` +${points}` : ''}` : 'Mark the answer'}
            </div>
            <div className="host-team-grid">
              {teams.map((team, i) => {
                const isWinner = winner === i;
                const isWrong = flow.buzzer.wrongTeams.includes(i);
                // One connected group: [team label][✅ correct][❌ wrong]. The name is only a label.
                return (
                  <div key={i} className="host-team-pair" role="group" aria-label={team}>
                    <span
                      className={'host-team-name' + (isWinner ? ' host-team-name-win' : '')}
                      style={isWrong && !isWinner ? { opacity: 0.55, textDecoration: 'line-through' } : undefined}
                    >
                      {team}
                    </span>
                    <button
                      type="button"
                      className={'host-team-btn host-team-correct' + (isWinner ? ' host-team-btn-on-win' : '')}
                      aria-label={`Award ${team}`}
                      title="Correct answer"
                      aria-pressed={isWinner}
                      onClick={send({ type: 'buzzAward', team: i })}
                    >
                      ✅
                    </button>
                    <button
                      type="button"
                      className={'host-team-btn host-team-wrong' + (isWrong ? ' host-team-btn-on-bad' : '')}
                      aria-label={`Mark ${team} wrong`}
                      title="Wrong answer"
                      aria-pressed={isWrong}
                      onClick={send({ type: 'buzzToggleWrong', team: i })}
                    >
                      ❌
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : flow.phase === 'asking' ? (
          <RoundRobinAsking snapshot={snapshot} question={question} onAction={onAction} />
        ) : (
          <div className="host-status">
            {winner !== null ? `✅ ${teams[winner]}${points !== null ? ` +${points}` : ''}` : 'Nobody scored'}
          </div>
        )}

        {flow.phase === 'answer' && special && winner !== null && (
          <SpecialTeamPicker
            compact
            teams={teams}
            teamScores={scores}
            answeredBy={winner}
            specialPoints={question.specialPoints}
            selected={flow.specialOtherTeam}
            onSelect={team => onAction({ type: 'pickSpecialTeam', team })}
          />
        )}

        <div className="host-footer-buttons">
          {flow.phase === 'asking' && (
            <button type="button" className="host-action" onClick={send({ type: 'revealAnswer' })}>Reveal Answer</button>
          )}
          <button type="button" className="host-action host-action-primary" onClick={send({ type: 'closeQuestion' })}>
            {closeLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

function RoundRobinAsking(props: {
  snapshot: HostSnapshot;
  question: SnapshotQuestion;
  onAction: (action: RemoteAction) => void;
}) {
  const { snapshot, question, onAction } = props;
  const { flow } = question;
  const up = activeScoopTeam(flow, snapshot.currentTeamTurn);
  const next = nextScoopTeam(flow);
  const scooping = flow.rr.scoopPos >= 0;
  return (
    <>
      <div className="host-status">
        <div>{scooping ? 'Scoop' : 'Up'}: <b>{snapshot.teams[up]}</b></div>
        <div className="host-status-sub">
          {next !== undefined ? `If wrong: scoop to ${snapshot.teams[next]}` : 'If wrong: nobody scores'}
        </div>
      </div>
      <div className="host-pair">
        <button type="button" className="host-action host-action-win" onClick={() => onAction({ type: 'rrCorrect' })}>✅ Correct</button>
        <button type="button" className="host-action host-action-bad" onClick={() => onAction({ type: 'rrIncorrect' })}>❌ Incorrect</button>
      </div>
    </>
  );
}

// ---- Full screen (best effort: Android Chrome yes, iPhone Safari no) ----

interface LockableOrientation { lock?: (orientation: string) => Promise<void> }

function useFullscreen(): { supported: boolean; enter: () => void } {
  const canFullscreen = () =>
    typeof document !== 'undefined' &&
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === 'function';
  const [isFullscreen, setIsFullscreen] = useState(() => typeof document !== 'undefined' && document.fullscreenElement != null);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  return {
    supported: canFullscreen() && !isFullscreen,
    enter: () => {
      void (async () => {
        try {
          await document.documentElement.requestFullscreen();
          await (screen.orientation as unknown as LockableOrientation | undefined)?.lock?.('landscape');
        } catch {
          // Refused or unsupported: the rotate overlay still does the job.
        }
      })();
    }
  };
}

export default HostView;
