// pohon-tropis v3 + rumah kampung — katalog pohon tropis prosedural untuk Three.js (dunia Gen).
// Ditulis sendiri (Noir, 31 Des 2026) atas perintah Falken. Tanpa aset pihak
// ketiga: semua geometri + tekstur dibuat kode. Lisensi: pakai bebas di
// produksi Gen; kredit tidak wajib.
//
// v2 (31 Des 2026, vonis Falken "naikkan sampai benar-benar bagus"):
// pelepah kelapa berhelai daun sungguhan (pinnate), batang beruas/bergaris,
// semak gumpalan daun kecil + kembang sepatu terbaca, kanopi bertekstur daun,
// plus createHorizon: gunung/bukit berlapis kabut, siluet pohon jauh, rumah
// kampung, awan — mengisi ujung pandangan supaya dunia natural.
//
// v3 (31 Des 2026, Falken "coba perbaiki", target nilai 8 -> 9):
// kanopi/semak kartu ranting-daun bertekstur prosedural padat di atas inti
// gumpalan halus (bukan faceted), awan sprite bervolume lembut + bayangan
// awan di tanah, siluet pohon jauh pohon betulan (kanopi payung/bulat +
// kartu daun) dipucatkan kabut berjenjang, daun pisang penampang halus.
//
// Pakai:
//   import { createKelapa, createPisang, createPeneduh, createSemakPagar,
//            createHorizon, createPenutupTanah, createRumahKampung } from 'pohon-tropis'
//   const kelapa = createKelapa({ seed: 7, height: 7.5 })
//   scene.add(kelapa.group)
//   kelapa.update(tDetik, angin)   // angin 0 tenang, 1 kencang, ikuti narasi
//
// Tiap pembuat mengembalikan { group, update(t, angin), height }.
// group berakar di tanah (y=0 di pangkal batang), satuan meter.

import * as T from 'three/webgpu'

// ---------- util ----------
const rngOf = seed => {
  let s = (seed >>> 0) || 1
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}
const lerp = (a, b, u) => a + (b - a) * u
const clamp01 = u => Math.max(0, Math.min(1, u))

const MAT = {}
function mat(key, make) { return MAT[key] || (MAT[key] = make()) }
const leafMat = () => mat('leaf', () => new T.MeshStandardMaterial({
  vertexColors: true, roughness: 0.85, metalness: 0, side: T.DoubleSide,
  emissive: 0x16330f, emissiveIntensity: 0.55 }))
const barkMat = () => mat('bark', () => new T.MeshStandardMaterial({
  vertexColors: true, roughness: 1, metalness: 0 }))
const blobMat = () => mat('blob', () => new T.MeshStandardMaterial({
  vertexColors: true, roughness: 0.95, metalness: 0, flatShading: false }))

// Tekstur ranting daun prosedural (canvas): puluhan daun kecil bergradasi
// hijau + tulang daun, latar transparan. Dipakai kartu daun kanopi/semak/
// pohon jauh — inilah yang membuat dedaunan terbaca daun, bukan segitiga.
let _sprigTex = null
function sprigTexture() {
  if (_sprigTex) return _sprigTex
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')
  const rnd = rngOf(20261231)
  const greens = ['#1e5c26', '#2c7a34', '#3d9440', '#57b84a', '#74cc58', '#8fdc6a']
  // ranting utama + cabang
  g.strokeStyle = 'rgba(74,56,34,0.9)'; g.lineCap = 'round'
  for (let b = 0; b < 7; b++) {
    g.lineWidth = 3.2 - b * 0.3
    g.beginPath()
    g.moveTo(128, 256)
    g.quadraticCurveTo(128 + (rnd() - 0.5) * 130, 150, 40 + rnd() * 176, 18 + rnd() * 70)
    g.stroke()
  }
  // daun: elips runcing dua sisi, terang di tengah, gelap di tepi
  for (let i = 0; i < 150; i++) {
    const x = 22 + rnd() * 212, y = 14 + rnd() * 228
    const len = 26 + rnd() * 34, wid = len * (0.30 + rnd() * 0.14)
    const ang = rnd() * Math.PI * 2
    const col = greens[Math.floor(Math.pow(rnd(), 1.4) * greens.length)]
    g.save(); g.translate(x, y); g.rotate(ang)
    const grad = g.createLinearGradient(0, -wid / 2, 0, wid / 2)
    grad.addColorStop(0, col); grad.addColorStop(0.5, '#a8e884'); grad.addColorStop(1, col)
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(-len / 2, 0)
    g.quadraticCurveTo(-len * 0.12, -wid / 2, len / 2, 0)
    g.quadraticCurveTo(-len * 0.12, wid / 2, -len / 2, 0)
    g.fill()
    g.strokeStyle = 'rgba(20,60,24,0.55)'; g.lineWidth = 1.4
    g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke()
    g.restore()
  }
  _sprigTex = new T.CanvasTexture(c)
  _sprigTex.colorSpace = T.SRGBColorSpace
  _sprigTex.anisotropy = 4
  return _sprigTex
}
const sprigMat = () => mat('sprig', () => new T.MeshStandardMaterial({
  map: sprigTexture(), alphaTest: 0.32, vertexColors: true,
  roughness: 0.9, metalness: 0, side: T.DoubleSide,
  emissive: 0x14300e, emissiveIntensity: 0.38 }))

// Tekstur awan lembut (canvas): gumpalan radial berlapis, putih terang di
// atas, biru-abu teduh di bawah — sprite bervolume, bukan elips pipih.
let _cloudTex = null
function cloudTexture() {
  if (_cloudTex) return _cloudTex
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const g = c.getContext('2d')
  const rnd = rngOf(777)
  const puff = (x, y, r, inner, outer) => {
    const grad = g.createRadialGradient(x, y - r * 0.25, r * 0.1, x, y, r)
    grad.addColorStop(0, inner); grad.addColorStop(0.62, outer); grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2); g.fill()
  }
  // lapisan teduh bawah dulu, lalu mahkota terang
  for (let i = 0; i < 26; i++) {
    const u = rnd(), x = 60 + u * 392
    const y = 158 + Math.sin(u * Math.PI) * -26 + (rnd() - 0.5) * 34
    puff(x, y, 42 + rnd() * 58, 'rgba(196,212,230,0.55)', 'rgba(178,198,222,0.28)')
  }
  for (let i = 0; i < 34; i++) {
    const u = rnd(), x = 52 + u * 408
    const y = 128 - Math.sin(u * Math.PI) * 52 + (rnd() - 0.5) * 44
    puff(x, y, 34 + rnd() * 62, 'rgba(255,255,255,0.92)', 'rgba(240,246,252,0.42)')
  }
  for (let i = 0; i < 14; i++) {  // puncak terang kecil
    const u = 0.18 + rnd() * 0.64, x = 60 + u * 392
    puff(x, 92 - Math.sin(u * Math.PI) * 34 + (rnd() - 0.5) * 22,
      22 + rnd() * 34, 'rgba(255,255,255,0.98)', 'rgba(255,255,255,0.35)')
  }
  _cloudTex = new T.CanvasTexture(c)
  _cloudTex.colorSpace = T.SRGBColorSpace
  return _cloudTex
}
const fruitMat = color => mat('fruit' + color, () => new T.MeshStandardMaterial({
  color, roughness: 0.55, metalness: 0 }))
const flatMat = color => mat('flat' + color, () => new T.MeshStandardMaterial({
  color, roughness: 0.9, metalness: 0 }))
const basicMat = color => mat('basic' + color, () => new T.MeshBasicMaterial({
  color, side: T.DoubleSide }))

function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh }

// Gabung banyak geometri ber-warna-vertex jadi satu (posisi+warna+indeks).
function mergeGeos(list) {
  let vTotal = 0, iTotal = 0
  for (const g of list) {
    vTotal += g.attributes.position.count
    iTotal += g.index ? g.index.count : g.attributes.position.count
  }
  const pos = new Float32Array(vTotal * 3), col = new Float32Array(vTotal * 3)
  const uv = new Float32Array(vTotal * 2)
  const idx = new Uint32Array(iTotal)
  let vo = 0, io = 0
  for (const g of list) {
    pos.set(g.attributes.position.array, vo * 3)
    col.set(g.attributes.color.array, vo * 3)
    if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2)
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo
      io += g.index.count
    } else {
      for (let i = 0; i < g.attributes.position.count; i++) idx[io + i] = i + vo
      io += g.attributes.position.count
    }
    vo += g.attributes.position.count
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.BufferAttribute(col, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setIndex(new T.BufferAttribute(idx, 1))
  geo.computeVertexNormals()
  return geo
}

// Warnai semua vertex satu warna (variasi acak halus).
function paint(geo, hex, rnd, vary = 0.06) {
  const c = new T.Color(hex), n = geo.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const f = 1 - vary / 2 + rnd() * vary
    col[i * 3] = c.r * f; col[i * 3 + 1] = c.g * f; col[i * 3 + 2] = c.b * f
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3))
  return geo
}

