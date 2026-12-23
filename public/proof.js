{
const $=i=>document.getElementById(i),[,AREA,ID]=location.pathname.split('/'),R=AREA==='r',KIND=['Zoom in','Swap photos','Replace photo','Remove photo',...(R?['Zoom out','Move in frame','Make bigger','Black and white','Color']:[]),'Other'],WHO={helper:'Question',client:'Client',studio:'You'};
// The same page serves clients (/p/) and the studio's own review (/r/), where commenting never locks.
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=async(p,m='GET',b)=>{let r;try{r=await fetch('/api/'+AREA+'/'+ID+(p?'/'+p:''),{method:m,headers:b?{'content-type':'application/json'}:{},body:b?JSON.stringify(b):undefined})}catch(e){throw Error('No connection. Your last change was not saved.')}const j=await r.json().catch(()=>({}));if(!r.ok){const e=Error(j.error||'Something went wrong.');e.code=r.status;throw e}return j};
let D,V,i=0,ans=null,edit=null,swap=null,mode='tap',draw=null,err='',busy=false,trk=$('track');
const N=()=>V.count,open=()=>R||V.v===D.version&&V.status==='open',mine=c=>!R||c.by==='studio'&&c.state!=='done',vv=()=>R?V.v:D.version,asks=()=>R?C().filter(c=>c.question&&c.state==='ask'):[],checks=()=>asks().filter(c=>c.kind==='Check'),todo=()=>C().filter(c=>c.state==='new').length+D.notes.filter(x=>x.v===V.v&&x.by==='studio'&&x.state==='new').length;
const first=s=>V.start+(s-(V.cover?1:0))*2,isCov=s=>V.cover&&s===0;
const name=s=>isCov(s)?'Cover':`Pages ${first(s)} and ${first(s)+1}`,short=s=>isCov(s)?'Cover':first(s)+'-'+(first(s)+1),page=(s,x)=>isCov(s)?'the cover':'page '+(first(s)+(x>50?1:0));
const C=()=>D.comments.filter(c=>c.v===V.v),nums=()=>new Map([...C()].sort((a,b)=>a.s-b.s||a.id-b.id).map((c,k)=>[c.id,k+1]));
const gkey=()=>'note-'+ID+'-'+D.version,getG=()=>{try{return localStorage.getItem(gkey())||''}catch(e){return ''}},setG=t=>{try{t?localStorage.setItem(gkey(),t):localStorage.removeItem(gkey())}catch(e){}};

function build(){
 document.documentElement.style.setProperty('--r',V.ratio);
 const src=(s,t)=>`/i/${D.id}/${V.v}/${t}${s}.jpg?r=${V.rev}`;
 trk.innerHTML=Array.from({length:N()},(_,s)=>`<div class="sl"><div class="pg" data-i="${s}"><img src="${src(s,'')}" ${s>1?'loading="lazy"':''} alt="${name(s)}"><div class="mk"></div></div></div>`).join('');
 $('thumbs').innerHTML=Array.from({length:N()},(_,s)=>`<button data-g="${s}" aria-label="${name(s)}"><img src="${src(s,'t')}" alt="" loading="lazy">${short(s)}<i hidden></i></button>`).join('');
 i=Math.min(i,N()-1);draw=null;paint();requestAnimationFrame(()=>go(i,true))}
const go=(s,now)=>{i=Math.max(0,Math.min(N()-1,s));trk.scrollTo({left:i*trk.clientWidth,behavior:now?'auto':'smooth'});paint()};

function note(){
 const n=$('note');n.className=err?'err':'';
 if(R&&!err&&!swap&&mode!=='circ'){const q=asks().length;n.textContent=`Private studio review. ${V.v!==D.version?'This is the previous version. ':V.status==='review'?'The client cannot see this version yet. ':V.status==='open'?'The client can see this version. ':V.status==='sent'?'The client submitted changes. ':'The client approved this version. '}${V.ready?'Your revisions were submitted and are waiting to be made.':q?`You have ${q} question${q>1?'s':''} to answer.`:'Tap any spot to ask for a change.'}`;return}
 n.textContent=err||(swap?'Now tap the photo to swap with. You can go to other pages first.':V.v!==D.version?'This is the previous version. Choose Current version to see the current pages.':V.status==='sent'?'Your changes were submitted, so the pages are locked. You will get an email when the new version is ready.':V.status==='approved'?`Approved for print by ${V.closed_by}. The pages are locked.`:mode==='circ'?'Drag on the page to circle an area.':'Tap any spot on a page to leave a comment. Your comments save as you go. Nothing is sent until you select Submit changes.')}
function tops(){if(R){const k=todo(),rv=V.status==='review';$('send').textContent=V.ready?'Revisions submitted':`Submit revisions${k?` (${k})`:''}`;$('send').disabled=busy||!k||V.ready;$('approve').hidden=!rv;$('approve').textContent='Show to client';$('approve').disabled=busy;$('gsend').disabled=busy||!$('gtx').value.trim();return}const k=C().length+(open()&&$('gtx').value.trim()?1:0);$('send').textContent=k&&open()?`Submit changes (${k})`:'Submit changes';$('send').disabled=!open()||!k||busy;$('approve').disabled=!open()||k>0||busy;$('approve').title=open()&&k?'Delete your changes to approve as is':'';$('gsend').disabled=busy||!$('gtx').value.trim()}
function paint(){
 const n=nums(),L=!open();
 $('where').textContent=name(i);$('prev').disabled=i<1;$('next').disabled=i>N()-2;
 document.querySelectorAll('.pg').forEach(p=>{const s=+p.dataset.i,o=[];for(const c of C()){if(R&&c.state==='done')continue;
   if(c.s===s){if(c.w)o.push(`<div class="ring" style="left:${c.x-c.w/2}%;top:${c.y-c.h/2}%;width:${c.w}%;height:${c.h}%"></div>`);o.push(`<button class="pin ${edit===c.id?'on':''} ${R?c.by:''}" data-p="${c.id}" style="left:${c.w?c.x-c.w/2:c.x}%;top:${c.y}%" aria-label="Change ${n.get(c.id)}">${n.get(c.id)}</button>`)}
   if(c.to&&c.to.s===s)o.push(`<button class="pin" data-p="${c.id}" style="left:${c.to.x}%;top:${c.to.y}%" aria-label="Second photo of change ${n.get(c.id)}">${n.get(c.id)}</button>`)}
  p.querySelector('.mk').innerHTML=o.join('')});
 document.querySelectorAll('#thumbs button').forEach(b=>{const s=+b.dataset.g,k=C().filter(c=>c.s===s&&!(R&&c.state==='done')).length,t=b.querySelector('i');t.hidden=!k;t.textContent=k;b.setAttribute('aria-current',s===i)});
 const T=$('thumbs'),t=T.children[i];if(t)T.scrollLeft=t.offsetLeft-T.clientWidth/2+66;
 const here=C().filter(c=>c.s===i);$('sideT').textContent=here.length?'Changes on these pages':'No changes on these pages';
 $('list').innerHTML=(here.length||L?'':'<p class="mute">Tap a photo to ask for a change.</p>')+here.map(c=>edit===c.id&&!L&&mine(c)?`<div class="c"><span class="n ${R?c.by:''}">${n.get(c.id)}</span><div><div class="kinds">${KIND.map(k=>`<button data-k="${k}" aria-pressed="${c.kind===k}">${k}</button>`).join('')}</div>
 ${c.kind==='Swap photos'?`<p style="margin-bottom:8px">${c.to?`Swaps with the photo you marked on ${page(c.to.s,c.to.x)}.`:'Which photo should it trade places with?'} <button data-sw="1">${c.to?'Choose again':'Tap the other photo'}</button></p>`:''}
 <textarea id="txt" rows="3" maxlength="2000" aria-label="Describe the change" placeholder="${c.kind==='Replace photo'?'Photo number to use instead':'Describe the change'}">${esc(c.body)}</textarea>
 <div class="r"><button class="go" data-done="1">Save</button><button data-del="${c.id}">Delete</button></div></div></div>`
 :`<div class="c"><span class="n ${R?c.by:''}">${n.get(c.id)}</span><div><b>${R?c.kind==='Check'?'Final check':`${WHO[c.by]}${c.kind==='Question'?'':': '+c.kind}`:c.kind}</b>${R&&c.state==='done'?' <span class="mute">Done</span>':''}${c.body&&c.kind!=='Check'?`<p class="user">${esc(c.body)}</p>`:''}${c.to?`<p class="mute">With the marked photo on ${page(c.to.s,c.to.x)}</p>`:''}${R&&c.question?`<p class="user">${esc(c.question)}</p>${c.kind==='Check'&&c.body?`<p class="user"><b>Suggested fix:</b> ${esc(c.body)}</p>`:''}${c.reply?`<p class="mute user">You answered: ${esc(c.reply)}</p>`:''}${c.state==='ask'||ans===c.id?`<textarea id="ans${c.id}" rows="2" maxlength="2000" aria-label="Your answer" placeholder="What should change?"></textarea><div class="r">${c.kind==='Check'?`<button class="go" data-fix="${c.id}">Accept the fix</button>`:''}<button ${c.kind==='Check'?'':'class="go" '}data-an="${c.id}">${c.kind==='Check'?'Send comment':'Send answer'}</button>${c.by==='helper'?`<button data-keep="${c.id}">Keep it as it is</button>`:''}</div>`:`<div class="r"><button data-re="${c.id}">Change answer</button></div>`}`:''}${L||!mine(c)?'':`<div class="r"><button data-ed="${c.id}">Edit</button><button data-del="${c.id}">Delete</button></div>`}</div></div>`).join('');
 if(R){const a=asks();$('qs').hidden=!a.length;$('qs').innerHTML='<b>Questions for you:</b> '+a.map(c=>`<button data-q="${c.id}">${isCov(c.s)?'Cover':'Page '+page(c.s,c.x).slice(5)}</button>`).join('')}
 const cur=R||V.v===D.version,ns=D.notes.filter(x=>x.v===V.v);
 $('genT').textContent=R?'Comments about the whole album':open()?'Note about the whole album (optional)':cur?'General comments':'General comments on this version';
 $('gl').innerHTML=ns.map(x=>`<p class="nt user">${R?`<b>${WHO[x.by]}:</b> `:''}${esc(x.body)}</p>`).join('');$('gtx').hidden=!cur;$('gsend').hidden=!R&&(!cur||open());$('gen').hidden=!cur&&!ns.length;
 $('gtx').placeholder=R?'Anything about the overall design':open()?'':'Something else to tell us? This does not change the locked pages.';
 for(const b of['mTap','mCirc'])$(b).hidden=L;$('mTap').setAttribute('aria-pressed',mode==='tap');$('mCirc').setAttribute('aria-pressed',mode==='circ');
 trk.classList.toggle('circ',mode==='circ'&&!L&&!swap);trk.classList.toggle('edit',!L);note();tops()}

const load=async keep=>{D=await api('');const v=keep&&D.versions.find(x=>x.v===V?.v);const was=V;V=v||D.versions[0];
 $('name').textContent=document.title=D.name;$('studio').textContent=R?'Studio review,':(D.studio?'Album proof from '+D.studio+',':'Album proof,');
 $('ver').innerHTML=D.versions.map(x=>`<option value="${x.v}">${R?`version ${x.v}${x.v===D.version?' (current)':' (previous)'}`:x.v===D.version?'Current version':'Previous version'}</option>`).join('');$('ver').value=V.v;
 $('home').hidden=!R;$('fail').hidden=true;$('app').hidden=false;if(!was||was.v!==V.v||was.count!==V.count||was.rev!==V.rev){if(!was||was.v!==V.v){$('gtx').value=R?'':getG()}build()}else paint()};
const fail=async e=>{err=e.message;if(e.code===409){edit=swap=null;try{V=null;await load()}catch(x){}}paint();scrollTo({top:0,behavior:'smooth'})};
// every edit goes through one queue so quick taps save in order
let q=Promise.resolve();const run=f=>{q=q.then(async()=>{busy=true;try{err='';await f()}catch(e){await fail(e)}busy=false;if(D)paint()});return q};
const wire=c=>({v:vv(),s:c.s,x:c.x,y:c.y,w:c.w,h:c.h,kind:c.kind,body:c.body,to:c.to});
const put=c=>run(async()=>{const r=await api('comments/'+c.id,'PUT',wire(c));const k=D.comments.findIndex(x=>x.id===c.id);V.ready=0;if(k>=0&&edit!==c.id)D.comments[k]=r});
const at=(p,e)=>{const r=p.getBoundingClientRect();return[(e.clientX-r.left)/r.width*100,(e.clientY-r.top)/r.height*100].map(v=>Math.round(Math.max(0,Math.min(100,v))*10)/10)};
let tT;const flush=()=>{clearTimeout(tT);tT=0;const c=D.comments.find(c=>c.id===edit);return c?put(c):q};
const add=o=>{if(tT)flush();run(async()=>{const r=await api('comments','POST',{v:vv(),kind:'Other',body:'',...o});D.comments.push(r);V.ready=0;edit=r.id;paint();const t=$('txt');if(t&&matchMedia('(min-width:1000px)').matches)t.focus();else $('side').scrollIntoView({block:'nearest'})})};

trk.addEventListener('click',e=>{const b=e.target.closest('[data-p]'),p=e.target.closest('.pg');if(!open())return;
 if(b&&!swap){if(tT)flush();edit=+b.dataset.p;ans=null;const c=D.comments.find(c=>c.id===edit);if(c&&c.s!==i)go(c.s);else paint();return}
 if(!p||mode==='circ'&&!swap)return;const[x,y]=at(p,e),s=+p.dataset.i;
 if(swap){const c=D.comments.find(c=>c.id===swap);swap=null;if(!c)return paint();c.to={s,x,y};edit=c.id;put(c);go(c.s);return}add({s,x,y})});
trk.addEventListener('pointerdown',e=>{const p=e.target.closest('.pg');if(!p||mode!=='circ'||!open()||swap||e.target.closest('[data-p]'))return;e.preventDefault();const el=document.createElement('div');el.className='ring';p.append(el);draw={p,a:at(p,e),el};trk.setPointerCapture(e.pointerId)});
trk.addEventListener('pointermove',e=>{if(!draw)return;const b=draw.b=at(draw.p,e),a=draw.a;Object.assign(draw.el.style,{left:Math.min(a[0],b[0])+'%',top:Math.min(a[1],b[1])+'%',width:Math.abs(a[0]-b[0])+'%',height:Math.abs(a[1]-b[1])+'%'})});
trk.addEventListener('pointerup',()=>{if(!draw)return;const{p,a,b,el}=draw;el.remove();draw=null;if(b&&Math.abs(a[0]-b[0])>1.5&&Math.abs(a[1]-b[1])>1.5)add({s:+p.dataset.i,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])})});
trk.addEventListener('pointercancel',()=>{draw?.el.remove();draw=null});
let tm;trk.addEventListener('scroll',()=>{clearTimeout(tm);tm=setTimeout(()=>{const s=Math.round(trk.scrollLeft/trk.clientWidth);if(s!==i&&s>=0&&s<N()&&document.activeElement?.id!=='txt'){i=s;paint()}},140)});
let rw=innerWidth;addEventListener('resize',()=>{if(D&&innerWidth!==rw){rw=innerWidth;trk.scrollTo({left:i*trk.clientWidth})}});
addEventListener('keydown',e=>{if(D&&!$('full').hidden){if(e.key==='ArrowRight'||e.key===' '){e.preventDefault();show(i+1)}if(e.key==='ArrowLeft'){e.preventDefault();show(i-1)}if(e.key==='Escape')shut();return}if(!D||$('dlg').open||/TEXTAREA|INPUT|SELECT/.test(e.target.tagName))return;if(e.key==='ArrowRight'){e.preventDefault();go(i+1)}if(e.key==='ArrowLeft'){e.preventDefault();go(i-1)}});
$('prev').onclick=()=>go(i-1);$('next').onclick=()=>go(i+1);$('mTap').onclick=()=>{mode='tap';paint()};$('mCirc').onclick=()=>{mode='circ';paint()};
$('mZoom').onclick=()=>$('mZoom').setAttribute('aria-pressed',trk.classList.toggle('zoom'));
$('ver').onchange=e=>{if(tT)flush();V=D.versions.find(x=>x.v===+e.target.value);edit=swap=null;err='';build()};
$('qs').onclick=e=>{const b=e.target.closest('[data-q]');if(b){edit=+b.dataset.q;go(D.comments.find(c=>c.id===edit).s);$('side').scrollIntoView({block:'nearest'})}};
// full screen: just the pages. An upright phone turns them sideways so they fill the screen.
const F=$('full'),fsrc=s=>`/i/${D.id}/${V.v}/${s}.jpg?r=${V.rev}`,show=s=>{if(s<0||s>=N())return;i=s;$('fImg').src=fsrc(i);$('fImg').alt=name(i);$('fW').textContent=short(i);$('fP').disabled=i<1;$('fN').disabled=i>N()-2;if(i<N()-1)new Image().src=fsrc(i+1)};
const shut=()=>{if(F.hidden)return;F.hidden=true;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});go(i,true);$('mFull').focus()};
$('mFull').onclick=()=>{F.hidden=false;show(i);F.requestFullscreen?.().catch(()=>{});$('fX').focus()};$('fX').onclick=shut;$('fP').onclick=()=>show(i-1);$('fN').onclick=()=>show(i+1);
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)shut()});
let fs;F.addEventListener('touchstart',e=>{fs=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null},{passive:true});F.addEventListener('touchend',e=>{if(!fs||e.touches.length||visualViewport?.scale>1.05)return;const t=e.changedTouches[0],dx=t.clientX-fs[0],dy=t.clientY-fs[1],up=innerHeight>innerWidth,d=Math.abs(dx)>Math.abs(dy)?dx:up?dy:0;fs=null;if(Math.abs(d)>45)show(i+(d<0?1:-1))});
$('thumbs').onclick=e=>{const b=e.target.closest('[data-g]');if(b)go(+b.dataset.g)};
$('gtx').oninput=()=>{if(!R&&open())setG($('gtx').value);tops()};
$('gsend').onclick=()=>run(async()=>{const r=await api('notes','POST',{v:vv(),body:$('gtx').value});D.notes.push(r);$('gtx').value='';V.ready=0;$('gsend').textContent='Sent';setTimeout(()=>$('gsend').textContent='Send comment',2000)});
$('list').addEventListener('input',e=>{if(e.target.id!=='txt')return;D.comments.find(c=>c.id===edit).body=e.target.value;clearTimeout(tT);tT=setTimeout(async()=>{tT=0;const c=D.comments.find(c=>c.id===edit);if(c)try{await api('comments/'+c.id,'PUT',wire(c))}catch(x){fail(x)}},900)});
$('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,c=D.comments.find(c=>c.id===edit);
 if(d.k){c.kind=d.k;if(d.k!=='Swap photos')c.to=null;clearTimeout(tT);tT=0;paint();put(c)}else if(d.sw){swap=edit;paint();trk.scrollIntoView({block:'nearest'})}
 else if(d.re){ans=+d.re;edit=null;paint()}else if(d.an||d.keep||d.fix){const id=+(d.an||d.keep||d.fix),t=d.fix?'Make the suggested fix':$('ans'+id).value;run(async()=>{const r=await api('answer/'+id,'PUT',d.keep?{keep:true}:{reply:t});ans=null;V.ready=0;D.comments[D.comments.findIndex(x=>x.id===id)]=r})}
 else if(d.done){clearTimeout(tT);tT=0;edit=null;paint();put(c)}else if(d.ed){edit=+d.ed;paint()}
 else if(d.del){clearTimeout(tT);tT=0;const id=+d.del;edit=null;run(async()=>{await api('comments/'+id,'DELETE');D.comments=D.comments.filter(x=>x.id!==id)})}};
