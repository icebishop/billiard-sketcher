import React, { useState, useEffect, useSyncExternalStore } from 'react';
import { Play, Pause, Loader2, RotateCcw, Trash2, Download, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { MESSAGES } from '../simulation/messages.js';
import {
  speedText,
  speedSliderModel,
  strokeModel,
  simulateButtonModel,
  resultModel,
  errorText,
  kernelVersionText,
  formatNumber,
  playbackModel,
  convertModel,
  saveVideoModel,
} from '../simulation/panelModel.js';

/* ═══════════════════════════════════════════════════════════════
   SimulationPanel — sidebar card to run the physics simulation.
   `simulation` is the object returned by useSimulation().
═══════════════════════════════════════════════════════════════ */
const labelStyle = { fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 500 };
const inputStyle = {
  background: 'rgba(15, 23, 42, 0.8)',
  border: '1px solid var(--border)',
  borderRadius: 5,
  padding: '4px 8px',
  color: 'var(--text)',
  fontSize: 11,
  fontFamily: "'SF Mono', monospace",
};

const PHONE_QUERY = '(max-width: 600px)';
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(PHONE_QUERY).matches;

/** True while the viewport is 600 px wide or less. */
function usePhone() {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = (e) => setPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return phone;
}

const noopSubscribe = () => () => {};
const idlePlayback = { time: 0, duration: 0, speed: 1, playing: false };

/** Replay row: play/pause, speed buttons, timeline slider and time text. Reads only the playback store. */
function ReplayControls({ store, saveVideo, exportState, onSaveVideo }) {
  const state = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.getState : () => idlePlayback,
  );
  const pb = playbackModel(state);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => store.dispatch({ type: state.playing ? 'pause' : 'play' })}
          aria-label={pb.playLabel}
          style={{ justifyContent: 'center', gap: 5, padding: '6px 10px', fontSize: 12, minHeight: 44, minWidth: 44 }}
        >
          {state.playing ? <Pause size={14} /> : <Play size={14} />}
          {pb.playLabel}
        </button>
        <div role="group" aria-label={MESSAGES.playbackSpeedLabel} style={{ display: 'flex', gap: 4, flex: 1 }}>
          {pb.speeds.map((s) => (
            <button
              key={s.value}
              type="button"
              className="btn-secondary"
              aria-pressed={s.active}
              onClick={() => store.dispatch({ type: 'setSpeed', speed: s.value })}
              style={{
                flex: 1, justifyContent: 'center', padding: '6px 4px', fontSize: 12, minHeight: 44, minWidth: 44,
                border: s.active ? '1px solid var(--sky-light)' : undefined,
                background: s.active ? 'var(--bg-active)' : undefined,
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <input
        type="range"
        aria-label={MESSAGES.timeline}
        min={0}
        max={pb.sliderMax}
        step="any"
        value={state.time}
        onChange={(e) => store.dispatch({ type: 'seek', time: Number(e.target.value) })}
        className="sim-range"
        style={{ width: '100%', minHeight: 44, accentColor: 'var(--sky)', cursor: 'pointer' }}
      />
      <span style={{ ...labelStyle, color: 'var(--text)', fontFamily: "'SF Mono', monospace", textAlign: 'center' }}>
        {pb.timeText}
      </span>
      <button
        type="button"
        className="btn-secondary"
        disabled={saveVideo.disabled}
        onClick={onSaveVideo}
        style={{
          justifyContent: 'center', padding: '6px 10px', fontSize: 12, minHeight: 44,
          opacity: saveVideo.disabled ? 0.6 : 1, cursor: saveVideo.disabled ? 'not-allowed' : 'pointer',
        }}
      >
        {exportState?.running ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
        {saveVideo.label}
      </button>
      {saveVideo.hint && <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{saveVideo.hint}</span>}
      {exportState?.running && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <progress
            max={exportState.total || 1}
            value={exportState.done}
            aria-label={MESSAGES.saveVideo}
            style={{ width: '100%' }}
          />
          <span role="status" style={{ ...labelStyle, textAlign: 'center' }}>
            {MESSAGES.frameProgress(exportState.done, exportState.total)}
          </span>
        </div>
      )}
      {!exportState?.running && exportState?.message && (
        <span
          role={exportState.message === MESSAGES.saveVideoError ? 'alert' : 'status'}
          style={{ fontSize: 11, color: exportState.message === MESSAGES.saveVideoError ? '#fca5a5' : 'var(--amber)' }}
        >
          {exportState.message}
        </span>
      )}
    </div>
  );
}

export default function SimulationPanel({ simulation, addLine, exportState, onSaveVideo }) {
  const {
    status, cueBall, speed, stroke, aim, useLine, compensateSquirt, noLine, cushionFirst, setup, result, savedResult, stale, error, warning,
    setCueBall, setSpeed, setStroke, setAim, setUseLine, setCompensateSquirt, simulate, retry, clear, playbackStore,
    selectedBall, setSelectedBall, convert,
  } = simulation;

  const phone = usePhone();
  // Starts collapsed on phones. Once the user toggles, their choice wins until the viewport class changes.
  const [userOpen, setUserOpen] = useState(null);
  useEffect(() => { setUserOpen(null); }, [phone]);
  const open = userOpen ?? !phone;

  const button = simulateButtonModel(status);
  const autoAimNote = Boolean(noLine); // informational only, never blocks Simular
  const exporting = Boolean(exportState?.running);
  const simDisabled = button.disabled || exporting;
  const saveVideo = saveVideoModel({ result, stale, exporting });
  const busy = status === 'loading' || status === 'running';
  const model = resultModel(result, stale);
  const slider = speedSliderModel(stroke);
  const strokeView = strokeModel(stroke);
  const saved = !result && savedResult ? resultModel({ judgement: savedResult, duration: savedResult.duration ?? 0 }) : null;
  const errMsg = errorText(error);
  const versionLine = result ? kernelVersionText(result.kernelVersion) : null;
  const conv = convertModel(result, selectedBall);
  const derivedAngle = setup?.aim?.angleDeg ?? 0;

  const handleManualToggle = (checked) => {
    // Start the manual angle from the currently derived angle.
    setAim(checked ? { mode: 'manual', angleDeg: Number(derivedAngle.toFixed(1)) } : { mode: 'auto' });
  };

  const handleAngle = (value) => {
    const n = Number(value);
    if (Number.isFinite(n)) setAim({ angleDeg: Math.max(-360, Math.min(360, n)) });
  };

  return (
    <div
      className="glass-panel sim-panel"
      style={{ margin: '0 10px', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <h3 style={{ margin: 0 }}>
        <button
          type="button"
          className="sim-panel-header"
          aria-expanded={open}
          aria-controls="sim-panel-body"
          onClick={() => phone && setUserOpen(!open)}
          style={{
            display: 'flex', alignItems: 'center', gap: 7, width: '100%', padding: 0,
            background: 'none', border: 'none', fontFamily: 'inherit',
            fontSize: 12.5, fontWeight: 600, color: 'var(--text)',
            cursor: phone ? 'pointer' : 'default',
          }}
        >
          <Play size={14} color="var(--sky-light)" />
          {MESSAGES.title}
          {phone && (open ? <ChevronUp size={16} style={{ marginLeft: 'auto' }} /> : <ChevronDown size={16} style={{ marginLeft: 'auto' }} />)}
        </button>
      </h3>
      <div id="sim-panel-body" hidden={!open} style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>

      {/* Stroke */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={labelStyle}>{MESSAGES.strokeLabel}</span>
        <div role="group" aria-label={MESSAGES.strokeLabel} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {strokeView.options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setStroke(o.value)}
              aria-pressed={o.active}
              className="btn-secondary"
              style={{
                justifyContent: 'center', padding: '6px 8px', fontSize: 12, minHeight: 44, minWidth: 44,
                border: o.active ? '1px solid var(--sky-light)' : undefined,
                background: o.active ? 'var(--bg-active)' : undefined,
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
        <span style={{ ...labelStyle, fontSize: 10.5 }}>{strokeView.description}</span>
      </div>
      {/* Speed */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <label htmlFor="sim-speed" style={labelStyle}>{MESSAGES.speedLabel}</label>
          <span style={{ ...labelStyle, color: 'var(--text)', fontFamily: "'SF Mono', monospace" }}>{speedText(speed)}</span>
        </div>
        <input
          id="sim-speed"
          type="range"
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="sim-range"
          style={{ width: '100%', accentColor: 'var(--sky)', cursor: 'pointer' }}
        />
      </div>

      {/* Cue ball */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={labelStyle}>{MESSAGES.cueBallLabel}</span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {Object.entries(MESSAGES.cueBallOptions).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCueBall(key)}
              aria-pressed={cueBall === key}
              className="btn-secondary"
              style={{
                justifyContent: 'center', padding: '6px 8px', fontSize: 12,
                border: cueBall === key ? '1px solid var(--sky-light)' : undefined,
                background: cueBall === key ? 'var(--bg-active)' : undefined,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Aim */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="sim-check" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={aim.mode === 'manual'}
            onChange={(e) => handleManualToggle(e.target.checked)}
            style={{ accentColor: 'var(--sky)', cursor: 'pointer' }}
          />
          {MESSAGES.manualAim}
        </label>
        <label className="sim-check" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(useLine)}
            onChange={(e) => setUseLine(e.target.checked)}
            style={{ accentColor: 'var(--sky)', cursor: 'pointer' }}
          />
          {MESSAGES.useLine}
        </label>
        <label className="sim-check" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(compensateSquirt)}
            onChange={(e) => setCompensateSquirt(e.target.checked)}
            style={{ accentColor: 'var(--sky)', cursor: 'pointer' }}
          />
          {MESSAGES.compensateSquirt}
        </label>
        {autoAimNote && (
          <span role="status" style={{ ...labelStyle }}>{MESSAGES.noLineHint}</span>
        )}
        {cushionFirst && (
          <span role="status" style={labelStyle}>{MESSAGES.cushionFirstNote}</span>
        )}
        {aim.mode === 'manual' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label htmlFor="sim-angle" style={labelStyle}>{MESSAGES.aimAngleLabel}</label>
            <input
              id="sim-angle"
              type="number"
              inputMode="decimal"
              min={-360}
              max={360}
              step={0.1}
              value={aim.angleDeg}
              onChange={(e) => handleAngle(e.target.value)}
              className="sim-input"
              style={{ ...inputStyle, width: 80 }}
            />
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={labelStyle}>{MESSAGES.derivedAimLabel}</span>
            <span style={{ ...labelStyle, color: 'var(--text)', fontFamily: "'SF Mono', monospace" }}>
              {formatNumber(derivedAngle)}°
            </span>
          </div>
        )}
      </div>

      {/* Simulate */}
      <button
        type="button"
        onClick={simulate}
        disabled={simDisabled}
        className="btn-primary"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          padding: '7px 10px', fontSize: 12, fontWeight: 700,
          opacity: simDisabled ? 0.6 : 1,
          cursor: simDisabled ? 'not-allowed' : 'pointer',
        }}
      >
        {busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
        {button.label}
      </button>

      {/* Error */}
      {errMsg && (
        <div
          role="alert"
          style={{
            display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.35)',
            fontSize: 11, color: '#fca5a5',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
            {errMsg}
          </span>
          {button.showRetry && (
            <button
              type="button"
              onClick={retry}
              className="btn-secondary"
              style={{ justifyContent: 'center', padding: '5px 8px', fontSize: 11.5 }}
            >
              <RotateCcw size={12} />
              {MESSAGES.retry}
            </button>
          )}
        </div>
      )}

      {warning && (
        <p style={{ fontSize: 10.5, color: 'var(--amber)', lineHeight: 1.4 }}>{warning}</p>
      )}

      {/* Result */}
      {(model || saved) && (
        <div
          style={{
            display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 10px', borderRadius: 8,
            background: 'rgba(0, 0, 0, 0.25)', border: '1px solid var(--border)',
            opacity: stale ? 0.7 : 1,
          }}
        >
          {(() => {
            const m = model || saved;
            return (
              <>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: m.valid ? '#4ade80' : '#f87171' }}>
                  {MESSAGES.judgementLabel}: {m.judgementText}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text)' }}>{m.cushionsText}</span>
                {model && <span style={{ fontSize: 11, color: 'var(--text)' }}>{m.durationText}</span>}
                {model && m.squirtText && <span style={{ fontSize: 11, color: 'var(--text)' }}>{m.squirtText}</span>}
                {m.reasonText && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.reasonText}</span>}
              </>
            );
          })()}
          {model?.staleText && (
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--amber)' }}>{model.staleText}</span>
          )}
          {versionLine && (
            <span style={{ fontSize: 10, color: 'var(--text-subtle)', fontFamily: "'SF Mono', monospace" }}>
              {versionLine}
            </span>
          )}
        </div>
      )}

      {result && playbackStore && <ReplayControls store={playbackStore} saveVideo={saveVideo} exportState={exportState} onSaveVideo={onSaveVideo} />}
      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div role="group" aria-label={MESSAGES.convertToLine} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
            {Object.entries(MESSAGES.ballNames).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="btn-secondary"
                aria-pressed={selectedBall === key}
                onClick={() => setSelectedBall(key)}
                style={{
                  justifyContent: 'center', padding: '6px 4px', fontSize: 12, minHeight: 44,
                  border: selectedBall === key ? '1px solid var(--sky-light)' : undefined,
                  background: selectedBall === key ? 'var(--bg-active)' : undefined,
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={conv.disabled}
            onClick={() => convert(selectedBall, addLine)}
            style={{
              justifyContent: 'center', padding: '6px 10px', fontSize: 12, minHeight: 44,
              opacity: conv.disabled ? 0.6 : 1, cursor: conv.disabled ? 'not-allowed' : 'pointer',
            }}
          >
            {conv.label}
          </button>
          {conv.hint && <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{conv.hint}</span>}
        </div>
      )}
      {(result || error || savedResult) && (
        <button
          type="button"
          onClick={clear}
          className="btn-secondary"
          style={{ justifyContent: 'center', padding: '6px 10px', fontSize: 12 }}
        >
          <Trash2 size={13} />
          {MESSAGES.clear}
        </button>
      )}
      </div>
    </div>
  );
}
