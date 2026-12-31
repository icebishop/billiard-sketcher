import { describe, it, expect } from 'vitest'
import { PANEL_DEFAULTS, speedSliderModel, strokeModel, simulateButtonModel, resultModel, reasonText, squirtText, saveVideoModel } from './panelModel.js'
import { PLAYBACK_SPEEDS } from './playback.js'

describe('simulateButtonModel', () => {
  // **Validates: Requirements 1.3, 6.5, 6.6**
  it('idle: "Simular" enabled', () => {
    expect(simulateButtonModel('idle')).toEqual({ label: 'Simular', disabled: false, showRetry: false })
  })
  it('loading: loading label, disabled', () => {
    expect(simulateButtonModel('loading')).toEqual({
      label: 'Cargando motor de física…',
      disabled: true,
      showRetry: false,
    })
  })
  it('running: running label, disabled', () => {
    expect(simulateButtonModel('running')).toEqual({
      label: 'Simulando…',
      disabled: true,
      showRetry: false,
    })
  })
  it('error: enabled with retry', () => {
    expect(simulateButtonModel('error')).toEqual({ label: 'Simular', disabled: false, showRetry: true })
  })
})

describe('PANEL_DEFAULTS', () => {
  // **Validates: Requirements 4.1, 4.3, 5.3, 9.2**
  it('has the specified defaults', () => {
    expect(PANEL_DEFAULTS.speed).toBe(3)
    expect(PANEL_DEFAULTS.speedMin).toBe(0.5)
    expect(PANEL_DEFAULTS.speedMax).toBe(10)
    expect(PANEL_DEFAULTS.speedStep).toBe(0.1)
    expect(PANEL_DEFAULTS.cueBall).toBe('white')
    expect(PANEL_DEFAULTS.playbackSpeed).toBe(1)
    expect(PANEL_DEFAULTS.playbackSpeeds).toEqual(PLAYBACK_SPEEDS)
  })
})

describe('result texts', () => {
  // **Validates: Requirements 8.3, 9.2**
  it('shows "Válida" and "No válida"', () => {
    const base = { duration: 2, judgement: { cushionCount: 3 } }
    expect(resultModel({ ...base, judgement: { valid: true, cushionCount: 3 } }).judgementText).toBe('Válida')
    expect(
      resultModel({ ...base, judgement: { valid: false, cushionCount: 1, reason: 'fewCushions' } })
        .judgementText,
    ).toBe('No válida')
  })
  it('shows "Solo 2 bandas" for fewCushions', () => {
    expect(reasonText({ valid: false, reason: 'fewCushions', cushionCount: 2 })).toBe('Solo 2 bandas')
  })
  it('shows stale label only when stale', () => {
    const result = { duration: 2, judgement: { valid: true, cushionCount: 3 } }
    expect(resultModel(result, true).staleText).toBe('Resultado desactualizado')
    expect(resultModel(result, false).staleText).toBeNull()
  })
})

describe('squirtText', () => {
  // **Validates: Requirements 16.6**
  it('shows the compensated angle with a decimal comma, and nothing when it is 0', () => {
    expect(squirtText(0.84)).toBe('Desviación compensada: 0,8°')
    expect(squirtText(-0.84)).toBe('Desviación compensada: 0,8°')
    expect(squirtText(0)).toBeNull()
    expect(squirtText(undefined)).toBeNull()
  })
})

describe('stroke selector and speed slider', () => {
  // **Validates: Requirements 17.1, 17.2, 17.6**
  it('slider follows the stroke range', () => {
    expect(speedSliderModel('follow')).toEqual({ min: 0.5, max: 10, step: 0.1 })
    expect(speedSliderModel('held')).toEqual({ min: 0.5, max: 3, step: 0.1 })
    expect(PANEL_DEFAULTS.stroke).toBe('follow')
  })
  it('marks the active stroke and gives its description', () => {
    const m = strokeModel('follow')
    expect(m.options.map((o) => [o.label, o.active])).toEqual([['Alargado', true], ['Sostenido', false]])
    expect(m.description).toBe('Alargado: el taco acompaña la bola; distancia y efecto en bandas')
    expect(strokeModel('held').description).toBe('Sostenido: recorrido corto del taco; control de velocidad en tiros cortos')
  })
})

describe('saveVideoModel', () => {
  // **Validates: Requirements 18.1, 18.4, 18.7**
  const result = { duration: 3 }
  it('no result: disabled without hint', () => {
    expect(saveVideoModel({ result: null, stale: false, exporting: false })).toEqual({ label: 'Guardar MP4', disabled: true, hint: null })
  })
  it('fresh result: enabled', () => {
    expect(saveVideoModel({ result, stale: false, exporting: false })).toEqual({ label: 'Guardar MP4', disabled: false, hint: null })
  })
  it('stale result: disabled with hint', () => {
    expect(saveVideoModel({ result, stale: true, exporting: false })).toEqual({
      label: 'Guardar MP4', disabled: true, hint: 'Simula de nuevo para guardar',
    })
  })
  it('exporting: disabled', () => {
    expect(saveVideoModel({ result, stale: false, exporting: true }).disabled).toBe(true)
  })
})