let act;const ok=()=>{$('dGo').disabled=act==='approve'&&!R&&!($('ck').checked&&$('who').value.trim())};$('ck').onchange=$('who').oninput=ok;
const ask=(a,t,p)=>{act=a;$('dT').textContent=t;$('dP').textContent=p;$('dA').hidden=R||a!=='approve';$('ck').checked=false;$('who').value=$('dE').textContent='';ok();$('dlg').showModal()};
// Final check before the client sees a version. The studio can take the fixes, look first, or show it as it is.
const fbtn=(...b)=>$('cB').innerHTML=b.map(([k,t,c])=>`<button data-f="${k}" class="${c||''}">${t}</button>`).join('');
const final=()=>{const k=checks(),n=todo(),qn=asks().length-k.length,old=V.checked!==V.rev,rest=[n?`${n} change${n>1?'s':''} of yours not made yet`:'',qn?`${qn} question${qn>1?'s':''} waiting for your answer`:''].filter(Boolean).join(' and ');
 $('cX').textContent='';$('cM').hidden=true;
 $('cT').textContent=k.length?`Final check: ${k.length} thing${k.length>1?'s':''} to look at`:old?'This version has not had its final check':'Final check: nothing to fix';
 $('cP').textContent=(k.length?'Fix them first, or show the album as it is.':old?'Ask for a final check in your chat, or show the album as it is.':'Ready to show to the client.')+(rest?` There ${n+qn>1?'are':'is'} also ${rest}.`:'')+' No email is sent from here, and the client never sees these notes.';
 $('cL').innerHTML=k.map(c=>`<div class="fx"><b>${isCov(c.s)?'Cover':'Page '+page(c.s,c.x).slice(5)}</b><p class="user">${esc(c.question)}</p>${c.body?`<p class="user"><b>Suggested fix:</b> ${esc(c.body)}</p>`:''}<button data-see="${c.id}">See it</button></div>`).join('');
 k.length?fbtn(['fix',k.length>1?'Accept all fixes':'Accept the fix','go'],['go','Show as is'],['x','Cancel']):fbtn(['go',old||rest?'Show as is':'Show to client','go'],['x','Cancel']);if(!$('fc').open)$('fc').showModal()};
