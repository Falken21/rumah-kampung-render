// Render tur rumah kampung 30 detik 1080x1920 30fps (900 frame JPEG)
// Chrome+puppeteer-core WebGL2. Mode: `node render-rumah-30s.mjs uji`
// hanya frame kunci QA; tanpa argumen render penuh ke frames-rumah-30s/.
let puppeteer
try { puppeteer = (await import('puppeteer-core')).default }
catch { puppeteer = (await import('/home/hatch/workspace/animation-toolbox/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')).default }
import http from 'http'; import fs from 'fs'; import path from 'path'
const root = path.resolve('web')
const types = { '.js':'text/javascript', '.html':'text/html' }
const srv = http.createServer((q,s)=>{
  const p = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404); return s.end() }
  s.writeHead(200, {'Content-Type': types[path.extname(p)] || 'application/octet-stream'})
  fs.createReadStream(p).pipe(s)
}).listen(0)
await new Promise(r => srv.on('listening', r))
const chrome = process.env.CHROME || (process.platform==='win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : '/home/hatch/workspace/.local/opt/google-chrome/opt/google/chrome/chrome')
const uji = process.argv[2] === 'uji'
const START = uji ? 0 : Number(process.argv[2] || 0)
const END = uji ? 900 : Number(process.argv[3] || 900)
const FPS=30, N=900
const outDir = path.resolve(uji ? 'qa-rumah-30s' : 'frames-rumah-30s')
fs.mkdirSync(outDir,{recursive:true})
async function attempt(){
  const t0=Date.now()
  const b = await puppeteer.launch({ executablePath: chrome,
    args:['--no-sandbox','--disable-dev-shm-usage','--ignore-gpu-blocklist','--enable-unsafe-webgpu','--use-angle=swiftshader'] })
  try{
    const pg=await b.newPage(); await pg.setViewport({width:720,height:1280})
    pg.on('pageerror',e=>console.log('ERR',e.message))
    await pg.goto(`http://localhost:${srv.address().port}/rumah-30s.html?gl&fast&w=720`)
    await pg.waitForFunction(()=>window.ready,{timeout:180000})
    const info=await pg.evaluate(()=>({err:window.err,backend:window.backend}))
    console.log('INFO',JSON.stringify(info))
    if(info.err) throw new Error(info.err)
    if (uji) {
      for (const t of [0, 5, 10, 15, 20, 25, 29.9]) {
        const r=await pg.evaluate(tt=>window.captureRumah30(tt),t)
        fs.writeFileSync(path.join(outDir,`uji-t${String(t).replace('.','_')}.jpg`),
          Buffer.from(r.data.split(',')[1],'base64'))
        console.log(`uji t=${t} wind=${r.wind.toFixed(2)} ms=${r.ms.toFixed(1)} elapsed=${((Date.now()-t0)/1000).toFixed(1)}s`)
      }
    } else {
      let msSum=0,msMax=0
      for(let i=START;i<END;i++){
        const t=i/FPS
        const r=await pg.evaluate(tt=>window.captureRumah30(tt),t)
        msSum+=r.ms; msMax=Math.max(msMax,r.ms)
        fs.writeFileSync(path.join(outDir,`f${String(i).padStart(4,'0')}.jpg`),Buffer.from(r.data.split(',')[1],'base64'))
        if(i%100===0||i===N-1) console.log(`frame ${i}/${N} t=${t.toFixed(2)} wind=${r.wind.toFixed(2)} ms=${r.ms.toFixed(1)} elapsed=${((Date.now()-t0)/1000).toFixed(1)}s`)
      }
      console.log(`DONE ${N} frame avg=${(msSum/N).toFixed(1)}ms max=${msMax.toFixed(1)}ms total=${((Date.now()-t0)/1000).toFixed(1)}s`)
    }
  } finally { await b.close() }
}
try{ await attempt() }catch(e){ console.log('RETRY after',e.message); await attempt() }
srv.close()
