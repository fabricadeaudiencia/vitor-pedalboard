/* Vitor Pedalboard: pedais de drive e phaser modelados a partir do circuito.
   Roda dentro do AudioWorklet, no mesmo bloco de áudio: não soma atraso de buffer.
   Drives processados em 8x com filtro Butterworth de 8ª ordem (atraso de grupo < 0,1 ms),
   para os harmônicos da distorção não dobrarem como chiado digital.
   Botões a, b, c vão de 0 a 10, na ordem dos botões do pedal. No phaser, a = velocidade em Hz. */
const PI = Math.PI, Vt = 0.02585;

class Bq { /* biquad RBJ */
  constructor(){ this.b0=1;this.b1=0;this.b2=0;this.a1=0;this.a2=0;this.z1=0;this.z2=0 }
  lp(f,q,fs){ const w=2*PI*f/fs,c=Math.cos(w),al=Math.sin(w)/(2*q),a0=1+al;
    this.b0=(1-c)/2/a0;this.b1=(1-c)/a0;this.b2=this.b0;this.a1=-2*c/a0;this.a2=(1-al)/a0;return this }
  bp(f,q,fs){ const w=2*PI*f/fs,c=Math.cos(w),al=Math.sin(w)/(2*q),a0=1+al;
    this.b0=al/a0;this.b1=0;this.b2=-al/a0;this.a1=-2*c/a0;this.a2=(1-al)/a0;return this }
  hp(f,q,fs){ const w=2*PI*f/fs,c=Math.cos(w),al=Math.sin(w)/(2*q),a0=1+al;
    this.b0=(1+c)/2/a0;this.b1=-(1+c)/a0;this.b2=this.b0;this.a1=-2*c/a0;this.a2=(1-al)/a0;return this }
  run(x){ const y=this.b0*x+this.z1; this.z1=this.b1*x-this.a1*y+this.z2; this.z2=this.b2*x-this.a2*y; return y }
}
class P1 { /* filtro de 1ª ordem (polo e zero), transformada bilinear com pré-distorção */
  constructor(){ this.b0=1;this.b1=0;this.a1=0;this.x1=0;this.y1=0 }
  /* H(s) = (z0 + z1*s/wz) / (1 + s/wp); tipo lp, hp ou shelf com zero em fz */
  set(tipo,fp,fs,fz){ const k=Math.tan(PI*Math.min(fp,.49*fs)/fs);
    if(tipo==='lp'){ const n=1+k; this.b0=k/n;this.b1=k/n;this.a1=(k-1)/n }
    else if(tipo==='hp'){ const n=1+k; this.b0=1/n;this.b1=-1/n;this.a1=(k-1)/n }
    else { /* (1+s/wz)/(1+s/wp) */ const kz=Math.tan(PI*Math.min(fz,.49*fs)/fs),r=k/kz,n=1+k;
      this.b0=(k+r)/n;this.b1=(k-r)/n;this.a1=(k-1)/n }
    return this }
  run(x){ const y=this.b0*x+this.b1*this.x1-this.a1*this.y1; this.x1=x; this.y1=y; return y }
}
const OV=8; /* fator de sobreamostragem */
class Over4 { /* OVx: zeros intercalados + Butterworth 8ª ordem na subida e na descida */
  constructor(fs){ const fo=fs*OV,fc=Math.min(20000,.45*fs),Q=[.5098,.6013,.9,2.5629];
    this.u=Q.map(q=>new Bq().lp(fc,q,fo)); this.d=Q.map(q=>new Bq().lp(fc,q,fo)) }
  up(x){ let v=x; for(const f of this.u)v=f.run(v); return v }
  down(x){ let v=x; for(const f of this.d)v=f.run(v); return v }
}
/* Tabelas: as curvas dos diodos e da tanh são sempre as mesmas, então ficam prontas em vez de
   resolvidas de novo a cada amostra (era o que travava em celular de entrada). Erro abaixo de -100 dB. */
