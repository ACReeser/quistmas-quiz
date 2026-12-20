import { GameConfig } from '../GameConfig';
import { getQuestionSet } from '../QuestionSets';
import { IGameState, questionRow } from '../game/gameState';
import type { HostSnapshot } from './protocol';

// Builds what the host's phone renders. Includes the answer and the special squares,
// so it must only ever be sent to the host peer, never shown on the TV.
export function buildSnapshot(args: {
  status: HostSnapshot['status'];
  teams: string[];
  config: GameConfig;
  game?: IGameState; // absent in the lobby, before a game exists
}): HostSnapshot {
  const { status, teams, config, game } = args;
  const snapshot: HostSnapshot = {
    status,
    teams,
    scores: game ? game.pointSum : teams.map(() => 0),
    currentTeamTurn: game ? game.currentTeamTurn : 0,
    nextTeamTurn: game ? game.nextTeamTurn : (teams.length > 1 ? 1 : 0),
    flowType: config.flowType,
    setTitle: getQuestionSet(config.questionSetId).title,
    board: game
      ? game.categories.map(cat => ({
          name: cat.name,
          cells: cat.rows.map(row => ({
            points: row.points,
            ...(row.special != null ? { special: row.special } : {})
          }))
        }))
      : []
  };

  const row = game ? questionRow(game) : undefined;
  if (game?.question && row) {
    snapshot.question = {
      text: row.question,
      answer: row.answer,
      size: row.size,
      ...(row.imgSrc != null ? { imgSrc: row.imgSrc } : {}),
      ...(row.special != null ? { special: row.special } : {}),
      ...(row.specialPoints != null ? { specialPoints: row.specialPoints } : {}),
      flow: game.question
    };
  }
  return snapshot;
}