const mail=()=>{const x=$('cN').value.trim();$('cE').value=`Subject: Album proof ready for review: ${D.name}\n\nYour album proof is ready for review. View it here:\n${location.origin}/p/${D.id}\n\n${x?x+'\n\n':''}To request a change, tap the spot on the page and enter a comment. When finished, select Submit changes. If no changes are needed, select Approve for print.\n\nYou can also reply to this email with the page number and the change needed.${D.studio?'\n\n'+D.studio:''}`};
const shown=()=>{$('cT').textContent='The client link is open';$('cP').textContent='Nothing was emailed. Copy this email and send it to your client, or ask for it to be sent in your chat.';$('cL').innerHTML='';$('cN').value='';mail();$('cM').hidden=false;fbtn(['copy','Copy email','go'],['open','Open the client page'],['x','Close']);if(!$('fc').open)$('fc').showModal()};
$('cN').oninput=mail;
$('fc').onclick=async e=>{const b=e.target.closest('button');if(!b)return;const f=b.dataset.f;if(b.dataset.see){$('fc').close();edit=+b.dataset.see;go(D.comments.find(c=>c.id===edit).s);$('side').scrollIntoView({block:'nearest'});return}
 if(f==='x')return $('fc').close();if(f==='open')return void open_('/p/'+D.id);
 if(f==='copy'){try{await navigator.clipboard.writeText($('cE').value)}catch(x){$('cE').select();document.execCommand('copy')}b.textContent='Copied';setTimeout(()=>b.textContent='Copy email',2000);return}
 b.disabled=true;await q;try{await api(f==='fix'?'fixes':'release','POST',{v:V.v});err='';await load(true);if(f==='go')shown();else $('fc').close();scrollTo({top:0})}catch(x){if(x.code===409){$('fc').close();fail(x)}else{$('cX').textContent=x.message;b.disabled=false}}};