const NT=8192, TH=new Float64Array(NT+2), TH_M=NT/10;
for(let i=0;i<NT+2;i++)TH[i]=Math.tanh(i/TH_M);
function th(x){ const a=x<0?-x:x; if(!(a<10))return x<0?-1:1; const p=a*TH_M, i=p|0, y=TH[i]+(TH[i+1]-TH[i])*(p-i); return x<0?-y:y }
/* resolve g*y + 2*Is*sinh(y/nVt) = k para k>=0 */
function diodo(k,g,Is,nVt){ let y=Math.min(k/g,nVt*Math.asinh(k/(2*Is)));
  for(let n=0;n<12;n++){ const e=y/nVt, st=(g*y+2*Is*Math.sinh(e)-k)/(g+2*Is*Math.cosh(e)/nVt); y-=st; if(st<1e-12&&st>-1e-12)break } return y }
const pot = p => (Math.pow(10,2*p)-1)/99; /* potenciômetro logarítmico (curva A), p de 0 a 1 */

/* ---------- Tube Screamer TS808 ----------
   Ganho: não inversor, R4 4,7k + C3 47nF (passa-alta 720 Hz) no ramo de ganho, 51k + Drive 500k
   na realimentação com 51 pF em paralelo e dois diodos 1N914 opostos: corte macio, logarítmico.
   Saída = limpo + ramo cortado. Tom: passa-baixa fixo 1k/220nF (723 Hz) e o Tom devolvendo o agudo. */
class TS {
  constructor(fs){ this.fs=fs; this.o=new Over4(fs); this.hp=new P1(); this.cap=new P1(); this.y=0;
    this.t1=new P1(); this.t2=new P1(); this.t3=new P1(); this.dc=new P1().set('hp',12,fs); this.g=0; this.gal=0;
    this.tab=new Float64Array(NT+2); this.tabRf=0; this.novaRf=0; this.nt=0 }
  set(a,b,c){ const fs=this.fs,fo=fs*OV;
    this.Rf=51e3+500e3*pot(a/10); if(Math.abs(this.Rf/this.tabRf-1)<2e-4)this.Rf=this.tabRf;
    this.hp.set('hp',720,fo); this.cap.set('lp',1/(2*PI*this.Rf*51e-12),fo);
    this.t1.set('lp',723,fs);
    const fz=560*Math.pow(25000/560,Math.pow(1-b/10,2)); this.t2.set('sh',Math.min(fz*6,5500),fs,fz); this.t3.set('lp',6000,fs);
    this.gal=0.35*Math.pow(10,(c-5)*0.2) }
  /* chamado uma vez por bloco: com o botão parado, monta a tabela aos poucos e passa a usá-la */
  bloco(){ const Rf=this.Rf; if(Rf===this.tabRf)return;
    if(Math.abs(Rf/this.novaRf-1)>2e-4){ this.novaRf=Rf; this.nt=0; this.tabRf=0; return }
    const fim=Math.min(NT+2,this.nt+256), M=Math.sqrt(4e-3)/NT;
    for(let j=this.nt;j<fim;j++){ const r=j*M; this.tab[j]=diodo(r*r,1/this.novaRf,2.52e-9,1.752*Vt) }
    this.nt=fim; if(fim===NT+2)this.Rf=this.tabRf=this.novaRf }
  amostra(x){ const o=this.o, Is=2.52e-9, nVt=1.752*Vt, Rf=this.Rf, T=this.tab, pronta=Rf===this.tabRf, M=NT/Math.sqrt(4e-3); let s=0;
    for(let j=0;j<OV;j++){ const u=o.up(j?0:OV*x);
      const i=this.cap.run(this.hp.run(u))/4.7e3;
      const ai=i<0?-i:i; if(pronta&&ai<4e-3){ const p=Math.sqrt(ai)*M, n=p|0, y=T[n]+(T[n+1]-T[n])*(p-n); s=o.down(u+(i<0?-y:y)); continue }
      const lin=i*Rf, dio=nVt*Math.asinh(Math.abs(i)/(2*Is)); let y=Math.sign(i)*Math.min(Math.abs(lin),dio);
      for(let n=0;n<3;n++){ const e=y/nVt, sh=Math.sinh(e), g=y/Rf+2*Is*sh-i, d=1/Rf+2*Is*Math.cosh(e)/nVt; y-=g/d }
      s=o.down(u+y) }
    this.g+=(this.gal-this.g)*0.002;
    return this.dc.run(this.t3.run(this.t2.run(this.t1.run(s))))*this.g }
}

