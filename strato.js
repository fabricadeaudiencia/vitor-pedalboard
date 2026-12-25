/* Strato limpa, gerada na hora: cordas modeladas (guia de onda com afinação variável),
   palheta, posição dos captadores de uma Stratocaster e ressonância do captador simples.
   Sem efeito nenhum: é o som que sai do cabo, para os pedais e o amplificador trabalharem.
   fazStrato(sr, estilo, bpm) devolve {x: Float32Array mono, n: amostras do loop}. */
(function(){
const ABERTA=[40,45,50,55,59,64],ESCALA=648;          /* mi grave ao mi agudo; escala de 648 mm */
const CAPT={ponte:41,meio:102,braco:160};             /* distância de cada captador até a ponte, mm */
const POS={1:['ponte'],2:['ponte','meio'],3:['meio'],4:['meio','braco'],5:['braco']};

const ESTILOS={
  'st-dedilhado':{nome:'Dedilhado',pos:5,bar:8},
  'st-pop':{nome:'Ritmo pop',pos:4,bar:8},
  'st-funk':{nome:'Ritmo funk',pos:4,bar:4},
  'st-acordes':{nome:'Acordes longos',pos:5,bar:4},
  'st-melodico':{nome:'Solo melódico',pos:5,bar:8},
  'st-bend':{nome:'Solo com bends',pos:3,bar:8},
  'st-blues':{nome:'Blues shuffle',pos:3,bar:12},
  'st-rock':{nome:'Rock com power chords',pos:1,bar:4}
};

function fazStrato(sr,estilo,bpm){
  const E=ESTILOS[estilo]||ESTILOS['st-dedilhado'],bt=Math.round(sr*60/bpm)/sr,beats=E.bar*4,n=Math.round(bt*sr)*beats;
  let semente=11;const rnd=()=>(semente=(semente*16807)%2147483647)/2147483647;   /* 0..1, sempre igual */
  const ev=[[],[],[],[],[],[]];
  /* nota: corda 0-5 (0 = mi grave), casa, início e duração em tempos, opções */
  const nota=(c,casa,t,d,o={})=>{if(casa==null)return;ev[c].push({t:t*bt+(o.cedo?0:(rnd()-.5)*.008),d:d*bt,casa,v:o.v??.8,
    abafa:o.abafa||0,leg:o.leg||0,curva:o.curva&&{de:o.curva.de||0,ate:o.curva.ate,em:Math.max(.015,o.curva.em*bt),seg:(o.curva.seg||0)*bt,volta:o.curva.volta?.map(([q,a,e])=>[q*bt,a,Math.max(.015,e*bt)])},vib:o.vib,brilho:o.brilho??.75,pal:o.pal??.16})};
  /* batida de acorde: forma = casas da corda 0 à 5 (null = não toca); dir 1 desce, -1 sobe */
  const bate=(forma,t,d,dir=1,o={})=>{const cs=[0,1,2,3,4,5].filter(c=>forma[c]!=null);let ordem=dir>0?cs:cs.reverse();
    if(o.so)ordem=dir>0?ordem.slice(-o.so):ordem.slice(0,o.so);
    const passo=(o.passo??.011)*(0.8+rnd()*.4);ordem.forEach((c,i)=>nota(c,forma[c],t+i*passo/bt,d,{...o,v:(o.v??.75)*(dir>0?1-i*.03:.85-i*.04),brilho:o.brilho??(dir>0?.7:.85)}))};
  const chk=(t,dir=1,cordas=[1,2,3,4])=>(dir>0?cordas:[...cordas].reverse()).forEach((c,i)=>nota(c,7,t+i*.006/bt,.12,{abafa:2,v:.55,brilho:.9}));
  const vib=(prof=.3,taxa=5.6,ini=.25)=>({prof,taxa,ini});

  if(estilo==='st-dedilhado'){
    const F={C:[[null,3,2,0,1,0],1,2],Am:[[null,0,2,2,1,0],1,2],F:[[1,3,3,2,1,1],0,2],G:[[3,2,0,0,0,3],0,2],Em:[[0,2,2,0,0,0],0,2]};
    ['C','Am','F','G','Am','F','C','G'].forEach((k,b)=>{const [f,bx,alt]=F[k],t=b*4,s=(c,q,d,v)=>nota(c,f[c],t+q*.5,d,{v,brilho:.55,pal:.22});
      s(bx,0,4,.85);s(5,0,2,.6);s(3,1,1.5,.5);s(alt,2,2,.7);s(4,3,1.5,.55);s(bx,4,2,.8);s(5,5,1.5,.55);s(alt,6,2,.7);s(4,7,1,.5)});
  }else if(estilo==='st-pop'){
    const G=[3,2,0,0,3,3],D=[null,null,0,2,3,2],Em=[0,2,2,0,3,3],C=[null,3,2,0,3,3];
    [G,D,Em,C,G,D,Em,C].forEach((f,b)=>{const t=b*4;
      [[0,1,1],[1,1,.8],[1.5,-1,.6],[2.5,-1,.6],[3,1,.8],[3.5,-1,.65]].forEach(([q,dir,v])=>bate(f,t+q,dir>0?.95:.5,dir,{v,so:dir<0?4:null}));
      if(b%4===3){bate(f,t+3.75,.25,-1,{v:.5,so:3})}});
  }else if(estilo==='st-funk'){
    const E9=[null,7,6,7,7,null],A9=[null,12,11,12,12,null];
    /* 16 semicolcheias por compasso: 1 = acorde curto, 0 = arranhado abafado */
    const R=[[1,0,0,1,0,0,1,0,0,0,1,0,1,0,0,0],[1,0,0,1,0,0,1,0,0,1,0,1,0,0,1,0]];
    [E9,E9,A9,E9].forEach((f,b)=>R[b%2].forEach((x,i)=>{const t=b*4+i*.25,dir=i%2?-1:1;
      if(x)bate(f,t,.18,dir,{v:i%4===0?.85:.7,passo:.006,curva:i===0&&b%2===0?{de:-1,ate:0,em:.12}:undefined,brilho:.85});else chk(t,dir)}));
  }else if(estilo==='st-acordes'){
    const Cm7=[null,3,2,0,0,0],Am9=[null,0,2,4,1,0],F7=[null,null,3,2,1,0],G6=[3,null,0,0,0,0];
    [Cm7,Am9,F7,G6].forEach((f,b)=>{const t=b*4;bate(f,t,3.4,1,{v:.75,passo:.03,brilho:.6});
      const top=[[4,12,3],[5,12,3.5],[5,8,3],[4,8,3.5]][b];nota(top[0],top[1],t+top[2],.4,{v:.6,brilho:.8})});
  }else if(estilo==='st-melodico'){
    /* sobre C, Am, F, G (o mesmo do dedilhado): grave o dedilhado no loop e toque este por cima */
    const M=[[4,5,0,1.5,{curva:{de:-2,ate:0,em:.2,seg:0}}],[4,8,1.5,.5],[5,5,2,1.5,{vib:vib(.25)}],[4,8,3.5,.5],
      [5,8,4,1,{vib:vib(.2)}],[5,5,5,.5,{leg:1}],[4,8,5.5,.5],[4,6,6,2,{vib:vib(.3)}],
      [4,5,8,.5],[4,8,8.5,.5],[5,8,9,1],[5,10,10,1,{curva:{de:-2,ate:0,em:.15,seg:0},leg:1}],[5,12,11,1,{curva:{de:-2,ate:0,em:.15,seg:0},leg:1}],
      [5,10,12,.5],[4,12,12.5,.5],[5,10,13,2.5,{vib:vib(.35,5.2,.4)}],
      [5,12,16,1.5,{vib:vib(.3)}],[5,10,17.5,.5],[5,8,18,.5,{leg:1}],[5,5,18.5,.5,{leg:1}],[5,8,19,1,{leg:1}],
      [5,5,20,1],[4,8,21,.5],[4,6,21.5,.5],[4,5,22,.5],[4,6,22.5,.5,{leg:1}],[5,5,23,1],
      [4,8,24,1.5,{vib:vib(.3)}],[4,5,25.5,.5],[3,5,26,1],[3,7,27,1,{leg:1}],
      [3,4,28,.5],[3,7,28.5,.5],[4,8,29,3,{vib:vib(.35,5.4,.5)}]];
    M.forEach(([c,casa,t,d,o={}])=>nota(c,casa,t,d,{v:.8,brilho:.6,pal:.25,...o}));
  }else if(estilo==='st-bend'){
    const B=(ate,em=.25,seg=0,volta)=>({de:0,ate,em,seg,volta});
    const L=[
      [4,8,0,1.5,{curva:B(2,.2),vib:vib(.25,5.8,.5)}],[5,5,1.5,.5],[4,8,2,.5],[4,5,2.5,.5],[3,7,3,1,{curva:B(1,.3)}],
      [3,7,4,2,{curva:B(2,1),vib:vib(.22,5.5,1.2)}],[3,7,6,1,{curva:{de:2,ate:0,em:.6,seg:.1}}],[3,5,7,.5],[2,7,7.5,.5],
      [5,8,8,1,{curva:B(1,.2)}],[5,5,9,.5],[4,8,9.5,.5],[4,5,10,1.5,{vib:vib(.3,5.6,.4)}],[3,7,11.5,.5],
      [3,7,12,2,{curva:B(2,.25,0,[[.75,0,.25],[1.25,2,.25]])}],[2,7,14,2,{vib:vib(.4,5,.3)}],
      [4,8,16,1.5,{curva:B(2,.3)}],[5,8,16,1.5,{v:.65}],[5,5,17.5,.5],[4,8,18,.5],[4,5,18.5,1.5,{vib:vib(.3)}],
      [3,7,20,2,{curva:B(2,.5),v:.8}],[4,5,20,2,{v:.7}],[5,5,22,.5],[4,8,22.5,.5],[4,5,23,1],
      ...[0,1].flatMap(k=>[[5,8,24+k,1/3],[5,5,24+k+1/3,1/3,{leg:1}],[4,8,24+k+2/3,1/3]]),[3,7,26,2,{curva:B(2,.25),vib:vib(.25,5.8,.5)}],
      [2,7,28,1,{curva:B(.5,.3)}],[2,5,29,.5],[1,7,29.5,.5],[2,7,30,2,{vib:vib(.4,5.2,.3)}]];
    L.forEach(([c,casa,t,d,o={}])=>nota(c,casa,t,d,{v:.85,brilho:.8,...o}));
  }else if(estilo==='st-blues'){
    const sw=q=>Math.floor(q)+(q%1?2/3:0);          /* colcheia com suingue de tercina */
    const tom={A:[1,2],D:[2,3],E:[0,1]},prog=['A','A','A','A','D','D','A','A','E','D','A','E'];
    prog.forEach((k,b)=>{const [r,q]=tom[k];const casa=k==='E'?0:0;
      [0,.5,1,1.5,2,2.5,3,3.5].forEach((x,i)=>{const t=b*4+sw(x),cima=[2,2,4,4,5,5,4,4][i];nota(r,casa,t,.45,{abafa:.6,v:i%2?.6:.8,brilho:.55});nota(q,cima,t,.45,{abafa:.6,v:i%2?.55:.75,brilho:.55})});
      if(b===11){nota(1,0,b*4+3,.9,{v:.9});}});
  }else{ /* st-rock */
    const P=(c,casa,t,d,o={})=>{nota(c,casa,t,d,o);nota(c+1,casa+2,t+.004/bt,d,o);if(!o.abafa)nota(c+2,casa+2,t+.008/bt,d,{...o,v:(o.v??.8)*.8})};
    for(let b=0;b<4;b++){const t=b*4;
      [0,.5,1,1.5].forEach(q=>nota(0,0,t+q,.4,{abafa:1,v:.85,brilho:.6}));
      P(0,3,t+2,.45,{v:.85});P(0,5,t+2.5,.9,{v:.9});
      if(b%2===0){nota(0,0,t+3.5,.4,{abafa:1,v:.8})}else{P(1,5,t+3.5,.45,{v:.85})}
      if(b===3){P(0,7,t+3,.45);P(0,5,t+3.5,.45)}}
  }
  /* uma corda só toca uma nota por vez: a próxima abafa a anterior */
  for(const c of ev){c.sort((a,b)=>a.t-b.t);for(let i=0;i<c.length-1;i++){const fim=c[i+1].t-c[i].t;if(c[i].d>fim)c[i].d=Math.max(.005,fim)}}
  const capt=POS[E.pos].map(k=>CAPT[k]);
  const x=new Float32Array(n),tail=Math.round(sr*3),y=new Float32Array(n+tail);
  for(let c=0;c<6;c++)if(ev[c].length)corda(y,ev[c],ABERTA[c],sr,capt,rnd);
  for(let i=0;i<n;i++)x[i]=y[i];for(let i=0;i<tail;i++)x[i%n]+=y[n+i];
  captador(x,sr,E.pos);
  let mx=0,q=0;for(let i=0;i<n;i++){mx=Math.max(mx,Math.abs(x[i]));q+=x[i]*x[i]}q=Math.sqrt(q/n);const g=mx?Math.min(.042/q,.5/mx):0;for(let i=0;i<n;i++)x[i]*=g;
  return {x,n,nome:E.nome};
}

/* Uma corda: laço de atraso com afinação contínua (bend, vibrato e escorregada sem degrau). */
function corda(y,evs,aberta,sr,capt,rnd){
  const M=2048,buf=new Float32Array(M);let w=0,lp=0,g=0,gAlvo=0,S=.5,exc=null,ep=0,ultimo=0;
  const ate=Math.min(y.length,Math.round((evs.at(-1).t+evs.at(-1).d)*sr)+Math.round(sr*2.5));
  let k=0,atual=null,ini=0,fim=0,midi=aberta;
  const le=d=>{const p=w-d,i=Math.floor(p),f=p-i,a=buf[(i-1)&(M-1)],b=buf[i&(M-1)],c=buf[(i+1)&(M-1)],e=buf[(i+2)&(M-1)];
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-e+f*(3*(b-c)+e-a)))};
  for(let i=Math.max(0,Math.round(evs[0].t*sr));i<ate;i++){
    while(k<evs.length&&i>=Math.round(evs[k].t*sr)){
      const e=evs[k++],leg=e.leg&&atual&&i<=fim+sr*.03;atual=e;ini=i;fim=i+Math.round(e.d*sr);midi=aberta+e.casa;
      const f0=440*Math.pow(2,(midi-69)/12),P=sr/f0;
      /* sustentação: grave soa mais; nota abafada morre logo */
      const T60=e.abafa?(e.abafa>=2?.035:e.abafa>=1?.16:.35):clamp(7.5-(midi-40)*.16,1.6,7.5);
      gAlvo=Math.pow(10,-3/(f0*T60));S=e.abafa?.5:clamp(.42-(midi-40)*.004,.22,.42);
      if(!leg){for(let j=0;j<M;j++)buf[j]*=.25;g=gAlvo}
      /* palhetada: ruído filtrado, com o pente da posição da palheta */
      const L=Math.max(2,Math.round(P)),r=new Float32Array(L),a=1-clamp(e.brilho*(e.abafa?.5:1),.08,.97);let s=0;
      const amp=e.v*(leg?.22:1);for(let j=0;j<L;j++){s+=(1-a)*((rnd()*2-1)-s);r[j]=s}
      const q=Math.max(1,Math.round(L*e.pal));exc=new Float32Array(L);for(let j=0;j<L;j++)exc[j]=(r[j]-r[(j+q)%L]*.9)*amp*(j<8?j/8:1);ep=0;
    }
    if(!atual)continue;
    const t=(i-ini)/sr;let st=0;const cv=atual.curva;
    if(cv){let u=clamp((t-cv.seg)/cv.em,0,1);st=cv.de+(cv.ate-cv.de)*u*u*(3-2*u);
      if(cv.volta)for(const [t0,alvo,em] of cv.volta){const uu=clamp((t-t0)/em,0,1);if(uu>0)st+=(alvo-st)*uu*uu*(3-2*uu)}}
    if(atual.vib&&t>atual.vib.ini){const pr=Math.min(1,(t-atual.vib.ini)/.25);st+=Math.sin(2*Math.PI*atual.vib.taxa*(t-atual.vib.ini))*atual.vib.prof*pr}
    if(i>=fim)gAlvo=Math.pow(10,-3/(440*.07));             /* soltou: o dedo abafa */
    g+=(gAlvo-g)*.004;
    const f=440*Math.pow(2,(midi+st-69)/12),P=sr/f,D=clamp(P-S,3,M-4);
    let v=le(D);const out=(1-S)*v+S*lp;lp=v;let z=g*out;
    if(exc&&ep<exc.length){z+=exc[ep++]}else exc=null;
    buf[w&(M-1)]=z;
    /* captador: lê a corda no ponto onde ele está (pente que muda com a casa) */
    const Lv=ESCALA*Math.pow(2,-(midi+st-aberta)/12);let o=0;
    for(const d of capt){const b=clamp(d/Lv,.02,.5);o+=z-le(Math.max(3,b*P))}
    y[i]+=o/capt.length;w++;
    if(i>=fim&&i-fim>sr*.5&&k<evs.length&&Math.abs(z)<1e-6){i=Math.round(evs[k].t*sr)-1}
  }
}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* Captador simples carregado pelo cabo: pico perto de 4 kHz e corte acima; corte de grave leve. */
function captador(x,sr,pos){
  const bq=(tipo,f,Q,dB)=>{const A=Math.pow(10,dB/40),w=2*Math.PI*f/sr,cs=Math.cos(w),al=Math.sin(w)/(2*Q);let b0,b1,b2,a0,a1,a2;
    if(tipo==='lp'){b0=(1-cs)/2;b1=1-cs;b2=b0;a0=1+al;a1=-2*cs;a2=1-al}
    else if(tipo==='hp'){b0=(1+cs)/2;b1=-(1+cs);b2=b0;a0=1+al;a1=-2*cs;a2=1-al}
    else{b0=1+al*A;b1=-2*cs;b2=1-al*A;a0=1+al/A;a1=-2*cs;a2=1-al/A}
    let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<x.length;i++){const v=x[i],o=(b0*v+b1*x1+b2*x2-a1*y1-a2*y2)/a0;x2=x1;x1=v;y2=y1;y1=o;x[i]=o}};
  const fc={1:4600,2:4300,3:4000,4:3900,5:3600}[pos];
  bq('hp',70,.7,0);bq('lp',fc,1.7,0);bq('pk',fc*2.2,1,-4);
}
window.fazStrato=fazStrato;window._cordaStrato=corda;window.ESTILOS_STRATO=ESTILOS;
})();
