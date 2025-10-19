/* =================== Datos =================== */ 
const params = new URLSearchParams(location.search);
const SALA = params.get('sala') || 'Exploración';
// Las preguntas se cargan desde `preguntas.json` en lugar de estar embebidas.
const NUM_QUESTIONS = 6;
const shuffle = a => a.map(x=>[Math.random(),x]).sort((p,q)=>p[0]-q[0]).map(p=>p[1]);

// Placeholder: QUESTIONS se inicializará tras cargar el JSON.
let QUESTIONS = [];

// Función para cargar preguntas desde el archivo preguntas.json
async function loadPreguntas(){
  try{
    const resp = await fetch('preguntas.json', { cache: 'no-store' });
    if(!resp.ok) throw new Error('No se pudo cargar preguntas.json: ' + resp.status);
    const bank = await resp.json();
    if(!Array.isArray(bank) || bank.length===0) throw new Error('preguntas.json no contiene un array de preguntas');
    QUESTIONS = shuffle(bank).slice(0, NUM_QUESTIONS);
    return QUESTIONS;
  }catch(err){
    console.error(err);
    // En caso de error, mostrar alerta y dejar la aplicación en estado no iniciado.
    alert('Error al cargar preguntas. Revisa preguntas.json en el servidor.\n' + err.message);
    throw err;
  }
}

/* =================== Clases =================== */
class SoundFX{
  constructor(toggleEl){ this.toggleEl = toggleEl; this.ctx = null; }
  beep(freq=880, dur=0.15, type='sine', vol=0.08){
    if(!this.toggleEl.checked) return;
    this.ctx = this.ctx || new (window.AudioContext||window.webkitAudioContext)();
    const o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type; o.frequency.value=freq; g.gain.value=vol;
    o.connect(g); g.connect(this.ctx.destination); o.start();
    setTimeout(()=>o.stop(), dur*1000);
  }
  correct(){ this.beep(880,.12,'sine',.08); setTimeout(()=>this.beep(1320,.12,'sine',.07),130); }
  wrong(){ this.beep(200,.18,'sawtooth',.07); }
}

class Confetti{
  constructor(canvas){
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.pieces=[]; this.resize(); addEventListener('resize', ()=>this.resize());
    this.loop();
  }
  resize(){ this.canvas.width = innerWidth; this.canvas.height = innerHeight; }
  launch(n=120){
    for(let i=0;i<n;i++){
      this.pieces.push({ x: Math.random()*this.canvas.width, y:-10, r:4+Math.random()*4, vy:2+Math.random()*3, vx:-2+Math.random()*4, rot:Math.random()*Math.PI*2 });
    }
  }
  loop(){
    requestAnimationFrame(()=>this.loop());
    const {ctx,canvas}=this; ctx.clearRect(0,0,canvas.width,canvas.height);
    this.pieces.forEach(p=>{
      p.x+=p.vx; p.y+=p.vy; p.rot+=0.05;
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.rot);
      const palette = ['#06b6d4','#0891b2','#d946ef','#a21caf','#22d3ee','#f0abfc'];
      ctx.fillStyle = palette[(p.r|0) % palette.length];
      ctx.fillRect(-p.r,-p.r,p.r*2,p.r*2); ctx.restore();
    });
    this.pieces = this.pieces.filter(p=>p.y<canvas.height+20);
  }
}

class PrizeManager{
  constructor(){
    this.PRIZES = [
      { key:'museo',      title:'MUCH · Museo',      label:'Entrada al Museo MUCH',  lugar:'Museo Chiapas (MUCH)', emoji:'🏛️' },
      { key:'planetario', title:'MUCH · Planetario', label:'Entrada al Planetario MUCH',lugar:'Planetario MUCH',      emoji:'🔭' },
    ];
  }
  random(){ return this.PRIZES[Math.floor(Math.random()*this.PRIZES.length)]; }
}

class UIManager{
  constructor({elements, sound, confetti, prizeMgr}){
    this.e = elements; this.sound = sound; this.confetti = confetti; this.prizeMgr = prizeMgr;
    this.state = { idx:0, selected:null, points:0, correct:0, locked:false, answers:[] };
    this.currentPrize = null;
    
    // ⚡ NUEVO: Estado para detectar trampa
    this.cheatingDetected = false; 

    this.e.pillSala.textContent = `Sala: ${SALA}`;
    this.e.qTotal.textContent = QUESTIONS.length.toString();
    this.bind(); 
    this.render(); 
    this.clock();
    
    // Detecta si el usuario cambia de pestaña/ventana
    this.startFocusDetection(); 
  }
  