/* ---------- Fuzz Face (germânio) ----------
   Dois transistores acoplados direto: o primeiro corta macio, o segundo satura de um lado e corta do outro
   (assimétrico, harmônicos pares). O capacitor do emissor desloca a polarização com a nota forte:
   a nota "engasga" e some áspera no fim. Fuzz = ganho e graves do segundo transistor.
   O original não tem Tom: aqui o Tom age como o tom da guitarra (5 = neutro). */
class FF {
  constructor(fs){ this.fs=fs; this.o=new Over4(fs); this.ld=new P1(); this.hp=new P1(); this.m=0; this.y2=0;
    this.dc=new P1().set('hp',25,fs); this.t=new P1(); this.ts=new P1(); this.g=0; this.gal=0 }
  set(a,b,c){ const fs=this.fs,fo=fs*OV,G=2*Math.pow(75,a/10);
    this.g1=2*Math.sqrt(G); this.g2=Math.sqrt(G);
    this.ld.set('lp',4200,fo); this.hp.set('hp',260*Math.pow(60/260,a/10),fo);
    this.mc=1-Math.exp(-2*PI*7/fo);
    this.t.set('lp',1500*Math.pow(16000/1500,Math.min(b,5)/5),fs);
    this.ts.set('sh',5000,fs,5000/Math.pow(10,Math.max(0,b-5)*0.06));
    this.gal=0.12*Math.pow(10,(c-5)*0.2) }
  amostra(x){ const o=this.o; let s=0;
    for(let j=0;j<OV;j++){ const u=o.up(j?0:OV*x);
      const v=this.hp.run(this.ld.run(u))*this.g1;
      const y1=v>=0?th(v):th(1.5*v)/1.5;
      const w=this.g2*y1+0.08-1.6*this.m;
      const y2=w>=0?w/Math.sqrt(Math.sqrt(1+w*w*w*w)):-0.55*th(-w/0.55);
      this.m+=(y2-this.m)*this.mc; s=o.down(y2) }
    this.g+=(this.gal-this.g)*0.002;
    return this.ts.run(this.t.run(this.dc.run(s)))*this.g }
}

/* ---------- Boss DS-1 ----------
   Transistor que reforça o sinal, op-amp com ganho (Dist) e passa-alta, e dois diodos 1N4148 para
   a terra depois de 2,2k com 10 nF em paralelo: corte duro e simétrico, resolvido amostra a amostra.
   Tom no estilo Big Muff: passa-baixa 234 Hz misturado com passa-alta 1,06 kHz (cava os médios). */
