/*
 * Turns painted frames into an MP4 on the visitor's own device: the browser
 * compresses each frame, and the file round them is put together here. No
 * sound, no server, nothing uploaded.
 */

const FPS = 30;
/** High, main and baseline profile, each large enough for 1080 × 1920. */
const CODECS = ["avc1.64002a", "avc1.4d002a", "avc1.42002a"];

type Shot = { data: Uint8Array<ArrayBuffer>; key: boolean };

export type FilmOrder = {
  width: number;
  height: number;
  seconds: number;
  canvas: HTMLCanvasElement;
  paint: (t: number) => void;
  onProgress: (share: number) => void;
  signal: AbortSignal;
};

async function configFor(width: number, height: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, framerate: FPS, bitrate: 9_000_000, avc: { format: "avc" } };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {
      // Not this one.
    }
  }
  return null;
}

/** The film as a file, or null where the browser can't make one. */
export async function makeFilm({ width, height, seconds, canvas, paint, onProgress, signal }: FilmOrder): Promise<Blob | null> {
  const config = await configFor(width, height);
  if (!config) return null;
  const shots: Shot[] = [];
  let avcC: Uint8Array<ArrayBuffer> | null = null;
  let colour: VideoColorSpaceInit | undefined;
  let failed: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const given = meta?.decoderConfig;
      if (given?.description) {
        const d = given.description;
        avcC = ArrayBuffer.isView(d) ? new Uint8Array(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)) : new Uint8Array((d as ArrayBuffer).slice(0));
        colour = given.colorSpace;
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      shots.push({ data, key: chunk.type === "key" });
    },
    error: (err) => {
      failed = err;
    },
  });
  try {
    encoder.configure(config);
    const frames = Math.round(seconds * FPS);
    let rest = performance.now();
    for (let i = 0; i < frames; i++) {
      if (signal.aborted || failed) return null;
      paint(i / FPS);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();
      // Leave the page room to breathe, and the encoder no long queue.
      while (encoder.encodeQueueSize > 3 && !failed && !signal.aborted) await new Promise((r) => setTimeout(r, 3));
      if (performance.now() - rest > 24) {
        await new Promise((r) => setTimeout(r, 0));
        rest = performance.now();
      }
      if (i % 6 === 0) onProgress(i / frames);
    }
    await encoder.flush();
    if (failed || signal.aborted || !avcC || !shots.length) return null;
    onProgress(1);
    return pack(width, height, shots, avcC, colour);
  } catch {
    return null;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

/* ---------------------------------------------------------------- MP4 */

type Bytes = Uint8Array<ArrayBuffer>;
const u8 = (...v: number[]): Bytes => new Uint8Array(v);
const u16 = (v: number) => u8((v >> 8) & 255, v & 255);
const u32 = (v: number) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const str = (s: string): Bytes => Uint8Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n: number): Bytes => new Uint8Array(n);

function join(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (type: string, ...parts: Bytes[]) => {
  const body = join(...parts);
  return join(u32(body.length + 8), str(type), body);
};
const full = (type: string, version: number, flags: number, ...parts: Bytes[]) => box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts);
const MATRIX = join(u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000));

/** The colours as the encoder says it wrote them, so players show them right. */
function colr(colour: VideoColorSpaceInit | undefined): Bytes[] {
  const primaries = { bt709: 1, bt470bg: 5, smpte170m: 6 }[String(colour?.primaries)];
  const transfer = { bt709: 1, smpte170m: 6, "iec61966-2-1": 13 }[String(colour?.transfer)];
  const matrix = { bt709: 1, bt470bg: 5, smpte170m: 6 }[String(colour?.matrix)];
  return primaries && transfer && matrix ? [box("colr", str("nclx"), u16(primaries), u16(transfer), u16(matrix), u8(colour?.fullRange ? 128 : 0))] : [];
}

function pack(W: number, H: number, shots: Shot[], avcC: Bytes, colour?: VideoColorSpaceInit): Blob {
  const SCALE = 15360;
  const step = SCALE / FPS;
  const ms = Math.round((shots.length / FPS) * 1000);
  const size = shots.reduce((n, s) => n + s.data.length, 0);
  const keys = shots.flatMap((s, i) => (s.key ? [i + 1] : []));
  const ftyp = box("ftyp", str("isom"), u32(512), str("isomiso2avc1mp41"));
  const moov = (at: number) => {
    const avc1 = box(
      "avc1",
      zeros(6), u16(1), zeros(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
      box("avcC", avcC), ...colr(colour), box("pasp", u32(1), u32(1)),
    );
    const table = box(
      "stbl",
      full("stsd", 0, 0, u32(1), avc1),
      full("stts", 0, 0, u32(1), u32(shots.length), u32(step)),
      full("stss", 0, 0, u32(keys.length), ...keys.map(u32)),
      full("stsc", 0, 0, u32(1), u32(1), u32(shots.length), u32(1)),
      full("stsz", 0, 0, u32(0), u32(shots.length), ...shots.map((s) => u32(s.data.length))),
      full("stco", 0, 0, u32(1), u32(at)),
    );
    const trak = box(
      "trak",
      full("tkhd", 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(W * 65536), u32(H * 65536)),
      box(
        "mdia",
        full("mdhd", 0, 0, u32(0), u32(0), u32(SCALE), u32(shots.length * step), u16(0x55c4), u16(0)),
        full("hdlr", 0, 0, u32(0), str("vide"), zeros(12), str("VideoHandler"), u8(0)),
        box("minf", full("vmhd", 0, 1, zeros(8)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), table),
      ),
    );
    return box("moov", full("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)), trak);
  };
  const at = ftyp.length + moov(0).length + 8;
  return new Blob([ftyp, moov(at), u32(size + 8), str("mdat"), ...shots.map((s) => s.data)], { type: "video/mp4" });
}
