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
 *   ARK_API_KEY  Clé BytePlus ModelArk : active Seedance 2.5 (payant, moteur principal)
 *   ARK_MODEL    Modèle Seedance (défaut : dreamina-seedance-2-5-260628 ; économique : dreamina-seedance-2-5-flash-261115)
 *   ARK_BASE_URL Adresse de l'API (défaut : https://ark.ap-southeast.bytepluses.com/api/v3)
 *   NOVAI_KEY    Clé gratuite NovAI (aiapi-pro.com) : moteur CogVideoX-Flash, sans carte bancaire
 *   NOVAI_MODEL  Modèle NovAI (défaut : cogvideox-flash)
 *   NOVAI_BASE_URL Adresse de l'API (défaut : https://aiapi-pro.com/v1)
 *   NOVAI_GAP    Pause en secondes entre deux scènes NovAI (défaut : 8), pour ne pas être bloqué
 *   ENGINE       "seedance", "novai", "hf" ou "fal" pour forcer un moteur (sinon choisi automatiquement)
 *   FALLBACK     Mettre "off" pour désactiver la bascule NovAI -> Wan 2.2 (Hugging Face)
 *   ACCESS_CODE  Code d'accès demandé aux visiteurs (recommandé)
 *   DAILY_LIMIT  Nombre max de générations par jour pour tout le site (défaut : 50)
 *   MAX_SCENES   Nombre max de scènes dans une histoire (défaut : 24, soit 2 minutes)
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PORT = process.env.PORT || 3000;
const ACCESS_CODE = process.env.ACCESS_CODE || '';
const DAILY_LIMIT = parseInt(process.env.DAILY_LIMIT || '50', 10);
const HF_TOKEN = process.env.HF_TOKEN || '';
// Liste de Spaces essayés dans l'ordre (séparés par des virgules). Le premier qui répond est utilisé.
const HF_SPACES = (process.env.HF_SPACE || 'Wan-AI/Wan-2.2-5B,rahul7star/Wan-2.2-5B,luca115/wan2-2-5b-fast-t2v-i2v-t2i,alexl1973/Wan-2.2-5B')
  .split(',').map((x) => x.trim()).filter(Boolean);
const HF_HEIGHT = parseInt(process.env.HF_HEIGHT || '1024', 10);
const HF_WIDTH = parseInt(process.env.HF_WIDTH || '576', 10);
const HF_API_NAME = process.env.HF_API_NAME || ''; // vide = détecté automatiquement
const FAL_KEY = process.env.FAL_KEY || '';
const FAL_MODEL = process.env.FAL_MODEL || 'fal-ai/wan/v2.1/1.3b/text-to-video';
const ARK_API_KEY = process.env.ARK_API_KEY || '';
const ARK_BASE_URL = (process.env.ARK_BASE_URL || 'https://ark.ap-southeast.bytepluses.com/api/v3').replace(/\/+$/, '');
const ARK_MODEL = process.env.ARK_MODEL || 'dreamina-seedance-2-5-260628';
const ARK_FLASH = /flash/i.test(ARK_MODEL); // le modèle flash ne gère que 480p et 720p
const NOVAI_KEY = process.env.NOVAI_KEY || '';
const NOVAI_BASE_URL = (process.env.NOVAI_BASE_URL || 'https://aiapi-pro.com/v1').replace(/\/+$/, '');
const NOVAI_MODEL = process.env.NOVAI_MODEL || 'cogvideox-flash';
const NOVAI_GAP = Math.max(0, parseInt(process.env.NOVAI_GAP || '8', 10)) * 1000;
const NOVAI_WAITS = [20, 60, 120]; // attentes (secondes) quand NovAI répond « trop de demandes »
const ENGINE = (process.env.ENGINE || (ARK_API_KEY ? 'seedance' : NOVAI_KEY ? 'novai' : HF_TOKEN ? 'hf' : FAL_KEY ? 'fal' : 'none')).toLowerCase();
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // photo envoyée pour image -> vidéo