// Tabung sepanjang kurva, radius menirus, warna bergradasi.
// opts.rings: jumlah ruas (cincin gelap + radius berdenyut) — batang kelapa.
// opts.stripes: garis vertikal pelepah — batang semu pisang.
// opts.bark: guratan kulit kasar acak — batang peneduh.
function taperedTube(points, r0, r1, hexA, hexB, rnd, radial = 7, opts = {}) {
  const curve = new T.CatmullRomCurve3(points)
  const segs = Math.max(10, points.length * (opts.rings ? 14 : 5))
  const geo = new T.TubeGeometry(curve, segs, 1, radial, false)
  const pos = geo.attributes.position, ring = radial + 1
  const cA = new T.Color(hexA), cB = new T.Color(hexB)
  const col = new Float32Array(pos.count * 3)
  const center = new T.Vector3(), v = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const u = Math.floor(i / ring) / segs
    const ang = (i % ring) / radial * Math.PI * 2
    curve.getPointAt(clamp01(u), center)
    let r = lerp(r0, r1, u)
    let shade = 0.94 + rnd() * 0.12
    if (opts.rings) {
      const ph = (u * opts.rings) % 1
      const groove = Math.pow(Math.max(0, 1 - Math.abs(ph - 0.5) * 3.2), 2)
      r *= 1 - groove * 0.10
      shade *= 1 - groove * 0.34
      shade *= 0.96 + 0.08 * Math.sin(ang * 9 + u * 40)      // serat vertikal
    }
    if (opts.stripes) {
      const st = 0.5 + 0.5 * Math.sin(ang * opts.stripes + Math.sin(u * 9) * 0.7)
      shade *= 0.82 + st * 0.30
      if (Math.sin(ang * 3 + 1.3) > 0.86) shade *= 0.72      // bercak cokelat
    }
    if (opts.bark) {
      const g = Math.sin(ang * 11 + Math.sin(u * 26) * 2.2) * Math.sin(u * 60 + ang * 3)
      r *= 1 + g * 0.045
      shade *= 0.84 + Math.abs(g) * 0.30
    }
    v.fromBufferAttribute(pos, i).sub(center).multiplyScalar(r).add(center)
    pos.setXYZ(i, v.x, v.y, v.z)
    const c = cA.clone().lerp(cB, u)
    col[i * 3] = c.r * shade; col[i * 3 + 1] = c.g * shade; col[i * 3 + 2] = c.b * shade
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  return shadowed(new T.Mesh(geo, barkMat()))
}

// Helaian daun lebar (pisang): tulang melengkung, penampang V, sobek tepi acak,
// garis tulang daun menyamping (warna bergaris halus sepanjang helaian).
function bladeGeo({ len, width, rise, droop, fold = 0.35, tears = 0,
                    hexBase, hexTip, rnd, segs = 26 }) {
  const posArr = [], colArr = [], idx = []
  const cB = new T.Color(hexBase), cT = new T.Color(hexTip)
  const tearAt = []
  if (tears) for (let i = 0; i < tears; i++) tearAt.push(3 + Math.floor(rnd() * (segs - 6)))
  const ACROSS = 9   // penampang halus 9 titik: sisi gelap tidak bersudut lagi
  for (let i = 0; i <= segs; i++) {
    const u = i / segs
    const x = u * len
    const y = len * (rise * Math.sin(u * Math.PI * 0.62) - droop * u * u)
    let w = width * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) * (1 - u * 0.55)
    for (const ti of tearAt) {  // sobek tepi bergradasi, bukan potongan separuh
      const d = Math.abs(i - ti)
      if (d === 0) w *= 0.58; else if (d === 1) w *= 0.82; else if (d === 2) w *= 0.94
    }
    const c = cB.clone().lerp(cT, u)
    const vein = 0.95 + 0.05 * Math.sin(u * len * 46)        // tulang daun rapat
    for (let j = 0; j < ACROSS; j++) {
      const s = j / (ACROSS - 1) * 2 - 1                     // -1..1 melintang
      const dz = s * w
      const dy = w * fold * (1 - s * s) - Math.abs(s) * w * 0.16
        + Math.sin(u * 22 + s * 2.4) * 0.008                 // riak tepi halus
      posArr.push(x, y + dy, dz)
      const f = vein * (1.10 - Math.abs(s) * 0.20)           // tulang terang, tepi dalam
        * (0.97 + 0.06 * Math.sin(u * 30 + s * 5))
      colArr.push(c.r * f, c.g * f, c.b * f)
    }
    if (i < segs) {
      const a = i * ACROSS
      for (let j = 0; j < ACROSS - 1; j++)
        idx.push(a + j, a + j + ACROSS, a + j + 1, a + j + 1, a + j + ACROSS, a + j + ACROSS + 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colArr, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Pelepah kelapa SUNGGUHAN: tulang tengah (rachis) + helai anak daun pinnate
// berpasangan kiri-kanan, tiap helai pita menirus melengkung turun, sudut V.
// Satu geometri gabungan per pelepah. Sumbu +x keluar, pangkal di origin.
function frondGeo({ len, droop = 0.34, hexBase, hexTip, rnd, pairs = 30 }) {
  const cB = new T.Color(hexBase), cT = new T.Color(hexTip)
  const spineY = u => len * (0.30 * Math.sin(u * Math.PI * 0.60) - droop * u * u)
  const geos = []
  // rachis
  const rachisPts = []
  for (let i = 0; i <= 6; i++) { const u = i / 6; rachisPts.push(new T.Vector3(u * len, spineY(u), 0)) }
  const rachis = taperedTube(rachisPts, 0.030, 0.006, 0x6d7a35, 0x8a9a44, rnd, 6)
  geos.push(rachis.geometry)
  // helai anak daun
  const posArr = [], colArr = [], idx = []
  let vo = 0
  for (let p = 0; p < pairs; p++) {
    const u = 0.06 + (p / (pairs - 1)) * 0.94
    const bx = u * len, by = spineY(u)
    const leafLen = len * 0.36 * Math.sin(Math.PI * Math.min(1, 0.14 + u * 0.92)) * (1 - u * 0.30)
    for (const side of [-1, 1]) {
      const jitter = (rnd() - 0.5) * 0.14
      const fwd = 0.52 - u * 0.18 + jitter          // helai menyapu ke ujung
      const upV = 0.42 - u * 0.30                   // sudut V membuka ke bawah di ujung
      const cLeaf = cB.clone().lerp(cT, u * 0.8 + rnd() * 0.2)
      const segs = 4
      for (let i = 0; i <= segs; i++) {
        const s = i / segs
        const cx = bx + Math.sin(fwd) * leafLen * s
        const cz = side * Math.cos(fwd) * leafLen * s
        const cy = by + leafLen * (upV * s - 0.55 * s * s)   // naik V lalu menjuntai
        const w = 0.030 * Math.sin(Math.PI * Math.min(1, 0.18 + s * 0.9)) * (1 - s * 0.75)
        // pita tegak miring: lebar menyamping-searah tulang pelepah
        const px = Math.cos(fwd) * w, pz = -side * Math.sin(fwd) * w
        const f = 0.90 + rnd() * 0.20
        posArr.push(cx - px, cy - w * 0.7, cz - pz, cx, cy + w * 0.25, cz, cx + px, cy - w * 0.7, cz + pz)
        for (let k = 0; k < 3; k++) colArr.push(cLeaf.r * f, cLeaf.g * f, cLeaf.b * f)
        if (i < segs) {
          const a = vo + i * 3
          idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5)
        }
      }
      vo += (segs + 1) * 3
    }
  }
  const leaflets = new T.BufferGeometry()
  leaflets.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  leaflets.setAttribute('color', new T.Float32BufferAttribute(colArr, 3))
  leaflets.setIndex(idx)
  geos.push(leaflets)
  return mergeGeos(geos)
}

// Las vertex berimpit (ikosahedron non-indexed) supaya normal halus —
// gumpalan tidak lagi terbaca segitiga faceted.
function weldGeo(geo) {
  const pos = geo.attributes.position, col = geo.attributes.color
  const map = new Map(), P = [], C = [], idx = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const key = Math.round(x * 4096) + ',' + Math.round(y * 4096) + ',' + Math.round(z * 4096)
    let id = map.get(key)
    if (id === undefined) {
      id = P.length / 3; map.set(key, id)
      P.push(x, y, z); C.push(col.getX(i), col.getY(i), col.getZ(i))
    } else {  // rata-ratakan warna vertex berimpit
      C[id * 3] = (C[id * 3] + col.getX(i)) / 2
      C[id * 3 + 1] = (C[id * 3 + 1] + col.getY(i)) / 2
      C[id * 3 + 2] = (C[id * 3 + 2] + col.getZ(i)) / 2
    }
    idx.push(id)
  }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  out.setAttribute('color', new T.Float32BufferAttribute(C, 3))
  out.setIndex(idx)
  out.computeVertexNormals()
  return out
}

// Gumpalan daun: ikosahedron terdeformasi multi-oktaf, inti gelap di bawah
// kartu daun bertekstur. Normal halus (weld), warna gradasi atas-terang.
function blobGeo(r, hexA, hexB, rnd, squash = 0.72, detail = 2) {
  const geo = new T.IcosahedronGeometry(r, detail)
  const pos = geo.attributes.position, v = new T.Vector3()
  const cA = new T.Color(hexA), cB = new T.Color(hexB)
  const col = new Float32Array(pos.count * 3)
  const p1 = rnd() * 9, p2 = rnd() * 9, p3 = rnd() * 9
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = 1 + 0.13 * Math.sin(v.x * 3.1 / r + p1) * Math.cos(v.y * 2.7 / r + p2)
                + 0.08 * Math.sin(v.z * 4.3 / r + p3)
                + 0.045 * Math.sin((v.x + v.y * 1.7) * 9.0 / r + p2)
                + 0.025 * Math.sin((v.z - v.y) * 15.0 / r + p1)
    v.multiplyScalar(n); v.y *= squash
    pos.setXYZ(i, v.x, v.y, v.z)
    const c = cA.clone().lerp(cB, clamp01(0.42 + v.y / (r * 1.25)))
    const speckle = 0.86 + 0.26 * Math.abs(Math.sin(v.x * 13 / r + p1) * Math.sin(v.z * 11 / r + p3))
    const f = speckle * (0.95 + 0.10 * Math.sin(v.x * 7 / r + v.y * 9 / r))
    col[i * 3] = c.r * f; col[i * 3 + 1] = c.g * f; col[i * 3 + 2] = c.b * f
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3))
  return weldGeo(geo)
}

