import React, { useEffect, useRef, useState } from 'react';
import './App.css';
import QuestionSetPicker from './QuestionSetPicker';
import Teams from './Teams';
import HostLobby from './HostLobby';
import type { DisplayRemote } from './remote/useDisplayRemote';
import { buildSnapshot } from './remote/snapshot';
import { FLOW_TYPES, GameConfig, GameFlowType } from './GameConfig';
import { getQuestionSet } from './QuestionSets';

const STEP_TITLES = ['Question Set', 'Teams', 'Game Flow'];

export function nextTeam(first: number, teams: string[]): number {
  if (teams.length < 2) return 0;
  return (first + 1) % teams.length;
}

function StepDots(props: { step: number; onJump: (step: number) => void }) {
  return (
    <div className="wizard-dots" aria-label={`Step ${props.step + 1} of ${STEP_TITLES.length}`}>
      {STEP_TITLES.map((title, i) => {
        const state = i === props.step ? 'current' : i < props.step ? 'done' : 'upcoming';
        return (
          <span
            key={i}
            title={title}
            data-testid="wizard-dot"
            className={'dot dot-' + state}
            onClick={() => {
              if (i < props.step) props.onJump(i);
            }}
          />
        );
      })}
    </div>
  );
}

function GameConfigStep(props: {
  flowType: GameFlowType;
  onChange: (flowType: GameFlowType) => void;
  summary: string;
}) {
  return (
    <div className="App-flex-v-small" style={{ width: '100%' }}>
      <div className="card-grid card-grid-narrow" role="radiogroup" aria-label="Game flow">
        {FLOW_TYPES.map((flow) => {
          const selected = flow.id === props.flowType;
          return (
            <div
              key={flow.id}
              className={
                'select-card' + (selected ? ' selected' : '') + (flow.available ? '' : ' disabled')
              }
              role="radio"
              aria-checked={selected}
              aria-disabled={!flow.available}
              tabIndex={flow.available ? 0 : -1}
              onClick={() => {
                if (flow.available) props.onChange(flow.id);
              }}
              onKeyDown={(ev) => {
                if (flow.available && (ev.key === 'Enter' || ev.key === ' ')) {
                  ev.preventDefault();
                  props.onChange(flow.id);
                }
              }}
            >
              {selected && <span className="select-card-banner" aria-hidden="true">Selected</span>}
              <div className="select-card-title">{flow.label}</div>
              <div className="select-card-subtitle">
                {flow.available ? flow.description : 'Coming soon'}
              </div>
            </div>
          );
        })}
      </div>
      <div className="wizard-summary">{props.summary}</div>
    </div>
  );
}

// Host mode, when the app offers it. `remote` is null until the room for step 3 is open;
// `open` and `close` must keep their identity between renders.
export interface WizardHost {
  remote: DisplayRemote | null;
  open: () => void;
  close: () => void;
}

function NewGameWizard(props: {
  initialConfig: GameConfig;
  // remoteCode is only passed when a host's phone is connected at the start.
  onStart: (config: GameConfig, teams: string[], initialCurrentTeam: number, initialNextTeam: number, remoteCode?: string) => void;
  onCancel: () => void;
  host?: WizardHost;
}) {
  const [step, setStep] = useState(0);
  const [questionSetId, setQuestionSetId] = useState<string | null>(props.initialConfig.questionSetId);
  const [teams, setTeams] = useState<string[]>(['Team 1', 'Team 2']);
  const [firstTeam, setFirstTeam] = useState(0);
  const initialFlow = FLOW_TYPES.find((f) => f.id === props.initialConfig.flowType && f.available);
  const [flowType, setFlowType] = useState<GameFlowType>(initialFlow ? initialFlow.id : 'roundRobin');

  const canAdvance = step === 0 ? questionSetId != null : step === 1 ? teams.length >= 2 : true;
  const isLast = step === STEP_TITLES.length - 1;
  const host = props.host;
  const remote = host?.remote ?? null;

  // The room is only open while the host step is showing.
  const openHost = host?.open;
  const closeHost = host?.close;
  useEffect(() => {
    if (!isLast || !openHost) return;
    openHost();
    return closeHost;
  }, [isLast, openHost, closeHost]);

  // Keep the phone's lobby view current as the choices change.
  const sendSnapshot = remote?.sendSnapshot;
  useEffect(() => {
    if (!isLast || !sendSnapshot || questionSetId == null) return;
    sendSnapshot(buildSnapshot({ status: 'lobby', teams, config: { questionSetId, flowType } }));
  }, [isLast, sendSnapshot, teams, questionSetId, flowType]);

  // withHost: hand the game to the connected phone. Otherwise play on this screen.
  const begin = (withHost: boolean) => {
    if (questionSetId == null || teams.length < 2) return;
    const config = { questionSetId, flowType };
    const next = nextTeam(firstTeam, teams);
    if (withHost && remote && remote.isConnected()) {
      props.onStart(config, teams, firstTeam, next, remote.code);
    } else {
      props.onStart(config, teams, firstTeam, next);
    }
  };

  // The phone can start the game too. It's connected by definition when it asks.
  const beginRef = useRef(begin);
  beginRef.current = begin;
  const onStartGame = remote?.onStartGame;
  useEffect(() => {
    if (!isLast || !onStartGame) return;
    return onStartGame(() => beginRef.current(true));
  }, [isLast, onStartGame]);

  const summary =
    questionSetId != null ? `${getQuestionSet(questionSetId).title} · ${teams.length} teams` : '';

  return (
    <div className="App-flex-v wizard">
      <img src="/qqlogo.png" className="logo-tiny" />
      <StepDots step={step} onJump={setStep} />
      <h2 className="wizard-step-title">{step === 2 && host ? 'Game Flow & Host' : STEP_TITLES[step]}</h2>
      <div className="wizard-body">
        {step === 0 && <QuestionSetPicker selectedId={questionSetId} onSelect={setQuestionSetId} />}
        {step === 1 && (
          <Teams
            teams={teams}
            firstTeam={firstTeam}
            onChange={(t, f) => {
              setTeams(t);
              setFirstTeam(f);
            }}
          />
        )}
        {step === 2 && <GameConfigStep flowType={flowType} onChange={setFlowType} summary={summary} />}
        {step === 2 && host && (
          <HostLobby
            code={remote?.code ?? null}
            status={remote?.hostStatus ?? 'waiting'}
            error={remote?.error ?? null}
          />
        )}
      </div>
      <div className="App-flex-h wizard-footer">
        <button type="button" onClick={() => (step === 0 ? props.onCancel() : setStep(step - 1))}>
          {step === 0 ? 'Menu' : 'Back'}
        </button>
        {isLast && host && (
          <button type="button" disabled={!canAdvance} onClick={() => begin(false)}>
            Play on this screen
          </button>
        )}
        <button
          type="button"
          className="wizard-primary"
          disabled={!canAdvance}
          onClick={() => (isLast ? begin(true) : setStep(step + 1))}
        >
          {isLast ? 'Begin Game' : 'Next'}
        </button>
      </div>
    </div>
  );
}

export default NewGameWizard;