const PUBLIC_DIR = path.join(__dirname, 'public');
const VIDEO_DIR = path.join(os.tmpdir(), 'tenere-videos');
fs.mkdirSync(VIDEO_DIR, { recursive: true });

const MAX_DURATION = ENGINE === 'seedance' ? 15 : ENGINE === 'novai' ? 15 : ENGINE === 'hf' ? 10 : ENGINE === 'fal' ? 5 : 10;
const RESOLUTIONS = ENGINE === 'seedance' ? (ARK_FLASH ? ['480p', '720p'] : ['480p', '720p', '1080p']) : [];
const DURATIONS = ENGINE === 'seedance' ? [4, 5, 8, 10, 15] : [5, 10, 15].filter((d) => d <= MAX_DURATION);
const MAX_SCENES = Math.max(2, parseInt(process.env.MAX_SCENES || '24', 10)); // 24 scènes x 5 s = 2 minutes
const NOVAI_CLIP = 5; // NovAI fait des clips de 5 s : pour 10 ou 15 s, on en enchaîne plusieurs
// Prix indicatifs en dollars pour 1 million de jetons (page officielle BytePlus)
const ARK_PRICE = { '480p': ARK_FLASH ? 7.0 : 10.7, '720p': ARK_FLASH ? 7.0 : 10.7, '1080p': 11.7 };
const ARK_DIMS = { '480p': [480, 864], '720p': [720, 1280], '1080p': [1080, 1920] }; // 9:16 (largeur, hauteur)
function estimateCost(res, sec) {
  const d = ARK_DIMS[res] || ARK_DIMS['720p'];
  return (sec * d[0] * d[1] * 24 / 1024) / 1e6 * (ARK_PRICE[res] || 10.7);
}
const STYLE_PREFIX = {
  touareg: '3D animated film, Tuareg Sahara style, breathtaking lush landscapes, indigo veils and flowing robes, warm golden light. ',
  paradis: '3D animated film, breathtaking paradise landscape, lush vibrant nature, golden hour light, cinematic. ',
  anime: 'Japanese 2D anime style, hand-drawn cel animation, painterly backgrounds, expressive line art. ',
  cine: 'Photorealistic cinematic film look, realistic lighting, natural textures, 35mm lens, shallow depth of field. '
};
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
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* ---------- Mémoire des scènes déjà réussies ---------- */
// Si une histoire échoue en route, les scènes déjà faites sont gardées.
// En relançant la même histoire, seules les scènes manquantes sont générées (tant que le serveur ne s'est pas endormi).
const clipCache = new Map();
function clipKey(prompt) { return crypto.createHash('sha1').update(NOVAI_MODEL + '|' + prompt).digest('hex'); }
function cachedClip(prompt) {
  const k = clipKey(prompt);
  const u = clipCache.get(k);
  if (u && fs.existsSync(path.join(VIDEO_DIR, path.basename(u)))) return u;
  clipCache.delete(k);
  return null;
}

/* ---------- Recadrage vertical 9:16 ---------- */
let FFMPEG = 'ffmpeg';
try { FFMPEG = require('ffmpeg-static') || 'ffmpeg'; } catch (e) { /* on essaiera ffmpeg du système */ }

