// The paint bucket of the sketchbook (sketch.js), apart so it can be tested without a browser.
// ctx only needs canvas.width/height, getImageData and putImageData.
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// fills the area around (x, y) that has the colour found there. On see-through paper the edges of the
// lines around it are blended over the new colour, so the fill meets them without a pale rim.
export function floodFill(ctx, x0, y0, hex) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  x0 = Math.floor(x0);
  y0 = Math.floor(y0);
  if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const s = (y0 * W + x0) * 4;
  const [tr, tg, tb, ta] = [d[s], d[s + 1], d[s + 2], d[s + 3]];
  const [fr, fg, fb] = rgbOf(hex);
  const clear = ta < 110;
  if (!clear && ta > 250 && Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 6) return; // already that colour
  const TOL = 64;
  const match = (p) =>
    clear ? d[p + 3] < 110 : Math.abs(d[p] - tr) <= TOL && Math.abs(d[p + 1] - tg) <= TOL && Math.abs(d[p + 2] - tb) <= TOL && Math.abs(d[p + 3] - ta) <= TOL;
  const mask = new Uint8Array(W * H);
  const stack = [x0, y0];
  while (stack.length) {
    const y = stack.pop();
    let x = stack.pop();
    let i = y * W + x;
    while (x >= 0 && !mask[i] && match(i * 4)) {
      x--;
      i--;
    }
    x++;
    i++;
    let up = false;
    let down = false;
    while (x < W && !mask[i] && match(i * 4)) {
      mask[i] = 1;
      if (y > 0) {
        const j = i - W;
        if (!mask[j] && match(j * 4)) {
          if (!up) {
            stack.push(x, y - 1);
            up = true;
          }
        } else up = false;
      }
      if (y < H - 1) {
        const j = i + W;
        if (!mask[j] && match(j * 4)) {
          if (!down) {
            stack.push(x, y + 1);
            down = true;
          }
        } else down = false;
      }
      x++;
      i++;
    }
  }
  // one pixel wider, into the soft edge of the lines around it
  const out = mask.slice();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      if (x > 0) out[i - 1] = 1;
      if (x < W - 1) out[i + 1] = 1;
      if (y > 0) out[i - W] = 1;
      if (y < H - 1) out[i + W] = 1;
    }
  }
  const near = (p) => Math.abs(d[p] - tr) <= TOL && Math.abs(d[p + 1] - tg) <= TOL && Math.abs(d[p + 2] - tb) <= TOL;
  for (let i = 0; i < out.length; i++) {
    if (!out[i]) continue;
    const p = i * 4;
    if (clear) {
      // filling the see-through paper: what is drawn there stays on top of the new colour
      const a = d[p + 3] / 255;
      d[p] = Math.round(d[p] * a + fr * (1 - a));
      d[p + 1] = Math.round(d[p + 1] * a + fg * (1 - a));
      d[p + 2] = Math.round(d[p + 2] * a + fb * (1 - a));
      d[p + 3] = 255;
    } else if (mask[i] || (d[p + 3] && near(p))) {
      // repainting a colour: its soft edge takes the new colour too, as see-through as it was
      d[p] = fr;
      d[p + 1] = fg;
      d[p + 2] = fb;
    }
  }
  ctx.putImageData(img, 0, 0);
}