const open_=u=>window.open(u,'_blank','noopener');
$('send').onclick=()=>{if(tT)flush();edit=null;if(R){run(async()=>{await api('ready','POST',{v:V.v});V.ready=1});return}ask('submit','Submit your changes?','The pages will lock until the new version is ready. You can still send general comments.')};
$('approve').onclick=()=>R?final():ask('approve','Approve for print?','The album will be printed exactly as shown. The pages will lock after this.');
$('dGo').onclick=async()=>{$('dGo').disabled=true;await q;try{await api(R?'release':act,'POST',R?{v:V.v}:act==='submit'?{v:D.version,note:$('gtx').value}:{v:D.version,who:$('who').value,checked:$('ck').checked});setG('');$('gtx').value='';$('dlg').close();err='';await load(true);scrollTo({top:0,behavior:'smooth'})}catch(e){if(e.code===409){$('dlg').close();fail(e)}else{$('dE').textContent=e.message;ok()}}};
// pick up a spouse's comments or a new version when the page is opened again
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&D&&!edit&&!ans&&!busy&&!$('dlg').open&&!$('fc').open&&$('full').hidden&&!document.querySelector('[id^=ans]:not(:placeholder-shown)'))run(async()=>{const n=D.version,k=await api('');if(k.version!==n||k.versions[0].rev!==D.versions[0].rev){V=null;await load()}else await load(true)})});
load().catch(e=>{$('app').hidden=true;$('fail').hidden=false;$('fail').textContent=e.message});
}
