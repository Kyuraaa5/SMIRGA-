/* SmartIrrigation local chart renderer: supports the line-chart API used by app.js. */
(function(){
  class Chart {
    constructor(canvas, config){
      this.canvas=canvas; this.ctx=canvas.getContext('2d'); this.data=config.data||{labels:[],datasets:[]}; this.options=config.options||{}; this.type=config.type||'line'; this.chartArea=null; this.render();
    }
    render(){
      const c=this.canvas, ctx=this.ctx; if(!ctx) return;
      const w=Math.max(260,c.clientWidth||c.width||500), h=Math.max(150,c.clientHeight||c.height||220), dpr=window.devicePixelRatio||1;
      c.width=Math.round(w*dpr); c.height=Math.round(h*dpr); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
      const pad={l:34,r:12,t:12,b:28}, pw=w-pad.l-pad.r, ph=h-pad.t-pad.b; this.chartArea={left:pad.l,right:w-pad.r,top:pad.t,bottom:h-pad.b};
      const vals=(this.data.datasets?.[0]?.data||[]).map(v=>Number(v)||0), labels=this.data.labels||[]; if(!vals.length) return;
      const min=this.options.scales?.y?.min ?? Math.min(0,...vals), max=this.options.scales?.y?.max ?? Math.max(100,...vals); const span=(max-min)||1;
      ctx.font='10px Arial'; ctx.fillStyle='#71858a'; ctx.strokeStyle='#26343c'; ctx.lineWidth=1;
      for(let i=0;i<=4;i++){let y=pad.t+ph*i/4;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.textAlign='right';ctx.fillText(Math.round(max-span*i/4)+'%',pad.l-6,y+3);}
      const pts=vals.map((v,i)=>({x:pad.l+(vals.length===1?pw/2:pw*i/(vals.length-1)),y:pad.t+ph-(v-min)/span*ph}));
      ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.lineTo(pts[pts.length-1].x,pad.t+ph);ctx.lineTo(pts[0].x,pad.t+ph);ctx.closePath();ctx.fillStyle='rgba(165,242,206,.10)';ctx.fill();
      ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle='#a5f2ce';ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.stroke();
      pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fillStyle='#0f1a20';ctx.fill();ctx.strokeStyle='#a5f2ce';ctx.lineWidth=2;ctx.stroke();});
      ctx.fillStyle='#71858a';ctx.textAlign='center'; const step=Math.max(1,Math.ceil(labels.length/6)); labels.forEach((lab,i)=>{if(i%step===0||i===labels.length-1)ctx.fillText(String(lab),pts[i].x,h-8);});
    }
    update(){this.render();} resize(){this.render();} destroy(){this.ctx?.clearRect(0,0,this.canvas.width,this.canvas.height);}
  }
  window.Chart=Chart;
})();
