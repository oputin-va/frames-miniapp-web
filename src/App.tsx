// Fix: defined <TestPanel /> to resolve ReferenceError, kept existing tests unchanged and added a few more.
// This file is pure TSX and should compile in any React+TSX environment.

import React, { useEffect, useRef, useState } from "react";

// --- Types
 type Target = '4:5' | '3:4';
 type Preset = 92 | 88 | 84 | 80;

// --- Math helpers (pure, testable) ---
export function computeCanvasSize(target: Target, imageHeight: number) {
  const ratio = target === '4:5' ? 4/5 : 3/4;
  const Hc = Math.max(1, Math.floor(imageHeight));
  const Wc = Math.max(1, Math.round(Hc * ratio));
  return { Wc, Hc };
}

export function computeInnerFit(
  Wc: number, Hc: number,
  iw: number, ih: number,
  innerScale: number
){
  const innerW = Math.max(1, Math.round(Wc * innerScale));
  const innerH = Math.max(1, Math.round(Hc * innerScale));
  const fit = Math.min(innerW/iw, innerH/ih, 1);
  const dw = Math.max(1, Math.round(iw * fit));
  const dh = Math.max(1, Math.round(ih * fit));
  const dx = Math.round((Wc - dw) / 2);
  const dy = Math.round((Hc - dh) / 2);
  return { innerW, innerH, fit, dw, dh, dx, dy };
}

// --- Image processing ---
async function blobToBitmap(file: Blob): Promise<ImageBitmap> {
  if ('createImageBitmap' in window) {
    // @ts-ignore: lib dom types
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  }
  // Fallback for older runtimes
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context');
    ctx.drawImage(img, 0, 0);
    return await (canvas as any).transferToImageBitmap?.() || await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function frameBitmap(
  bitmap: ImageBitmap,
  opts: { target: Target; innerScale: number; bg: string; corner: number; format: 'png' | 'jpeg' }
): Promise<Blob> {
  const { target, innerScale, bg, corner, format } = opts;
  const iw = bitmap.width, ih = bitmap.height;
  const { Wc, Hc } = computeCanvasSize(target, ih); // keep original height to avoid upscaling

  const canvas: HTMLCanvasElement | OffscreenCanvas = ('OffscreenCanvas' in window)
    ? new (window as any).OffscreenCanvas(Wc, Hc)
    : Object.assign(document.createElement('canvas'), { width: Wc, height: Hc });

  const ctx = (canvas as any).getContext('2d', { colorSpace: 'display-p3' } as any) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error('No 2D context');

  (ctx as any).fillStyle = bg; (ctx as any).fillRect(0,0,Wc,Hc);

  const { dw, dh, dx, dy } = computeInnerFit(Wc, Hc, iw, ih, innerScale);

  if (corner > 0 && 'save' in ctx) {
    (ctx as any).save();
    roundedRect(ctx as any, dx, dy, dw, dh, corner);
    (ctx as any).clip();
    (ctx as any).drawImage(bitmap as any, dx, dy, dw, dh);
    (ctx as any).restore();
  } else {
    (ctx as any).drawImage(bitmap as any, dx, dy, dw, dh);
  }

  const conv = (canvas as any).convertToBlob;
  if (typeof conv === 'function') return await conv.call(canvas, { type: `image/${format}`, quality: 1.0 });
  return await new Promise<Blob>((resolve) => (canvas as HTMLCanvasElement).toBlob(b => resolve(b!), `image/${format}`, 1.0));
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+rr, y);
  ctx.arcTo(x+w, y,   x+w, y+h, rr);
  ctx.arcTo(x+w, y+h, x,   y+h, rr);
  ctx.arcTo(x,   y+h, x,   y,   rr);
  ctx.arcTo(x,   y,   x+w, y,   rr);
  ctx.closePath();
}

// --- UI ---
export default function App() {
  const [files, setFiles] = useState<File[]>([]);
  const [target, setTarget] = useState<Target>('3:4');
  const [preset, setPreset] = useState<Preset>(92);
  const [bg, setBg] = useState('#ffffff');
  const [busy, setBusy] = useState(false);

  const presets: Preset[] = [92, 88, 84, 80];

  async function onDownloadAll() {
    if (files.length === 0 || busy) return;
    setBusy(true);
    try {
      for (const f of files) {
        const ib = await blobToBitmap(f);
        const blob = await frameBitmap(ib, { target, innerScale: Number(preset)/100, bg, corner: 0, format: 'png' });
        const base = f.name.replace(/\.[^.]+$/, '');
        const suffix = target === '4:5' ? '4x5' : '3x4';
        downloadBlob(blob, `${base}_framed_${suffix}_${preset}.png`);
      }
    } finally { setBusy(false); }
  }

  return (
    <div style={{ fontFamily: 'ui-sans-serif, system-ui', padding: 16 }}>
      <h2>Frames Mini App</h2>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <input type="file" multiple accept="image/*" onChange={e => setFiles(Array.from(e.target.files || []).slice(0,20))} />
        <select value={target} onChange={e => setTarget(e.target.value as Target)}>
          <option value="4:5">4:5 (рекомендуется)</option>
          <option value="3:4">3:4</option>
        </select>
        <select value={preset} onChange={e => setPreset(Number(e.target.value) as Preset)}>
          {presets.map(p => <option key={p} value={p}>{p}%</option>)}
        </select>
        <label>Фон <input type="color" value={bg} onChange={e => setBg(e.target.value)} /></label>
        <button disabled={busy || files.length===0} onClick={onDownloadAll}>{busy ? 'Рендер...' : 'Скачать все (PNG)'}</button>
      </div>

      <PreviewGrid files={files} target={target} preset={preset} bg={bg} />

      <hr style={{ margin: '20px 0' }} />
      <TestPanel />
    </div>
  );
}