// Kartu ranting-daun BERTEKSTUR tersebar padat di permukaan gumpalan:
// tiap kartu membawa puluhan daun lukisan canvas, tepi alpha tidak bersegi,
// variasi warna tint per kartu. Dua lapis kedalaman (luar terang, dalam
// teduh) supaya kanopi punya volume, bukan kulit tipis.
function leafCards(r, squash, hexA, hexB, rnd, n = 150, size = 0.30) {
  const posArr = [], colArr = [], uvArr = [], idx = []
  const cA = new T.Color(hexA), cB = new T.Color(hexB)
  let vo = 0
  for (let i = 0; i < n; i++) {
    const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1)
    const d = new T.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph) * squash, Math.sin(ph) * Math.sin(th))
    if (d.y < -r * 0.62) continue
    const depth = rnd()                       // 0 permukaan luar, 1 dalam teduh
    const c = d.clone().multiplyScalar(r * (1.02 - depth * 0.20 + rnd() * 0.08))
    const nrm = d.clone().normalize()
    const tan = new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(nrm).normalize()
    const bit = nrm.clone().cross(tan)
    const s = size * (0.75 + rnd() * 0.65) * (1 - depth * 0.18)
    const col = cA.clone().lerp(cB, clamp01(rnd() * 0.8 + (nrm.y * 0.5 + 0.5) * 0.35))
    const f = (1.06 - depth * 0.38) * (0.88 + rnd() * 0.28)
    // kartu sedikit melengkung (tengah menonjol keluar)
    const corners = [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]]
    for (const [a, b, u, v] of corners) {
      const p = c.clone().addScaledVector(tan, a * s).addScaledVector(bit, b * s)
        .addScaledVector(nrm, (0.16 - Math.abs(a) * 0.20) * s)
      posArr.push(p.x, p.y, p.z)
      colArr.push(col.r * f, col.g * f, col.b * f)
      uvArr.push(u, v)
    }
    idx.push(vo, vo + 1, vo + 2, vo, vo + 2, vo + 3)
    vo += 4
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colArr, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvArr, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Kembang sepatu: 5 kelopak + benang sari kuning menjulur. Menghadap +z.
function hibiscusGeo(hexPetal, rnd, scale = 1) {
  const geos = []
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const petal = new T.CircleGeometry(0.045, 9)
    petal.scale(1, 1.25, 1)
    petal.translate(0, 0.042, 0)
    petal.rotateZ(a)
    petal.rotateX(-0.35)
    geos.push(paint(petal, hexPetal, rnd, 0.14))
  }
  const center = new T.SphereGeometry(0.016, 8, 6)
  center.translate(0, 0, 0.012)
  geos.push(paint(center, 0xb81f3e, rnd, 0.1))
  const stamen = new T.CylinderGeometry(0.004, 0.006, 0.055, 5)
  stamen.rotateX(Math.PI / 2.4); stamen.translate(0, -0.012, 0.030)
  geos.push(paint(stamen, 0xf2c230, rnd, 0.1))
  const geo = mergeGeos(geos)
  geo.scale(scale, scale, scale)
  return geo
}

// Pendaftar goyangan angin.
function windRig() {
  const items = []
  return {
    add(obj, amp, speed) {
      items.push({ obj, amp, speed, phase: Math.random() * 9, base: obj.rotation.clone() })
    },
    update(t, angin) {
      const a = 0.25 + angin
      for (const it of items) {
        const s = Math.sin(t * it.speed + it.phase)
        const s2 = Math.sin(t * it.speed * 0.63 + it.phase * 1.7)
        it.obj.rotation.z = it.base.z + it.amp * a * (0.6 * s + 0.4 * s2)
        it.obj.rotation.x = it.base.x + it.amp * 0.55 * a * Math.cos(t * it.speed * 0.81 + it.phase)
      }
    }
  }
}