class DS {
  constructor(fs){ this.fs=fs; this.o=new Over4(fs); this.h1=new P1(); this.h2=new P1(); this.y=0;
    this.lp=new P1(); this.hpT=new P1(); this.dc=new P1().set('hp',20,fs); this.g=0; this.gal=0; this.mix=.5;
    this.tab=new Float64Array(NT+2); const A=10e-9*fs*OV+1/2.2e3; for(let j=0;j<NT+2;j++)this.tab[j]=diodo(j*.008/NT,A,2.52e-9,1.752*Vt) }
  set(a,b,c){ const fs=this.fs,fo=fs*OV; this.G=6*Math.pow(50,a/10);
    this.h1.set('hp',100,fo); this.h2.set('hp',72,fo);
    this.lp.set('lp',234,fs); this.hpT.set('hp',1060,fs); this.mix=b/10;
    this.T=1/fo; this.gal=0.45*Math.pow(10,(c-5)*0.2) }
  amostra(x){ const o=this.o, Is=2.52e-9, nVt=1.752*Vt, R=2.2e3, C=10e-9, cT=C/this.T, A=cT+1/R, Tb=this.tab, M=NT/.008; let s=0;
    for(let j=0;j<OV;j++){ const u=o.up(j?0:OV*x);
      const v=4.5*th(this.h2.run(this.h1.run(u))*this.G/4.5);
      let y=this.y; const k=cT*this.y+v/R, ak=k<0?-k:k;
      if(ak<.008){ const p=ak*M, n=p|0, q=Tb[n]+(Tb[n+1]-Tb[n])*(p-n); this.y=k<0?-q:q; s=o.down(this.y); continue }
      for(let n=0;n<4;n++){ const e=y/nVt, g=A*y+2*Is*Math.sinh(e)-k, d=A+2*Is*Math.cosh(e)/nVt; let st=g/d; if(st>.2)st=.2;else if(st<-.2)st=-.2; y-=st }
      this.y=y; s=o.down(y) }
    const t=(1-this.mix)*this.lp.run(s)+this.mix*this.hpT.run(s);
    this.g+=(this.gal-this.g)*0.002;
    return this.dc.run(t)*this.g }
}

/* ---------- MXR Phase 90 ----------
   4 estágios passa-tudo de 1ª ordem (JFET), metade seca e metade defasada: dois vales que andam.
   Sem realimentação, como o modelo antigo de letra cursiva. */
class PH {
  constructor(fs){ this.fs=fs; this.f=0; this.x=[0,0,0,0]; this.y=[0,0,0,0]; this.lo=300; this.hi=2600 }
  set(a,b){ this.dv=a/this.fs; const p=b/10; this.lo=1000*Math.pow(.25,p); this.hi=1000*Math.pow(2.7,p) }
  amostra(x){ this.f+=this.dv; if(this.f>=1)this.f-=1; const tri=this.f<.5?2*this.f:2-2*this.f;
    const fc=this.lo*Math.pow(this.hi/this.lo,tri*tri*(3-2*tri)), k=Math.tan(PI*fc/this.fs), a=(k-1)/(k+1);
    let v=x; for(let i=0;i<4;i++){ const y=a*v+this.x[i]-a*this.y[i]; this.x[i]=v; this.y[i]=y; v=y }
    return 0.5*(x+v)*1.35 }
}

/* Linha de atraso com leitura fracionária (Hermite de 4 pontos), usada pelos pedais de BBD */
class Linha {
  constructor(n){ this.b=new Float32Array(n); this.n=n; this.w=0 }
  poe(x){ this.b[this.w]=x; this.w=(this.w+1)%this.n }
  le(d){ /* d em amostras, >= 2 */ const p=this.w-1-d+this.n*4, i=Math.floor(p), f=p-i, n=this.n, b=this.b;
    const y0=b[(i-1)%n], y1=b[i%n], y2=b[(i+1)%n], y3=b[(i+2)%n];
    const c1=.5*(y2-y0), c2=y0-2.5*y1+2*y2-.5*y3, c3=.5*(y3-y0)+1.5*(y1-y2);
    return ((c3*f+c2)*f+c1)*f+y1 }
}
const coef=(ms,fs)=>1-Math.exp(-1/(ms*.001*fs)); /* constante de tempo de um seguidor de envelope */

/* ---------- MXR Dyna Comp ----------
   OTA CA3080 com detector na SAÍDA (realimentação): a nota forte abaixa o próprio ganho,
   o ataque da palhetada escapa antes do detector reagir ("estalo") e o fim da nota sobe.
   O original tem só Sensitivity e Output; aqui o Ataque escolhe quanto do estalo passa.
   O OTA satura de leve no sinal forte e o original é um pouco escuro. */