// Les moteurs gratuits renvoient souvent du 16:9 : on recadre au centre en 9:16. Si ffmpeg manque, on garde la vidéo d'origine.
function toVertical(videoUrl) {
  return new Promise((resolve) => {
    if (!videoUrl || !videoUrl.startsWith('/videos/')) return resolve(videoUrl);
    const src = path.join(VIDEO_DIR, path.basename(videoUrl));
    const outName = crypto.randomBytes(8).toString('hex') + '.mp4';
    const out = path.join(VIDEO_DIR, outName);
    const args = ['-y', '-i', src, '-map', '0:v', '-map', '0:a?',
      '-vf', "crop='min(iw,ih*9/16)':ih,scale=-2:1024", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', out];
    execFile(FFMPEG, args, { timeout: 120000 }, (err) => {
      if (err) { console.error('[ffmpeg] recadrage impossible : ' + err.message.split('\n')[0]); return resolve(videoUrl); }
      fs.unlink(src, () => {});
      resolve('/videos/' + outName);
    });
  });
}

// Met chaque clip au même format (576x1024, 24 i/s, sans son) dès qu'il arrive :
// l'assemblage final devient alors rapide et léger, même avec 24 scènes.
function normalizeClip(videoUrl) {
  return new Promise((resolve) => {
    if (!videoUrl || !videoUrl.startsWith('/videos/')) return resolve(videoUrl);
    const src = path.join(VIDEO_DIR, path.basename(videoUrl));
    const outName = crypto.randomBytes(8).toString('hex') + '.mp4';
    const out = path.join(VIDEO_DIR, outName);
    const args = ['-y', '-i', src, '-an',
      '-vf', "crop='min(iw,ih*9/16)':ih,scale=576:1024,setsar=1,fps=24",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];
    execFile(FFMPEG, args, { timeout: 120000 }, (err) => {
      if (err) { console.error('[ffmpeg] mise au format impossible : ' + err.message.split('\n')[0]); return resolve(videoUrl); }
      fs.unlink(src, () => {});
      resolve('/videos/' + outName);
    });
  });
}

// Assemble des clips déjà au même format, sans réencoder (rapide)
function concatFast(urls) {
  return new Promise((resolve, reject) => {
    const files = urls.map((u) => path.join(VIDEO_DIR, path.basename(u)));
    const list = path.join(VIDEO_DIR, crypto.randomBytes(6).toString('hex') + '.txt');
    fs.writeFileSync(list, files.map((f) => "file '" + f.replace(/'/g, "'\\''") + "'").join('\n'));
    const outName = crypto.randomBytes(8).toString('hex') + '.mp4';
    const out = path.join(VIDEO_DIR, outName);
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out];
    execFile(FFMPEG, args, { timeout: 180000 }, (err) => {
      fs.unlink(list, () => {});
      if (err) return reject(new Error('Assemblage rapide impossible : ' + err.message.split('\n')[0]));
      resolve('/videos/' + outName);
    });
  });
}

// Assemblage de secours : réencode tout (plus lent). Les clips d'origine sont gardés.
function concatVertical(urls) {
  return new Promise((resolve, reject) => {
    const files = urls.map((u) => path.join(VIDEO_DIR, path.basename(u)));
    const outName = crypto.randomBytes(8).toString('hex') + '.mp4';
    const out = path.join(VIDEO_DIR, outName);
    const args = ['-y'];
    files.forEach((f) => args.push('-i', f));
    const parts = files.map((_, i) => '[' + i + ":v]crop='min(iw,ih*9/16)':ih,scale=576:1024,setsar=1,fps=24[v" + i + ']').join(';');
    const ins = files.map((_, i) => '[v' + i + ']').join('');
    args.push('-filter_complex', parts + ';' + ins + 'concat=n=' + files.length + ':v=1:a=0[v]',
      '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out);
    execFile(FFMPEG, args, { timeout: 600000 }, (err) => {
      if (err) return reject(new Error("Assemblage des clips impossible : " + err.message.split('\n')[0]));
      resolve('/videos/' + outName);
    });
  });
}

async function assemble(clips) {
  try { return await concatFast(clips); }
  catch (e) {
    console.error('[concat]', e.message, '-> assemblage de secours');
    return concatVertical(clips);
  }
}

/* ---------- Moteurs ---------- */

function friendlyError(err) {
  const raw = String((err && (err.message || err.detail)) || err || 'Erreur inconnue');
  if (/^Aucun moteur/.test(raw)) return raw.slice(0, 600);
  if (/^(Seedance|NovAI)/.test(raw)) return raw.slice(0, 400);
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

function withTimeout(promise, ms, label) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label + ' : délai dépassé')), ms); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

// Dernier Space qui a fonctionné : on l'essaie en premier la prochaine fois
let lastGood = '';
try { lastGood = fs.readFileSync(path.join(os.tmpdir(), 'tenere-lastgood.txt'), 'utf8').trim(); } catch (e) { /* ignoré */ }
function rememberGood(space) {
  lastGood = space;
  try { fs.writeFileSync(path.join(os.tmpdir(), 'tenere-lastgood.txt'), space); } catch (e) { /* ignoré */ }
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
  const app = await withTimeout(Client.connect(space, { token: HF_TOKEN }), 60000, 'Connexion');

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
  const deadline = Date.now() + 15 * 60 * 1000; // 15 minutes maximum par Space
  for await (const msg of sub) {
    if (Date.now() > deadline) { try { sub.cancel(); } catch (e) { /* ignoré */ } throw new Error('Génération trop longue'); }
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
      const url = await trySpace(job, space);
      rememberGood(space);
      return { ok: true, url };
    } catch (err) {
      const msg = String((err && (err.message || err.detail)) || err);
      console.error('[hf] ' + space + ' : ' + msg);
      if (/quota|exceeded/i.test(msg)) throw err; // inutile d'essayer un autre Space
      errors.push(space + ' : ' + msg.slice(0, 70));
      return { ok: false };
    }
  }
  const order = lastGood ? [lastGood].concat(HF_SPACES.filter((x) => x !== lastGood)) : HF_SPACES;
  for (const space of order) {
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

/* ---------- Seedance 2.5 (BytePlus ModelArk) ---------- */

function arkHeaders() {
  return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ARK_API_KEY };
}

async function arkFetch(method, urlPath, body) {
  const res = await fetch(ARK_BASE_URL + urlPath, {
    method, headers: arkHeaders(), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : {}; } catch (e) { /* réponse non JSON */ }
  if (!res.ok) {
    const e = json && (json.error || json);
    const msg = (e && (e.message || e.code)) || text.slice(0, 200) || ('code ' + res.status);
    const err = new Error('Seedance (' + res.status + ') : ' + msg);
    err.status = res.status;
    throw err;
  }
  return json || {};
}

function arkError(err) {
  const raw = String((err && err.message) || err);
  const st = err && err.status;
  if (st === 401 || /AuthenticationError|api key|apikey/i.test(raw)) return 'Seedance : clé API refusée. Vérifie ARK_API_KEY dans Render.';
  if (st === 403 || /AccountOverdue|not activated|NotActivated|Forbidden/i.test(raw)) return "Seedance : accès refusé. Le modèle n'est pas activé sur ton compte BytePlus (solde minimum requis) ou ton solde est insuffisant.";
  if (st === 429 || /RateLimit|Quota/i.test(raw)) return 'Seedance : trop de demandes ou quota atteint. Réessaie dans quelques minutes.';
  if (/sensitive|moderation|policy|InputTextSensitive|OutputVideoSensitive/i.test(raw)) return 'Seedance a refusé le contenu (modération). Reformule la scène.';
  return raw.startsWith('Seedance') ? raw.slice(0, 400) : 'Seedance : ' + raw.slice(0, 300);
}

async function runSeedance(job) {
  const content = [{ type: 'text', text: (STYLE_PREFIX[job.style] || '') + job.prompt }];
  if (job.image) content.push({ type: 'image_url', image_url: { url: job.image }, role: 'first_frame' });
  const body = {
    model: ARK_MODEL,
    content,
    resolution: job.resolution,
    ratio: job.image ? 'adaptive' : '9:16', // image -> vidéo : le format suit l'image
    duration: job.duration,
    generate_audio: false,
    watermark: false
  };
  job.message = job.image ? 'Envoi de ton image à Seedance…' : 'Envoi de la demande à Seedance…';
  let created;
  try { created = await arkFetch('POST', '/contents/generations/tasks', body); }
  catch (e) { throw new Error(arkError(e)); }
  job.image = null; // libère la mémoire
  const taskId = created && (created.id || (created.data && created.data.id));
  if (!taskId) throw new Error("Seedance n'a pas renvoyé d'identifiant de tâche.");
  console.log('[seedance] tâche ' + taskId + ' créée');

  const started = Date.now();
  const deadline = started + 20 * 60 * 1000; // 20 minutes maximum
  let netFails = 0;
  while (Date.now() < deadline) {
    await sleep(5000);
    let t;
    try {
      t = await arkFetch('GET', '/contents/generations/tasks/' + encodeURIComponent(taskId));
      netFails = 0;
    } catch (e) {
      // erreurs définitives : on arrête ; erreurs réseau/serveur : on réessaie
      if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 408) throw new Error(arkError(e));
      if (++netFails >= 12) throw new Error('Seedance : impossible de suivre la génération (' + arkError(e) + ')');
      continue;
    }
    const status = String(t.status || '').toLowerCase();
    if (status === 'queued') job.message = 'En file d\'attente chez Seedance…';
    else if (status === 'running') job.message = 'Seedance génère ta vidéo…';
    else if (status === 'succeeded') {
      const url = (t.content && t.content.video_url) || t.video_url || (t.data && t.data.video_url);
      if (!url) throw new Error("Seedance : génération terminée mais sans lien vidéo.");
      job.message = 'Récupération de la vidéo…';
      return saveVideo(url, {});
    } else if (status === 'failed' || status === 'cancelled' || status === 'canceled') {
      const e = t.error || {};
      throw new Error(arkError(new Error(e.message || e.code || 'génération échouée')).replace(/^Seedance : /, 'Seedance : génération échouée. '));
    } else if (status === 'expired') {
      throw new Error('Seedance : la tâche a expiré. Relance la génération.');
    }
  }
  try { await arkFetch('DELETE', '/contents/generations/tasks/' + encodeURIComponent(taskId)); } catch (e) { /* ignoré */ }
  throw new Error('Seedance : délai dépassé (20 minutes). Réessaie.');
}

/* ---------- NovAI (CogVideoX-Flash, gratuit sans carte) ---------- */

async function novaiFetch(method, urlPath, body) {
  const res = await fetch(NOVAI_BASE_URL + urlPath, {
    method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + NOVAI_KEY },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000)
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch (e) { /* non JSON */ }
  if (!res.ok) {
    // On écrit la réponse exacte de NovAI dans les logs Render, pour savoir ce qui bloque vraiment
    console.error('[novai] ' + method + ' ' + urlPath.split('?')[0] + ' -> code ' + res.status + ' : ' + text.slice(0, 400).replace(/\s+/g, ' '));
    const e = json && (json.error || json);
    const isHtml = /^\s*</.test(text);
    const detail = isHtml ? "le serveur NovAI ne répond pas (il est en panne ou surchargé). Réessaie dans quelques minutes." : ((e && (e.message || e.detail || e.code)) || text.slice(0, 200) || 'erreur');
    const err = new Error('NovAI (' + res.status + ') : ' + detail);
    err.status = res.status;
    throw err;
  }
  return json;
}

function novaiError(e) {
  const st = e && e.status, raw = String((e && e.message) || e);
  const detail = raw.replace(/^NovAI \(\d+\) : /, '').slice(0, 200);
  if (st === 401 || st === 403) return 'NovAI : clé refusée. Vérifie NOVAI_KEY dans Render. Réponse de NovAI : ' + detail;
  if (st === 429) return 'NovAI : limite atteinte (code 429). Réponse de NovAI : ' + detail;
  return raw.startsWith('NovAI') ? raw.slice(0, 300) : 'NovAI : ' + raw.slice(0, 280);
}

async function runNovaiOnly(job) {
  job.message = 'Envoi de la demande à NovAI…';
  let created;
  for (let a = 0; ; a++) {
    try {
      created = await novaiFetch('POST', '/video/generations', { model: NOVAI_MODEL, prompt: job.prompt.slice(0, 500) });
      break;
    } catch (e) {
      // « Trop de demandes » : souvent une limite par minute. On patiente puis on réessaie.
      // Si Wan 2.2 (HF_TOKEN) est disponible, on n'attend qu'une fois avant de basculer.
      if (e.status === 429 && a < (HF_TOKEN ? 1 : NOVAI_WAITS.length)) {
        job.message = 'NovAI demande de patienter, nouvel essai dans ' + NOVAI_WAITS[a] + ' s…';
        await sleep(NOVAI_WAITS[a] * 1000);
        continue;
      }
      throw new Error(novaiError(e));
    }
  }
  const id = created && (created.id || created.task_id || (created.data && created.data.id));
  if (!id) throw new Error("NovAI : pas d'identifiant de tâche reçu.");
  console.log('[novai] tâche ' + id);
  const deadline = Date.now() + 15 * 60 * 1000;
  let fails = 0;
  while (Date.now() < deadline) {
    await sleep(5000);
    let t;
    try {
      t = await novaiFetch('GET', '/video/generations/' + encodeURIComponent(id) + '?model=' + encodeURIComponent(NOVAI_MODEL));
      fails = 0;
    } catch (e) {
      if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429) throw new Error(novaiError(e));
      if (e.status === 429) await sleep(10000); // on ralentit le suivi
      if (++fails >= 12) throw new Error('NovAI : suivi impossible (' + novaiError(e) + ')');
      continue;
    }
    const st = String(t.status || t.task_status || '').toLowerCase();
    const url = (t.content && t.content.video_url) || t.video_url || (t.video_result && t.video_result[0] && t.video_result[0].url) || (t.data && t.data.video_url);
    if (st === 'succeeded' || st === 'success' || st === 'completed') {
      if (!url) throw new Error('NovAI : terminé mais sans lien vidéo.');
      job.message = 'Récupération de la vidéo…';
      return saveVideo(url, {});
    }
    if (st === 'failed' || st === 'fail' || st === 'error') {
      const e = t.error || {};
      throw new Error('NovAI : génération échouée. ' + String(e.message || t.message || '').slice(0, 200));
    }
    job.message = st === 'queued' ? "En file d'attente chez NovAI…" : 'NovAI génère ta vidéo…';
  }
  throw new Error('NovAI : délai dépassé (15 minutes). Réessaie.');
}

// NovAI d'abord ; s'il échoue (limite de 5/jour, panne...), on bascule sur Wan 2.2 (Hugging Face)
async function runNovai(job) {
  try { return await runNovaiOnly(job); }
  catch (e) {
    if (!HF_TOKEN || process.env.FALLBACK === 'off') throw e;
    console.error('[novai] échec, bascule sur Wan 2.2 : ' + String((e && e.message) || e).slice(0, 200));
    const prompt = job.prompt, dur = job.duration;
    job.message = 'NovAI indisponible, bascule sur Wan 2.2…';
    job.duration = 5;
    try { return await runHf(job); }
    catch (e2) {
      throw new Error('NovAI : ' + String((e && e.message) || e).replace(/^NovAI( \(\d+\))? ?: ?/, '').slice(0, 150) + ' | Wan 2.2 : ' + String((e2 && e2.message) || e2).slice(0, 150));
    }
    finally { job.duration = dur; job.prompt = prompt; }
  }
}

// Génère (ou reprend de la mémoire) un clip NovAI au format 9:16 uniforme
async function novaiClip(job, prompt) {
  const cached = cachedClip(prompt);
  if (cached) { console.log('[story] scène déjà faite, reprise'); return { url: cached, fresh: false }; }
  job.prompt = prompt;
  const raw = await runNovai(job);
  job.message = 'Mise au format 9:16…';
  const url = await normalizeClip(raw);
  if (url.startsWith('/videos/')) clipCache.set(clipKey(prompt), url);
  return { url, fresh: true };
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
    if (ENGINE === 'novai' && job.scenes) {
      const n = job.scenes.length;
      const clips = [];
      let failMsg = '';
      let lastFresh = false;
      for (let i = 0; i < n; i++) {
        job.label = 'Scène ' + (i + 1) + '/' + n + ' : ';
        if (lastFresh && NOVAI_GAP) { job.message = 'Petite pause pour ne pas être bloqué…'; await sleep(NOVAI_GAP); }
        let ok = false;
        for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
          try {
            const c = await novaiClip(job, job.scenes[i]);
            clips.push(c.url); lastFresh = c.fresh; ok = true;
          } catch (e) {
            failMsg = String((e && e.message) || e);
            console.error('[story] scène ' + (i + 1) + ' essai ' + attempt + ' : ' + failMsg);
            if (/limite atteinte|clé refusée/i.test(failMsg)) attempt = 99; // inutile de réessayer tout de suite
          }
        }
        if (!ok) break;
      }
      job.label = '';
      if (!clips.length) throw new Error(failMsg || 'Aucune scène générée.');
      if (clips.some((c) => !c.startsWith('/videos/'))) job.videoUrl = clips[0];
      else if (clips.length === 1) job.videoUrl = clips[0];
      else {
        job.message = 'Assemblage des ' + clips.length + ' scènes…';
        try { job.videoUrl = await assemble(clips); }
        catch (e) { console.error('[concat]', e.message); job.videoUrl = clips[0]; }
      }
      if (clips.length < n) {
        job.note = clips.length + ' scène(s) sur ' + n + ' terminée(s). Relance la même histoire plus tard : les scènes déjà faites seront gardées. Erreur : ' + failMsg.slice(0, 150);
      }
    } else if (ENGINE === 'novai' && job.duration > NOVAI_CLIP) {
      const n = Math.ceil(job.duration / NOVAI_CLIP);
      const clips = [];
      const base = job.prompt;
      for (let i = 1; i <= n; i++) {
        job.label = 'Clip ' + i + '/' + n + ' : ';
        if (i > 1 && NOVAI_GAP) await sleep(NOVAI_GAP);
        job.prompt = base;
        const raw = await runNovai(job);
        clips.push(await normalizeClip(raw));
      }
      job.label = '';
      if (clips.some((c) => !c.startsWith('/videos/'))) job.videoUrl = clips[0];
      else {
        job.message = 'Assemblage des ' + n + ' clips…';
        try { job.videoUrl = await assemble(clips); }
        catch (e) { console.error('[concat]', e.message); job.videoUrl = clips[0]; }
      }
    } else job.videoUrl = ENGINE === 'seedance' ? await runSeedance(job) : ENGINE === 'novai' ? await runNovai(job) : ENGINE === 'fal' ? await runFal(job) : await runHf(job);
    if (ENGINE !== 'seedance' && !(ENGINE === 'novai' && (job.scenes || job.duration > NOVAI_CLIP))) { job.message = 'Recadrage en 9:16…'; job.videoUrl = await toVertical(job.videoUrl); }
    job.status = 'done';
    job.message = job.note ? 'Vidéo partielle prête. ' + job.note : 'Vidéo prête.';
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

function readBody(req, limit) {
  limit = limit || 20000;
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > limit) { reject(new Error('Requête trop grande')); req.destroy(); } });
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
        engineLabel: ENGINE === 'seedance' ? 'Seedance 2.5' + (ARK_FLASH ? ' flash' : '') : ENGINE === 'novai' ? 'NovAI CogVideoX-Flash (gratuit)' + (HF_TOKEN && process.env.FALLBACK !== 'off' ? ' + secours Wan 2.2' : '') : ENGINE === 'hf' ? 'Hugging Face (gratuit)' : ENGINE === 'fal' ? 'fal' : 'aucun',
        durations: DURATIONS,
        resolutions: RESOLUTIONS,
        imageToVideo: ENGINE === 'seedance',
        maxScenes: ENGINE === 'novai' ? MAX_SCENES : 0,
        costEstimate: ENGINE === 'seedance' ? Object.fromEntries(RESOLUTIONS.map((r) => [r, Object.fromEntries(DURATIONS.map((d) => [d, Math.round(estimateCost(r, d) * 100) / 100]))])) : null,
        accessCodeRequired: !!ACCESS_CODE,
        maxDuration: MAX_DURATION,
        remainingToday: remainingToday(),
        dailyLimit: DAILY_LIMIT
      });
    }

    if (req.method === 'POST' && p === '/api/generate') {
      if (ENGINE === 'none') {
        return sendJson(res, 503, { error: "Aucun moteur vidéo n'est configuré sur le serveur. Ajoute NOVAI_KEY, ARK_API_KEY (Seedance) ou HF_TOKEN dans Render (voir le guide)." });
      }
      const body = await readBody(req, 9 * 1024 * 1024);
      if (ACCESS_CODE && body.code !== ACCESS_CODE) return sendJson(res, 401, { error: "Code d'accès incorrect." });
      let scenes = null;
      if (Array.isArray(body.scenes)) {
        if (ENGINE !== 'novai') return sendJson(res, 400, { error: 'Le mode histoire est disponible avec le moteur NovAI.' });
        scenes = body.scenes.map((x) => String(x || '').trim().slice(0, 500)).filter((x) => x.length >= 5).slice(0, MAX_SCENES);
        if (scenes.length < 2) return sendJson(res, 400, { error: 'Écris au moins 2 scènes (5 lettres minimum chacune).' });
        body.prompt = scenes[0];
        body.duration = scenes.length * NOVAI_CLIP;
      }
      const prompt = String(body.prompt || '').trim().slice(0, 1500);
      if (prompt.length < 5) return sendJson(res, 400, { error: 'Écris une description un peu plus longue.' });
      let duration = Math.round(Number(body.duration) || 5);
      duration = scenes ? scenes.length * NOVAI_CLIP : Math.min(Math.max(duration, ENGINE === 'seedance' ? 4 : 1), MAX_DURATION);
      const style = Object.prototype.hasOwnProperty.call(STYLE_PREFIX, body.style) ? body.style : '';
      let resolution = String(body.resolution || '720p');
      if (ENGINE === 'seedance' && !RESOLUTIONS.includes(resolution)) resolution = '720p';
      let image = null;
      if (body.image) {
        if (ENGINE !== 'seedance') return sendJson(res, 400, { error: "L'image vers vidéo demande le moteur Seedance." });
        image = String(body.image);
        const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(image);
        if (!m) return sendJson(res, 400, { error: 'Image non valide (PNG, JPG ou WebP).' });
        if (Math.floor(m[2].length * 0.75) > MAX_IMAGE_BYTES) return sendJson(res, 400, { error: 'Image trop lourde (6 Mo maximum).' });
      }
      if (remainingToday() <= 0) return sendJson(res, 429, { error: "Limite du site atteinte (" + DAILY_LIMIT + " générations aujourd'hui). Reviens demain." });
      if (queue.length >= MAX_QUEUE) return sendJson(res, 429, { error: 'Trop de demandes en attente. Réessaie dans quelques minutes.' });

      usage.count += 1;
      const job = { id: crypto.randomBytes(6).toString('hex'), prompt, scenes, duration, style, resolution, image, status: 'queued', message: 'En attente…', createdAt: Date.now() };
      jobs.set(job.id, job);
      queue.push(job);
      processQueue();
      return sendJson(res, 202, { id: job.id });
    }

    if (req.method === 'GET' && p.startsWith('/api/jobs/')) {
      const job = jobs.get(p.slice('/api/jobs/'.length));
      if (!job) return sendJson(res, 404, { error: 'Tâche introuvable (le serveur a peut-être redémarré).' });
      return sendJson(res, 200, {
        id: job.id, status: job.status, message: (job.label || '') + (job.message || ''), error: job.error || null,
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

server.listen(PORT, () => console.log('TÉNÉRÉ AI VIDEO : port ' + PORT + ' | moteur : ' + ENGINE + ' | scènes max : ' + MAX_SCENES + ' | limite du site : ' + DAILY_LIMIT + '/jour'));