// ---------- KELAPA ----------
export function createKelapa({ seed = 1, height = 7.5, lean = 0.16 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group(), rig = windRig()
  const leanDir = rnd() * Math.PI * 2
  const lx = Math.cos(leanDir) * lean * height, lz = Math.sin(leanDir) * lean * height
  const pts = []
  for (let i = 0; i <= 5; i++) {
    const u = i / 5
    pts.push(new T.Vector3(lx * u * u, height * u, lz * u * u))
  }
  // batang beruas rapat + pangkal membesar (bola akar)
  group.add(taperedTube(pts, 0.20, 0.105, 0x7d6549, 0xa8906c, rnd, 10,
    { rings: Math.round(height / 0.30) }))
  const bole = shadowed(new T.Mesh(paint(new T.SphereGeometry(0.30, 12, 9), 0x6e5740, rnd, 0.16), barkMat()))
  bole.position.y = 0.10; bole.scale.y = 0.72
  group.add(bole)
  const top = pts[5]
  // mahkota: pangkal pelepah membungkus ujung batang
  const crown = shadowed(new T.Mesh(paint(new T.SphereGeometry(0.24, 11, 9), 0x7d8f3e, rnd, 0.18), barkMat()))
  crown.position.copy(top).y -= 0.06; crown.scale.y = 1.25
  group.add(crown)
  const tiers = [
    { n: 6, tilt: 0.88, len: 0.30, droop: 0.14, base: 0x3f9e3a, tip: 0x6fca52 },
    { n: 9, tilt: 0.30, len: 0.37, droop: 0.30, base: 0x2c8430, tip: 0x53b543 },
    { n: 7, tilt: -0.34, len: 0.33, droop: 0.52, base: 0x5f8c30, tip: 0xa3a83c },
  ]
  for (const tier of tiers) {
    for (let i = 0; i < tier.n; i++) {
      const yaw = (i / tier.n) * Math.PI * 2 + rnd() * 0.5
      const holder = new T.Group()
      holder.position.copy(top)
      holder.rotation.y = yaw
      const frond = shadowed(new T.Mesh(frondGeo({
        len: height * tier.len * (0.9 + rnd() * 0.25), droop: tier.droop,
        hexBase: tier.base, hexTip: tier.tip, rnd }), leafMat()))
      frond.rotation.z = tier.tilt + (rnd() - 0.5) * 0.22
      holder.add(frond)
      group.add(holder)
      rig.add(frond, 0.045, 1.15 + rnd() * 0.5)
    }
  }
  // janur muda tegak di tengah
  const spear = shadowed(new T.Mesh(frondGeo({
    len: height * 0.20, droop: 0.05, hexBase: 0x63b84e, hexTip: 0x93d96a, rnd, pairs: 20 }), leafMat()))
  spear.position.copy(top); spear.rotation.z = 1.25; spear.rotation.y = rnd() * 3
  group.add(spear)
  rig.add(spear, 0.03, 1.3)
  // buah kelapa mengelompok di bawah mahkota
  const nFruit = 8 + Math.floor(rnd() * 4)
  for (let i = 0; i < nFruit; i++) {
    const a = rnd() * Math.PI * 2, rr = 0.17 + rnd() * 0.15
    const fruit = shadowed(new T.Mesh(
      paint(new T.SphereGeometry(0.150 + rnd() * 0.04, 11, 9),
        rnd() < 0.7 ? 0x7fae3c : 0xc7a83a, rnd, 0.12), barkMat()))
    fruit.position.set(top.x + Math.cos(a) * rr, top.y - 0.34 - rnd() * 0.20,
                       top.z + Math.sin(a) * rr)
    fruit.scale.y = 1.14
    group.add(fruit)
  }
  return { group, update: rig.update, height: height * 1.18 }
}

// ---------- PISANG ----------
export function createPisang({ seed = 2, height = 3.1, _pup = false } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group(), rig = windRig()
  const stemH = height * 0.62
  // batang semu bergaris pelepah + pangkal pelepah kering
  group.add(taperedTube(
    [new T.Vector3(0, -0.1, 0), new T.Vector3(0.03, stemH * 0.5, 0.02),
     new T.Vector3(-0.02, stemH, -0.02)],
    0.21, 0.125, 0x7d9b46, 0xb0c168, rnd, 12, { stripes: 7 }))
  for (let i = 0; i < 4; i++) {  // pelepah kering menggantung di pangkal daun
    const a = rnd() * Math.PI * 2
    const dry = shadowed(new T.Mesh(bladeGeo({
      len: height * 0.30, width: 0.16, rise: 0.05, droop: 0.85, fold: 0.4,
      tears: 4, hexBase: 0xa98a4a, hexTip: 0xc9ad62, rnd, segs: 16 }), leafMat()))
    dry.position.set(Math.cos(a) * 0.10, stemH * (0.72 + rnd() * 0.2), Math.sin(a) * 0.10)
    dry.rotation.y = -a; dry.rotation.z = -0.5
    group.add(dry)
  }
  const nLeaf = 10
  for (let i = 0; i < nLeaf; i++) {
    const u = i / nLeaf
    const holder = new T.Group()
    holder.position.set(0, stemH - 0.14 + u * 0.32, 0)
    holder.rotation.y = u * Math.PI * 2 + rnd() * 0.6
    // tangkai daun (pelepah) dari batang ke helaian
    const petiole = taperedTube(
      [new T.Vector3(0, 0, 0), new T.Vector3(0.30, 0.10, 0), new T.Vector3(0.52, 0.13, 0)],
      0.045, 0.028, 0x8fa653, 0xa9bc62, rnd, 7, { stripes: 5 })
    holder.add(petiole)
    const leaf = shadowed(new T.Mesh(bladeGeo({
      len: height * (0.54 + rnd() * 0.16), width: 0.33,
      rise: 0.32, droop: 0.55 + rnd() * 0.2, fold: 0.36, tears: 5,
      hexBase: 0x359a44, hexTip: 0x7ed45e, rnd, segs: 36 }), leafMat()))
    leaf.position.x = 0.48
    leaf.rotation.z = 0.40 - u * 0.48 + (rnd() - 0.5) * 0.15
    leaf.rotation.x = (rnd() - 0.5) * 0.55
    holder.add(leaf)
    holder.rotation.z = 0.10 - u * 0.12
    group.add(holder)
    rig.add(holder, 0.055, 0.95 + rnd() * 0.45)
  }
  if (!_pup) {
    const bunch = new T.Group()
    bunch.position.set(0.05, stemH + 0.05, 0)
    bunch.rotation.y = rnd() * Math.PI * 2
    bunch.add(taperedTube(
      [new T.Vector3(0, 0, 0), new T.Vector3(0.34, 0.16, 0),
       new T.Vector3(0.52, -0.08, 0), new T.Vector3(0.54, -0.55, 0)],
      0.045, 0.03, 0x8fa653, 0x7d9b46, rnd, 7))
    for (let row = 0; row < 5; row++) {
      const y = -0.02 - row * 0.115, n = 6
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + row * 0.5
        const finger = shadowed(new T.Mesh(
          paint(new T.CapsuleGeometry(0.033, 0.11, 3, 8),
            row < 2 ? 0x9db84e : 0xc9bd55, rnd, 0.10), barkMat()))
        finger.position.set(0.53 + Math.cos(a) * 0.088, y, Math.sin(a) * 0.088)
        finger.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7 + 0.35)
        bunch.add(finger)
      }
    }
    const heart = shadowed(new T.Mesh(
      paint(new T.SphereGeometry(0.088, 11, 10), 0x7a2d4e, rnd, 0.14), barkMat()))
    heart.position.set(0.54, -0.69, 0); heart.scale.set(0.85, 1.5, 0.85)
    bunch.add(heart)
    group.add(bunch)
    rig.add(bunch, 0.05, 0.9)
  }
  let pup = null
  if (!_pup) {
    pup = createPisang({ seed: seed + 91, height: height * 0.38, _pup: true })
    pup.group.position.set(0.44, 0, 0.20)
    group.add(pup.group)
    const pup2 = createPisang({ seed: seed + 57, height: height * 0.26, _pup: true })
    pup2.group.position.set(-0.38, 0, -0.16)
    group.add(pup2.group)
    const upd = pup.update
    pup = { update: (t, a) => { upd(t, a); pup2.update(t, a) } }
  }
  const update = (t, angin) => { rig.update(t, angin); if (pup) pup.update(t, angin) }
  return { group, update, height }
}

// ---------- POHON PENEDUH KAMPUNG ----------
export function createPeneduh({ seed = 3, height = 6.0, canopyR = 3.1 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group(), rig = windRig()
  const trunkH = height * 0.52
  group.add(taperedTube(
    [new T.Vector3(0, -0.15, 0), new T.Vector3(0.10, trunkH * 0.55, 0.05),
     new T.Vector3(-0.05, trunkH, -0.03)],
    0.36, 0.20, 0x5f4630, 0x8a6a48, rnd, 11, { bark: true }))
  for (let i = 0; i < 5; i++) {  // akar banir
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.4
    group.add(taperedTube(
      [new T.Vector3(Math.cos(a) * 0.62, -0.06, Math.sin(a) * 0.62),
       new T.Vector3(Math.cos(a) * 0.32, 0.38, Math.sin(a) * 0.32),
       new T.Vector3(Math.cos(a) * 0.17, 0.82, Math.sin(a) * 0.17)],
      0.11, 0.045, 0x5f4630, 0x7d5f40, rnd, 7, { bark: true }))
  }
  // cabang utama + ranting: ujung menirus masuk ke dalam kanopi, tidak terpotong
  const nBranch = 7
  const blobSpots = []
  for (let i = 0; i < nBranch; i++) {
    const a = (i / nBranch) * Math.PI * 2 + rnd() * 0.5
    const reach = canopyR * (0.60 + rnd() * 0.28)
    const end = new T.Vector3(Math.cos(a) * reach, height * (0.82 + rnd() * 0.10),
                              Math.sin(a) * reach)
    const mid = new T.Vector3(Math.cos(a) * reach * 0.45, trunkH + height * 0.17,
                              Math.sin(a) * reach * 0.45)
    group.add(taperedTube(
      [new T.Vector3(-0.05, trunkH - 0.12, -0.03), mid, end.clone().multiplyScalar(1.04).setY(end.y + 0.12)],
      0.14, 0.018, 0x6e5138, 0x93744f, rnd, 8, { bark: true }))
    for (let j = 0; j < 3; j++) {  // ranting menyebar dari tengah cabang
      const ta = a + (rnd() - 0.5) * 1.5
      const tEnd = mid.clone().add(new T.Vector3(
        Math.cos(ta) * reach * 0.55, height * (0.14 + rnd() * 0.12), Math.sin(ta) * reach * 0.55))
      group.add(taperedTube([mid, mid.clone().lerp(tEnd, 0.55).add(new T.Vector3(0, 0.14, 0)), tEnd],
        0.055, 0.010, 0x7d5f40, 0x93744f, rnd, 6, { bark: true }))
      blobSpots.push({ p: tEnd, r: canopyR * (0.20 + rnd() * 0.09) })
    }
    blobSpots.push({ p: end, r: canopyR * (0.27 + rnd() * 0.10) })
    blobSpots.push({ p: end.clone().multiplyScalar(0.70).setY(height * 0.88), r: canopyR * (0.24 + rnd() * 0.08) })
    blobSpots.push({ p: end.clone().multiplyScalar(1.10).setY(height * 0.76), r: canopyR * (0.22 + rnd() * 0.08) })
  }
  blobSpots.push({ p: new T.Vector3(0, height * 0.99, 0), r: canopyR * 0.34 })
  blobSpots.push({ p: new T.Vector3(0.3, height * 0.90, -0.2), r: canopyR * 0.28 })
  for (const { p, r } of blobSpots) {
    const holder = new T.Group()
    holder.position.copy(p)
    const blob = shadowed(new T.Mesh(blobGeo(r * 0.92, 0x1a4d22, 0x3d8a38, rnd, 0.64, 3), blobMat()))
    const cards = shadowed(new T.Mesh(
      leafCards(r, 0.64, 0x9fd8a0, 0xe8ffd8, rnd, 170, 0.34), sprigMat()))
    holder.add(blob, cards)
    group.add(holder)
    rig.add(holder, 0.014, 0.7 + rnd() * 0.4)
  }
  return { group, update: rig.update, height: height * 1.08 }
}

// ---------- SEMAK PAGAR ----------
export function createSemakPagar({ seed = 4, length = 4.2, height = 0.85 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group(), rig = windRig()
  // badan semak: banyak gumpalan daun KECIL berlapis, bukan satu ulat mulus
  const blobs = [], cardsAll = []
  const n = Math.round(length / 0.125)
  for (let i = 0; i <= n; i++) {
    const x = -length / 2 + (i / n) * length
    const layers = 3
    for (let ly = 0; ly < layers; ly++) {
      const r = height * (0.30 - ly * 0.045) * (0.85 + rnd() * 0.4)
      const g = blobGeo(r * 0.82, 0x1a4d22, 0x3d8a38, rnd, 0.85, 3)
      const px = x + (rnd() - 0.5) * 0.16
      const py = height * (0.26 + ly * 0.30) * (0.88 + 0.16 * Math.sin(i * 0.9 + ly)) + (rnd() - 0.5) * 0.09
      const pz = (rnd() - 0.5) * height * (0.52 - ly * 0.13)
      g.translate(px, py, pz)
      blobs.push(g)
      const cg = leafCards(r, 0.85, 0x9fd8a0, 0xe8ffd8, rnd, 95, 0.23)
      cg.translate(px, py, pz)
      cardsAll.push(cg)
    }
  }
  const body = shadowed(new T.Mesh(mergeGeos(blobs), blobMat()))
  const cards = shadowed(new T.Mesh(mergeGeos(cardsAll), sprigMat()))
  const holder = new T.Group()
  holder.add(body, cards)
  group.add(holder)
  rig.add(holder, 0.008, 1.4)
  // kembang sepatu terbaca: besar, di permukaan luar semak, menghadap keluar/atas
  const flowerGeos = []
  const nF = Math.round(length * 6)
  for (let i = 0; i < nF; i++) {
    const x = -length / 2 + rnd() * length
    const side = rnd() < 0.5 ? -1 : 1
    const y = height * (0.45 + rnd() * 0.55)
    const z = side * height * (0.30 + rnd() * 0.16)
    const fg = hibiscusGeo(rnd() < 0.65 ? 0xe83a5e : (rnd() < 0.5 ? 0xf2789f : 0xf2f0e4),
      rnd, 1.15 + rnd() * 0.5)
    const m = new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(-0.15 - rnd() * 0.35, side > 0 ? 0 : Math.PI, rnd() * 0.6, 'YXZ'))
      .setPosition(x, y, z)
    fg.applyMatrix4(m)
    flowerGeos.push(fg)
  }
  const flowers = shadowed(new T.Mesh(mergeGeos(flowerGeos), leafMat()))
  group.add(flowers)
  return { group, update: rig.update, height }
}

// ---------- PENUTUP TANAH TROPIS ----------
// Pengganti bunga Eropa WeedsJS: rumpun daun lebar rendah + bunga kecil
// tropis jarang (kembang sepatu/kertas mini), tersebar mengikuti densityAt.
export function createPenutupTanah({ seed = 21, extent = 15, heightAt = () => 0,
                                     densityAt = () => 1, count = 260 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group(), rig = windRig()
  const leafGeos = [], flowerGeos = []
  let placed = 0, guard = 0
  while (placed < count && guard++ < count * 30) {
    const x = (rnd() - 0.5) * extent * 1.7
    const z = (rnd() - 0.5) * extent * 1.7 + 2
    if (densityAt(x, z) < 0.25) continue
    const y = heightAt(x, z)
    const nLeaf = 5 + Math.floor(rnd() * 4)
    for (let i = 0; i < nLeaf; i++) {
      const g = bladeGeo({ len: 0.30 + rnd() * 0.22, width: 0.085, rise: 0.55,
        droop: 0.30, fold: 0.4, hexBase: 0x2c7a34, hexTip: 0x63c24c, rnd, segs: 8 })
      const m = new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(0, rnd() * Math.PI * 2, 0.55 + rnd() * 0.4, 'YXZ'))
        .setPosition(x, y + 0.02, z)
      g.applyMatrix4(m)
      leafGeos.push(g)
    }
    if (rnd() < 0.16) {  // bunga tropis jarang, bukan hamparan poppy
      const fg = hibiscusGeo(rnd() < 0.6 ? 0xe83a5e : 0xf2a03d, rnd, 0.75)
      const m = new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(-0.9, rnd() * Math.PI * 2, 0, 'YXZ'))
        .setPosition(x, y + 0.30 + rnd() * 0.12, z)
      fg.applyMatrix4(m)
      flowerGeos.push(fg)
    }
    placed++
  }
  const leaves = shadowed(new T.Mesh(mergeGeos(leafGeos), leafMat()))
  group.add(leaves)
  if (flowerGeos.length) group.add(shadowed(new T.Mesh(mergeGeos(flowerGeos), leafMat())))
  rig.add(leaves, 0.006, 1.6)
  return { group, update: rig.update, height: 0.4 }
}