class CP {
  constructor(fs){ this.fs=fs; this.env=0; this.gc=1; this.lp=new P1().set('lp',6500,fs); this.dc=new P1().set('hp',25,fs); this.g=0; this.gal=1 }
  set(a,b,c){ const fs=this.fs; this.S=8*Math.pow(40,a/10); this.at=coef(.4*Math.pow(60,b/10),fs); this.re=coef(260,fs);
    this.gal=Math.pow(10,(c-5)*0.2+(2.8+2.2*a)/20) }
  amostra(x){ const u=x*this.gc, v=Math.tanh(u*2.2)/2.2, r=v<0?-v:v;
    this.env+=(r-this.env)*(r>this.env?this.at:this.re);
    const e=this.S*this.env; this.gc=1/(1+e*e*e);
    this.g+=(this.gal-this.g)*0.002; return this.dc.run(this.lp.run(v))*this.g }
}

/* ---------- Mu-Tron III ----------
   Filtro de estado variável de 2 polos (modo passa-baixa, o "uau" clássico do funk), varrido para cima
   por um LED e uma fotocélula: abre rápido na palhetada e fecha devagar, com a curva macia da fotocélula.
   Sens. = ganho do detector; Tom = onde o filtro começa; Bico = pico (ressonância). */
class MU {
  constructor(fs){ this.fs=fs; this.c1=0; this.c2=0; this.ldr=0; this.g=0; this.gal=1; this.dc=new P1().set('hp',30,fs) }
  set(a,b,c){ const fs=this.fs; this.sens=1.2*Math.pow(16,a/10); this.f0=180*Math.pow(3.2,b/10); this.k=1/(0.9*Math.pow(10,c/10));
    this.at=coef(6,fs); this.re=coef(140,fs); this.gal=0.95/Math.pow(1/this.k,.35) }
  amostra(x){ const r=(x<0?-x:x)*this.sens, led=r>1?1:r;
    this.ldr+=(led-this.ldr)*(led>this.ldr?this.at:this.re);
    const e=Math.sqrt(this.ldr), fc=Math.min(this.f0*Math.pow(2,e*4.2),.42*this.fs), g=Math.tan(PI*fc/this.fs), k=this.k;
    const a1=1/(1+g*(g+k)), a2=g*a1, a3=g*a2, v3=Math.tanh(x*1.5)/1.5-this.c2, v1=a1*this.c1+a2*v3, v2=this.c2+a2*this.c1+a3*v3;
    this.c1=2*v1-this.c1; this.c2=2*v2-this.c2;
    this.g+=(this.gal-this.g)*0.002; return this.dc.run(v2)*this.g }
}

/* ---------- Boss CE-2 ----------
   Uma linha de BBD (MN3007) com LFO triangular, filtros de BBD em volta (o molhado é mais escuro)
   e metade seco, metade molhado. O CE-2 original é mono. */
class CE {
  constructor(fs){ this.fs=fs; this.l=new Linha(Math.ceil(fs*.05)); this.f=0; this.ai=new Bq().lp(7800,.7,fs); this.ao=new Bq().lp(7800,.7,fs); this.dc=new P1().set('hp',40,fs) }
  set(a,b,c){ const fs=this.fs; this.dv=a/fs; this.base=.0058*fs; this.prof=(.0001+.0024*b/10)*fs; this.mol=c/10; this.seco=1-.2*c/10 }
  amostra(x){ this.f+=this.dv; if(this.f>=1)this.f-=1; const tri=this.f<.5?4*this.f-1:3-4*this.f;
    this.l.poe(this.ai.run(x)); const w=this.dc.run(this.ao.run(this.l.le(this.base+this.prof*tri)));
    return x*this.seco+w*this.mol }
}

/* ---------- Boss VB-2 ----------
   Mesma linha de BBD, só o sinal atrasado (100% molhado) e LFO senoidal: a afinação sobe e desce. */
