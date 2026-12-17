// Takes the models off their white background, on the phone itself, so they can stand on the themed pages.
// `w` is the size of one model in a picture with a grid of models, 4 px between them; 0 is one whole photo, -1 a photo of white models.
export async function cutOut(blob, w) {
  const bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); bmp.close?.();
  const im = x.getImageData(0, 0, W, H), d = im.data, N = W * H, back = new Uint8Array(N), st = new Int32Array(N), step = w > 0 ? w + 4 : Math.max(W, H), ground = w > 0 ? w * .62 : H; let top = 0;
  const white = w < 0 ? 249 : 234, lo = i => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), hi = i => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  // white, or, in a grid, the soft grey shadow on the ground under a model
  const open = i => { const a = lo(i); return a >= white || (a >= 150 && hi(i) - a < 12 && ((i / W | 0) % step) > ground) };
  const add = i => { if (!back[i] && open(i)) { back[i] = 1; st[top++] = i } };
  for (let X = 0; X < W; X++) for (let Y = 0; Y < H; Y += step) { add(Y * W + X); add(Math.min(H - 1, Y + step - 1) * W + X) }
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X += step) { add(Y * W + X); add(Y * W + Math.min(W - 1, X + step - 1)) }
  const fill = () => { while (top) { const i = st[--top], X = i % W; if (X) add(i - 1); if (X < W - 1) add(i + 1); if (i >= W) add(i - W); if (i < N - W) add(i + W) } };
  fill();
  // white holes between arms and legs: only clean white patches
  for (let Y = 2; Y < H - 2; Y += 2) for (let X = 2; X < W - 2; X += 2) {
    const i = Y * W + X; if (back[i] || lo(i) < 243) continue; let ok = true;
    for (let a = -2; ok && a < 3; a++) for (let b = -2; b < 3; b++) { const k = i + a * W + b, m = lo(k); if (m < 243 || hi(k) - m > 5) { ok = false; break } }
    if (ok) { add(i); fill() }
  }
  const near = (i, r) => { const X = i % W; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const k = i + a * W + b; if (k >= 0 && k < N && Math.abs(k % W - X) <= r && back[k]) return true } return false };
  for (let i = 0; i < N; i++) {
    const p = i * 4;
    if (back[i]) { const a = 255 - lo(i); d[p] = d[p + 1] = d[p + 2] = 0; d[p + 3] = a < 10 ? 0 : a }
    else if (lo(i) > 110 && near(i, 2)) { const a = Math.max(.02, Math.min(1, (252 - lo(i)) / 110)); if (a < 1) { for (let k = 0; k < 3; k++) d[p + k] = Math.max(0, (d[p + k] - 255 * (1 - a)) / a); d[p + 3] = a * 255 } }
  }
  x.putImageData(im, 0, 0);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error('empty')), 'image/webp', .86));
}
