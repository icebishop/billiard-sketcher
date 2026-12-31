/* ═══════════════════════════════════════════════════════════════
   movieExport — turns an ordered list of captured frames (each a PNG
   data URL with an exposure time in seconds) into a downloadable
   video using mp4-muxer (MP4) with WebCodecs, falling back to
   MediaRecorder (WebM) or raw PNG downloads.
═══════════════════════════════════════════════════════════════ */
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { simulationFrameTimes } from '../simulation/movieFrames.js';
import { MOVIE_FPS } from '../simulation/constants.js';

/** Load a data URL into an HTMLImageElement. */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Pick a MediaRecorder mime type the browser actually supports. */
function pickMimeType() {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  if (typeof MediaRecorder === 'undefined') return null;
  return candidates.find(t => MediaRecorder.isTypeSupported?.(t)) ?? null;
}

function triggerDownload(blob, filename) {
  const url  = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href     = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** H.264 candidates, best first. Level 4.0 covers 1080p; 3.1 only fits 720p. */
export const AVC_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.420028', 'avc1.42001f'];

/**
 * Pick the first H.264 codec string the browser can encode at this size.
 * Returns null when none is supported. Without isConfigSupported we assume High 4.0.
 */
export async function pickAvcCodec(width, height, bitrate) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return AVC_CODECS[0];
  }
  for (const codec of AVC_CODECS) {
    try {
      const support = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate });
      if (support && support.supported) return codec;
    } catch { /* try next */ }
  }
  return null;
}

/**
 * Export frames to MP4 using WebCodecs VideoEncoder + mp4-muxer.
 * Guarantees exact frame durations, high quality, and universal compatibility.
 */
async function exportWithWebCodecsMP4(frames, images, width, height, filenameBase = 'billiard-movie') {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return false;
  }

  // H.264 requires even dimensions
  const w = width % 2 === 0 ? width : width - 1;
  const h = height % 2 === 0 ? height : height - 1;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width: w,
      height: h,
    },
    fastStart: 'in-memory',
  });

  let encoderError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encoderError = e;
      console.error('VideoEncoder error:', e);
    },
  });

  const codec = await pickAvcCodec(w, h, 6_000_000);
  if (!codec) return false;
  videoEncoder.configure({
    codec,
    width: w,
    height: h,
    bitrate: 6_000_000,
  });

  const canvas = document.createElement('canvas');
  canvas.width  = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const fps = 30;
  const deltaMicros = Math.round(1_000_000 / fps);
  let timestampMicros = 0;

  for (let i = 0; i < images.length; i++) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(images[i], 0, 0, w, h);

    const seconds = Math.max(0.1, Number(frames[i].seconds) || 1);
    const frameCount = Math.max(1, Math.round(seconds * fps));

    for (let f = 0; f < frameCount; f++) {
      if (encoderError) throw encoderError;

      const videoFrame = new VideoFrame(canvas, {
        timestamp: timestampMicros,
        duration: deltaMicros,
      });

      videoEncoder.encode(videoFrame, { keyFrame: i === 0 && f === 0 });
      videoFrame.close();
      timestampMicros += deltaMicros;
    }
  }

  await videoEncoder.flush();
  muxer.finalize();

  const buffer = muxer.target.buffer;
  const blob = new Blob([buffer], { type: 'video/mp4' });
  triggerDownload(blob, `${filenameBase}-${Date.now()}.mp4`);
  return true;
}

/**
 * Fallback: Export using MediaRecorder with continuous render loop and attached canvas.
 */
async function exportWithMediaRecorderWebM(frames, images, width, height, filenameBase = 'billiard-movie') {
  const mimeType = pickMimeType();
  const canStream = typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    && mimeType;

  if (!canStream) return false;

  // Offscreen canvas attached to DOM so Chrome's compositor ticks
  const canvas = document.createElement('canvas');
  canvas.width  = width;
  canvas.height = height;
  canvas.style.position = 'fixed';
  canvas.style.left = '-9999px';
  canvas.style.top = '-9999px';
  canvas.style.opacity = '0';
  canvas.style.pointerEvents = 'none';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  ctx.drawImage(images[0], 0, 0, width, height);

  const fps = 30;
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise((resolve) => {
    recorder.onstop = () => {
      if (canvas.parentElement) document.body.removeChild(canvas);
      const blob = new Blob(chunks, { type: mimeType });
      triggerDownload(blob, `${filenameBase}-${Date.now()}.webm`);
      resolve(true);
    };
  });

  recorder.start();

  // Continuously render frames to ensure continuous stream recording
  let running = true;
  let activeImage = images[0];

  const renderLoop = () => {
    if (!running) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(activeImage, 0, 0, width, height);
    requestAnimationFrame(renderLoop);
  };
  requestAnimationFrame(renderLoop);

  for (let i = 0; i < images.length; i++) {
    activeImage = images[i];
    const holdMs = Math.max(100, (Number(frames[i].seconds) || 1) * 1000);
    // eslint-disable-next-line no-await-in-loop
    await new Promise(r => setTimeout(r, holdMs));
  }

  running = false;
  // Hold brief moment for final frame buffer
  await new Promise(r => setTimeout(r, 100));

  recorder.stop();
  return await done;
}