class VB {
  constructor(fs){ this.fs=fs; this.l=new Linha(Math.ceil(fs*.03)); this.f=0; this.ai=new Bq().lp(7000,.7,fs); this.ao=new Bq().lp(7000,.7,fs) }
  set(a,b){ const fs=this.fs; this.dv=a/fs; this.D=Math.min(.0036,(.0003+.0297*b/10)/(2*PI*Math.max(a,.1)))*fs; this.base=.002*fs+this.D }
  amostra(x){ this.f+=this.dv; if(this.f>=1)this.f-=1; this.l.poe(this.ai.run(x));
    return this.ao.run(this.l.le(this.base+this.D*Math.sin(2*PI*this.f))) }
}

/* ---------- Tremolo óptico Fender (blackface) ----------
   O oscilador acende uma lâmpada só em parte do ciclo; a fotocélula escurece o sinal rápido e solta devagar.
   Resultado: o pulso "lateja", com vale curto e fundo, em vez de uma senoide de volume. */
class TR {
  constructor(fs){ this.fs=fs; this.f=0; this.c=0; this.at=coef(4,fs); this.re=coef(38,fs); this.g=0 }
  set(a,b){ this.dv=a/this.fs; this.int=b/10; this.gal=1+.65*this.int }
  amostra(x){ this.f+=this.dv; if(this.f>=1)this.f-=1;
    const s=Math.sin(2*PI*this.f)*this.int*1.25-.12, lamp=s>0?s*s:0;
    this.c+=(lamp-this.c)*(lamp>this.c?this.at:this.re);
    this.g+=(this.gal-this.g)*0.002; return x*this.g/(1+14*this.c) }
}

/* ---------- Boss DM-2 ----------
   Delay de BBD: quanto mais longo, menor a banda (as repetições escurecem mais), saturação macia dentro
   da realimentação (a repetição ganha grão), leve oscilação de velocidade e "deslize" de afinação ao girar o Tempo.
   Sai só o molhado: o seco passa direto, sem atraso. */
class DM {
  constructor(fs){ this.fs=fs; this.l=new Linha(Math.ceil(fs*1.3)); this.d=.3*fs; this.alvo=this.d; this.f=0;
    this.ai=new Bq(); this.l1=new Bq(); this.hp=new P1().set('hp',110,fs); this.sl=coef(90,fs); this.mol=.4; this.fb=.3; this.fcAt=0 }
  set(a,b,c){ const fs=this.fs; this.alvo=Math.min(1.25,Math.max(.03,a))*fs; this.fb=.98*b/10; this.mol=.95*c/10 }
  amostra(x){ const fs=this.fs; this.d+=(this.alvo-this.d)*this.sl; this.f+=.45/fs; if(this.f>=1)this.f-=1;
    const t=this.d/fs; if(Math.abs(t-this.fcAt)>.004){ this.fcAt=t; const fc=Math.min(5000,Math.max(1500,2800*Math.pow(.3/t,.35))); this.ai.lp(fc,.6,fs); this.l1.lp(fc,.7,fs) }
    const r=this.hp.run(this.l1.run(this.l.le(this.d*(1+.0007*Math.sin(2*PI*this.f)))));
    this.l.poe(this.ai.run(x)+this.fb*Math.tanh(r*.9)/.9);
    return r*this.mol }
}

/* ---------- Xotic BB Preamp (inspirado) ----------
   Mesma família do Tube Screamer (corte macio na realimentação), mas o grave entra na distorção
   (joelho em 180 Hz em vez de 720) e a saída tem grave e agudo separados. a=Gain b=Grave c=Agudo d=Volume */
class BB extends TS {
  set(a,b,c,d){ const fs=this.fs,fo=fs*OV;
    this.Rf=60e3+820e3*pot(a/10); if(Math.abs(this.Rf/this.tabRf-1)<2e-4)this.Rf=this.tabRf;
    this.hp.set('hp',180,fo); this.cap.set('lp',Math.min(9000,1/(2*PI*this.Rf*47e-12)),fo);
    const G=Math.pow(10,(b-5)*.11), T=Math.pow(10,(c-5)*.11);
    this.t1.set('sh',220,fs,220*G); this.t2.set('sh',1900*T,fs,1900); this.t3.set('lp',5200,fs);
    this.gal=.3*G*Math.pow(10,(d-5)*.2) }
}

