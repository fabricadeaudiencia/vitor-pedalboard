/* Loop com precisão de amostra. rt = atraso da placa, descontado para a gravação cair em cima da batida */
registerProcessor('looper',class extends AudioWorkletProcessor{
  constructor(){super();this.zera();this.vol=1;this.alvo=1;
    this.port.onmessage=({data:d})=>{
      if(d.t==='nova'){this.L=d.L;this.t0=d.t0;this.cam.push({a:d.a,b:d.b,ini:d.ini,rt:d.rt,g:1,alvo:1})}
      else if(d.t==='desfaz'){for(let i=this.cam.length-1;i>=0;i--)if(this.cam[i].alvo){this.cam[i].alvo=0;break}}
      else if(d.t==='limpa')this.zera();else if(d.t==='vol')this.alvo=d.v}}
  zera(){this.cam=[];this.L=0}
  process([e],[s]){const L=this.L;if(!L)return true;const n=s[0].length,ea=e[0],eb=e[1]||ea,F=240;
    for(let i=0;i<n;i++){const f=currentFrame+i;this.vol+=(this.alvo-this.vol)*.002;let x=0,y=0;const p=(((f-this.t0)%L)+L)%L;
      for(const c of this.cam){c.g+=(c.alvo-c.g)*.003;const k=f-c.ini;if(k>=L){x+=c.a[p]*c.g;y+=c.b[p]*c.g}
        const w=k-c.rt;if(w>=0&&w<L&&ea){const j=(((f-c.rt-this.t0)%L)+L)%L,v=w<F?w/F:w>L-F?(L-w)/F:1;c.a[j]=ea[i]*v;c.b[j]=eb[i]*v}}
      s[0][i]=x*this.vol;if(s[1])s[1][i]=y*this.vol}
    if(this.cam.length&&this.cam[this.cam.length-1].alvo===0&&this.cam[this.cam.length-1].g<.001)this.cam.pop();
    return true}
});