/* ═══════════════════════════════════════════════════════════════
   Simulation items — { kind: 'simulation', duration, speed, width,
   height, drawFrame(time, index) -> canvas }. Frames are rendered on
   demand, so memory stays constant. Items without `kind` are still
   frames and use the original code path above.
═══════════════════════════════════════════════════════════════ */

/** Thrown when a simulation `drawFrame` fails. No file is produced. */
export class SimulationRenderError extends Error {
  constructor(cause) {
    super('No se pudo generar la animación');
    this.name = 'SimulationRenderError';
    this.cause = cause;
  }
}

/** True when at least one item is a simulation item. */
export function hasSimulationItem(items) {
  return Array.isArray(items) && items.some(it => it && it.kind === 'simulation');
}

/** Number of output frames of one item at `fps`. */
export function itemFrameCount(item, fps = MOVIE_FPS) {
  if (item.kind === 'simulation') {
    return simulationFrameTimes(item.duration, item.speed, fps).length;
  }
  const seconds = Math.max(0.1, Number(item.seconds) || 1);
  return Math.max(1, Math.round(seconds * fps));
}

/** Total number of output frames of all items. */
export function totalMovieFrames(items, fps = MOVIE_FPS) {
  return items.reduce((sum, it) => sum + itemFrameCount(it, fps), 0);
}

/**
 * Walk every output frame in order. For still items `images[i]` is repeated;
 * for simulation items `drawFrame(time, k)` is called once per frame.
 * `onFrame(source, info)` receives a canvas or image. `onProgress(done, total)`
 * is called after each frame.
 */
export async function forEachMovieFrame(items, images, onFrame, onProgress, fps = MOVIE_FPS) {
  const total = totalMovieFrames(items, fps);
  let done = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'simulation') {
      const times = simulationFrameTimes(item.duration, item.speed, fps);
      for (let k = 0; k < times.length; k++) {
        let source;
        try {
          source = item.drawFrame(times[k], k);
        } catch (err) {
          throw new SimulationRenderError(err);
        }
        // eslint-disable-next-line no-await-in-loop
        await onFrame(source, { itemIndex: i, frameIndex: k, first: done === 0 });
        done += 1;
        if (onProgress) onProgress(done, total);
      }
    } else {
      const count = itemFrameCount(item, fps);
      for (let k = 0; k < count; k++) {
        // eslint-disable-next-line no-await-in-loop
        await onFrame(images[i], { itemIndex: i, frameIndex: k, first: done === 0 });
        done += 1;
        if (onProgress) onProgress(done, total);
      }
    }
  }
}

async function exportItemsMP4(items, images, width, height, onProgress, filenameBase) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return false;
  const w = width % 2 === 0 ? width : width - 1;
  const h = height % 2 === 0 ? height : height - 1;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: w, height: h },
    fastStart: 'in-memory',
  });
  let encoderError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encoderError = e; console.error('VideoEncoder error:', e); },
  });
  const codec = await pickAvcCodec(w, h, 6_000_000);
  if (!codec) return false;
  videoEncoder.configure({ codec, width: w, height: h, bitrate: 6_000_000 });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const deltaMicros = Math.round(1_000_000 / MOVIE_FPS);
  let timestampMicros = 0;
  await forEachMovieFrame(items, images, (source, info) => {
    if (encoderError) throw encoderError;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    const videoFrame = new VideoFrame(canvas, { timestamp: timestampMicros, duration: deltaMicros });
    videoEncoder.encode(videoFrame, { keyFrame: info.first });
    videoFrame.close();
    timestampMicros += deltaMicros;
  }, onProgress);
  await videoEncoder.flush();
  muxer.finalize();
  triggerDownload(new Blob([muxer.target.buffer], { type: 'video/mp4' }), `${filenameBase}-${Date.now()}.mp4`);
  return true;
}