  // ⚡ NUEVO MÉTODO: Activa los escuchadores de eventos
  startFocusDetection(){
    // manda error si la pestaña pierde foco
    window.addEventListener('blur', this.handleFocusLoss.bind(this));
  }

  // ⚡ NUEVO MÉTODO: Lógica al detectar que el usuario cambió de pestaña/ventana
  handleFocusLoss(){
    // Solo actuamos si no ha terminado el quiz y no hemos detectado la trampa antes
    if (this.state.locked || this.cheatingDetected || this.state.idx >= QUESTIONS.length) return;

    // Marcamos la trampa y bloqueamos el quiz
    this.cheatingDetected = true;
    this.state.locked = true; 
    
    // Mostramos un mensaje de penalización
    this.e.status.textContent = '🛑 ¡ATENCIÓN! Se detectó un cambio de ventana.';
    this.e.hint.textContent = 'Debes permanecer en esta pestaña. La ronda ha sido invalidada.';
    
    // Bloqueamos visualmente las opciones y el botón siguiente
    [...this.e.options.querySelectorAll('.option-btn')].forEach(btn => {
        btn.disabled = true;
        btn.classList.add('option-btn--incorrect'); // Damos feedback visual de error
    });

    // Cambia el botón para forzar el fin del quiz
    this.e.nextBtn.textContent = '❌ Finalizar e Intentar de Nuevo';
    this.e.nextBtn.classList.remove('btn-primary');
    this.e.nextBtn.classList.add('btn-danger');

    this.sound.wrong(); // Sonido de penalización
  }
  
  bind(){
    this.e.nextBtn.addEventListener('click', ()=> this.next());
    this.e.openTicketBtn.addEventListener('click', ()=> this.redirectToRegistration());
    this.e.playAgainBtn1.addEventListener('click', ()=> location.reload());
    this.e.playAgainBtn2.addEventListener('click', ()=> location.reload());
  }
  
  clock(){
    const tick=()=>{
      const t=new Date(), hh=String(t.getHours()).padStart(2,'0'), mm=String(t.getMinutes()).padStart(2,'0');
      this.e.timer.textContent = `⏰ ${hh}:${mm}`;
      setTimeout(tick, 10_000);
    }; tick();
  }

  redirectToRegistration(){
    if(!this.currentPrize) return;
    const prizeData = {
      title: this.currentPrize.title,
      label: this.currentPrize.label,
      lugar: this.currentPrize.lugar,
      folio: 'MUCH-' + Math.random().toString(36).substring(2,8).toUpperCase(),
      date: new Intl.DateTimeFormat('es-MX',{dateStyle:'long'}).format(new Date()),
      emoji: this.currentPrize.emoji
    };
    localStorage.setItem('much_quiz_prize', JSON.stringify(prizeData));
    window.location.href = 'registro.html';
  }

