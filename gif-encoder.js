// 零依赖纯 JS GIF89a 编码器：专为夜空 + 金/绯/冰蓝烟花调色的 256 色调色板与 RGB555 快速查表
// 在浏览器端将 360×640 @ 10fps × 3.8s 帧序列编码为轻量动图（通常 ~450–950 KB）。

function buildFireworkPalette() {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  const push = (r, g, b) => {
    if (idx >= 256) return;
    pal[idx * 3] = Math.max(0, Math.min(255, r | 0));
    pal[idx * 3 + 1] = Math.max(0, Math.min(255, g | 0));
    pal[idx * 3 + 2] = Math.max(0, Math.min(255, b | 0));
    idx++;
  };

  // 0..23: 深邃夜空渐变蓝靛
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    push(3 + t * 44, 6 + t * 52, 16 + t * 88);
  }
  // 24..55: 暖金 / 琥珀 / 宣纸白渐变
  for (let i = 0; i < 32; i++) {
    const t = i / 31;
    push(48 + t * 207, 32 + t * 221, 8 + t * 236);
  }
  // 56..71: 高亮暖白与中性灰阶
  for (let i = 0; i < 16; i++) {
    const v = Math.round((i / 15) * 255);
    push(v, v, Math.min(255, v + (i < 6 ? 8 : 0)));
  }
  // 72..91: 绯红 / 朱砂 / 玫瑰粉
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    push(140 + t * 115, 28 + t * 192, 48 + t * 172);
  }
  // 92..111: 冰蓝 / 青色
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    push(28 + t * 198, 96 + t * 159, 165 + t * 90);
  }
  // 112..127: 翡翠薄荷
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    push(20 + t * 196, 128 + t * 127, 88 + t * 150);
  }
  // 128..143: 紫罗兰
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    push(110 + t * 145, 58 + t * 178, 175 + t * 80);
  }
  // 144..255: 覆盖全色域的粗粒度 RGB (4×7×4 = 112 色) 防止极端色彩偏色
  for (let r = 0; r < 4; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 4; b++) {
        push(Math.round((r / 3) * 255), Math.round((g / 6) * 255), Math.round((b / 3) * 255));
      }
    }
  }
  return pal;
}

const PALETTE = buildFireworkPalette();
const LUT = new Uint8Array(32768);
let lutReady = false;

function ensureLUT() {
  if (lutReady) return;
  lutReady = true;
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let best = 0;
        let bestDist = 1e9;
        for (let i = 0; i < 256; i++) {
          const pr = PALETTE[i * 3];
          const pg = PALETTE[i * 3 + 1];
          const pb = PALETTE[i * 3 + 2];
          const dr = r - pr;
          const dg = g - pg;
          const db = b - pb;
          const dist = dr * dr * 3 + dg * dg * 4 + db * db * 2;
          if (dist < bestDist) {
            bestDist = dist;
            best = i;
          }
        }
        LUT[(r5 << 10) | (g5 << 5) | b5] = best;
      }
    }
  }
}

export function quantizeRGBA(rgba, pixelCount, outIndices) {
  ensureLUT();
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const key = ((rgba[p] & 0xf8) << 7) | ((rgba[p + 1] & 0xf8) << 2) | (rgba[p + 2] >> 3);
    outIndices[i] = LUT[key];
  }
}

class ByteBuffer {
  constructor(initialSize = 131072) {
    this.buf = new Uint8Array(initialSize);
    this.len = 0;
  }
  ensure(extra) {
    if (this.len + extra <= this.buf.length) return;
    let next = this.buf.length * 2;
    while (next < this.len + extra) next *= 2;
    const nbuf = new Uint8Array(next);
    nbuf.set(this.buf.subarray(0, this.len));
    this.buf = nbuf;
  }
  u8(v) {
    this.ensure(1);
    this.buf[this.len++] = v & 0xff;
  }
  u16(v) {
    this.ensure(2);
    this.buf[this.len++] = v & 0xff;
    this.buf[this.len++] = (v >> 8) & 0xff;
  }
  bytes(arr) {
    this.ensure(arr.length);
    this.buf.set(arr, this.len);
    this.len += arr.length;
  }
  str(s) {
    this.ensure(s.length);
    for (let i = 0; i < s.length; i++) {
      this.buf[this.len++] = s.charCodeAt(i);
    }
  }
  toUint8Array() {
    return this.buf.slice(0, this.len);
  }
}

