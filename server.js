'use strict';
/**
 * TÉNÉRÉ AI VIDEO : serveur
 * - Sert le site (dossier public/)
 * - Garde les clés secrètes côté serveur (jamais dans le navigateur)
 * - Lance la génération vidéo chez un moteur : Hugging Face (gratuit) ou fal (payant après crédits)
 *
 * Variables d'environnement (à régler dans Render > Environment) :
 *   HF_TOKEN     Jeton gratuit Hugging Face (lecture). Active le moteur gratuit.
 *   HF_SPACE     Space(s) Gradio à utiliser, séparés par des virgules (essayés dans l'ordre)
 *   HF_API_NAME  Nom du point d'entrée du Space (défaut : /generate_video)
 *   HF_EXTRA     JSON optionnel pour ajouter/remplacer des paramètres du Space
 *   FAL_KEY      Clé fal (optionnelle, moteur de secours)
 *   FAL_MODEL    Modèle fal (défaut : fal-ai/wan/v2.1/1.3b/text-to-video)
 *   ENGINE       "hf" ou "fal" pour forcer un moteur (sinon choisi automatiquement)
 *   ACCESS_CODE  Code d'accès demandé aux visiteurs (recommandé)
 *   DAILY_LIMIT  Nombre max de vidéos par jour pour tout le site (défaut : 5)
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ACCESS_CODE = process.env.ACCESS_CODE || '';
const DAILY_LIMIT = parseInt(process.env.DAILY_LIMIT || '5', 10);
const HF_TOKEN = process.env.HF_TOKEN || '';
// Liste de Spaces essayés dans l'ordre (séparés par des virgules). Le premier qui répond est utilisé.
const HF_SPACES = (process.env.HF_SPACE || 'Wan-AI/Wan-2.2-5B,rahul7star/Wan-2.2-5B,luca115/wan2-2-5b-fast-t2v-i2v-t2i,alexl1973/Wan-2.2-5B')
  .split(',').map((x) => x.trim()).filter(Boolean);
const HF_HEIGHT = parseInt(process.env.HF_HEIGHT || '1024', 10);
const HF_WIDTH = parseInt(process.env.HF_WIDTH || '576', 10);
const HF_API_NAME = process.env.HF_API_NAME || ''; // vide = détecté automatiquement
const FAL_KEY = process.env.FAL_KEY || '';
const FAL_MODEL = process.env.FAL_MODEL || 'fal-ai/wan/v2.1/1.3b/text-to-video';
const ENGINE = (process.env.ENGINE || (HF_TOKEN ? 'hf' : FAL_KEY ? 'fal' : 'none')).toLowerCase();

const PUBLIC_DIR = path.join(__dirname, 'public');
const VIDEO_DIR = path.join(os.tmpdir(), 'tenere-videos');
fs.mkdirSync(VIDEO_DIR, { recursive: true });

const MAX_DURATION = ENGINE === 'hf' ? 10 : ENGINE === 'fal' ? 5 : 10;
const MAX_QUEUE = 3;
const NEGATIVE =
  'static image, slideshow, frozen frame, still pose, blurry, low quality, distorted body, extra limbs, text, watermark, visible face';

const jobs = new Map();
const queue = [];
let running = false;
let usage = { day: today(), count: 0 };

function today() { return new Date().toISOString().slice(0, 10); }
function remainingToday() {
  if (usage.day !== today()) usage = { day: today(), count: 0 };
  return Math.max(0, DAILY_LIMIT - usage.count);
}

/* ---------- Moteurs ---------- */

function friendlyError(err) {
  const raw = String((err && (err.message || err.detail)) || err || 'Erreur inconnue');
  if (/^Aucun moteur/.test(raw)) return raw.slice(0, 600);
  if (/quota|ZeroGPU|exceeded/i.test(raw)) {
    return "Le quota gratuit de calcul GPU est épuisé pour aujourd'hui (Hugging Face). Réessaie demain, ou utilise un autre compte/jeton.";
  }
  if (/401|403|token|unauthorized|forbidden/i.test(raw)) {
    return 'Accès refusé par le moteur : vérifie le jeton (HF_TOKEN ou FAL_KEY) dans Render.';
  }
  if (/402|credit|balance|billing|exhausted/i.test(raw)) {
    return 'Plus de crédits chez le moteur. Utilise le moteur gratuit Hugging Face (HF_TOKEN).';
  }
  if (/resolve app config|not found|404|sleeping|runtime error|paused|building/i.test(raw)) {
    return "Le Space Hugging Face est introuvable, en pause ou en erreur. Change HF_SPACE dans Render ou réessaie plus tard.";
  }
  return raw.slice(0, 300);
}