/* ---------- Corda de violão (1.6) ----------
   O que faz o ouvido reconhecer violão: brilho acima de 5 kHz que o captador da guitarra não pega,
   estalo curto da palheta e nota que morre mais cedo. Medido contra violão de aço gravado (FluidR3):
   a guitarra chega com 10 a 30 dB a menos acima de 5 kHz. Aqui esse brilho é GERADO a partir das
   notas que estão soando (harmônicos da faixa 1,6 a 6 kHz), com nível que segue a dinâmica.
   a = estalo da palheta, b = quanto a nota morre mais cedo, c = brilho gerado. Sem atraso. */
class VI {
  constructor(fs){ this.fs=fs; this.r=0; this.l=0; this.p=0; this.g=1; this.n=0; this.ru=22222;
    this.h1=new Bq().hp(1600,.7,fs); this.h2=new Bq().hp(4200,.7,fs); this.h3=new Bq().hp(4200,.7,fs);
    this.h4=new Bq().hp(9000,.7,fs); this.h5=new Bq().hp(9000,.7,fs); this.nb=new Bq().hp(3500,.7,fs); this.nl=new Bq().lp(11000,.7,fs);
    this.ar=coef(.6,fs); this.rr=coef(35,fs); this.al=coef(28,fs); this.rl=coef(160,fs); this.rp=coef(2600,fs); this.en=0; this.de=coef(7,fs) }
  set(a,b,c){ this.es=a*.16; this.mo=b*.06; this.ag=c*.6 }
  amostra(x){ const v=x<0?-x:x; this.r+=(v-this.r)*(v>this.r?this.ar:this.rr); this.l+=(this.r-this.l)*(this.r>this.l?this.al:this.rl);
    if(this.r>this.p)this.p+=(this.r-this.p)*this.al; else this.p+=(this.r-this.p)*this.rp;
    let t=this.r/(this.l+2e-3)-1; t=t>0?(t>1.5?1.5:t):0;
    let d=this.l/(this.p+1e-3); d=d>1?1:d;
    const alvo=(1+this.es*t)*Math.pow(d+.02,this.mo); this.g+=(alvo-this.g)*.02;
    /* brilho: a faixa aguda, normalizada pelo nível, passa por curva assimétrica (2º e 3º harmônicos) */
    const L=this.l+1e-3, h=this.h1.run(x)/L*6, u=h/(1+(h<0?-h:h)), e1=this.h3.run(this.h2.run(u*u*(h<0?-.7:1)+.4*u*u*u)),
      e2=this.h5.run(this.h4.run(e1*(e1<0?-e1:e1)*4));
    /* estalo: ruído curto e agudo só na subida da nota */
    this.en+=(t*t-this.en)*(t*t>this.en?.3:this.de); this.ru=(this.ru*16807)%2147483647;
    const nz=this.nl.run(this.nb.run(this.ru/1073741823.5-1))*this.en;
    const y=(x+(e1+5*e2)*L*this.ag+nz*L*this.es*1.2)*this.g, q=y/(3.2*this.l+.03); return y/Math.sqrt(1+q*q) }
}

/* ---------- Baixo junto (1.6) ----------
   Oitavador polifônico, como os pedais de oitava abaixo: separa só as cordas graves e toca tudo uma oitava
   abaixo, sem adivinhar nota (a 1.5 adivinhava e errava: zumbido numa nota só ou silêncio).
   Duas leituras cruzadas de uma linha de atraso a meia velocidade. A guitarra passa sem atraso; o baixo
   sai em média 25 ms depois. Depois, harmônicos de 100 a 800 Hz para a caixa do celular conseguir tocar.
   a = até onde pega (x100 Hz), b = timbre (redondo a palhetado), c = volume. Só o baixo sai daqui. */