// ---------- HORIZON: UJUNG PANDANGAN ----------
// Lapisan jauh berurutan: siluet pohon + rumah kampung (dekat), bukit hijau
// berkabut, gunung biru pucat, awan. Warna sudah dihaze + fog scene bekerja
// sama: makin jauh makin pucat kebiruan (kedalaman atmosfer).
// Menghadap -z ke kamera yang melihat +z; tanam group di origin dunia,
// lapisan membentang z +26..+95 dan menyamping x -70..+70.
function ridgeGeo({ width = 190, baseY = -2, peak = 16, seed = 5, hexLow, hexHigh, jag = 1 }) {
  const rnd = rngOf(seed)
  const segs = 90, posArr = [], colArr = [], idx = []
  const cL = new T.Color(hexLow), cH = new T.Color(hexHigh)
  const p1 = rnd() * 9, p2 = rnd() * 9, p3 = rnd() * 9
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, x = (u - 0.5) * width
    let h = peak * (0.45
      + 0.30 * Math.sin(u * 9.4 + p1) + 0.18 * Math.sin(u * 23 + p2)
      + 0.13 * Math.sin(u * 51 + p3) * jag + 0.05 * Math.sin(u * 113 + p1) * jag)
    h = Math.max(peak * 0.16, h)
    // tepi turun supaya tidak terpotong keras di sisi frame
    h *= 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, Math.max(0, u)))
    posArr.push(x, baseY, 0, x, h, 0)
    const cTop = cL.clone().lerp(cH, 0.38)
    colArr.push(cL.r, cL.g, cL.b, cTop.r, cTop.g, cTop.b)
    if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colArr, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// ---------- RUMAH PANGGUNG KAMPUNG SULAWESI ----------