async function saveVideo(url, headers) {
  // Télécharge la vidéo sur le serveur (3 essais, 2 minutes max chacun).
  // En dernier recours, renvoie le lien direct du moteur pour que la vidéo reste visible.
  let lastErr = null;
  for (let i = 1; i <= 3; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error('code ' + res.status);
      const file = crypto.randomBytes(8).toString('hex') + '.mp4';
      await fsp.writeFile(path.join(VIDEO_DIR, file), Buffer.from(await res.arrayBuffer()));
      return '/videos/' + file;
    } catch (e) {
      lastErr = e;
      console.error('[video] téléchargement, essai ' + i + ' : ' + (e && e.message ? e.message : e));
    }
  }
  console.error('[video] lien direct utilisé : ' + url);
  if (/^https:\/\//.test(url)) return url;
  throw new Error('Téléchargement de la vidéo impossible : ' + (lastErr && lastErr.message));
}

async function trySpace(job, space) {
  const { Client } = await import('@gradio/client');
  job.message = 'Connexion au moteur (' + space + ')…';
  const app = await Client.connect(space, { token: HF_TOKEN });

  let extra = {};
  try { extra = process.env.HF_EXTRA ? JSON.parse(process.env.HF_EXTRA) : {}; } catch (e) { /* ignoré */ }

  // Cherche le point d'entrée qui accepte un "prompt"
  let apiName = HF_API_NAME;
  let names = null;
  try {
    const info = await app.view_api();
    const eps = info.named_endpoints || {};
    const list = Object.keys(eps);
    const wanted = apiName || list.find((n) => (eps[n].parameters || []).some((p) => p.parameter_name === 'prompt'));
    if (wanted && eps[wanted]) {
      apiName = wanted;
      names = (eps[wanted].parameters || []).map((p) => p.parameter_name);
    }
  } catch (e) { /* on tentera quand même */ }
  if (!apiName) apiName = '/generate_video';

  // Valeurs connues, selon le nom des paramètres de ce Space
  const known = {
    image: null, input_image: null, image_input: null,
    prompt: job.prompt,
    negative_prompt: NEGATIVE,
    duration: job.duration, duration_seconds: job.duration,
    height: HF_HEIGHT, width: HF_WIDTH,
    enhance_prompt: false,
    randomize_seed: true,
    seed: Math.floor(Math.random() * 1000000)
  };
  const params = {};
  for (const k of Object.keys(known)) if (!names || names.includes(k)) params[k] = known[k];
  Object.assign(params, extra);
  console.log('[hf] ' + space + ' ' + apiName + ' paramètres : ' + Object.keys(params).join(', '));

  const sub = app.submit(apiName, params);
  for await (const msg of sub) {
    if (msg.type === 'status') {
      if (msg.stage === 'error') throw new Error(msg.message || 'Erreur du moteur');
      if (msg.stage === 'pending') {
        job.message = typeof msg.position === 'number'
          ? 'File d\'attente chez le moteur : position ' + (msg.position + 1)
          : 'En attente d\'un processeur graphique…';
      } else if (msg.stage === 'generating') {
        job.message = 'Génération en cours chez le moteur…';
      }
    } else if (msg.type === 'data') {
      const first = Array.isArray(msg.data) ? msg.data[0] : msg.data;
      const url = first && (first.url || (first.video && first.video.url));
      if (!url) throw new Error("Le moteur n'a renvoyé aucune vidéo.");
      job.message = 'Récupération de la vidéo…';
      return saveVideo(url, HF_TOKEN ? { Authorization: 'Bearer ' + HF_TOKEN } : {});
    }
  }
  throw new Error("Le moteur s'est arrêté sans résultat.");
}

