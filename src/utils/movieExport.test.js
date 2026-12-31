import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { pickAvcCodec, exportMovieWebM, exportSimulationVideo, forEachMovieFrame, SimulationRenderError } from './movieExport.js';
import { simulationFrameTimes } from '../simulation/movieFrames.js';

// The real muxer rejects fake chunks; Requirement 18 only needs the frame flow.
vi.mock('mp4-muxer', () => ({
  ArrayBufferTarget: class { buffer = new ArrayBuffer(8); },
  Muxer: class {
    constructor(opts) { this.target = opts.target; }
    addVideoChunk() {}
    finalize() {}
  },
}));

/** Minimal browser stubs so the exporter can run in the node environment. */
const encodeCalls = { count: 0 };

function stubBrowser({ webCodecs }) {
  const downloads = [];
  encodeCalls.count = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }));
  const canvasStub = () => ({
    width: 0, height: 0, style: {}, captureStream: () => ({}),
    getContext: () => ({ clearRect() {}, drawImage() {} }),
  });
  vi.stubGlobal('Image', class {
    set src(v) { this._src = v; queueMicrotask(() => this.onload && this.onload()); }
    get naturalWidth() { return 100; }
    get naturalHeight() { return 50; }
  });
  vi.stubGlobal('document', {
    createElement: (tag) => (tag === 'canvas' ? canvasStub() : {
      click() { downloads.push(this.download); },
    }),
    body: { appendChild() {}, removeChild() {} },
  });
  if (webCodecs) {
    vi.stubGlobal('VideoEncoder', class {
      static isConfigSupported = async () => ({ supported: true });
      configure() {}
      encode() { encodeCalls.count += 1; }
      async flush() {}
    });
    vi.stubGlobal('VideoFrame', class { close() {} });
  }
  return downloads;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const still = () => ({ dataUrl: 'data:image/png;base64,AAA', seconds: 1, width: 100, height: 50 });

describe('movie export with simulation', () => {
  it('raises SimulationRenderError when drawFrame throws and leaves the frames unchanged', async () => {
    stubBrowser({ webCodecs: true });
    const frames = [still(), still()];
    const snapshot = JSON.parse(JSON.stringify(frames));
    const drawFrame = vi.fn(() => { throw new Error('boom'); });
    const items = [...frames, { kind: 'simulation', duration: 1, speed: 1, width: 100, height: 50, drawFrame }];

    await expect(exportMovieWebM(items)).rejects.toBeInstanceOf(SimulationRenderError);
    await expect(exportMovieWebM(items)).rejects.toThrow('No se pudo generar la animación');
    expect(drawFrame).toHaveBeenCalled();
    expect(frames).toEqual(snapshot);
  });

  it('forEachMovieFrame wraps drawFrame errors and keeps the still items intact', async () => {
    const frames = [still()];
    const snapshot = JSON.parse(JSON.stringify(frames));
    const items = [...frames, { kind: 'simulation', duration: 1, speed: 1, drawFrame: () => { throw new Error('x'); } }];
    const seen = [];
    await expect(forEachMovieFrame(items, ['img', null], (s) => { seen.push(s); })).rejects.toBeInstanceOf(SimulationRenderError);
    expect(seen.every(s => s === 'img')).toBe(true);
    expect(frames).toEqual(snapshot);
  });

  it('uses the old path (no drawFrame, per-frame PNG fallback) when no simulation item exists', async () => {
    const downloads = stubBrowser({ webCodecs: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await exportMovieWebM([still(), still()]);
    expect(downloads).toEqual(['billiard-movie-frame-01.png', 'billiard-movie-frame-02.png']);
  });
});

describe('shared simulation overlay', () => {
  it('canvas and hdRender import drawSimulationOverlay from the same module', () => {
    const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
    const spec = (src) => src.match(/import \{[^}]*drawSimulationOverlay[^}]*\} from '([^']+)'/)?.[1];
    const norm = (s) => s.replace(/\.js$/, '').split('/').pop();
    const canvasSrc = spec(read('../components/TableCanvas.jsx'));
    const hdSrc = spec(read('./hdRender.js'));
    expect(canvasSrc).toBeTruthy();
    expect(hdSrc).toBeTruthy();
    expect(norm(canvasSrc)).toBe('drawOverlay');
    expect(norm(hdSrc)).toBe('drawOverlay');
    expect(canvasSrc.startsWith('../simulation/')).toBe(true);
    expect(hdSrc.startsWith('../simulation/')).toBe(true);
  });
});

