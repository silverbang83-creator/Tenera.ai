<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0806">
<title>TÉNÉRÉ AI VIDEO</title>
<style>
  :root{
    --noir:#0b0806; --noir2:#15100c; --marron:#3a2818; --marron2:#6b4527;
    --beige:#e9dbbf; --beige2:#b9a784; --violet:#8b5cf6; --ok:#7fb069; --ko:#e0735c;
    --r:14px;
    color-scheme:dark;
  }
  *{box-sizing:border-box}
  html{-webkit-text-size-adjust:100%}
  body{margin:0;background:var(--noir);color:var(--beige);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
    padding:0 max(16px,env(safe-area-inset-left)) 48px max(16px,env(safe-area-inset-right))}
  .wrap{max-width:560px;margin:0 auto}
  header{padding:28px 0 18px;text-align:center;border-bottom:1px solid var(--marron)}
  h1{margin:0;font:700 1.55rem/1.1 Georgia,"Times New Roman",serif;letter-spacing:.14em}
  h1 span{color:var(--violet)}
  header p{margin:8px 0 0;color:var(--beige2);font-size:.9rem}
  h2{font:600 .78rem/1 system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--beige2);margin:26px 0 10px}
  .banner{margin:16px 0 0;padding:12px 14px;border-radius:var(--r);background:var(--noir2);border:1px solid var(--marron);font-size:.9rem}
  .banner.bad{border-color:var(--ko);color:#f3c3b8}
  .banner b{color:var(--violet)}
  textarea,input,select{width:100%;background:var(--noir2);color:var(--beige);border:1px solid var(--marron2);border-radius:var(--r);
    padding:13px 14px;font:inherit}
  textarea{min-height:120px;resize:vertical}
  textarea:focus,input:focus,select:focus,button:focus-visible{outline:2px solid var(--violet);outline-offset:2px}
  label.f{display:block;font-size:.85rem;color:var(--beige2);margin:12px 0 6px}
  .chips{display:flex;flex-wrap:wrap;gap:8px}
  .chip{flex:0 0 auto;padding:10px 14px;border-radius:999px;border:1px solid var(--marron2);background:var(--noir2);color:var(--beige);
    font:inherit;font-size:.92rem;cursor:pointer}
  .chip[aria-pressed="true"]{background:var(--marron);border-color:var(--violet);box-shadow:inset 0 0 0 1px var(--violet)}
  .chip:disabled{opacity:.35;cursor:not-allowed}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .grid>div{min-width:0}
  @media(max-width:380px){.grid{grid-template-columns:1fr}}
  .check{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:.92rem}
  .check input{width:auto;margin-top:4px;accent-color:var(--violet)}
  .btn{display:block;width:100%;padding:15px;border-radius:var(--r);border:1px solid var(--marron2);background:var(--marron);color:var(--beige);
    font:600 1rem system-ui,sans-serif;cursor:pointer;text-align:center;text-decoration:none}
  .btn.main{background:linear-gradient(180deg,#8b5cf6,#6d3fe0);border-color:#a687f8;color:#fff;margin-top:20px;font-size:1.08rem}
  .btn:disabled{opacity:.5;cursor:not-allowed}
  .row{display:flex;gap:10px;margin-top:10px}
  .row .btn{flex:1}
  .hint{font-size:.82rem;color:var(--beige2);margin:6px 0 0}
  .status{margin-top:20px;padding:14px;border-radius:var(--r);border:1px solid var(--marron);background:var(--noir2);display:none}
  .status.show{display:block}
  .status .t{font-weight:600;display:flex;gap:10px;align-items:center}
  .dot{width:10px;height:10px;border-radius:50%;background:var(--violet);flex:0 0 auto}
  .status.run .dot{animation:pulse 1s infinite alternate}
  .status.ok{border-color:var(--ok)} .status.ok .dot{background:var(--ok)}
  .status.ko{border-color:var(--ko)} .status.ko .dot{background:var(--ko)}
  .status p{margin:6px 0 0;font-size:.9rem;color:var(--beige2)}
  @keyframes pulse{from{opacity:.3}to{opacity:1}}
  @media(prefers-reduced-motion:reduce){.status.run .dot{animation:none}}
  .player{margin:18px auto 0;width:min(100%,300px);aspect-ratio:9/16;background:#000;border:1px solid var(--marron2);border-radius:var(--r);overflow:hidden;
    display:flex;align-items:center;justify-content:center;color:var(--beige2);font-size:.85rem;text-align:center;padding:12px}
  .player video{width:100%;height:100%;object-fit:contain;background:#000}
  .hist{list-style:none;margin:0;padding:0;display:grid;gap:8px}
  .hist li button{width:100%;text-align:left;background:var(--noir2);border:1px solid var(--marron);border-radius:var(--r);padding:12px 14px;color:var(--beige);font:inherit;cursor:pointer}
  .hist small{display:block;color:var(--beige2);margin-top:2px}
  .hist .st{color:var(--violet)} .hist .st.e{color:var(--ko)}
  details{margin-top:26px;color:var(--beige2);font-size:.88rem}
  summary{cursor:pointer;color:var(--beige)}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>TÉNÉRÉ <span>AI</span> VIDEO</h1>
    <p>Écris une scène, reçois une vidéo verticale 9:16</p>
  </header>

  <div id="banner" class="banner" aria-live="polite">Connexion au serveur…</div>

  <div id="codeBox" hidden>
    <h2>Code d'accès</h2>
    <input id="code" type="password" autocomplete="off" placeholder="Code d'accès">
  </div>

  <h2>Ta scène</h2>
  <textarea id="prompt" placeholder="Ex. : Un homme touareg marche au bord d'une rivière, une cascade au loin"></textarea>

  <h2>Style visuel</h2>
  <div class="chips" id="styles" role="group" aria-label="Style visuel"></div>

  <h2>Durée</h2>
  <div class="chips" id="durations" role="group" aria-label="Durée"></div>
  <p class="hint" id="durHint"></p>

  <div id="resBox" hidden>
    <h2>Résolution</h2>
    <div class="chips" id="resolutions" role="group" aria-label="Résolution"></div>
    <p class="hint" id="costHint"></p>
  </div>

  <div id="imgBox" hidden>
    <h2>Image de départ (facultatif)</h2>
    <p class="hint">Ajoute une image : elle devient la première image de la vidéo (image → vidéo). Sans image, la vidéo est créée à partir du texte seul.</p>
    <input id="imgFile" type="file" accept="image/png,image/jpeg,image/webp">
    <div class="row" id="imgPrev" hidden style="margin-top:10px;align-items:center;gap:12px">
      <img id="imgThumb" alt="Image choisie" style="height:90px;border-radius:10px;border:1px solid var(--marron2)">
      <button class="btn" id="imgDel" type="button">Retirer l'image</button>
    </div>
  </div>

  <h2>Décor</h2>
  <div class="chips" id="scenesPick" role="group" aria-label="Décor"></div>

  <h2>Mode de vie touareg</h2>
  <div class="chips" id="lifePick" role="group" aria-label="Mode de vie touareg"></div>

  <h2>Composer la scène</h2>
  <div class="grid">
    <div><label class="f" for="char">Personnage</label><select id="char"></select></div>
    <div><label class="f" for="move">Mouvement</label><select id="move"></select></div>
    <div><label class="f" for="env">Environnement</label><select id="env"></select></div>
    <div><label class="f" for="cam">Caméra</label><select id="cam"></select></div>
  </div>
  <label class="check"><input type="checkbox" id="hide" checked> <span>Chèche touareg indigo sur la tête du personnage</span></label>

  <button class="btn" id="improve" type="button" style="margin-top:20px">✨ Améliorer mon prompt</button>

  <label class="f" for="final" style="margin-top:16px">Prompt envoyé au moteur (modifiable)</label>
  <textarea id="final" placeholder="Clique sur « Améliorer mon prompt » ou écris directement ici."></textarea>
  <p class="hint">Les moteurs vidéo comprennent mieux l'anglais : le prompt amélioré est donc écrit en anglais. Tu peux le modifier. Avec le moteur gratuit NovAI, il est volontairement court (500 caractères maximum).</p>

  <button class="btn main" id="go" type="button">Générer la vidéo</button>

  <div id="storyBox" hidden>
    <h2>Mode histoire</h2>
    <p class="hint">Écris ton histoire scène par scène : chaque scène devient un clip de 5 s, puis tout est assemblé en une seule vidéo (jusqu'à 10 scènes = 50 s). Le style, le personnage et la caméra choisis plus haut sont appliqués à chaque scène. Attention : le moteur gratuit permet environ 10 clips par jour.</p>
    <div id="scenes"></div>
    <div class="row" style="gap:10px;margin-top:10px">
      <button class="btn" id="addScene" type="button">+ Ajouter une scène</button>
    </div>
    <button class="btn main" id="goStory" type="button" style="margin-top:12px">Générer l'histoire</button>
  </div>

  <div class="status" id="status" role="status" aria-live="polite">
    <div class="t"><span class="dot"></span><span id="stTitle"></span></div>
    <p id="stMsg"></p>
  </div>

  <div class="player" id="player">L'aperçu apparaîtra ici</div>
  <div class="row" id="actions" hidden>
    <a class="btn" id="dl" href="#">⬇ Télécharger</a>
  </div>

  <h2>Historique</h2>
  <ul class="hist" id="hist"></ul>
  <p class="hint" id="histEmpty">Aucune création pour le moment.</p>

  <details>
    <summary>Bon à savoir</summary>
    <p>Les vidéos sont gardées environ 6 heures sur le serveur : télécharge celles que tu veux conserver. L'historique est enregistré dans ce navigateur uniquement.</p>
    <p>Avec Seedance, une vidéo prend en général 1 à 5 minutes et est facturée sur le compte BytePlus du site. Avec le moteur gratuit, le quota de calcul est limité par jour.</p>
  </details>
</div>

<script>
(function(){
  'use strict';
  var $ = function(id){ return document.getElementById(id); };

  var STYLES = {
    touareg:{ label:'Touareg 3D', en:'3D animated film, Tuareg Sahara style, breathtaking lush landscapes, indigo veils and flowing robes, silver jewelry, warm golden light, soft mist, cinematic, highly detailed' },
    paradis:{ label:'Paradis sur terre 3D', en:'3D animated film, breathtaking paradise landscape, lush vibrant nature, golden hour light, soft mist, cinematic wide shot, peaceful majestic atmosphere' },
    cartoon:{ label:'Dessin animé 2D', en:'2D cartoon animation, bold outlines, flat vivid colors, smooth fluid motion' },
    cine:   { label:'Cinéma réaliste', en:'photorealistic cinematic film look, 35mm anamorphic lens, shallow depth of field, natural film grain' },
    hist:   { label:'Animation historique', en:'historical animated epic in illustrated storybook style, rich period costumes and architecture, painterly textures' },
    doc:    { label:'Style documentaire', en:'documentary style, natural light, handheld realism, authentic textures and locations' },
    d3:     { label:'Animation 3D', en:'high-quality 3D animation, stylized 3D render, detailed cloth simulation, volumetric light' }
  };
  var SCENES = [
    ['','Libre',''],
    ['oasis','🌴 Oasis turquoise','a hidden oasis with crystal clear turquoise water, tall palm trees, colorful flowers, birds flying'],
    ['falls','💧 Cascade géante','a giant waterfall falling from red rocky cliffs into a lush green valley, rainbow in the mist'],
    ['valley','🌿 Vallée verte','an endless green valley with rivers, wildflowers and gentle hills, sunlight through the clouds'],
    ['river','🛶 Grand fleuve','a wide calm river at sunrise, wooden boats, reeds and palm trees on the banks, golden reflections'],
    ['baobab','🌳 Forêt de baobabs','an ancient forest of giant baobab trees, rays of light through the leaves, butterflies'],
    ['lake','✨ Lac sous les étoiles','a calm lake under a sky full of stars and the Milky Way, fireflies glowing'],
    ['peaks','🏔 Montagnes et nuages','majestic mountains above a sea of clouds at sunrise'],
    ['desert','🏜 Dunes du Ténéré','vast golden Sahara dunes under a pale giant sun'],
    ['caravan','🐪 Caravane','a caravan of camels with leather saddles crossing the desert at sunset'],
    ['camp','⛺ Camp touareg','a Tuareg nomad camp with leather tents and a campfire at dusk'],
    ['city','🧱 Cité en terre','an ancient Sahel city of mud-brick houses and a great earthen mosque with wooden beams']
  ];
  var LIFE = [
    ['','Aucun',''],
    ['tea','🫖 Thé à la menthe','pouring mint tea from high above into small glasses, sitting on a woven mat'],
    ['camel','🐪 Soigne ses chameaux','gently caring for his camels, adjusting a leather saddle'],
    ['ride','🏇 Voyage à dos de chameau','riding a camel slowly across the land'],
    ['well','🪣 Puise l\'eau au puits','drawing water from a desert well with a rope and leather bucket'],
    ['tent','⛺ Monte la tente','setting up a nomad leather tent with wooden poles'],
    ['fire','🔥 Veillée autour du feu','sitting by a campfire with elders, sharing stories'],
    ['craft','⚒ Artisan forgeron','a craftsman hammering silver jewelry by a small fire'],
    ['pray','🤲 Prière à l\'aube','kneeling in prayer on the sand at dawn, seen from behind'],
    ['read','📜 Lit un manuscrit','reading an old manuscript in the shade'],
    ['herd','🐐 Garde le troupeau','guiding a herd of goats to a water point'],
    ['stars','🌌 Se repère aux étoiles','looking up at the stars to find the way at night']
  ];
  var CHARS = [
    ['','Libre',''],
    ['tuareg','Homme touareg (chèche indigo)','a tall Tuareg man, indigo tagelmust veil covering the face, flowing white robe, silver necklace'],
    ['trav','Voyageur drapé','a traveler in a long flowing cloak and wrap'],
    ['rider','Cavalier sur son cheval','a rider on a galloping horse'],
    ['warr','Guerrier en armure légère','a warrior in light period armor with a flowing cape'],
    ['sage','Sage âgé','an elderly wise man with a staff'],
    ['group','Groupe de voyageurs','a small group of travelers walking in a line'],
    ['child','Enfant','a young child in simple clothes']
  ];
  var MOVES = [
    ['','Libre',''],
    ['walk','Marche d\'un pas lent','walking steadily with natural body sway and footsteps kicking up sand'],
    ['run','Course','running with powerful strides, cloak streaming behind'],
    ['gallop','Galop','galloping with the horse\'s mane and cloak whipping in the wind'],
    ['turn','Se tourne et regarde autour','stopping, turning the head and body slowly, scanning the horizon'],
    ['raise','Lève le bras et pointe l\'horizon','raising an arm and pointing to the horizon, expressive hand gestures'],
    ['speak','Parle avec des gestes','speaking with animated hand and arm gestures, head nods and shoulder movement']
  ];
  var ENVS = [
    ['','Libre',''],
    ['wind','Vent et sable qui vole','wind blowing sand across the ground, clothes and fabric rippling'],
    ['rain','Pluie','steady rain with splashes and wet reflections'],
    ['fire','Feu et braises','flickering fire with drifting embers and dancing shadows'],
    ['cloud','Nuages qui défilent','clouds drifting across the sky, shifting light and shadow on the landscape'],
    ['mist','Brume qui se déplace','slow-moving mist rolling through the scene'],
    ['sunset','Coucher de soleil','sun slowly setting, light color shifting from gold to deep orange']
  ];
  var CAMS = [
    ['','Libre',''],
    ['track','Travelling suivi','smooth tracking shot following the character'],
    ['zoom','Zoom lent','slow cinematic push-in'],
    ['pan','Panoramique','wide slow pan revealing the landscape'],
    ['drone','Plan aérien','sweeping aerial drone shot descending toward the character'],
    ['orbit','Rotation autour','camera slowly orbiting around the character']
  ];

  var state = { scenes:['',''], style:'touareg', decor:'oasis', life:'', duration:5, resolution:'720p', image:null, status:null, history:[], current:null, busy:false };

  function fill(sel, list){
    list.forEach(function(o){ var e=document.createElement('option'); e.value=o[0]; e.textContent=o[1]; sel.appendChild(e); });
  }
  fill($('char'),CHARS); $('char').value='tuareg'; fill($('move'),MOVES); fill($('env'),ENVS); fill($('cam'),CAMS);

  function pick(list, key){ for (var i=0;i<list.length;i++) if (list[i][0]===key) return list[i][2]; return ''; }

  function chips(box, items, current, onPick){
    box.innerHTML='';
    items.forEach(function(it){
      var b=document.createElement('button');
      b.type='button'; b.className='chip'; b.textContent=it.label;
      b.setAttribute('aria-pressed', String(it.value===current));
      if (it.disabled) b.disabled=true;
      b.addEventListener('click', function(){ onPick(it.value); });
      box.appendChild(b);
    });
  }
  function renderStyles(){
    chips($('styles'), Object.keys(STYLES).map(function(k){ return {value:k,label:STYLES[k].label}; }), state.style, function(v){ state.style=v; renderStyles(); });
  }
  function renderDecors(){
    chips($('scenesPick'), SCENES.map(function(s){ return {value:s[0],label:s[1]}; }), state.decor, function(v){ state.decor=v; renderDecors(); });
  }
  function renderLife(){
    chips($('lifePick'), LIFE.map(function(s){ return {value:s[0],label:s[1]}; }), state.life, function(v){ state.life=v; renderLife(); });
  }
  function renderDurations(){
    var max = state.status ? state.status.maxDuration : 10;
    var list = (state.status && state.status.durations) || [5,10,15];
    if (list.indexOf(state.duration)<0) state.duration = list[0];
    chips($('durations'), list.map(function(d){ return {value:d,label:d+' s',disabled:d>max}; }), state.duration, function(v){ state.duration=v; renderDurations(); renderRes(); });
    $('durHint').textContent = max < 15 ? 'Le moteur actuel permet jusqu\'à '+max+' secondes par vidéo.' : '';
  }
  function renderRes(){
    var rs = (state.status && state.status.resolutions) || [];
    $('resBox').hidden = !rs.length;
    if (!rs.length) return;
    if (rs.indexOf(state.resolution)<0) state.resolution = rs.indexOf('720p')>-1 ? '720p' : rs[0];
    chips($('resolutions'), rs.map(function(r){ return {value:r,label:r}; }), state.resolution, function(v){ state.resolution=v; renderRes(); });
    var c = state.status.costEstimate && state.status.costEstimate[state.resolution] && state.status.costEstimate[state.resolution][state.duration];
    $('costHint').textContent = c ? 'Coût estimé de cette vidéo : environ '+c.toFixed(2)+' $ (facturé seulement si la vidéo réussit).' : '';
  }

  /* ---- Mode histoire ---- */
  function renderScenes(){
    var box=$('scenes'), max=(state.status&&state.status.maxScenes)||10;
    box.innerHTML='';
    state.scenes.forEach(function(t,i){
      var w=document.createElement('div'); w.style.marginTop='10px';
      var l=document.createElement('label'); l.className='f'; l.textContent='Scène '+(i+1);
      var ta=document.createElement('textarea'); ta.style.minHeight='70px'; ta.value=t;
      ta.placeholder='Ex. : Le voyageur lève la tête et regarde la cité au loin';
      ta.addEventListener('input', function(){ state.scenes[i]=ta.value; updateStoryBtn(); });
      w.appendChild(l); w.appendChild(ta);
      if (state.scenes.length>2){
        var d=document.createElement('button'); d.type='button'; d.className='btn'; d.textContent='Retirer la scène '+(i+1); d.style.marginTop='6px';
        d.addEventListener('click', function(){ state.scenes.splice(i,1); renderScenes(); });
        w.appendChild(d);
      }
      box.appendChild(w);
    });
    $('addScene').disabled = state.scenes.length>=max;
    updateStoryBtn();
  }
  function filledScenes(){ return state.scenes.map(function(x){return x.trim();}).filter(function(x){return x.length>=5;}); }
  function updateStoryBtn(){
    var n=filledScenes().length;
    $('goStory').textContent = n>=2 ? 'Générer l\'histoire ('+n+' scènes ≈ '+(n*5)+' s)' : 'Générer l\'histoire';
  }
  $('addScene').addEventListener('click', function(){ if(state.scenes.length<10){ state.scenes.push(''); renderScenes(); } });
  function scenePrompt(text){
    var st=STYLES[state.style];
    var p=[st.en.split(',').slice(0,3).join(',')+'.'];
    if ($('hide').checked) p.push('The man wears an indigo Tuareg tagelmust turban and veil.');
    var who=pick(CHARS,$('char').value); if(who) p.push(who+'.');
    p.push(text.replace(/[.\s]+$/,'')+'.');
    p.push((pick(CAMS,$('cam').value)||'slow cinematic camera')+', warm golden light.');
    return p.join(' ').slice(0,495);
  }
  $('goStory').addEventListener('click', function(){
    if (state.busy) return;
    var list=filledScenes();
    if (list.length<2){ setStatus('ko','Scènes manquantes','Écris au moins 2 scènes.'); return; }
    var code=$('code').value;
    try{ if(code) sessionStorage.setItem('tenere_code',code); }catch(e){}
    state.busy=true; $('go').disabled=true; $('goStory').disabled=true; $('go').textContent='Génération en cours…';
    $('actions').hidden=true; $('player').textContent='Génération en cours…';
    setStatus('run','Envoi de l\'histoire…','');
    fetch('/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({scenes:list.map(scenePrompt),code:code,style:state.style})})
    .then(function(r){ return r.json().then(function(j){ return {ok:r.ok,j:j}; }); })
    .then(function(res){
      if(!res.ok) throw new Error(res.j.error||'Erreur');
      var meta={id:res.j.id,prompt:list.join(' / '),title:'Histoire : '+list[0],style:STYLES[state.style].label,duration:list.length*5};
      try{ localStorage.setItem('tenere_job', JSON.stringify(meta)); }catch(e){}
      poll(meta);
    })
    .catch(function(e){ setStatus('ko','Génération échouée',e.message); $('player').textContent='Aucune vidéo'; finish(); });
  });

  /* ---- Image de départ ---- */
  $('imgFile').addEventListener('change', function(){
    var f=this.files && this.files[0]; if(!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)){ setStatus('ko','Image non valide','Choisis un fichier PNG, JPG ou WebP.'); this.value=''; return; }
    var img=new Image(), url=URL.createObjectURL(f);
    img.onload=function(){
      // réduit l'image (max 1280 px) et la convertit en JPEG pour un envoi léger
      var sc=Math.min(1,1280/Math.max(img.width,img.height)), c=document.createElement('canvas');
      c.width=Math.round(img.width*sc); c.height=Math.round(img.height*sc);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      state.image=c.toDataURL('image/jpeg',0.88);
      $('imgThumb').src=state.image; $('imgPrev').hidden=false; URL.revokeObjectURL(url);
    };
    img.onerror=function(){ setStatus('ko','Image illisible','Essaie une autre image.'); URL.revokeObjectURL(url); };
    img.src=url;
  });
  $('imgDel').addEventListener('click', function(){ state.image=null; $('imgFile').value=''; $('imgPrev').hidden=true; });

  /* ---- Générateur intelligent de prompts ---- */
  function improveShort(){
    var user = $('prompt').value.trim(), st = STYLES[state.style];
    var where = pick(SCENES,state.decor);
    var core = [pick(CHARS,$('char').value), pick(LIFE,state.life), pick(MOVES,$('move').value), where ? 'in ' + where : ''].filter(Boolean).join(', ');
    var p = [];
    if ($('hide').checked && $('char').value!=='tuareg') p.push('The man wears an indigo Tuareg tagelmust turban and veil.');
    p.push(st.en.split(',').slice(0,3).join(',') + '.');
    if (core) p.push(core + '.');
    if (user) p.push(user.replace(/[.\s]+$/,'') + '.');
    p.push('Continuous natural movement, ' + (pick(CAMS,$('cam').value) || 'slow cinematic camera') + ', warm golden light.');
    $('final').value = p.join(' ').slice(0,495);
  }
  function improve(){
    if (state.status && state.status.engine==='novai') return improveShort();
    var user = $('prompt').value.trim();
    var st = STYLES[state.style];
    var parts = [];
    parts.push(st.en + '.');
    var who = pick(CHARS,$('char').value), where = pick(SCENES,state.decor), act = pick(MOVES,$('move').value);
    var core = [];
    if (who) core.push(who);
    var life = pick(LIFE,state.life); if (life) core.push(life);
    if (act) core.push(act);
    if (where) core.push('in ' + where);
    if (core.length) parts.push(core.join(', ') + '.');
    if (user) parts.push('Scene description: ' + user.replace(/[.\s]+$/,'') + '.');
    parts.push('Character motion: continuous natural movement throughout the whole clip, weight shifts, head and eye movement, expressive hand and arm gestures, fabric and cape following the body.');
    parts.push('Expressions: subtle, emotional, eyes moving and looking around.');
    var env = pick(ENVS,$('env').value);
    parts.push('Environment motion: ' + (env || 'wind moving sand and clothing, clouds drifting, light shifting') + '.');
    var cam = pick(CAMS,$('cam').value);
    parts.push('Camera: ' + (cam || 'dynamic cinematic movement, smooth tracking and slow push-in') + '.');
    parts.push('Lighting: warm golden-hour light, long soft shadows, gentle atmospheric haze. Mood: contemplative, epic and reverent.');
    if ($('hide').checked) parts.push('The character always wears an indigo Tuareg tagelmust turban and veil.');
    parts.push('Vertical 9:16 composition, one continuous shot, consistent character design and costume, fluid animation in every frame, no still image, no slideshow, no text.');
    $('final').value = parts.join(' ');
  }
  $('improve').addEventListener('click', improve);

  /* ---- Statut serveur ---- */
  function loadStatus(){
    return fetch('/api/status').then(function(r){ return r.json(); }).then(function(s){
      state.status = s;
      var b = $('banner');
      if (s.engine==='none'){
        b.className='banner bad';
        b.textContent='Aucun moteur vidéo n\'est branché sur le serveur. Ajoute NOVAI_KEY, ARK_API_KEY (Seedance) ou HF_TOKEN dans Render, puis recharge cette page.';
      } else {
        b.className='banner';
        b.innerHTML='Moteur : <b></b> · Vidéos restantes aujourd\'hui : <b></b>';
        var bs=b.querySelectorAll('b'); bs[0].textContent=s.engineLabel; bs[1].textContent=s.remainingToday+' / '+s.dailyLimit;
      }
      $('codeBox').hidden = !s.accessCodeRequired;
      $('imgBox').hidden = !s.imageToVideo;
      $('storyBox').hidden = !(s.maxScenes>0); renderScenes();
      renderDurations(); renderRes();
    }).catch(function(){
      var b=$('banner'); b.className='banner bad';
      b.textContent='Serveur injoignable. S\'il dort (hébergement gratuit), attends 30 secondes et recharge.';
    });
  }

  /* ---- Statut visuel ---- */
  function setStatus(kind, title, msg){
    var s=$('status'); s.className='status show '+kind;
    $('stTitle').textContent=title; $('stMsg').textContent=msg||'';
  }

  function showVideo(url){
    var p=$('player'); p.innerHTML='';
    var v=document.createElement('video');
    v.controls=true; v.loop=true; v.playsInline=true; v.src=url;
    v.addEventListener('error', function(){ p.textContent='Cette vidéo a expiré. Génère-la à nouveau.'; $('actions').hidden=true; });
    p.appendChild(v);
    $('dl').href=url+(url.indexOf('?')>-1?'&':'?')+'dl=1';
    $('actions').hidden=false;
  }

  /* ---- Historique ---- */
  function loadHist(){ try{ state.history = JSON.parse(localStorage.getItem('tenere_hist')||'[]'); }catch(e){ state.history=[]; } }
  function saveHist(){ try{ localStorage.setItem('tenere_hist', JSON.stringify(state.history.slice(0,20))); }catch(e){} }
  function renderHist(){
    var ul=$('hist'); ul.innerHTML='';
    $('histEmpty').hidden = state.history.length>0;
    state.history.forEach(function(h){
      var li=document.createElement('li'), b=document.createElement('button'); b.type='button';
      var t=document.createElement('span'); t.textContent=(h.title||'Sans titre').slice(0,70);
      var s=document.createElement('small');
      var st=document.createElement('span'); st.className='st'+(h.status==='error'?' e':''); st.textContent=h.status==='done'?'Réussie':'Échouée';
      s.appendChild(st); s.appendChild(document.createTextNode(' · '+h.style+' · '+h.duration+' s · '+h.date));
      b.appendChild(t); b.appendChild(s);
      b.addEventListener('click', function(){
        $('final').value=h.prompt;
        if (h.status==='done' && h.videoUrl){ setStatus('ok','Vidéo de l\'historique','Si elle a plus de 6 heures, elle a expiré.'); showVideo(h.videoUrl); }
        else { setStatus('ko','Génération échouée', h.error||''); }
        window.scrollTo({top:document.body.scrollHeight*0.35,behavior:'smooth'});
      });
      li.appendChild(b); ul.appendChild(li);
    });
  }
  function addHist(entry){ state.history.unshift(entry); saveHist(); renderHist(); }

  /* ---- Génération ---- */
  function finish(){ state.busy=false; $('goStory').disabled=false; $('go').disabled=false; $('go').textContent='Générer la vidéo'; loadStatus(); }

  $('go').addEventListener('click', function(){
    if (state.busy) return;
    if (!$('final').value.trim()) improve();
    var prompt=$('final').value.trim();
    if (prompt.length<5){ setStatus('ko','Description manquante','Écris ta scène ci-dessus.'); return; }
    var code=$('code').value;
    try{ if(code) sessionStorage.setItem('tenere_code',code); }catch(e){}
    state.busy=true; $('go').disabled=true; $('go').textContent='Génération en cours…';
    $('actions').hidden=true; $('player').textContent='Génération en cours…';
    setStatus('run','Envoi au moteur…','');

    fetch('/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({prompt:prompt,duration:state.duration,code:code,style:state.style,resolution:state.resolution,image:state.image})})
    .then(function(r){ return r.json().then(function(j){ return {ok:r.ok,j:j}; }); })
    .then(function(res){
      if(!res.ok) throw new Error(res.j.error||'Erreur');
      var meta={id:res.j.id,prompt:prompt,title:$('prompt').value.trim()||prompt,style:STYLES[state.style].label,duration:state.duration};
      try{ localStorage.setItem('tenere_job', JSON.stringify(meta)); }catch(e){}
      poll(meta);
    })
    .catch(function(e){
      setStatus('ko','Génération échouée',e.message);
      $('player').textContent='Aucune vidéo';
      finish();
    });
  });

  function clearJob(){ try{ localStorage.removeItem('tenere_job'); }catch(e){} }

  function poll(meta){
    var fails=0;
    state.busy=true; $('go').disabled=true; $('go').textContent='Génération en cours…';
    var timer=setInterval(function(){
      fetch('/api/jobs/'+meta.id).then(function(r){ return r.json(); }).then(function(j){
        fails=0;
        if (j.error && !j.status){ var er=new Error(j.error); er.fatal=true; throw er; }
        var entry={id:meta.id,prompt:meta.prompt,title:meta.title,style:meta.style,duration:meta.duration,date:new Date().toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})};
        if (j.status==='queued'){ setStatus('run','En attente…','Position dans la file : '+(j.position||1)); }
        else if (j.status==='running'){ setStatus('run','Génération en cours… '+j.elapsed+' s',(j.message||'')+' Tu peux garder cette page ouverte.'); }
        else if (j.status==='done'){
          clearInterval(timer); clearJob(); entry.status='done'; entry.videoUrl=j.videoUrl;
          setStatus('ok','Vidéo prête',j.message&&/partielle/.test(j.message)?j.message:'Tu peux la regarder et la télécharger.'); showVideo(j.videoUrl); addHist(entry); finish();
        } else if (j.status==='error'){
          clearInterval(timer); clearJob(); entry.status='error'; entry.error=j.error;
          setStatus('ko','Génération échouée',j.error); $('player').textContent='Aucune vidéo'; addHist(entry); finish();
        }
      }).catch(function(e){
        fails++;
        if (!(e && e.fatal) && fails<40){
          setStatus('run','Connexion coupée…','Nouvelle tentative automatique ('+fails+'). Ta vidéo continue de se générer.');
          return;
        }
        clearInterval(timer); clearJob();
        setStatus('ko','Tâche perdue',(e&&e.fatal)?e.message:'Impossible de joindre le serveur. Recharge la page et réessaie.');
        $('player').textContent='Aucune vidéo'; finish();
      });
    }, 3000);
  }

  // Reprend automatiquement une génération en cours si la page a été rechargée ou mise en veille
  function resume(){
    var raw=null; try{ raw=localStorage.getItem('tenere_job'); }catch(e){}
    if(!raw) return;
    try{ var meta=JSON.parse(raw); if(meta && meta.id){ setStatus('run','Reprise de ta génération…',''); poll(meta); } }catch(e){ clearJob(); }
  }

  try{ $('code').value=sessionStorage.getItem('tenere_code')||''; }catch(e){}
  renderStyles(); renderDecors(); renderLife(); renderDurations(); loadHist(); renderHist(); loadStatus(); resume();
})();
</script>
</body>
</html>



