const cfg = (window.MSG_CONFIG||{}).firebase||{};
const DEMO = new URLSearchParams(location.search).has('demo');
const configured = !!(cfg.apiKey && cfg.projectId && cfg.appId);
const $ = (t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
const app = document.getElementById('app'), whoBox = document.getElementById('who');

/* ---------- бэкенд: Firebase ---------- */
async function firebaseBackend(){
  const V='10.12.2', B='https://www.gstatic.com/firebasejs/'+V+'/';
  const [A,Au,F] = await Promise.all([import(B+'firebase-app.js'),import(B+'firebase-auth.js'),import(B+'firebase-firestore.js')]);
  const fapp = A.initializeApp(cfg), auth = Au.getAuth(fapp), db = F.getFirestore(fapp);
  const prov = new Au.GoogleAuthProvider();
  const pub = u=>({uid:u.uid,name:u.displayName||u.email,photo:u.photoURL||'',email:(u.email||'').toLowerCase()});
  return {
    onAuth(cb){ Au.onAuthStateChanged(auth,u=>cb(u?pub(u):null)); },
    signIn(){ return Au.signInWithPopup(auth,prov); },
    signOut(){ return Au.signOut(auth); },
    async upsertUser(u){ await F.setDoc(F.doc(db,'users',u.uid),{name:u.name,photo:u.photo,email:u.email,seen:F.serverTimestamp()},{merge:true}); },
    async users(){ const s=await F.getDocs(F.query(F.collection(db,'users'),F.limit(300))); return s.docs.map(d=>({uid:d.id,...d.data()})); },
    async ensureGeneral(){ try{ const r=F.doc(db,'rooms','general'); const s=await F.getDoc(r); if(!s.exists()) await F.setDoc(r,{public:true,members:[],title:'Общий чат',lastText:'',lastTs:Date.now()}); }catch(e){ console.warn(e) } },
    async ensureDM(me,other){ const id=[me.uid,other.uid].sort().join('_'); const r=F.doc(db,'rooms',id); const s=await F.getDoc(r).catch(()=>null);
      if(!s||!s.exists()) await F.setDoc(r,{public:false,members:[me.uid,other.uid],names:{[me.uid]:me.name,[other.uid]:other.name},photos:{[me.uid]:me.photo,[other.uid]:other.photo},lastText:'',lastTs:Date.now()}); return id; },
    myRooms(me,cb){ return F.onSnapshot(F.query(F.collection(db,'rooms'),F.where('members','array-contains',me.uid)),s=>cb(s.docs.map(d=>({id:d.id,...d.data()}))),e=>console.warn(e)); },
    messages(id,cb){ return F.onSnapshot(F.query(F.collection(db,'rooms',id,'messages'),F.orderBy('ts','asc'),F.limitToLast(200)),s=>cb(s.docs.map(d=>{const x=d.data();return {id:d.id,uid:x.uid,name:x.name,text:x.text,ts:x.ts&&x.ts.toMillis?x.ts.toMillis():Date.now()}})),e=>console.warn(e)); },
    async send(id,me,text){ await F.addDoc(F.collection(db,'rooms',id,'messages'),{uid:me.uid,name:me.name,text,ts:F.serverTimestamp()});
      await F.updateDoc(F.doc(db,'rooms',id),{lastText:text.slice(0,80),lastTs:Date.now()}).catch(()=>{}); }
  };
}

/* ---------- бэкенд: демо (только предпросмотр интерфейса, ?demo=1) ---------- */
function demoBackend(){
  const K='msgdemo', ld=()=>{try{return JSON.parse(localStorage.getItem(K))||{rooms:{},msgs:{}}}catch(e){return {rooms:{},msgs:{}}}}, sv=d=>localStorage.setItem(K,JSON.stringify(d));
  const me={uid:'demo',name:'Демо-игрок',photo:'',email:'demo@example.com'}, bot={uid:'bot',name:'Kencin (пример)',photo:'',email:'kencin@example.com'};
  const subs=[]; const fire=()=>subs.forEach(f=>f());
  return {
    onAuth(cb){ setTimeout(()=>cb((sessionStorage.getItem('demoin')||location.search.includes('in=1'))?me:null),0); this._cb=cb; },
    async signIn(){ sessionStorage.setItem('demoin',1); this._cb(me); }, async signOut(){ sessionStorage.removeItem('demoin'); this._cb(null); },
    async upsertUser(){}, async users(){ return [bot,me]; },
    async ensureGeneral(){ const d=ld(); if(!d.rooms.general){d.rooms.general={public:true,members:[],title:'Общий чат',lastText:'',lastTs:Date.now()};d.msgs.general=[{id:'1',uid:'bot',name:bot.name,text:'Добро пожаловать в общий чат!',ts:Date.now()-60000}];sv(d)} },
    async ensureDM(m,o){ const id=[m.uid,o.uid].sort().join('_'),d=ld(); if(!d.rooms[id]){d.rooms[id]={public:false,members:[m.uid,o.uid],names:{[m.uid]:m.name,[o.uid]:o.name},photos:{},lastText:'',lastTs:Date.now()};d.msgs[id]=[];sv(d)} return id; },
    myRooms(m,cb){ const f=()=>{const d=ld();cb(Object.entries(d.rooms).filter(([k,v])=>!v.public&&v.members.includes(m.uid)).map(([k,v])=>({id:k,...v})))}; subs.push(f); f(); return ()=>{}; },
    messages(id,cb){ const f=()=>cb((ld().msgs[id]||[])); subs.push(f); f(); return ()=>{}; },
    async send(id,m,text){ const d=ld(); (d.msgs[id]=d.msgs[id]||[]).push({id:String(Date.now()),uid:m.uid,name:m.name,text,ts:Date.now()}); if(d.rooms[id]){d.rooms[id].lastText=text.slice(0,80);d.rooms[id].lastTs=Date.now()} sv(d); fire(); }
  };
}

/* ---------- интерфейс ---------- */
function loginView(msg, be){
  app.innerHTML=''; whoBox.innerHTML='';
  const c=$('div','login'); const im=$('img'); im.src='img/spark.png'; c.appendChild(im);
  c.appendChild($('h1','','Чат GT5U Reborn')); c.appendChild($('p','muted','Общий чат и личные сообщения для игроков и разработчика. Вход через аккаунт Google.'));
  if(be){ const b=$('button','gbtn','Войти через Google'); b.onclick=()=>be.signIn().catch(e=>{ n.textContent='Не удалось войти: '+(e.code||e.message); n.style.display='block'; }); c.appendChild(b); }
  const n=$('div','notice',msg||''); n.style.display=msg?'block':'none'; c.appendChild(n);
  app.appendChild(c);
}
const fmt=ts=>{const d=new Date(ts),t=new Date();return (d.toDateString()===t.toDateString()?'':d.toLocaleDateString('ru-RU')+' ')+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})};
const avatar=(name,photo)=>{ if(photo){const i=$('img');i.src=photo;i.alt='';i.referrerPolicy='no-referrer';return i} const a=$('div','av',(name||'?').trim().charAt(0).toUpperCase()); return a; };