// Tekstur canvas prosedural: dinding papan vertikal/horizontal berurat kayu,
// atap seng bergelombang berkarat atau rumbia berlapis serat. Tanpa aset luar.
const _houseTexCache = new Map()
function houseTexture(kind, baseHex, seed = 1) {
  const key = kind + ':' + baseHex + ':' + (seed % 5)
  if (_houseTexCache.has(key)) return _houseTexCache.get(key)
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d'), rnd = rngOf(seed * 7919 + baseHex)
  const base = new T.Color(baseHex)
  const css = (col, a = 1) => `rgba(${Math.round(col.r*255)},${Math.round(col.g*255)},${Math.round(col.b*255)},${a})`
  g.fillStyle = css(base); g.fillRect(0, 0, 512, 512)
  if (kind === 'plank' || kind === 'floor') {
    const rows = kind === 'floor' ? 9 : 11, rh = 512 / rows
    for (let r = 0; r < rows; r++) {
      const tone = base.clone().offsetHSL((rnd()-0.5)*0.012, (rnd()-0.5)*0.04, 0.045+(rnd()-0.5)*0.06)
      g.fillStyle = css(tone); g.fillRect(0, r*rh, 512, rh)
      // urat kayu memanjang + mata kayu jarang
      for (let i = 0; i < 26; i++) {
        const y = r*rh + rnd()*rh
        g.strokeStyle = `rgba(58,38,22,${0.05+rnd()*0.13})`; g.lineWidth = 0.8+rnd()*1.8
        g.beginPath(); g.moveTo(-10, y)
        g.bezierCurveTo(150, y+(rnd()-0.5)*7, 350, y+(rnd()-0.5)*7, 522, y+(rnd()-0.5)*5); g.stroke()
      }
      if (rnd() < 0.55) {
        const x = rnd()*512, y = r*rh + rh*(0.3+rnd()*0.4)
        for (let k = 4; k > 0; k--) {
          g.strokeStyle = `rgba(70,45,25,${0.16+0.08*k})`; g.lineWidth = 1.6
          g.beginPath(); g.ellipse(x, y, k*4.6, k*2.5, 0.1, 0, Math.PI*2); g.stroke()
        }
      }
      g.fillStyle = 'rgba(38,24,14,0.72)'; g.fillRect(0, (r+1)*rh-3, 512, 3)
      g.fillStyle = 'rgba(255,244,214,0.20)'; g.fillRect(0, r*rh, 512, 2)
      const joint = rnd()*512
      g.fillStyle = 'rgba(38,24,14,0.55)'; g.fillRect(joint, r*rh, 3, rh)
      for (const nx of [18, 494]) { g.fillStyle='rgba(35,30,28,0.38)'; g.beginPath(); g.arc(nx, r*rh+rh/2, 3, 0, Math.PI*2); g.fill() }
    }
  } else if (kind === 'seng') {
    for (let x = 0; x < 512; x += 32) {
      const grad = g.createLinearGradient(x, 0, x+32, 0)
      grad.addColorStop(0, 'rgba(35,38,42,0.48)'); grad.addColorStop(0.28, 'rgba(255,255,255,0.28)')
      grad.addColorStop(0.55, 'rgba(255,255,255,0.03)'); grad.addColorStop(1, 'rgba(30,32,36,0.42)')
      g.fillStyle = grad; g.fillRect(x, 0, 32, 512)
    }
    for (let y = 126; y < 512; y += 128) { g.fillStyle='rgba(40,38,36,0.55)'; g.fillRect(0,y,512,4); g.fillStyle='rgba(255,255,255,0.20)'; g.fillRect(0,y+4,512,2) }
    for (let i = 0; i < 90; i++) { // karat + noda hujan
      const x=rnd()*512, y=rnd()*512, r=4+rnd()*34
      const grad=g.createRadialGradient(x,y,1,x,y,r)
      grad.addColorStop(0,`rgba(139,72,38,${0.10+rnd()*0.24})`); grad.addColorStop(1,'rgba(139,72,38,0)')
      g.fillStyle=grad; g.beginPath(); g.ellipse(x,y,r*0.55,r,0,0,Math.PI*2); g.fill()
    }
  } else { // rumbia: lapis serat daun menurun
    for (let y = 0; y < 512; y += 54) {
      const tone = base.clone().offsetHSL(0, 0, (rnd()-0.5)*0.07)
      g.fillStyle = css(tone); g.fillRect(0, y, 512, 58)
      for (let i = 0; i < 260; i++) {
        const x=rnd()*512, len=34+rnd()*34
        g.strokeStyle = rnd()<0.5 ? `rgba(62,44,20,${0.18+rnd()*0.25})` : `rgba(226,196,128,${0.13+rnd()*0.22})`
        g.lineWidth = 1+rnd()*2.2
        g.beginPath(); g.moveTo(x,y-4); g.lineTo(x+(rnd()-0.5)*13,y+len); g.stroke()
      }
      g.fillStyle='rgba(48,32,15,0.62)'; g.fillRect(0,y+50,512,5)
    }
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace; tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = 4
  _houseTexCache.set(key, tex)
  return tex
}
function houseMat(kind, hex, seed, haze = 0, rx = 1, ry = 1, rough = 0.92) {
  const tex = houseTexture(kind, hex, seed).clone()
  tex.needsUpdate = true; tex.repeat.set(rx, ry)
  const tint = new T.Color(0xffffff).lerp(new T.Color(0xc9d9e4), haze * 0.72)
  return new T.MeshStandardMaterial({ map: tex, color: tint, roughness: rough, metalness: kind === 'seng' ? 0.22 : 0 })
}
function solidHouseMat(hex, haze = 0, rough = 0.9) {
  const col = new T.Color(hex).lerp(new T.Color(0xb9cdd9), haze * 0.62)
  return new T.MeshStandardMaterial({ color: col, roughness: rough, metalness: 0 })
}

// Rumah panggung kampung: depan menghadap -z, berakar di tanah y=0.
// detail 'dekat' = properti halaman penuh; 'jauh' = siluet + bukaan tetap
// terbaca, properti diringkas. haze 0..1 memucatkan ke kabut berjenjang.
export function createRumahKampung({ seed = 41, scale = 1, detail = 'dekat', haze = 0 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group()
  const near = detail === 'dekat'
  const W = (4.15 + rnd() * 0.65), D = (3.05 + rnd() * 0.45)
  const floorY = 1.02 + rnd() * 0.22, wallH = 2.18 + rnd() * 0.22
  const wallHex = [0xd8c49c, 0xb9c4a2, 0x9fc0b8, 0xc7a878, 0xe2d3ae][Math.floor(rnd()*5)]
  const trimHex = [0x6d4a2f, 0x315c58, 0x7a3f2a, 0x4d5f43][Math.floor(rnd()*4)]
  const roofKind = rnd() < 0.58 ? 'seng' : 'rumbia'
  const roofHex = roofKind === 'seng' ? [0x9aa0a2, 0x8d6a58, 0x7e8b8d][Math.floor(rnd()*3)]
                                      : [0x8a6a3d, 0x77572f, 0x96764a][Math.floor(rnd()*3)]
  const doorSide = rnd() < 0.5 ? -1 : 1
  const mats = {
    wall: houseMat('plank', wallHex, seed, haze, 1.5, 1),
    wallSide: houseMat('plank', new T.Color(wallHex).offsetHSL(0,0,-0.035).getHex(), seed+2, haze, 1.15, 1),
    floor: houseMat('floor', 0x9a764e, seed+4, haze, 1.6, 1.2),
    roof: houseMat(roofKind, roofHex, seed+6, haze, 2.2, 1.35, roofKind === 'seng' ? 0.62 : 0.98),
    trim: solidHouseMat(trimHex, haze), darkWood: solidHouseMat(0x5d4128, haze),
    post: solidHouseMat(0x6a4c30, haze), glass: solidHouseMat(0x22343e, haze, 0.38),
    curtain: solidHouseMat([0xe8ddc4,0xd9e4e2,0xe6c9bd][Math.floor(rnd()*3)], haze),
  }
  const add = (geo, material, x=0, y=0, z=0, rx=0, ry=0, rz=0) => {
    const m = new T.Mesh(geo, material)
    m.position.set(x,y,z); m.rotation.set(rx,ry,rz)
    m.castShadow = near; m.receiveShadow = near
    group.add(m); return m
  }
  const box = (w,h,d,material,x,y,z,rx=0,ry=0,rz=0) => add(new T.BoxGeometry(w,h,d),material,x,y,z,rx,ry,rz)
  // batu umpak + tiang panggung terbaca + balok + silang pengaku
  const postXs = [-W/2+0.28, 0, W/2-0.28], postZs = [-D/2+0.25, D/2-0.25]
  for (const px of postXs) for (const pz of postZs) {
    add(new T.CylinderGeometry(0.24,0.30,0.18,9), solidHouseMat(0x8b8d86,haze), px,0.09,pz)
    box(0.17,floorY,0.17,mats.post,px,floorY/2+0.08,pz)
  }
  for (const pz of postZs) box(W-0.25,0.16,0.18,mats.darkWood,0,floorY-0.10,pz)
  for (const px of postXs) box(0.16,0.15,D-0.2,mats.darkWood,px,floorY-0.23,0)
  for (const s of [-1,1]) { // pengaku diagonal depan
    const brace = box(0.09,1.25,0.09,mats.darkWood,s*(W/4),floorY/2,-D/2+0.25)
    brace.rotation.z = s*0.72
  }
  // lantai + teras depan
  box(W+0.34,0.16,D+0.30,mats.floor,0,floorY+0.02,0)
  const porchD = 0.92
  box(W*0.72,0.14,porchD,mats.floor,doorSide*W*0.10,floorY+0.01,-D/2-porchD/2+0.08)
  for (const s of [-1,1]) box(0.13,floorY,0.13,mats.post,doorSide*W*0.10+s*W*0.32,floorY/2,-D/2-porchD+0.18)
  // badan dinding papan + lis sudut + balok atas/bawah
  const wallY = floorY + 0.10 + wallH/2
  const walls = new T.Mesh(new T.BoxGeometry(W,wallH,D),
    [mats.wallSide,mats.wallSide,mats.trim,mats.trim,mats.wall,mats.wall])
  walls.position.y = wallY; walls.castShadow = near; walls.receiveShadow = near; group.add(walls)
  for (const sx of [-1,1]) for (const sz of [-1,1])
    box(0.14,wallH+0.04,0.14,mats.trim,sx*(W/2-0.02),wallY,sz*(D/2-0.02))
  box(W+0.10,0.15,0.12,mats.trim,0,floorY+0.17,-D/2-0.035)
  box(W+0.10,0.16,0.12,mats.trim,0,floorY+wallH+0.02,-D/2-0.035)
  // segitiga gable papan di ujung kiri-kanan
  const roofBaseY = floorY + wallH + 0.10, roofPeakY = roofBaseY + 1.28 + rnd()*0.22
  for (const s of [-1,1]) {
    const shape = new T.Shape([new T.Vector2(-D/2,0),new T.Vector2(D/2,0),new T.Vector2(0,roofPeakY-roofBaseY)])
    const geo = new T.ShapeGeometry(shape)
    const uv = geo.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,(uv.getX(i)/D+0.5)*1.2,uv.getY(i)/1.4)
    add(geo,mats.wallSide,s*(W/2-0.015),roofBaseY,0,0,s*Math.PI/2,0)
    box(0.10,0.12,D+0.08,mats.trim,s*(W/2+0.01),roofBaseY+0.02,0)
  }
  // atap dua lereng tebal bertekstur + bubungan + lisplang
  const overX=0.48, overZ=0.48, slopeLen=Math.hypot(D/2+overZ,roofPeakY-roofBaseY)+0.08
  const slopeAng=Math.atan2(roofPeakY-roofBaseY,D/2+overZ)
  for (const s of [-1,1]) {
    const roof = box(W+overX*2,0.10,slopeLen,mats.roof,0,(roofBaseY+roofPeakY)/2+0.05,s*(D/4+overZ/2-0.02))
    roof.rotation.x = s*slopeAng
    box(W+overX*2,0.15,0.07,mats.trim,0,roofBaseY-0.02,s*(D/2+overZ-0.02))
  }
  const ridge = add(new T.CylinderGeometry(0.11,0.11,W+overX*2+0.08,10),mats.trim,0,roofPeakY+0.10,0)
  ridge.rotation.z = Math.PI/2
  // atap teras miring kecil di atas pintu
  const porchRoof = box(W*0.78,0.08,1.28,mats.roof,doorSide*W*0.10,roofBaseY-0.18,-D/2-0.48)
  porchRoof.rotation.x = -0.30
  // pintu berbingkai, panel, gagang; jendela gelap berbingkai + palang + daun jendela
  const frontZ=-D/2-0.045, doorX=doorSide*W*0.24
  box(0.92,1.78,0.10,mats.trim,doorX,floorY+0.99,frontZ)
  box(0.76,1.64,0.12,houseMat('plank',trimHex,seed+9,haze,0.55,1),doorX,floorY+0.97,frontZ-0.025)
  for (const py of [0.55,1.12]) box(0.52,0.42,0.035,mats.darkWood,doorX,floorY+py,frontZ-0.10)
  add(new T.SphereGeometry(0.045,10,8),solidHouseMat(0xc9a44a,haze,0.35),doorX-doorSide*0.28,floorY+0.98,frontZ-0.13)
  const windowAt=(x,y,z,ry=0,w=0.78,h=0.88)=>{
    const holder=new T.Group(); holder.position.set(x,y,z); holder.rotation.y=ry; group.add(holder)
    const put=(geo,material,px,py,pz,rz=0)=>{const m=new T.Mesh(geo,material);m.position.set(px,py,pz);m.rotation.z=rz;m.castShadow=near;m.receiveShadow=near;holder.add(m);return m}
    put(new T.BoxGeometry(w+0.16,h+0.16,0.10),mats.trim,0,0,0)
    put(new T.BoxGeometry(w,h,0.12),mats.glass,0,0,-0.018)
    put(new T.BoxGeometry(w*0.42,h*0.82,0.025),mats.curtain,-w*0.24,0,-0.088)
    put(new T.BoxGeometry(0.055,h,0.045),mats.trim,0,0,-0.095)
    put(new T.BoxGeometry(w,0.055,0.045),mats.trim,0,0,-0.095)
    put(new T.BoxGeometry(w+0.24,0.09,0.18),mats.trim,0,-h/2-0.10,-0.04)
    if (near) for (const s of [-1,1]) {
      const shutter=put(new T.BoxGeometry(w*0.40,h*0.96,0.045),houseMat('plank',trimHex,seed+12,haze,0.4,1),s*(w/2+0.15),0,-0.045)
      shutter.rotation.y=s*0.16
    }
  }
  windowAt(-doorSide*W*0.27,floorY+1.48,frontZ)
  if (W>4.35) windowAt(doorSide*W*0.43,floorY+1.48,frontZ,0,0.58,0.78)
  windowAt(W/2+0.045,floorY+1.45,-0.45,Math.PI/2,0.72,0.84)
  windowAt(-W/2-0.045,floorY+1.45,0.35,-Math.PI/2,0.72,0.84)
  // tangga kayu ke teras + pegangan
  const stairX=doorX, stairTopZ=-D/2-porchD+0.12, steps=5
  for (let i=0;i<steps;i++) {
    const u=i/(steps-1)
    box(0.86,0.09,0.30,mats.floor,stairX,0.18+u*(floorY-0.16),stairTopZ-(1-u)*0.92)
  }
  for (const s of [-1,1]) {
    const rail=box(0.07,0.07,1.45,mats.darkWood,stairX+s*0.48,floorY*0.62+0.42,stairTopZ-0.46)
    rail.rotation.x=0.72
    box(0.08,0.86,0.08,mats.post,stairX+s*0.48,0.43,stairTopZ-0.90)
  }
  // pagar teras sebagian (celah di tangga)
  for (let i=0;i<6;i++) {
    const x=doorSide*W*0.10-W*0.32+i*(W*0.64/5)
    if (Math.abs(x-stairX)<0.52) continue
    box(0.055,0.62,0.055,mats.trim,x,floorY+0.42,-D/2-porchD+0.16)
  }
  box(W*0.66,0.07,0.07,mats.trim,doorSide*W*0.10,floorY+0.74,-D/2-porchD+0.16)
  const cloths=[]
  if (near) {
    // jemuran samping: tiang, tali, kain berwarna berkibar parameter angin
    const jx=-doorSide*(W/2+1.05), jz=-0.55
    for (const s of [-1,1]) box(0.07,1.75,0.07,mats.post,jx,0.88,jz+s*1.15)
    const line=add(new T.CylinderGeometry(0.012,0.012,2.3,5),solidHouseMat(0xe8e2d2,haze),jx,1.68,jz)
    line.rotation.x=Math.PI/2
    const clothHex=[0xd94f3d,0x2f7fc4,0xf2c230,0x3da35d,0xf3ead8]
    for (let i=0;i<4;i++) {
      const pivot=new T.Group(); pivot.position.set(jx,1.68,jz-0.82+i*0.55); group.add(pivot)
      const cloth=new T.Mesh(new T.PlaneGeometry(0.46,0.62,4,4),
        new T.MeshStandardMaterial({color:clothHex[(i+seed)%clothHex.length],roughness:0.95,side:T.DoubleSide}))
      cloth.position.y=-0.32; cloth.rotation.y=Math.PI/2; cloth.castShadow=true; pivot.add(cloth); cloths.push(pivot)
    }
    // tumpukan kayu bakar bawah rumah + tempayan + keranjang
    for (let r=0;r<3;r++) for (let i=0;i<4-r;i++) {
      const log=add(new T.CylinderGeometry(0.11,0.12,0.95,9),mats.darkWood,
        doorSide*(W/2-0.72),0.16+r*0.20,-D/2+0.55+i*0.24+r*0.10)
      log.rotation.z=Math.PI/2
      const end=add(new T.CircleGeometry(0.105,12),solidHouseMat(0xd8b982,haze),
        doorSide*(W/2-0.72)-0.485,0.16+r*0.20,-D/2+0.55+i*0.24+r*0.10)
      end.rotation.y=-Math.PI/2
    }
    const jarPts=[[0.02,0],[0.30,0.03],[0.42,0.28],[0.40,0.58],[0.27,0.78],[0.30,0.88],[0.36,0.92]]
      .map(p=>new T.Vector2(p[0],p[1]))
    add(new T.LatheGeometry(jarPts,18),solidHouseMat(0x9a5b3d,haze,0.82),-doorSide*(W/2+0.48),0,-D/2-0.35)
    add(new T.CylinderGeometry(0.34,0.27,0.42,12,1,true),solidHouseMat(0xb08a52,haze),doorSide*(W/2+0.42),0.21,-D/2-0.55)
  }
  group.scale.setScalar(scale)
  const update=(t,angin)=>{
    cloths.forEach((pivot,i)=>{
      pivot.rotation.z=Math.sin(t*(1.7+i*0.23)+seed+i)*(0.06+angin*0.20)
      pivot.rotation.x=Math.cos(t*(1.25+i*0.19)+i*2)*(0.03+angin*0.08)
    })
  }
  return { group, update, height:(roofPeakY+0.2)*scale, width:(W+1)*scale }
}

function rumahKampung(rnd, scale = 1, haze = 0.28) {
  return createRumahKampung({ seed: 1000 + Math.floor(rnd()*100000), scale,
    detail: 'jauh', haze }).group
}

// Pohon jauh BETULAN, bukan lollipop: batang bercabang, kanopi payung
// (trembesi) atau bulat (mangga) dari inti halus + kartu daun bertekstur,
// warna dihaze per baris (makin jauh makin pucat kebiruan).
function siluetPohonJauh(rnd, h, hex) {
  const g = new T.Group()
  const umbrella = rnd() < 0.45
  const trunkH = h * (umbrella ? 0.52 : 0.42)
  const lean = (rnd() - 0.5) * 0.5
  const trunk = taperedTube(
    [new T.Vector3(0, -0.1, 0), new T.Vector3(lean * 0.4, trunkH * 0.6, 0),
     new T.Vector3(lean, trunkH, 0)], 0.20, 0.10, 0x4a5a48, 0x5c6e58, rnd, 7)
  trunk.castShadow = false
  g.add(trunk)
  const cTop = new T.Color(hex).offsetHSL(0, 0.10, 0.07)
  const cLow = new T.Color(hex).offsetHSL(0, 0.06, -0.10)
  const blobs = [], cards = []
  const nB = umbrella ? 6 : 5
  for (let i = 0; i < nB; i++) {
    const a = (i / nB) * Math.PI * 2 + rnd() * 0.7
    const reach = h * (umbrella ? 0.30 : 0.20) * (0.55 + rnd() * 0.6)
    const cx = lean + Math.cos(a) * reach
    const cy = umbrella ? h * (0.86 + rnd() * 0.10) : h * (0.68 + rnd() * 0.24)
    const cz = Math.sin(a) * reach * 0.8
    const r = h * (umbrella ? 0.21 : 0.24) * (0.8 + rnd() * 0.45)
    // cabang ke tiap gumpalan
    const branch = taperedTube(
      [new T.Vector3(lean, trunkH - 0.1, 0),
       new T.Vector3(lean + (cx - lean) * 0.55, trunkH + (cy - trunkH) * 0.55, cz * 0.55),
       new T.Vector3(cx, cy, cz)], 0.07, 0.02, 0x4a5a48, 0x5c6e58, rnd, 5)
    branch.castShadow = false
    g.add(branch)
    const b = blobGeo(r * 0.92, cLow.getHex(), cTop.getHex(), rnd, umbrella ? 0.52 : 0.78, 3)
    b.translate(cx, cy, cz)
    blobs.push(b)
    const tint = new T.Color(0xffffff).lerp(new T.Color(hex), 0.24)
    const cg = leafCards(r, umbrella ? 0.52 : 0.78,
      tint.clone().multiplyScalar(0.80).getHex(), tint.getHex(), rnd, 135, h * 0.105)
    cg.translate(cx, cy, cz)
    cards.push(cg)
  }
  const canopy = new T.Mesh(mergeGeos(blobs), blobMat())
  const leaf = new T.Mesh(mergeGeos(cards), sprigMat())
  g.add(canopy, leaf)
  return g
}

function siluetKelapaJauh(rnd, h, hex) {
  const g = new T.Group()
  const lean = (rnd() - 0.5) * 0.35
  const trunk = taperedTube(
    [new T.Vector3(0, 0, 0), new T.Vector3(lean * h * 0.4, h * 0.55, 0),
     new T.Vector3(lean * h, h, 0)], 0.13, 0.07, 0x5a6650, 0x6a7a5e, rnd, 6)
  trunk.castShadow = false
  g.add(trunk)
  for (let i = 0; i < 9; i++) {
    const holder = new T.Group()
    holder.position.set(lean * h, h, 0)
    holder.rotation.y = (i / 9) * Math.PI * 2 + rnd() * 0.4
    const frond = new T.Mesh(frondGeo({
      len: h * 0.42, droop: 0.38, hexBase: hex, hexTip: hex, rnd, pairs: 16 }), leafMat())
    frond.rotation.z = 0.55 - (i % 3) * 0.42
    holder.add(frond)
    g.add(holder)
  }
  return g
}

export function createHorizon({ seed = 31, heightAt = () => 0 } = {}) {
  const rnd = rngOf(seed)
  const group = new T.Group()
  const clouds = []
  // gunung jauh biru pucat (2 lapis) + bukit hijau berkabut
  const layers = [
    { z: 96, peak: 40, seed: seed + 3, hexLow: 0x93b4d4, hexHigh: 0xc2d9ec },
    { z: 74, peak: 28, seed: seed + 7, hexLow: 0x6f97ba, hexHigh: 0xa4c2da },
    { z: 54, peak: 16, seed: seed + 11, hexLow: 0x4f7d60, hexHigh: 0x7ea882 },
    { z: 40, peak: 9.5, seed: seed + 13, hexLow: 0x3f6e48, hexHigh: 0x63955e },
  ]
  for (const L of layers) {
    const ridge = new T.Mesh(ridgeGeo(L), mat('ridge', () => new T.MeshBasicMaterial({
      vertexColors: true, side: T.DoubleSide })))
    ridge.position.z = L.z
    group.add(ridge)
  }
  // punggungan samping kiri-kanan supaya pandangan menyamping tidak kosong
  for (const s of [-1, 1]) {
    const side = new T.Mesh(ridgeGeo({ width: 130, peak: 13, seed: seed + 17 + s,
      hexLow: 0x6d9a78, hexHigh: 0x97ba96 }),
      mat('ridge', () => new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
    side.rotation.y = s * Math.PI / 2.6
    side.position.set(s * 52, 0, 34)
    group.add(side)
  }
  const contactMat = new T.MeshBasicMaterial({
    color: 0x2e4a30, transparent: true, opacity: 0.20, depthWrite: false })
  // siluet pohon jauh berlapis (makin jauh makin pucat)
  const treeRows = [
    { z: 25, n: 16, h: [4.2, 6.2], hex: 0x2e6034, spread: 62 },
    { z: 32, n: 20, h: [5, 7.5], hex: 0x41704c, spread: 78 },
    { z: 39, n: 22, h: [6, 9], hex: 0x548060, spread: 92 },
  ]
  for (const row of treeRows) {
    for (let i = 0; i < row.n; i++) {
      const x = (rnd() - 0.5) * row.spread
      if (Math.abs(x) < 4.5 && row.z < 30) continue      // celah jalur di tengah
      const z = row.z + (rnd() - 0.5) * 5
      const h = row.h[0] + rnd() * (row.h[1] - row.h[0])
      const tree = rnd() < 0.38 ? siluetKelapaJauh(rnd, h * 1.15, row.hex)
                                : siluetPohonJauh(rnd, h, row.hex)
      tree.position.set(x, heightAt(x, z) - 0.2, z)
      tree.rotation.y = rnd() * Math.PI * 2
      group.add(tree)
      const tsh = new T.Mesh(new T.CircleGeometry(1, 24), contactMat)
      tsh.rotation.x = -Math.PI / 2
      tsh.scale.set(h * 0.55, h * 0.30, 1)
      tsh.position.set(x - h * 0.18, heightAt(x, z) + 0.06, z + 0.4)
      tsh.renderOrder = 1
      group.add(tsh)
    }
  }
  // rumah kampung + bale di kejauhan tepi jalur
  const houseSpots = [[-11, 24, 0.4], [12, 26, -0.5], [-17, 30, 0.9],
                      [18.5, 32, -0.8], [-8.5, 33, 0.2], [9, 36, -0.3]]
  for (const [x, z, ry] of houseSpots) {
    const house = rumahKampung(rnd, 0.95 + rnd() * 0.3, Math.min(0.52, 0.16 + (z - 24) * 0.018))
    house.position.set(x, heightAt(x, z) - 0.05, z)
    house.rotation.y = ry
    group.add(house)
    const hsh = new T.Mesh(new T.CircleGeometry(1, 24), contactMat)
    hsh.rotation.x = -Math.PI / 2
    hsh.scale.set(3.4, 2.0, 1)
    hsh.position.set(x - 0.8, heightAt(x, z) + 0.06, z + 0.5)
    hsh.renderOrder = 1
    group.add(hsh)
  }
  // awan: sprite bervolume lembut berlapis (tekstur canvas gradasi radial,
  // mahkota terang + perut teduh biru-abu) + bayangan awan lembut di tanah
  const cloudShadowMat = new T.MeshBasicMaterial({
    color: 0x2e4a3a, transparent: true, opacity: 0.13, depthWrite: false })
  for (let i = 0; i < 9; i++) {
    const cloud = new T.Group()
    const w = 20 + rnd() * 18
    const layers = [
      { dx: 0, dy: 0, s: 1, op: 0.96 },
      { dx: -w * 0.30, dy: -w * 0.045, s: 0.66, op: 0.85 },
      { dx: w * 0.32, dy: w * 0.035, s: 0.58, op: 0.80 },
      { dx: w * 0.08, dy: w * 0.10, s: 0.52, op: 0.90 },
    ]
    for (const L of layers) {
      const sp = new T.Sprite(new T.SpriteMaterial({
        map: cloudTexture(), transparent: true, opacity: L.op,
        depthWrite: false, fog: false,
        color: new T.Color(0xffffff).lerp(new T.Color(0xdceaf6), rnd() * 0.35) }))
      sp.scale.set(w * L.s, w * L.s * 0.50, 1)
      sp.position.set(L.dx, L.dy, (rnd() - 0.5) * 3)
      cloud.add(sp)
    }
    const cx = (rnd() - 0.5) * 130, cz = 52 + rnd() * 55
    cloud.position.set(cx, 25 + rnd() * 14, cz)
    cloud.userData.speed = 0.25 + rnd() * 0.4
    clouds.push(cloud)
    group.add(cloud)
    // bayangan awan: elips gelap lembut di tanah jauh, bergeser ikut awan
    const sh = new T.Mesh(new T.CircleGeometry(1, 28), cloudShadowMat)
    sh.rotation.x = -Math.PI / 2
    sh.scale.set(w * 0.62, w * 0.30, 1)
    sh.position.set(cx - 6, heightAt(cx, Math.min(cz, 44)) + 0.55, Math.min(cz, 46))
    sh.renderOrder = 1
    cloud.userData.shadow = sh
    group.add(sh)
  }
  const update = (t, angin) => {
    for (const c of clouds) {
      c.position.x += Math.sin(t * 0.01 + c.userData.speed * 9) * 0.002
        + c.userData.speed * (0.35 + angin) * 0.016
      if (c.position.x > 85) c.position.x = -85
      if (c.userData.shadow) c.userData.shadow.position.x = c.position.x - 6
    }
  }
  return { group, update, height: 30 }
}

export const POHON_TROPIS = { createKelapa, createPisang, createPeneduh,
  createSemakPagar, createHorizon, createPenutupTanah, createRumahKampung }
