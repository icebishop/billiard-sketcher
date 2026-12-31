import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { parseSimulationSection, withSimulation } from './serialize.js'

const keyArb = fc.string({ maxLength: 8 }).filter((k) => k !== 'simulation' && k !== '__proto__')

// Arbitrary diagram objects with version '1.0' and no `simulation` key.
const diagramArb = fc
  .dictionary(keyArb, fc.jsonValue(), { maxKeys: 8 })
  .map((rest) => ({ ...rest, version: '1.0' }))

const sectionArb = fc.record({ schema: fc.string(), n: fc.integer() })

describe('diagrams without a simulation section', () => {
  // Feature: sketcher-2d-simulation, Property 21: Diagrams without a simulation section are unaffected
  // **Validates: Requirements 12.3, 12.9**
  it('parse(undefined) is none and withSimulation(diagram, null) leaves the diagram unchanged', () => {
    expect(parseSimulationSection(undefined)).toEqual({ kind: 'none' })
    fc.assert(
      fc.property(diagramArb, (diagram) => {
        const copy = structuredClone(diagram) // keeps -0, unlike a JSON round trip
        expect(parseSimulationSection(diagram.simulation)).toEqual({ kind: 'none' })
        const out = withSimulation(diagram, null)
        expect(out).toEqual(diagram)
        expect(out).not.toHaveProperty('simulation')
        expect(diagram).toEqual(copy)
      }),
      { numRuns: 100 },
    )
  })

  it('with a section, only the simulation key is added', () => {
    fc.assert(
      fc.property(diagramArb, sectionArb, (diagram, section) => {
        const out = withSimulation(diagram, section)
        expect(out.simulation).toBe(section)
        const { simulation, ...rest } = out
        expect(rest).toEqual(diagram)
        expect(Object.keys(out).length).toBe(Object.keys(diagram).length + 1)
      }),
      { numRuns: 100 },
    )
  })
})

describe('stroke field', () => {
  // **Validates: Requirements 17.8**
  const base = () => ({
    schema: 1, cueBall: 'white', speed: 2,
    aim: { mode: 'auto', angleDeg: 0 }, strike: 0, spin: { x: 0, y: 0 },
    result: { valid: true, cushionCount: 3, duration: 5, reason: null },
    kernelVersion: 'v', kernelBuild: 'b',
  })
  it('missing stroke loads as follow', () => {
    expect(parseSimulationSection(base()).setup.stroke).toBe('follow')
  })
  it('keeps a held stroke', () => {
    expect(parseSimulationSection({ ...base(), stroke: 'held' }).setup.stroke).toBe('held')
  })
  it('rejects an unknown stroke', () => {
    expect(parseSimulationSection({ ...base(), stroke: 'x' }).kind).toBe('invalid')
    expect(parseSimulationSection({ ...base(), stroke: null }).kind).toBe('invalid')
  })
  it('rejects a speed outside the stroke range', () => {
    expect(parseSimulationSection({ ...base(), stroke: 'held', speed: 5 }).kind).toBe('invalid')
    expect(parseSimulationSection({ ...base(), stroke: 'follow', speed: 5 }).kind).toBe('ok')
  })
})