function PreviewGrid({ files, target, preset, bg }: { files: File[]; target: Target; preset: Preset; bg: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
      {files.map((f, i) => (
        <Thumb key={i} file={f} target={target} preset={preset} bg={bg} />
      ))}
    </div>
  );
}

function Thumb({ file, target, preset, bg }: { file: File; target: Target; preset: Preset; bg: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ib = await blobToBitmap(file);
      const ratio = target === '4:5' ? 4/5 : 3/4;
      const Hc = 500; const Wc = Math.round(Hc * ratio);
      const canvas = ref.current!; canvas.width = Wc; canvas.height = Hc;
      const ctx = canvas.getContext('2d')!; ctx.fillStyle = bg; ctx.fillRect(0,0,Wc,Hc);
      const { dw, dh, dx, dy } = computeInnerFit(Wc, Hc, ib.width, ib.height, Number(preset)/100);
      if (!cancelled) ctx.drawImage(ib as any, dx, dy, dw, dh);
    })();
    return () => { cancelled = true; };
  }, [file, target, preset, bg]);

  return <div style={{ border: '1px solid #eee', borderRadius: 8, background: '#fafafa' }}><canvas ref={ref} style={{ width: '100%', aspectRatio: '4/5', display: 'block' }} /></div>;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Minimal runtime tests (no external libs). They run once on module load. ---
function approxEqual(a: number, b: number, eps = 1) { return Math.abs(a-b) <= eps; }

function runTests() {
  const results: string[] = [];
  function ok(cond: boolean, name: string) { results.push(`${cond ? '✅' : '❌'} ${name}`); if (!cond) console.error('Test failed:', name); }

  // Existing tests (unchanged)
  // Test 1: canvas size 4:5 with height 1000 -> width 800
  { const {Wc,Hc} = computeCanvasSize('4:5', 1000); ok(Wc===800 && Hc===1000, 'computeCanvasSize 4:5'); }

  // Test 2: canvas size 3:4 with height 1200 -> width 900
  { const {Wc,Hc} = computeCanvasSize('3:4', 1200); ok(Wc===900 && Hc===1200, 'computeCanvasSize 3:4'); }

  // Test 3: inner fit no-upscale rule (large canvas, small image)
  { const Wc=800, Hc=1000, iw=200, ih=200; const s=0.92; const r = computeInnerFit(Wc,Hc,iw,ih,s); ok(r.dw===200 && r.dh===200, 'no upscale'); }

  // Test 4: inner fit typical landscape -> limited by width
  { const Wc=800, Hc=1000, iw=3000, ih=2000; const s=0.90; const r = computeInnerFit(Wc,Hc,iw,ih,s);
    ok(r.dw===720 && r.dh===480 && r.dx===40 && r.dy===260, 'computeInnerFit landscape width-limited'); }

  // Test 5: inner fit typical portrait -> limited by height
  { const Wc=800, Hc=1000, iw=1500, ih=3000; const s=0.90; const r = computeInnerFit(Wc,Hc,iw,ih,s);
    ok(r.dh===900 && r.dw===450 && r.dx===175 && r.dy===50, 'computeInnerFit portrait height-limited'); }

  // Additional tests
  // Test 6: innerScale=1 no-upscale, image equals canvas (4:5)
  { const {Wc,Hc} = { Wc: 800, Hc: 1000 }; const r = computeInnerFit(800,1000,800,1000,1.0); ok(r.dw===800 && r.dh===1000 && r.dx===0 && r.dy===0, 'innerScale=1 exact fit'); }

  // Test 7: tiny image should not upscale
  { const r = computeInnerFit(800,1000,50,25,0.92); ok(r.dw===50 && r.dh===25, 'tiny image no upscale'); }

  // Test 8: min dims safeguard (height=0 -> clamped to 1)
  { const {Wc,Hc} = computeCanvasSize('4:5', 0); ok(Wc===1 && Hc===1, 'min dimension clamp'); }

  // Test 9: center alignment symmetry
  { const r = computeInnerFit(1000,1000,900,100,0.5); ok(r.dx === Math.round((1000 - r.dw)/2) && r.dy === Math.round((1000 - r.dh)/2), 'center alignment'); }

  // Test 10: ratio 3:4 math sanity
  { const {Wc,Hc} = computeCanvasSize('3:4', 2000); ok(Wc===1500 && Hc===2000, '3:4 ratio math'); }

  (window as any).__frames_test_results__ = results;
  console.log('\nMini test results:\n' + results.join('\n'));
  return results;
}

if (typeof window !== 'undefined') {
  // Run tests once in browser context
  (window as any).__frames_tests_ran__ || (runTests(), (window as any).__frames_tests_ran__ = true);
}

function TestPanel() {
  const [results, setResults] = useState<string[]>(() => (window as any).__frames_test_results__ || []);
  const [open, setOpen] = useState(false);

  function rerun() {
    (window as any).__frames_tests_ran__ = false;
    const r = runTests();
    setResults([...(r || [])]);
  }

  return (
    <details open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary style={{ cursor: 'pointer' }}>Tests</summary>
      <div style={{ marginTop: 8 }}>
        <button onClick={rerun} style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #d1d5db', background: 'white', cursor: 'pointer' }}>Run tests</button>
        <ul style={{ marginTop: 8 }}>
          {results?.map((line, i) => <li key={i} style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{line}</li>)}
        </ul>
        <small>Полный лог также в консоли.</small>
      </div>
    </details>
  );
}