async function exportItemsWebM(items, images, width, height, onProgress, filenameBase) {
  const mimeType = pickMimeType();
  const canStream = typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    && mimeType;
  if (!canStream) return false;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const recorder = new MediaRecorder(canvas.captureStream(MOVIE_FPS), { mimeType });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  const removeCanvas = () => { if (canvas.parentElement) document.body.removeChild(canvas); };
  recorder.start();
  const frameMs = 1000 / MOVIE_FPS;
  try {
    await forEachMovieFrame(items, images, async (source) => {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0, width, height);
      await new Promise(r => setTimeout(r, frameMs));
    }, onProgress);
    await new Promise(r => setTimeout(r, 100));
  } catch (err) {
    recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
    removeCanvas();
    throw err;
  }
  recorder.stop();
  await stopped;
  removeCanvas();
  triggerDownload(new Blob(chunks, { type: mimeType }), `${filenameBase}-${Date.now()}.webm`);
  return true;
}

/** Export a list that contains a simulation item (MP4, then WebM). */
async function exportMovieWithSimulation(items, onProgress, filenameBase) {
  const images = await Promise.all(items.map(it => (it.kind === 'simulation' ? null : loadImage(it.dataUrl))));
  const first = items[0];
  const width = first.width || images[0]?.naturalWidth;
  const height = first.height || images[0]?.naturalHeight;
  try {
    if (await exportItemsMP4(items, images, width, height, onProgress, filenameBase)) return { format: 'mp4' };
  } catch (err) {
    if (err instanceof SimulationRenderError) throw err;
    console.warn('WebCodecs MP4 export encountered an error, trying WebM:', err);
  }
  try {
    if (await exportItemsWebM(items, images, width, height, onProgress, filenameBase)) return { format: 'webm' };
  } catch (err) {
    if (err instanceof SimulationRenderError) throw err;
    console.warn('MediaRecorder WebM export failed:', err);
  }
  throw new Error('No video encoder available');
}

/**
 * Render each frame for its exposure time and save as video (MP4 / WebM).
 * @param {Array<{dataUrl:string, seconds:number, width:number, height:number}>} frames
 *   May also contain one `kind: 'simulation'` item (see above).
 * @param {{onProgress?: (done:number,total:number)=>void, filenameBase?: string}} [options]
 * @returns {Promise<{format: 'mp4'|'webm'|'png'}|undefined>}
 */
export async function exportMovieWebM(frames, options = {}) {
  if (!frames || frames.length === 0) return undefined;
  const filenameBase = options.filenameBase || 'billiard-movie';
  if (hasSimulationItem(frames)) {
    return exportMovieWithSimulation(frames, options.onProgress, filenameBase);
  }

  // Load every frame image up front
  const images = await Promise.all(frames.map(f => loadImage(f.dataUrl)));

  const width  = frames[0].width  || images[0].naturalWidth;
  const height = frames[0].height || images[0].naturalHeight;

  // 1. Try modern MP4 via WebCodecs + mp4-muxer (fastest, most reliable)
  try {
    const mp4Success = await exportWithWebCodecsMP4(frames, images, width, height, filenameBase);
    if (mp4Success) return { format: 'mp4' };
  } catch (err) {
    console.warn('WebCodecs MP4 export encountered an error, trying WebM:', err);
  }

  // 2. Fallback to MediaRecorder WebM with continuous render loop
  try {
    const webmSuccess = await exportWithMediaRecorderWebM(frames, images, width, height, filenameBase);
    if (webmSuccess) return { format: 'webm' };
  } catch (err) {
    console.warn('MediaRecorder WebM export failed, falling back to PNGs:', err);
  }

  // 3. Last fallback: download each frame as a numbered PNG
  frames.forEach((f, i) => {
    const link = document.createElement('a');
    link.href     = f.dataUrl;
    link.download = `billiard-movie-frame-${String(i + 1).padStart(2, '0')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
  return { format: 'png' };
}

/** Save one simulation item as a video named `billiard-simulacion-*`. */
export function exportSimulationVideo(item, { onProgress } = {}) {
  return exportMovieWebM([item], { onProgress, filenameBase: 'billiard-simulacion' });
}
