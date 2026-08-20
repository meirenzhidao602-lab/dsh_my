/**
 * 生成一个简单的“鲸鱼娘”风格 App 图标（PNG 256x256）。
 *
 * 这是一个零依赖的纯 Node 脚本：
 * - 用数学形状直接画像素
 * - 用 zlib + 手写 PNG chunk 输出 icon.png
 *
 * 如果你有官方 DeepSeek 鲸鱼娘原图，直接替换 icon.png 即可。
 */
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const SIZE = 256
const OUT = path.join(__dirname, 'icon.png')

// ---------- 基础绘图工具 ----------
const data = Buffer.alloc(SIZE * SIZE * 4)

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return
  const i = (y * SIZE + x) * 4
  const sa = a / 255
  const da = data[i + 3] / 255
  const oa = sa + da * (1 - sa)
  if (oa === 0) return
  data[i] = Math.round((r * sa + data[i] * da * (1 - sa)) / oa)
  data[i + 1] = Math.round((g * sa + data[i + 1] * da * (1 - sa)) / oa)
  data[i + 2] = Math.round((b * sa + data[i + 2] * da * (1 - sa)) / oa)
  data[i + 3] = Math.round(oa * 255)
}

function inEllipse(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return dx * dx + dy * dy <= 1
}

function inCircle(x, y, cx, cy, r) {
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.max(x0 + r, Math.min(x, x1 - r))
  const cy = Math.max(y0 + r, Math.min(y, y1 - r))
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function inHeart(x, y, cx, cy, s) {
  // 简单心形，用于蝴蝶结/腮红装饰
  const dx = (x - cx) / s
  const dy = (y - cy) / s
  const v = dx * dx + dy * dy - 1
  return v * v * v - dx * dx * dy * dy * dy <= 0
}

function draw() {
  // 背景：圆角蓝色方块，类似 DeepSeek 蓝
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inRoundRect(x, y, 8, 8, 247, 247, 56)) {
        setPixel(x, y, 77, 107, 254, 255)
      }
    }
  }

  // 鲸鱼身体：偏下的椭圆
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inEllipse(x, y, 128, 152, 92, 74)) {
        setPixel(x, y, 91, 141, 239, 255)
      }
    }
  }

  // 肚皮：浅色椭圆
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inEllipse(x, y, 128, 188, 64, 42)) {
        setPixel(x, y, 234, 242, 255, 255)
      }
    }
  }

  // 眼睛：深色圆 + 高光
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inCircle(x, y, 94, 132, 15)) setPixel(x, y, 31, 41, 55, 255)
      if (inCircle(x, y, 162, 132, 15)) setPixel(x, y, 31, 41, 55, 255)
      if (inCircle(x, y, 89, 127, 5)) setPixel(x, y, 255, 255, 255, 255)
      if (inCircle(x, y, 157, 127, 5)) setPixel(x, y, 255, 255, 255, 255)
    }
  }

  // 腮红：粉色圆
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inCircle(x, y, 70, 160, 11)) setPixel(x, y, 255, 158, 181, 150)
      if (inCircle(x, y, 186, 160, 11)) setPixel(x, y, 255, 158, 181, 150)
    }
  }

  // 微笑：深色小椭圆
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inEllipse(x, y, 128, 168, 14, 7)) setPixel(x, y, 31, 41, 55, 220)
    }
  }

  // 头顶蝴蝶结：粉色心形/圆形
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inHeart(x, y, 104, 64, 17)) setPixel(x, y, 255, 122, 158, 255)
      if (inHeart(x, y, 152, 64, 17)) setPixel(x, y, 255, 122, 158, 255)
      if (inCircle(x, y, 128, 66, 8)) setPixel(x, y, 255, 102, 145, 255)
    }
  }

  // 头顶小水柱：几颗蓝色圆点
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (inCircle(x, y, 128, 34, 10)) setPixel(x, y, 160, 204, 255, 230)
      if (inCircle(x, y, 112, 26, 7)) setPixel(x, y, 160, 204, 255, 210)
      if (inCircle(x, y, 144, 26, 7)) setPixel(x, y, 160, 204, 255, 210)
    }
  }
}

// ---------- PNG 编码 ----------
const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, payload) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(payload.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, payload])), 0)
  return Buffer.concat([len, typeBuf, payload, crcBuf])
}

function encodePng() {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(SIZE, 0)
  ihdr.writeUInt32BE(SIZE, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type: RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1))
  for (let y = 0; y < SIZE; y++) {
    raw[y * (SIZE * 4 + 1)] = 0 // filter: none
    data.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
  }

  const idat = zlib.deflateSync(raw, { level: 9 })

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function ensureIcon() {
  if (!fs.existsSync(OUT)) {
    draw()
    fs.writeFileSync(OUT, encodePng())
  }
  return OUT
}

if (require.main === module) {
  draw()
  fs.writeFileSync(OUT, encodePng())
  console.log(`icon generated: ${OUT}`)
}

module.exports = { ensureIcon, OUT }