// Cherche sur Hugging Face des Spaces de génération vidéo qui tournent réellement en ce moment
async function discoverSpaces(skip) {
  const out = [];
  for (const q of ['text to video wan', 'ltx video', 'text-to-video']) {
    try {
      const url = 'https://huggingface.co/api/spaces?search=' + encodeURIComponent(q) +
        '&sort=likes&direction=-1&limit=40&expand[]=runtime&expand[]=sdk';
      const res = await fetch(url, { headers: HF_TOKEN ? { Authorization: 'Bearer ' + HF_TOKEN } : {} });
      if (!res.ok) continue;
      const list = await res.json();
      for (const s of list) {
        const stage = s.runtime && s.runtime.stage;
        const bad = /i2v-only|img2vid|image-to-video|upscal|audio|lora-train/i.test(s.id);
        if (stage === 'RUNNING' && (!s.sdk || s.sdk === 'gradio') && !bad && !skip.includes(s.id) && !out.includes(s.id)) out.push(s.id);
      }
    } catch (e) { /* ignoré */ }
  }
  return out;
}

async function runHf(job) {
  const errors = [];
  const tried = [];
  async function attempt(space) {
    tried.push(space);
    try {
      return { ok: true, url: await trySpace(job, space) };
    } catch (err) {
      const msg = String((err && (err.message || err.detail)) || err);
      console.error('[hf] ' + space + ' : ' + msg);
      if (/quota|exceeded/i.test(msg)) throw err; // inutile d'essayer un autre Space
      errors.push(space + ' : ' + msg.slice(0, 70));
      return { ok: false };
    }
  }
  for (const space of HF_SPACES) {
    const r = await attempt(space);
    if (r.ok) return r.url;
  }
  job.message = 'Recherche d\'un moteur disponible…';
  const found = (await discoverSpaces(tried)).slice(0, 5);
  console.log('[hf] Spaces trouvés en fonctionnement : ' + (found.join(', ') || 'aucun'));
  for (const space of found) {
    const r = await attempt(space);
    if (r.ok) return r.url;
  }
  throw new Error('Aucun moteur disponible pour le moment. Détail : ' + errors.slice(0, 6).join(' | '));
}

async function runFal(job) {
  const { fal } = await import('@fal-ai/client');
  fal.config({ credentials: FAL_KEY });
  job.message = 'Génération en cours chez fal…';
  const result = await fal.subscribe(FAL_MODEL, {
    input: { prompt: job.prompt, negative_prompt: NEGATIVE, aspect_ratio: '9:16', resolution: '480p' },
    logs: false,
    onQueueUpdate: (u) => {
      if (u.status === 'IN_QUEUE') job.message = 'En file d\'attente chez fal…';
      if (u.status === 'IN_PROGRESS') job.message = 'Génération en cours chez fal…';
    }
  });
  const url = result && result.data && result.data.video && result.data.video.url;
  if (!url) throw new Error("fal n'a renvoyé aucune vidéo.");
  job.message = 'Récupération de la vidéo…';
  return saveVideo(url, {});
}

async function processQueue() {
  if (running) return;
  const job = queue.shift();
  if (!job) return;
  running = true;
  job.status = 'running';
  job.message = 'Démarrage…';
  job.startedAt = Date.now();
  try {
    job.videoUrl = ENGINE === 'fal' ? await runFal(job) : await runHf(job);
    job.status = 'done';
    job.message = 'Vidéo prête.';
  } catch (err) {
    job.status = 'error';
    job.error = friendlyError(err);
    usage.count = Math.max(0, usage.count - 1); // échec : on rend le crédit du jour
    console.error('[job ' + job.id + ']', err && err.message ? err.message : err);
  } finally {
    running = false;
    processQueue();
  }
}

