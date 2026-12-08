// Builds the brand assets in public/ from the uploaded logo (see README note in the doc artifact).
// Run: node scripts/logo-build.mjs
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'

const SRC = process.argv[2] ?? '/tmp/logo-src.webp'
const OUT = new URL('../public/', import.meta.url).pathname
mkdirSync(OUT, { recursive: true })

const { data, info } = await sharp(SRC).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
const { width: W, height: H, channels } = info

// alpha straight from luminance: the dark studio background drops out,
// the brushed-metal mark stays fully visible
const px = Buffer.alloc(W * H * 4)
const LO = 44
const HI = 120
for (let i = 0, p = 0; i < W * H; i++, p += channels) {
  const r = data[p]
  const g = data[p + 1]
  const b = data[p + 2]
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const a = Math.max(0, Math.min(255, Math.round(((lum - LO) / (HI - LO)) * 255)))
  px[i * 4] = r
  px[i * 4 + 1] = g
  px[i * 4 + 2] = b
  px[i * 4 + 3] = a
}

// bounding box of the visible mark
let x0 = W, y0 = H, x1 = -1, y1 = -1
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (px[(y * W + x) * 4 + 3] > 60) {
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
}
const cw = x1 - x0 + 1
const chh = y1 - y0 + 1
const cropped = Buffer.alloc(cw * chh * 4)
for (let y = 0; y < chh; y++) {
  px.copy(cropped, y * cw * 4, ((y + y0) * W + x0) * 4, ((y + y0) * W + x0 + cw) * 4)
}

// square it so the mark sits centred on the plate
const side = Math.max(cw, chh)
const mark = await sharp(cropped, { raw: { width: cw, height: chh, channels: 4 } })
  .resize(side, side, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer()

const PLATE = 256
const PAD = Math.round(side * 0.0)
const plate = await sharp({ create: { width: PLATE, height: PLATE, channels: 4, background: '#0b0b12' } })
  .composite([{ input: await sharp(mark).resize(PLATE - 52 - PAD, PLATE - 52 - PAD).toBuffer(), gravity: 'center' }])
  .png()
  .toBuffer()

const roundMask = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${PLATE}" height="${PLATE}"><rect width="${PLATE}" height="${PLATE}" rx="${Math.round(PLATE * 0.22)}" fill="#fff"/></svg>`,
)
const tile = await sharp(plate).composite([{ input: roundMask, blend: 'dest-in' }]).png().toBuffer()

async function write(size, file) {
  await sharp(tile).resize(size, size).png({ compressionLevel: 9 }).toFile(`${OUT}${file}`)
  console.log(file, `${size}x${size}`)
}

await write(256, 'logo-tile.png')
await write(192, 'icon-192.png')
await write(180, 'apple-touch-icon.png')
await write(64, 'favicon.png')
console.log('mark cropped from', `${W}x${H}`, 'to', `${cw}x${chh}`)