class BX {
  constructor(fs){ this.fs=fs; this.N=8192; this.buf=new Float32Array(this.N); this.w=0; this.ph=0; this.W=Math.round(.05*fs);
    this.h1=new Bq().hp(75,.7,fs); this.h2=new Bq().hp(75,.7,fs); this.l1=new Bq(); this.l2=new Bq(); this.l3=new Bq();
    this.lp=new P1().set('lp',900,fs); this.pr=new Bq().bp(750,1.1,fs); this.dc=new P1().set('hp',30,fs); this.env=0; this.ag=1; this.at=coef(3,fs); this.re=coef(120,fs) }
  set(a,b,c){ const f=Math.max(110,a*115); this.l1.lp(f,.7,this.fs); this.l2.lp(f,.7,this.fs); this.l3.lp(160,.6,this.fs);
    this.som=b/10; this.gal=2.4*Math.pow(10,(c-5)*.2); this.lp.set('lp',450*Math.pow(6,b/10),this.fs) }
  le(d){ let p=this.w-d; if(p<0)p+=this.N; const i=p|0,f=p-i,a=this.buf[i],b=this.buf[(i+1)&(this.N-1)]; return a+(b-a)*f }
  amostra(x){ const g=this.l2.run(this.l1.run(this.h2.run(this.h1.run(x))));
    this.buf[this.w]=g; this.w=(this.w+1)&(this.N-1);
    this.ph+=.5/this.W; if(this.ph>=1)this.ph-=1; const p2=this.ph<.5?this.ph+.5:this.ph-.5;
    const s1=Math.sin(PI*this.ph), s2=Math.sin(PI*p2);
    const o=this.le(1+this.ph*this.W)*s1*s1+this.le(1+p2*this.W)*s2*s2;
    /* corta o resto de ruído quando não há nota grave; tanh dá o caráter e segura o pico */
    const v=o<0?-o:o; this.env+=(v-this.env)*(v>this.env?this.at:this.re);
    const y=Math.tanh(o*(16+28*this.som))*Math.min(1,this.env*80);
    const z0=this.dc.run(this.lp.run(y)), z=z0-.93*this.l3.run(z0); const r=(z+this.pr.run(z)*(4+3*this.som))*this.gal; return r/Math.sqrt(1+2.2*r*r) } /* teto macio: o baixo nunca passa de 0,67 */
}

const MOD={bb:BB,violao:VI,baixo:BX,od:TS,fuzz:FF,dist:DS,phaser:PH,comp:CP,wah:MU,chorus:CE,vib:VB,trem:TR,delay:DM};
class PedalVitor extends AudioWorkletProcessor {
  static get parameterDescriptors(){ return ['a','b','c','d'].map(n=>({name:n,defaultValue:5,minValue:0,maxValue:20,automationRate:'k-rate'})) }
  constructor(o){ super(); this.m=new MOD[o.processorOptions.modelo](sampleRate); this.k=[NaN,NaN,NaN,NaN]; this.quieto=0 }
  process(inp,out,par){ const y=out[0][0]; if(!y)return true; let x=inp[0]&&inp[0][0];
    const a=par.a[0],b=par.b[0],c=par.c[0],d=par.d[0];
    if(a!==this.k[0]||b!==this.k[1]||c!==this.k[2]||d!==this.k[3]){ this.k=[a,b,c,d]; this.m.set(a,b,c,d) }
    if(this.m.bloco)this.m.bloco();
    let pico=0; if(x){ for(let i=0;i<x.length;i++){ const v=x[i]<0?-x[i]:x[i]; if(v>pico)pico=v } } else x=this.zero||(this.zero=new Float32Array(y.length));
    /* sem entrada: continua até a cauda (delay, filtros) morrer, e aí para de gastar processador */
    if(pico<1e-7){ if(this.quieto>400){ y.fill(0); return true } } else this.quieto=0;
    let sai=0; for(let i=0;i<y.length;i++){ const v=this.m.amostra(x[i]); y[i]=v; const q=v<0?-v:v; if(q>sai)sai=q }
    if(pico<1e-7&&sai<1e-6)this.quieto++; else if(pico<1e-7)this.quieto=0;
    return true }
}
registerProcessor('pedal-vitor', PedalVitor);