// 开放寻址哈希表 LZW 编码（minCodeSize = 8）
const HT_SIZE = 5003;
const htKeys = new Int32Array(HT_SIZE);
const htVals = new Int32Array(HT_SIZE);

function lzwEncode(indices, out) {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1;      // 257
  out.u8(minCodeSize);

  let block = new Uint8Array(255);
  let blockLen = 0;
  let curAccum = 0;
  let curBits = 0;

  const flushBlock = () => {
    if (blockLen > 0) {
      out.u8(blockLen);
      out.bytes(block.subarray(0, blockLen));
      blockLen = 0;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const emit = (code) => {
    curAccum |= code << curBits;
    curBits += codeSize;
    while (curBits >= 8) {
      block[blockLen++] = curAccum & 0xff;
      if (blockLen === 255) flushBlock();
      curAccum >>= 8;
      curBits -= 8;
    }
  };

  const resetTable = () => {
    htKeys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  resetTable();
  emit(clearCode);

  let ent = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i];
    const fcode = (c << 12) | ent;
    let h = ((c << 4) ^ ent) % HT_SIZE;
    let found = -1;
    while (htKeys[h] !== -1) {
      if (htKeys[h] === fcode) {
        found = htVals[h];
        break;
      }
      h = h === 0 ? HT_SIZE - 1 : h - 1;
    }
    if (found !== -1) {
      ent = found;
    } else {
      emit(ent);
      ent = c;
      if (nextCode < 4096) {
        htKeys[h] = fcode;
        htVals[h] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        resetTable();
      }
    }
  }
  emit(ent);
  emit(eoiCode);
  if (curBits > 0) {
    block[blockLen++] = curAccum & 0xff;
    if (blockLen === 255) flushBlock();
  }
  flushBlock();
  out.u8(0); // block terminator
}

export class GifEncoder {
  constructor(width, height) {
    this.w = width;
    this.h = height;
    this.out = new ByteBuffer(262144);
    this.indices = new Uint8Array(width * height);

    // Header + Logical Screen Descriptor
    this.out.str('GIF89a');
    this.out.u16(width);
    this.out.u16(height);
    this.out.u8(0xf7); // GCT=1, CR=7, sort=0, size=7 (256 colors)
    this.out.u8(0);    // bg color index
    this.out.u8(0);    // pixel aspect ratio
    this.out.bytes(PALETTE);

    // Netscape 2.0 infinite loop extension
    this.out.bytes([0x21, 0xff, 0x0b]);
    this.out.str('NETSCAPE2.0');
    this.out.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);
  }

  addFrame(rgba, delayMs = 100) {
    const delayCs = Math.max(2, Math.round(delayMs / 10));
    // Graphic Control Extension
    this.out.bytes([0x21, 0xf9, 0x04, 0x04]);
    this.out.u16(delayCs);
    this.out.bytes([0x00, 0x00]);

    // Image Descriptor
    this.out.u8(0x2c);
    this.out.u16(0);
    this.out.u16(0);
    this.out.u16(this.w);
    this.out.u16(this.h);
    this.out.u8(0); // no local color table

    quantizeRGBA(rgba, this.w * this.h, this.indices);
    lzwEncode(this.indices, this.out);
  }

  finish() {
    this.out.u8(0x3b); // trailer
    return new Blob([this.out.toUint8Array()], { type: 'image/gif' });
  }
}