/* ---------- HTTP ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 20000) { reject(new Error('Requête trop grande')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(new Error('JSON invalide')); } });
    req.on('error', reject);
  });
}

function serveFile(req, res, dir, rel, extraHeaders) {
  const full = path.normalize(path.join(dir, rel));
  if (!full.startsWith(dir + path.sep) && full !== dir) { res.writeHead(403); return res.end('Interdit'); }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Introuvable'); }
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const headers = Object.assign({ 'Content-Type': type }, extraHeaders || {});
    const range = req.headers.range;
    if (type === 'video/mp4' && range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      const start = m && m[1] ? parseInt(m[1], 10) : 0;
      const end = m && m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
      res.writeHead(206, Object.assign(headers, {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
        'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1
      }));
      return fs.createReadStream(full, { start, end }).pipe(res);
    }
    res.writeHead(200, Object.assign(headers, { 'Content-Length': st.size, 'Accept-Ranges': 'bytes' }));
    fs.createReadStream(full).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = decodeURIComponent(url.pathname);

    if (req.method === 'GET' && p === '/api/status') {
      return sendJson(res, 200, {
        engine: ENGINE,
        engineLabel: ENGINE === 'hf' ? 'Hugging Face (gratuit)' : ENGINE === 'fal' ? 'fal' : 'aucun',
        accessCodeRequired: !!ACCESS_CODE,
        maxDuration: MAX_DURATION,
        remainingToday: remainingToday(),
        dailyLimit: DAILY_LIMIT
      });
    }

    if (req.method === 'POST' && p === '/api/generate') {
      if (ENGINE === 'none') {
        return sendJson(res, 503, { error: "Aucun moteur vidéo n'est configuré sur le serveur. Ajoute HF_TOKEN dans Render (voir le guide)." });
      }
      const body = await readBody(req);
      if (ACCESS_CODE && body.code !== ACCESS_CODE) return sendJson(res, 401, { error: "Code d'accès incorrect." });
      const prompt = String(body.prompt || '').trim().slice(0, 1500);
      if (prompt.length < 5) return sendJson(res, 400, { error: 'Écris une description un peu plus longue.' });
      let duration = Math.round(Number(body.duration) || 5);
      duration = Math.min(Math.max(duration, 1), MAX_DURATION);
      if (remainingToday() <= 0) return sendJson(res, 429, { error: "Limite du jour atteinte (" + DAILY_LIMIT + " vidéos). Reviens demain." });
      if (queue.length >= MAX_QUEUE) return sendJson(res, 429, { error: 'Trop de demandes en attente. Réessaie dans quelques minutes.' });

      usage.count += 1;
      const job = { id: crypto.randomBytes(6).toString('hex'), prompt, duration, status: 'queued', message: 'En attente…', createdAt: Date.now() };
      jobs.set(job.id, job);
      queue.push(job);
      processQueue();
      return sendJson(res, 202, { id: job.id });
    }

    if (req.method === 'GET' && p.startsWith('/api/jobs/')) {
      const job = jobs.get(p.slice('/api/jobs/'.length));
      if (!job) return sendJson(res, 404, { error: 'Tâche introuvable (le serveur a peut-être redémarré).' });
      return sendJson(res, 200, {
        id: job.id, status: job.status, message: job.message, error: job.error || null,
        videoUrl: job.videoUrl || null, position: queue.indexOf(job) + 1,
        elapsed: Math.round((Date.now() - (job.startedAt || job.createdAt)) / 1000)
      });
    }

    if (req.method === 'GET' && p.startsWith('/videos/')) {
      const name = p.slice('/videos/'.length);
      const dl = url.searchParams.get('dl') ? { 'Content-Disposition': 'attachment; filename="tenere-video.mp4"' } : {};
      return serveFile(req, res, VIDEO_DIR, name, dl);
    }

    if (req.method === 'GET') {
      return serveFile(req, res, PUBLIC_DIR, p === '/' ? 'index.html' : p.replace(/^\//, ''));
    }

    res.writeHead(405); res.end();
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Erreur' });
  }
});

// Nettoyage : supprime les vidéos et tâches de plus de 6 h
setInterval(async () => {
  const limit = Date.now() - 6 * 3600 * 1000;
  for (const [id, j] of jobs) if (j.createdAt < limit && j.status !== 'running') jobs.delete(id);
  try {
    for (const f of await fsp.readdir(VIDEO_DIR)) {
      const full = path.join(VIDEO_DIR, f);
      if ((await fsp.stat(full)).mtimeMs < limit) await fsp.unlink(full);
    }
  } catch (e) { /* ignoré */ }
}, 30 * 60 * 1000).unref();

// Une erreur imprévue dans un moteur ne doit jamais arrêter tout le serveur
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e && e.message ? e.message : e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e && e.message ? e.message : e));

server.listen(PORT, () => console.log('TÉNÉRÉ AI VIDEO : port ' + PORT + ' | moteur : ' + ENGINE));





