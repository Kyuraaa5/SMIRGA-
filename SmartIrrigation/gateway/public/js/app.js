(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const pageNames = {overview:"Overview", monitoring:"Monitoring", pump:"Kontrol Pompa", devices:"Perangkat"};
  const WS_URL = `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:8080`;
  let socket = null, gatewayOnline = false, espOnline = false, pumpState = null, pendingPump = false;
  let latest = {soil:null,temp:null,hum:null};
  let samples = [];
  let rangeLimit = 10;
  let reconnectTimer = null;
  const maxSamples = 60;

  function toast(message) {
    const el = $("#toast"); if (!el) return;
    el.textContent = message; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(()=>el.classList.remove("show"),2800);
  }
  function navigate(page) {
    if (!pageNames[page]) page = "overview";
    $$(".page-view").forEach(v=>v.classList.toggle("active",v.id===`page-${page}`));
    $$(".nav-link").forEach(a=>a.classList.toggle("active",a.dataset.page===page));
    $("#crumbTitle").textContent = pageNames[page];
    document.title = `SmartIrrigation — ${pageNames[page]}`;
    $("#sidebar").classList.remove("open");
    if (location.hash !== `#${page}`) history.replaceState(null,"",`#${page}`);
    requestAnimationFrame(()=>drawAllCharts());
    window.scrollTo({top:0,behavior:"smooth"});
  }
  document.addEventListener("click",e=>{
    const nav=e.target.closest("[data-page]");
    if(nav){e.preventDefault();navigate(nav.dataset.page);}
  });
  $("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
  document.addEventListener("click",e=>{
    if(innerWidth<=850&&!e.target.closest("#sidebar")&&!e.target.closest("#menuToggle"))$("#sidebar").classList.remove("open");
  });

  function setStatus(id, label, online) {
    const el=$(id); if(!el)return;
    el.classList.toggle("online",!!online); el.classList.toggle("offline",!online);
    const text=el.querySelector(".status-text") || el.querySelector(".connection-text");
    if(text) text.textContent=label;
    else if(el.querySelector(".dot")) {
      const dot=el.querySelector(".dot");
      [...el.childNodes].forEach(node=>{if(node.nodeType===Node.TEXT_NODE)node.textContent="";});
      let labelNode=el.querySelector(".status-label");
      if(!labelNode){labelNode=document.createElement("span");labelNode.className="status-label";el.appendChild(labelNode);}
      labelNode.textContent=label;
    } else el.textContent=label;
  }
  function setText(id,value){const el=$(id);if(el)el.textContent=value;}
  function setValue(id,value){const el=$(id);if(el)el.innerHTML=value;}
  function updateConnection() {
    const all = gatewayOnline && espOnline;
    setStatus("#connectionStatus", all ? "ESP32-01 Online" : gatewayOnline ? "Gateway Online · ESP32 Offline" : "Gateway Offline", all);
    setStatus("#deviceOverall", all ? "Connected" : "Offline", all);
    setStatus("#devicesOverall", all ? "Connected" : "Belum terhubung", all);
    setStatus("#devicesEspStatus", espOnline ? "Online" : "Offline", espOnline);
    setText("#espStatus",espOnline?"Online":"Offline");
    setText("#tcpStatus",espOnline?"Connected":"Menunggu");
    setText("#wsStatus",gatewayOnline?"Connected":"Terputus");
    setText("#wifiDeviceStatus",espOnline?"Online":"Menunggu");
    setText("#tcpDeviceStatus",espOnline?"Connected":"Menunggu");
    setText("#wsDeviceStatus",gatewayOnline?"Connected":"Terputus");
    ["#espStatus","#tcpStatus","#wsStatus","#wifiDeviceStatus","#tcpDeviceStatus","#wsDeviceStatus"].forEach(id=>{
      const el=$(id); if(el)el.classList.toggle("online",/Online|Connected/.test(el.textContent));
    });
    setText("#footerConnection",all?"ESP32 dan Gateway terhubung":gatewayOnline?"Gateway terhubung, menunggu ESP32":"Menunggu koneksi perangkat");
  }
  function updatePumpUI() {
    const known = pumpState !== null;
    const on = pumpState === 1;
    ["#overviewPumpButton","#pumpButton"].forEach(id=>{
      const b=$(id); if(!b)return;
      b.classList.toggle("is-on",on);
      b.setAttribute("aria-pressed",String(on));
      b.disabled = pendingPump || !gatewayOnline || !espOnline;
    });
    const state=known?(on?"PUMP ON":"PUMP OFF"):"PUMP UNKNOWN";
    ["#overviewPumpState","#pumpPageState"].forEach(id=>setText(id,state));
    setText("#overviewPumpHelp",known?(on?"Pompa sedang aktif.":"Pompa tidak aktif."):"Status pompa menunggu data ESP32.");
    setText("#pumpPageHelp",known?(on?"Pompa sedang aktif.":"Pompa sedang mati."):"Menunggu status pompa dari ESP32.");
    setText("#pumpInfoState",known?(on?"ON":"OFF"):"Belum diketahui");
    setText("#overviewPumpFeedback",pendingPump?"Menunggu konfirmasi ESP32…":(!gatewayOnline||!espOnline?"Hubungkan Gateway dan ESP32 untuk mengontrol pompa.":"Kontrol manual siap digunakan."));
    setText("#pumpFeedback",pendingPump?"Menunggu konfirmasi ESP32…":(!gatewayOnline||!espOnline?"Perintah belum dapat dikirim karena perangkat offline.":"Perintah dikirim melalui Gateway TCP."));
  }
  function logPump(text, ok=true) {
    const list=$("#pumpLogs"); if(!list)return;
    const empty=list.querySelector(".empty-state"); if(empty)empty.remove();
    const row=document.createElement("div"); row.className="log-entry";
    const icon=document.createElement("i"); icon.className=ok?"bi bi-check-circle-fill":"bi bi-exclamation-circle-fill";
    const wrap=document.createElement("div"); wrap.textContent=text;
    const time=document.createElement("small"); time.textContent=new Date().toLocaleTimeString("id-ID");
    wrap.appendChild(time); row.append(icon,wrap); list.prepend(row);
    while(list.children.length>6)list.lastElementChild.remove();
  }
  function requestPump() {
    if(!gatewayOnline||!espOnline||!socket||socket.readyState!==WebSocket.OPEN){toast("Gateway atau ESP32 belum terhubung.");return;}
    if(pendingPump)return;
    if(pumpState===null){toast("Status pompa belum diketahui. Tunggu data ESP32.");return;}
    const next=pumpState===0;
    const requestId=`pump-${Date.now()}`;
    pendingPump=true; updatePumpUI();
    socket.send(JSON.stringify({type:"command",to:"esp32-01",cmd:next?"PUMP_ON":"PUMP_OFF",requestId}));
    setText("#lastPumpCommand",next?"PUMP_ON":"PUMP_OFF");
    logPump(`Perintah ${next?"PUMP_ON":"PUMP_OFF"} dikirim`,true);
    toast(`Perintah ${next?"PUMP_ON":"PUMP_OFF"} dikirim ke ESP32.`);
    clearTimeout(requestPump.timer);
    requestPump.timer=setTimeout(()=>{if(pendingPump){pendingPump=false;updatePumpUI();toast("Belum ada ACK dari ESP32. Periksa koneksi perangkat.");}},5000);
  }
  $("#overviewPumpButton").addEventListener("click",requestPump);
  $("#pumpButton").addEventListener("click",requestPump);

  function updateSensorUI(data) {
    const soil=Number.isFinite(Number(data.soil))?Math.max(0,Math.min(100,Number(data.soil))):null;
    const temp=data.temp===null||data.temp===undefined?null:Number(data.temp);
    const hum=data.hum===null||data.hum===undefined?null:Number(data.hum);
    latest={soil,temp:Number.isFinite(temp)?temp:null,hum:Number.isFinite(hum)?hum:null};
    const fmt=(v,d=0)=>v===null?"--":v.toFixed(d);
    setValue("#overviewSoil",`${fmt(soil)}<span>%</span>`);
    setValue("#overviewTemp",`${fmt(latest.temp,1)}<span>°C</span>`);
    setValue("#overviewHumidity",`${fmt(latest.hum,0)}<span>%</span>`);
    setText("#monitorSoil",`${fmt(soil)}%`);
    setText("#monitorTemp",`${fmt(latest.temp,1)}°C`);
    setText("#monitorHumidity",`${fmt(latest.hum,0)}%`);
    if(soil!==null){
      $("#overviewSoilBar").style.width=`${soil}%`;
      setText("#overviewSoilStatus",soil<35?"Perlu penyiraman":soil>80?"Kelembapan tinggi":"Kondisi kelembapan terbaca");
      setText("#systemCondition",soil<35?"Tanah membutuhkan air":soil>80?"Tanah sangat lembap":"Kelembapan tanah terpantau");
      setText("#systemDescription",`Pembacaan kelembapan tanah terakhir ${soil.toFixed(0)}%.`);
      setText("#systemStatusTitle",soil<35?"Perlu perhatian":"Data sensor diterima");
      setText("#systemStatusDesc",soil<35?"Pertimbangkan penyiraman":"Tidak ada peringatan dari pembacaan ini");
    }
    if(latest.temp!==null)$("#overviewTempBar").style.width=`${Math.max(0,Math.min(100,latest.temp/50*100))}%`;
    if(latest.hum!==null)$("#overviewHumidityBar").style.width=`${Math.max(0,Math.min(100,latest.hum))}%`;
    setStatus("#dataMode","DATA SENSOR LIVE",true);
    setStatus("#monitorLive","DATA SENSOR LIVE",true);
    const sample={time:new Date().toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit",second:"2-digit"}),soil,temp:latest.temp,hum:latest.hum};
    samples.push(sample); if(samples.length>maxSamples)samples.shift();
    if(data.pump===0||data.pump===1){pumpState=data.pump;pendingPump=false;clearTimeout(requestPump.timer);updatePumpUI();}
    espOnline=true; updateConnection(); drawAllCharts();
  }

  // Simple local canvas charts: no external CDN or chart library required.
  const chartSpecs=[
    {id:"overviewSoilChart",key:"soil",color:"#55e6b0",suffix:"%",min:0,max:100},
    {id:"soilChart",key:"soil",color:"#55e6b0",suffix:"%",min:0,max:100},
    {id:"tempChart",key:"temp",color:"#ffa34d",suffix:"°C",min:0,max:50},
    {id:"humidityChart",key:"hum",color:"#43c6f4",suffix:"%",min:0,max:100}
  ];
  function drawChart(spec){
    const canvas=$("#"+spec.id);if(!canvas)return;
    const rect=canvas.getBoundingClientRect();const w=Math.max(240,Math.floor(rect.width));const h=Math.max(130,Math.floor(rect.height));
    const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;
    const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
    const left=38,right=12,top=14,bottom=27,gw=w-left-right,gh=h-top-bottom;
    ctx.font="10px Segoe UI, Arial";ctx.fillStyle="#819da7";ctx.strokeStyle="#1e3d4a";ctx.lineWidth=1;
    for(let i=0;i<=4;i++){const y=top+gh*i/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();ctx.fillText(`${Math.round(spec.max*(1-i/4))}${spec.suffix}`,3,y+3);}
    const data=samples.slice(-rangeLimit).filter(s=>Number.isFinite(s[spec.key]));
    if(!data.length){ctx.fillStyle="#77939e";ctx.textAlign="center";ctx.font="12px Segoe UI, Arial";ctx.fillText("Menunggu data sensor ESP32…",left+gw/2,top+gh/2);ctx.textAlign="left";return;}
    const points=data.map((s,i)=>({x:left+(data.length===1?gw:gw*i/(data.length-1)),y:top+gh-(Math.max(0,Math.min(spec.max,s[spec.key]))/spec.max)*gh,v:s[spec.key],t:s.time}));
    if(points.length>1){
      const grad=ctx.createLinearGradient(0,top,0,top+gh);grad.addColorStop(0,spec.color+"55");grad.addColorStop(1,spec.color+"00");
      ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.lineTo(points.at(-1).x,top+gh);ctx.lineTo(points[0].x,top+gh);ctx.closePath();ctx.fillStyle=grad;ctx.fill();
      ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.strokeStyle=spec.color;ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.stroke();
    }
    points.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fillStyle=spec.color;ctx.fill();});
    ctx.fillStyle="#819da7";ctx.font="9px Segoe UI, Arial";
    const labels=[points[0],points[Math.floor((points.length-1)/2)],points[points.length-1]];
    labels.forEach((p,i)=>{ctx.textAlign=i===0?"left":i===2?"right":"center";ctx.fillText(p.t,p.x, h-7);});
    ctx.textAlign="left";
  }
  function drawAllCharts(){chartSpecs.forEach(drawChart);}
  $("#rangeButtons").addEventListener("click",e=>{
    const b=e.target.closest("button[data-range]");if(!b)return;
    rangeLimit=Number(b.dataset.range);$$("button",$("#rangeButtons")).forEach(x=>x.classList.toggle("active",x===b));drawAllCharts();
  });
  window.addEventListener("resize",()=>drawAllCharts());

  function connectGateway(){
    try{
      socket=new WebSocket(WS_URL);
      socket.addEventListener("open",()=>{gatewayOnline=true;updateConnection();setText("#wsStatus","Connected");setText("#wsDeviceStatus","Connected");});
      socket.addEventListener("message",event=>{
        let msg;try{msg=JSON.parse(event.data);}catch(err){console.warn("Pesan WS bukan JSON",err);return;}
        if(msg.type==="hello"){
          gatewayOnline=true;updateConnection();
          if(msg.history&&Array.isArray(msg.history)){
            msg.history.forEach(item=>{if(typeof item.soil==="number")samples.push({time:new Date().toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"}),soil:item.soil,temp:typeof item.temp==="number"?item.temp:null,hum:typeof item.hum==="number"?item.hum:null});});
            samples=samples.slice(-maxSamples);drawAllCharts();
          }
          if(msg.devices&&msg.devices["esp32-01"]){espOnline=!!msg.devices["esp32-01"].online;updateConnection();}
        }else if(msg.type==="sensor"){updateSensorUI(msg);}
        else if(msg.type==="device"){
          if(msg.id==="esp32-01"){espOnline=!!msg.online;updateConnection();if(!espOnline){setStatus("#dataMode","ESP32 OFFLINE",false);setStatus("#monitorLive","ESP32 OFFLINE",false);}}
        }else if(msg.type==="ack"){
          pendingPump=false;clearTimeout(requestPump.timer);
          if(msg.pump===0||msg.pump===1)pumpState=msg.pump;
          updatePumpUI();logPump(msg.status==="success"?"ESP32 mengonfirmasi perintah pompa":"Perintah pompa gagal",msg.status==="success");
          toast(msg.status==="success"?"Perintah pompa dikonfirmasi ESP32.":"Perintah pompa gagal.");
        }else if(msg.type==="error"){pendingPump=false;updatePumpUI();toast(msg.message||"Terjadi kesalahan Gateway.");}
      });
      socket.addEventListener("close",()=>{gatewayOnline=false;updateConnection();updatePumpUI();reconnectTimer=setTimeout(connectGateway,2500);});
      socket.addEventListener("error",()=>{gatewayOnline=false;updateConnection();});
    }catch(err){gatewayOnline=false;updateConnection();reconnectTimer=setTimeout(connectGateway,3000);}
  }
  setText("#topDate",new Date().toLocaleDateString("id-ID",{weekday:"short",day:"2-digit",month:"short",year:"numeric"}));
  setText("#gatewayIp",location.hostname==="localhost"?"IP laptop lokal":location.hostname);
  setText("#espIp","192.168.10.50");
  updatePumpUI();updateConnection();drawAllCharts();connectGateway();
  const initial=location.hash.slice(1);navigate(pageNames[initial]?initial:"overview");
})();