  render(){
    const s=this.state, {e}=this;
    const pct = Math.min(100, (s.idx/QUESTIONS.length*100));
    e.bar.style.width = pct + '%';

    //  Terminar el quiz si se detecta trampa
    if (this.cheatingDetected) {
        // Redirigimos a la vista final con un mensaje de penalización
        e.quizView.classList.add('d-none');
        e.finalView.classList.remove('d-none');
        
        e.finalTitle.textContent = '¡Ronda Invalidada! 🛑';
        e.finalMsg.textContent = 'Se detectó un intento de abandono de pestaña. Debes reintentar la ronda completa.';
        e.giftRow.classList.add('d-none');
        e.retryRow.classList.remove('d-none');
        
        // Muestra los puntos ganados *antes* de la trampa
        e.finalPoints.textContent = s.points.toString(); 
        e.finalCorrect.textContent = s.correct.toString(); 
        e.finalTotal.textContent = QUESTIONS.length.toString();
        
        return; 
    }

    if(s.idx>=QUESTIONS.length){
      const allCorrect = s.correct===QUESTIONS.length;
      if(allCorrect){
        const prize = this.prizeMgr.random();
        this.currentPrize = prize;
        this.redirectToRegistration();
        return;
      } else {
        e.quizView.classList.add('d-none');
        e.finalView.classList.remove('d-none');
        e.finalTitle.textContent = 'Buen intento 👀';
        e.finalMsg.textContent   = 'Explora el MUCH y vuelve a intentarlo.';
        e.giftRow.classList.add('d-none');
        e.retryRow.classList.remove('d-none');
        e.finalPoints.textContent = s.points.toString();
        e.finalCorrect.textContent= s.correct.toString();
        e.finalTotal.textContent  = QUESTIONS.length.toString();
        return;
      }
    }

    const q = QUESTIONS[s.idx];
    e.qIndex.textContent = (s.idx+1).toString();
    e.qText.textContent  = q.text;
    e.qDesc.textContent  = q.desc || '';
    e.status.textContent = '';
    e.options.innerHTML  = '';
    s.selected=null; s.locked=false;

    q.options.forEach((label,i)=>{
      const col=document.createElement('div'); col.className='col-12 col-md-6';
      const btn=document.createElement('button'); btn.type='button'; btn.className='option-btn';
      btn.setAttribute('data-index', i);
      btn.innerHTML = `<span class="emoji">🔹</span><span>${label}</span>`;
      btn.addEventListener('click', ()=> this.choose(i));
      col.appendChild(btn); e.options.appendChild(col);
    });

    e.nextBtn.textContent = s.idx===QUESTIONS.length-1 ? 'Finalizar 🎉' : 'Siguiente ➡️';
    e.pointsEl.textContent = s.points.toString();
    e.hint.textContent = 'Tip: solo puedes elegir una respuesta';
  }
  choose(i){
    const s=this.state, {e}=this;
    if(s.locked) return; 
    
    // Si ya se detectó trampa, elijo la respuesta pero no avanzo
    if(this.cheatingDetected) return;
    
    s.locked=true; s.selected=i;
    const q=QUESTIONS[s.idx], correctIdx=q.correctIndex;
    [...e.options.querySelectorAll('.option-btn')].forEach((btn,idx)=>{
      btn.disabled=true; btn.classList.remove('option-btn--correct','option-btn--incorrect');
      if(idx===correctIdx) btn.classList.add('option-btn--correct');
      if(idx===i && i!==correctIdx) btn.classList.add('option-btn--incorrect');
    });
    if(i===correctIdx){
      e.status.textContent='✅ ¡Correcto!';
      s.points+=q.points; s.correct+=1;
      this.sound.correct(); this.confetti.launch(40);
    } else {
      e.status.textContent='❌ ¡Casi! Sigue intentando';
      this.sound.wrong();
    }
    s.answers.push({ qIndex:s.idx, question:q.text, choice:q.options[i], correct:i===correctIdx });
  }
  next(){
    const s=this.state, {e}=this;
    
    // Si se detectó trampa y hacen clic en "Finalizar", recargamos la página
    if (this.cheatingDetected) {
        location.reload();
        return;
    }

    if(s.selected===null){ e.status.textContent='⚠️ Selecciona una respuesta para continuar.'; return; }
    e.nextBtn.disabled = true; setTimeout(()=>{ e.nextBtn.disabled=false; }, 180);
    s.idx+=1; this.render();
  }
}

/* =================== Instanciación =================== */
const elements = {
  pillSala: document.getElementById('pillSala'),
  bar: document.getElementById('bar'),
  timer: document.getElementById('timer'),
  quizView: document.getElementById('quizView'),
  finalView: document.getElementById('finalView'),
  qIndex: document.getElementById('qIndex'),
  qTotal: document.getElementById('qTotal'),
  qText: document.getElementById('qText'),
  qDesc: document.getElementById('qDesc'),
  options: document.getElementById('options'),
  status: document.getElementById('status'),
  nextBtn: document.getElementById('nextBtn'),
  pointsEl: document.getElementById('points'),
  hint: document.getElementById('hint'),
  finalTitle: document.getElementById('finalTitle'),
  finalMsg: document.getElementById('finalMsg'),
  finalPoints: document.getElementById('finalPoints'),
  finalCorrect: document.getElementById('finalCorrect'),
  finalTotal: document.getElementById('finalTotal'),
  giftRow: document.getElementById('giftRow'),
  retryRow: document.getElementById('retryRow'),
  openTicketBtn: document.getElementById('openTicketBtn'),
  playAgainBtn1: document.getElementById('playAgainBtn1'),
  playAgainBtn2: document.getElementById('playAgainBtn2'),
  soundToggle: document.getElementById('soundToggle'),
  logoEmoji: document.getElementById('logoEmoji'),
};

const sound    = new SoundFX(elements.soundToggle);
const confetti = new Confetti(document.getElementById('confetti'));
const prizeMgr = new PrizeManager();

/* Inicio: muestra bienvenida; al click arranca el quiz (1ª pregunta) */
document.getElementById('startBtn').addEventListener('click', async (e)=>{
    e.preventDefault();
    // Cargar preguntas desde preguntas.json antes de iniciar el quiz
    try{
        await loadPreguntas();
        document.getElementById('welcome').classList.add('hidden');
        document.getElementById('quizShell').classList.remove('hidden');
        new UIManager({ elements, sound, confetti, prizeMgr });
    }catch(err){
        // El error ya fue mostrado por loadPreguntas; opcionalmente podemos mantener al usuario en la pantalla de bienvenida
        console.error('No se pudo iniciar el quiz:', err);
    }
});