describe('exportSimulationVideo (Requirement 18)', () => {
  const simItem = (duration, speed, drawFrame = () => ({})) =>
    ({ kind: 'simulation', duration, speed, width: 100, height: 50, drawFrame });

  it('encodes one frame per simulation time and downloads an .mp4', async () => {
    const downloads = stubBrowser({ webCodecs: true });
    const drawFrame = vi.fn(() => ({}));
    const item = simItem(1.5, 2, drawFrame);
    const expected = simulationFrameTimes(1.5, 2).length;

    const result = await exportSimulationVideo(item);

    expect(result).toEqual({ format: 'mp4' });
    expect(expected).toBeGreaterThan(0);
    expect(encodeCalls.count).toBe(expected);
    expect(drawFrame).toHaveBeenCalledTimes(expected);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toMatch(/^billiard-simulacion-\d+\.mp4$/);
  });

  it('falls back to WebM via MediaRecorder when WebCodecs is missing', async () => {
    const downloads = stubBrowser({ webCodecs: false });
    vi.stubGlobal('HTMLCanvasElement', function HTMLCanvasElement() {});
    HTMLCanvasElement.prototype.captureStream = () => ({});
    vi.stubGlobal('MediaRecorder', class {
      static isTypeSupported = () => true;
      constructor() { this.state = 'inactive'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop && this.onstop()); }
    });

    const result = await exportSimulationVideo(simItem(0.2, 1));

    expect(result).toEqual({ format: 'webm' });
    expect(encodeCalls.count).toBe(0);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toMatch(/^billiard-simulacion-\d+\.webm$/);
  });

  it('exportSimulationVideo falls back to WebM when no H.264 config is supported', async () => {
    const downloads = stubBrowser({ webCodecs: true });
    VideoEncoder.isConfigSupported = async () => ({ supported: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('HTMLCanvasElement', function HTMLCanvasElement() {});
    HTMLCanvasElement.prototype.captureStream = () => ({});
    vi.stubGlobal('MediaRecorder', class {
      static isTypeSupported = () => true;
      constructor() { this.state = 'inactive'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop && this.onstop()); }
    });
    const result = await exportSimulationVideo(simItem(0.2, 1));
    expect(result).toEqual({ format: 'webm' });
    expect(downloads[0]).toMatch(/\.webm$/);
  });
  it('rejects with "No video encoder available" when no encoder exists', async () => {
    const downloads = stubBrowser({ webCodecs: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(exportSimulationVideo(simItem(0.2, 1))).rejects.toThrow('No video encoder available');
    expect(downloads).toHaveLength(0);
  });

  it('rejects with SimulationRenderError when drawFrame throws and downloads nothing', async () => {
    const downloads = stubBrowser({ webCodecs: true });
    const item = simItem(1, 1, () => { throw new Error('boom'); });
    await expect(exportSimulationVideo(item)).rejects.toBeInstanceOf(SimulationRenderError);
    expect(downloads).toHaveLength(0);
  });
});

describe('pickAvcCodec', () => {
  const fake = (supportedCodecs) => vi.stubGlobal('VideoEncoder', {
    isConfigSupported: async ({ codec }) => ({ supported: supportedCodecs.includes(codec) }),
  });
  it('picks High 4.0 when supported at 1080p', async () => {
    fake(['avc1.640028', 'avc1.42001f']);
    expect(await pickAvcCodec(1920, 1066, 6_000_000)).toBe('avc1.640028');
  });
  it('falls through to the first supported profile', async () => {
    fake(['avc1.420028', 'avc1.42001f']);
    expect(await pickAvcCodec(1920, 1066, 6_000_000)).toBe('avc1.420028');
  });
  it('returns null when nothing is supported', async () => {
    fake([]);
    expect(await pickAvcCodec(1920, 1066, 6_000_000)).toBeNull();
  });
  it('returns High 4.0 when isConfigSupported is unavailable', async () => {
    vi.stubGlobal('VideoEncoder', class {});
    expect(await pickAvcCodec(1920, 1066, 6_000_000)).toBe('avc1.640028');
  });
});