function chatView(be, me){
  app.innerHTML=''; whoBox.innerHTML='';
  whoBox.appendChild(avatar(me.name,me.photo)); whoBox.appendChild($('span','',me.name));
  const out=$('button','','Выйти'); out.onclick=()=>be.signOut(); whoBox.appendChild(out);
  if(DEMO){ const d=$('div','demo','Демо-режим: сообщения хранятся только в этом браузере'); app.appendChild(d); }
  const root=$('div','chat'); app.appendChild(root);
  const side=$('div','side'), room=$('div','room'); root.appendChild(side); root.appendChild(room);
  let current='general', unsubMsgs=null, myRooms=[], allUsers=[], general={title:'Общий чат'};
  const search=$('input','in'); search.placeholder='Найти человека по имени или почте…';
  const list=$('div','rooms'); side.appendChild($('h3','','Чаты')); side.appendChild(list); side.appendChild($('h3','','Новый диалог')); side.appendChild(search);
  const found=$('div','rooms'); side.appendChild(found);
  function renderRooms(){
    list.innerHTML='';
    const rows=[{id:'general',title:'Общий чат',sub:'Все участники',photo:''}].concat(myRooms.slice().sort((a,b)=>(b.lastTs||0)-(a.lastTs||0)).map(r=>{const oid=r.members.find(x=>x!==me.uid);return {id:r.id,title:(r.names||{})[oid]||'Диалог',sub:r.lastText||'',photo:(r.photos||{})[oid]||''}}));
    rows.forEach(r=>{ const e=$('div','ri'+(r.id===current?' on':'')); e.appendChild(avatar(r.title,r.photo)); const d=$('div'); d.appendChild($('b','',r.title)); d.appendChild($('small','',r.sub)); e.appendChild(d); e.onclick=()=>open(r.id,r.title); list.appendChild(e); });
  }
  function renderFound(){
    found.innerHTML=''; const q=search.value.trim().toLowerCase(); if(q.length<2) return;
    allUsers.filter(u=>u.uid!==me.uid&&((u.name||'').toLowerCase().includes(q)||(u.email||'').includes(q))).slice(0,8).forEach(u=>{
      const e=$('div','ri'); e.appendChild(avatar(u.name,u.photo)); const d=$('div'); d.appendChild($('b','',u.name)); d.appendChild($('small','',u.email||'')); e.appendChild(d);
      e.onclick=async()=>{ const id=await be.ensureDM(me,u); search.value=''; found.innerHTML=''; open(id,u.name); }; found.appendChild(e); });
    if(!found.children.length) found.appendChild($('div','empty','Никого не нашли. Человек должен хотя бы раз войти в чат.'));
  }
  search.oninput=async()=>{ if(search.value.trim().length>=2 && !allUsers.length) allUsers=await be.users().catch(()=>[]); renderFound(); };
  function open(id,title){
    current=id; root.classList.add('inroom'); renderRooms(); room.innerHTML='';
    const h=$('div','rhead'); const bk=$('button','back','←'); bk.onclick=()=>{root.classList.remove('inroom')}; h.appendChild(bk); h.appendChild($('b','',title)); room.appendChild(h);
    const box=$('div','msgs'); room.appendChild(box);
    const c=$('div','composer'); const tx=$('textarea'); tx.rows=2; tx.placeholder='Сообщение (Enter — отправить, Shift+Enter — новая строка)'; tx.maxLength=2000;
    const sb=$('button','send','Отправить'); c.appendChild(tx); c.appendChild(sb); room.appendChild(c);
    const go=async()=>{ const v=tx.value.trim(); if(!v) return; tx.value=''; try{ await be.send(id,me,v) }catch(e){ tx.value=v; alert('Не отправлено: '+(e.code||e.message)) } };
    sb.onclick=go; tx.onkeydown=e=>{ if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();go()} };
    if(unsubMsgs) unsubMsgs();
    unsubMsgs=be.messages(id,ms=>{ if(current!==id) return; const atEnd=box.scrollHeight-box.scrollTop-box.clientHeight<80; box.innerHTML='';
      if(!ms.length) box.appendChild($('div','empty','Сообщений пока нет. Напишите первым.'));
      ms.forEach(m=>{ const e=$('div','m'+(m.uid===me.uid?' me':'')); e.appendChild($('div','n',m.name||'')); e.appendChild($('div','',m.text)); e.appendChild($('small','',fmt(m.ts))); box.appendChild(e); });
      if(atEnd||true) box.scrollTop=box.scrollHeight; });
  }
  be.ensureGeneral().then(()=>{ renderRooms(); open('general','Общий чат'); root.classList.remove('inroom'); });
  be.myRooms(me,rs=>{ myRooms=rs; renderRooms(); });
  be.users().then(u=>{allUsers=u}).catch(()=>{});
}

(async()=>{
  if(!configured && !DEMO){ loginView('Чат ещё не подключён к базе: в файле config.js нет настроек Firebase. Инструкция лежит в README.txt. Посмотреть внешний вид можно по адресу ?demo=1'); return; }
  let be; try{ be = DEMO ? demoBackend() : await firebaseBackend(); }catch(e){ loginView('Не удалось загрузить Firebase: '+e.message); return; }
  be.onAuth(async u=>{ if(!u){ loginView('',be); return; } try{ await be.upsertUser(u) }catch(e){ console.warn(e) } chatView(be,u); });
})();
