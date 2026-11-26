/* SmartIrrigation frontend prototype — all values are demo-only. */
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const pageNames = {dashboard:'Overview',monitoring:'Monitoring',irrigation:'Irrigation control',schedule:'Schedules',devices:'Devices',history:'History & logs',settings:'Settings',help:'Help center'};
  let pumpOn = false;
  let moistureChart, monitorChart;
  let latestSensor = null;
  let gatewaySocket = null;
  let gatewayConnected = false;
  const GATEWAY_WS_URL = `ws://${window.location.hostname}:8080`;
  const toast = (message) => {
    $('#toastText').textContent = message;
    const node = $('#appToast');
    if (window.bootstrap) bootstrap.Toast.getOrCreateInstance(node, {delay:2600}).show();
  };
  function navigate(page) {
    if (!pageNames[page]) page = 'dashboard';
    $$('.page-view').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
    $$('.app-nav .nav-link').forEach(el => el.classList.toggle('active', el.dataset.page === page));
    $('#crumbTitle').textContent = pageNames[page];
    document.title = `SmartIrrigation — ${pageNames[page]}`;
    $('#sidebar').classList.remove('open');
    window.location.hash = page;
    if (page === 'monitoring') setTimeout(() => monitorChart?.resize(), 60);
    if (page === 'dashboard') setTimeout(() => moistureChart?.resize(), 60);
    window.scrollTo({top:0,behavior:'smooth'});
  }
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-page]');
    if (target) { e.preventDefault(); navigate(target.dataset.page); }
  });
  $('#menuToggle')?.addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('click', e => {
    if (window.innerWidth <= 850 && !e.target.closest('#sidebar') && !e.target.closest('#menuToggle')) $('#sidebar').classList.remove('open');
  });
  $('#notificationBtn')?.addEventListener('click', () => toast('No new notifications in this demo.'));
  const baseLabels = ['08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00'];
  const baseData = [48,53,58,55,63,59,62,62];
  const weekLabels = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  const weekData = [51,56,54,61,58,65,62];
  const monthLabels = ['1 Okt','5 Okt','9 Okt','13 Okt','17 Okt','21 Okt','25 Okt','29 Okt'];
  const monthData = [46,52,49,57,55,61,59,65];
  function chartOptions() {
    return {responsive:true,maintainAspectRatio:false,interaction:{intersect:false,mode:'index'},plugins:{legend:{display:false},tooltip:{backgroundColor:'#0b141a',borderColor:'#344b48',borderWidth:1,titleColor:'#a5f2ce',bodyColor:'#edf4f1',padding:11,displayColors:false,callbacks:{label:ctx=>` Moisture: ${ctx.parsed.y}%`}}},scales:{x:{grid:{display:false},border:{display:false},ticks:{color:'#71858a',font:{family:'DM Sans',size:9},maxRotation:0}},y:{min:20,max:100,grid:{color:'#26343c',drawTicks:false},border:{display:false,dash:[3,5]},ticks:{stepSize:20,color:'#71858a',font:{family:'DM Sans',size:9},padding:8,callback:v=>v+'%'}}}};
  }
  function makeChart(canvas, labels, values) {
    if (!canvas || !window.Chart) return null;
    return new Chart(canvas,{type:'line',data:{labels,datasets:[{data:values,borderColor:'#a5f2ce',backgroundColor:ctx=>{const chart=ctx.chart;const {ctx:c,chartArea}=chart;if(!chartArea)return 'rgba(165,242,206,.12)';const g=c.createLinearGradient(0,chartArea.top,0,chartArea.bottom);g.addColorStop(0,'rgba(165,242,206,.22)');g.addColorStop(1,'rgba(165,242,206,0)');return g;},fill:true,tension:.38,borderWidth:2,pointRadius:3,pointHoverRadius:5,pointBackgroundColor:'#0f1a20',pointBorderColor:'#a5f2ce',pointBorderWidth:2}]},options:chartOptions()});
  }
  function initCharts() {
    moistureChart = makeChart($('#moistureChart'),baseLabels,baseData);
    monitorChart = makeChart($('#monitorChart'),baseLabels,baseData);
  }
  $('#chartRange')?.addEventListener('change', e => {
    const range = e.target.value;
    const labels = range === 'week' ? weekLabels : range === 'month' ? monthLabels : baseLabels;
    const values = range === 'week' ? weekData : range === 'month' ? monthData : baseData;
    [moistureChart,monitorChart].forEach(chart => {
      if (!chart) return;
      chart.data.labels = labels;
      chart.data.datasets[0].data = values;
      chart.update();
    });
  });
  function updatePump(on) {
    pumpOn = on;
    if ($('#pumpState')) $('#pumpState').textContent = on ? 'Pompa sedang berjalan' : 'Pompa sedang mati';
    if ($('#pumpDesc')) $('#pumpDesc').textContent = on ? 'Siklus penyiraman demo sedang aktif.' : 'Sistem irigasi dalam kondisi siaga.';
    $('#pumpVisual')?.classList.toggle('running',on);
    $('#pumpVisual')?.setAttribute('aria-label', on ? 'Matikan pompa' : 'Nyalakan pompa');
    if ($('#pumpToggle')) $('#pumpToggle').innerHTML = on ? '<i class="bi bi-stop-fill me-2"></i>Matikan pompa' : '<i class="bi bi-play-fill me-2"></i>Nyalakan pompa';
    if ($('#pumpChip')) {
      $('#pumpChip').className = on ? 'status-chip' : 'status-chip off';
      $('#pumpChip').innerHTML = on ? '<span></span> RUNNING' : '<span></span> STANDBY';
    }
    if ($('#devicePumpState')) $('#devicePumpState').textContent = on ? 'ON (demo)' : 'OFF';
    if ($('#overviewPumpValue')) $('#overviewPumpValue').textContent = on ? 'ON' : 'OFF';
    if ($('#overviewPumpDesc')) $('#overviewPumpDesc').textContent = on ? 'Pompa demo sedang aktif' : 'Pompa dalam kondisi siaga';
    if ($('#overviewPumpChip')) {
      $('#overviewPumpChip').className = on ? 'status-chip' : 'status-chip off';
      $('#overviewPumpChip').innerHTML = on ? '<span></span> ON' : '<span></span> OFF';
    }
    if ($('#overviewPumpToggle')) {
      $('#overviewPumpToggle').classList.toggle('is-on', on);
      $('#overviewPumpToggle').setAttribute('aria-pressed', String(on));
      $('#overviewPumpToggle').innerHTML = on ? '<i class="bi bi-stop-fill me-2"></i>Matikan pompa demo' : '<i class="bi bi-play-fill me-2"></i>Nyalakan pompa demo';
    }
  }
  const togglePump = () => {
    updatePump(!pumpOn);
    toast(pumpOn ? 'Pompa demo dinyalakan. Perangkat fisik belum terhubung.' : 'Pompa demo dimatikan.');
  };
  $('#pumpToggle')?.addEventListener('click', togglePump);
  $('#overviewPumpToggle')?.addEventListener('click', togglePump);
  $('#durationRange')?.addEventListener('input', e => $('#durationValue').textContent = e.target.value);
  $$('.zone-action').forEach(btn => btn.addEventListener('click', () => {
    const zone = btn.dataset.zone;
    $('#controlFeedback').textContent = `${zone}: demo watering started for ${$('#durationRange').value} minute(s). No physical pump was activated.`;
    toast(`Simulated watering: ${zone}`);
    btn.innerHTML = '<i class="bi bi-check-lg"></i>';
    setTimeout(() => btn.innerHTML = '<i class="bi bi-play-fill"></i>', 1600);
  }));
  $('#addSchedule')?.addEventListener('click', () => {
    const list = $('#scheduleList');
    const entry = document.createElement('div');
    entry.className = 'schedule-entry';
    entry.innerHTML = `<div class="schedule-calendar"><strong>26</strong><small>OCT</small></div><div class="schedule-entry-main"><strong>New demo schedule</strong><p>Herb garden · Zone A</p><span><i class="bi bi-clock"></i> Tomorrow, 16:00 · 3 min</span></div><label class="switch"><input type="checkbox" checked><span></span></label>`;
    list.appendChild(entry);
    $('#scheduleCount').textContent = String(list.querySelectorAll('.schedule-entry').length).padStart(2,'0');
    toast('A sample schedule was added to this page.');
  });
  $('#scanDevices')?.addEventListener('click', () => toast('Demo scan complete: 4 sample devices listed.'));
  $('#historyFilter')?.addEventListener('change', e => {
    const kind = e.target.value;
    $$('tbody tr[data-kind]', $('#historyTable')).forEach(row => row.style.display = kind === 'all' || row.dataset.kind === kind ? '' : 'none');
  });
  $('#exportLogs')?.addEventListener('click', () => {
    const rows = [['Time','Event','Zone / Device','Detail','Status'],['14:14:00','Watering completed','Zone A','Duration 4 minutes','Success'],['14:12:34','Moisture reading','Zone B','54% soil moisture','Normal'],['14:05:12','Device heartbeat','ESP32 Node 01','Connection stable','Online'],['13:58:02','Moisture threshold','Zone C','Reading below 45%','Attention'],['13:42:19','Pump stopped','Main pump','Manual demo stop','Success'],['13:30:00','Schedule confirmed','Automation','Afternoon refresh','Active']];
    const csv = rows.map(row=>row.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
    const a = document.createElement('a'); a.href=url; a.download='smartirrigation-demo-logs.csv'; a.click(); URL.revokeObjectURL(url);
    toast('Demo activity exported as CSV.');
  });
  const settingsDefaults = {dhtType:'DHT22',sensorInterval:'5',soilCalibration:'0',minMoisture:'45',maxMoisture:'70',wateringDuration:'4',pumpCooldown:'5',autoToggle:true,tempAlert:'35',humidityAlert:'85',alertToggle:true,sensorAlertToggle:true,loggingInterval:'60'};
  const settingIds = Object.keys(settingsDefaults);
  const applySettings = (data) => settingIds.forEach(id => { const el = document.getElementById(id); if (!el) return; if (el.type === 'checkbox') el.checked = Boolean(data[id]); else el.value = data[id]; });
  const readSettings = () => Object.fromEntries(settingIds.map(id => { const el = document.getElementById(id); return [id, el ? (el.type === 'checkbox' ? el.checked : el.value) : settingsDefaults[id]]; }));
  try { const saved = JSON.parse(localStorage.getItem('smartIrrigationSettings') || 'null'); applySettings({...settingsDefaults, ...(saved || {})}); } catch { applySettings(settingsDefaults); }
  $('#saveSettings')?.addEventListener('click', () => {
    const v = readSettings();
    const min = Number(v.minMoisture), max = Number(v.maxMoisture), duration = Number(v.wateringDuration), cooldown = Number(v.pumpCooldown), calibration = Number(v.soilCalibration), temp = Number(v.tempAlert), humidity = Number(v.humidityAlert);
    const valid = min >= 0 && max <= 100 && min < max && duration >= 1 && duration <= 30 && cooldown >= 1 && cooldown <= 60 && calibration >= -50 && calibration <= 50 && temp >= 0 && temp <= 80 && humidity >= 0 && humidity <= 100;
    if (!valid) { $('#settingsFeedback').textContent = 'Periksa kembali nilai: rentang tanah, durasi, jeda, kalibrasi, dan batas peringatan.'; $('#settingsFeedback').style.color = '#ffb26b'; return; }
    try { localStorage.setItem('smartIrrigationSettings', JSON.stringify(v)); $('#settingsFeedback').textContent = `Tersimpan di browser · target tanah ${min}–${max}%`; $('#settingsFeedback').style.color = '#a5f2ce'; toast('Pengaturan demo berhasil disimpan di browser.'); }
    catch { $('#settingsFeedback').textContent = 'Browser tidak mengizinkan penyimpanan lokal.'; $('#settingsFeedback').style.color = '#ffb26b'; }
  });
  $('#resetSettings')?.addEventListener('click', () => { applySettings(settingsDefaults); localStorage.removeItem('smartIrrigationSettings'); $('#settingsFeedback').textContent = 'Pengaturan dikembalikan ke nilai default.'; $('#settingsFeedback').style.color = '#a5f2ce'; toast('Pengaturan default dipulihkan.'); });
  
  // ==========================================
  // STAGE 2: SETTINGS -> MONITORING INTEGRATION
  // ==========================================

  function updateMonitoringFromSettings(settings = readSettings()) {
    const min = Number(settings.minMoisture);
    const max = Number(settings.maxMoisture);
    const offset = Number(settings.soilCalibration);
    const dht = settings.dhtType || 'DHT11';
    const interval = settings.sensorInterval || '5';

    // Zona pertama memakai sensor fisik jika tersedia; zona lain tetap demo.
    const rawValues = latestSensor ? [latestSensor.soil, 54, 39, 72] : [68, 54, 39, 72];

    // Terapkan kalibrasi
    const adjusted = rawValues.map(value =>
      Math.max(0, Math.min(100, value + offset))
    );

    // Satu sensor fisik bukan rata-rata empat zona demo.
    const average = latestSensor ? adjusted[0] : Math.round(
      adjusted.reduce((total, value) => total + value, 0) / adjusted.length
    );

    // Tentukan status kelembapan rata-rata
    const statusText =
      average < min ? 'Below target range' :
      average > max ? 'Above target range' :
      'Within target range';

    // Perbarui target di Overview (legend grafik dan kartu ringkasan)
    if ($('#overviewTargetRange')) {
      $('#overviewTargetRange').textContent = `${min}–${max}%`;
    }
    if ($('#overviewCardTargetRange')) {
      $('#overviewCardTargetRange').textContent = `${min}–${max}%`;
    }

    // Sinkronkan kartu kelembapan Overview dengan hasil kalibrasi zona
    if ($('#overviewAverageMoisture')) {
      $('#overviewAverageMoisture').innerHTML = `${average}<span>%</span>`;
    }
    if ($('#overviewMoistureBar')) {
      $('#overviewMoistureBar').style.width = `${average}%`;
      $('#overviewMoistureBar').setAttribute('aria-valuenow', String(average));
    }
    if ($('#overviewMoistureStatus')) {
      const overviewStatus = $('#overviewMoistureStatus');
      overviewStatus.textContent = statusText === 'Within target range'
        ? 'In range'
        : statusText === 'Below target range' ? 'Below target' : 'Above target';
      overviewStatus.className = statusText === 'Within target range'
        ? 'good-text'
        : 'warning-text';
    }

    // Sinkronkan Zone Breakdown pada Overview menggunakan data dan batas yang sama.
    $$('#page-dashboard .zone-row[data-moisture]').forEach((row, index) => {
      const raw = latestSensor && index === 0 ? latestSensor.soil : Number(row.dataset.moisture || 0);
      const value = Math.max(0, Math.min(100, raw + offset));
      const reading = row.querySelector('.zone-reading strong');
      const bar = row.querySelector('.zone-bar span');
      const barWrap = row.querySelector('.zone-bar');
      const status = row.querySelector('.zone-status');
      const dot = row.querySelector('.zone-dot');

      if (reading) reading.textContent = `${value}%`;
      if (bar) bar.style.width = `${value}%`;

      let label = 'Healthy';
      const healthy = value >= min && value <= max;
      if (value < min) label = 'Needs water';
      else if (value > max) label = 'Above target';

      if (status) {
        status.textContent = label;
        status.classList.toggle('needs-water', !healthy);
        status.classList.toggle('healthy', healthy);
      }
      if (barWrap) barWrap.classList.toggle('warning-bar', !healthy);
      if (dot) dot.classList.toggle('warning', !healthy);
    });

    // Perbarui target di Monitoring
    if ($('#monitorTargetRange')) {
      $('#monitorTargetRange').textContent = `${min}–${max}%`;
    }

    // Perbarui nilai rata-rata
    if ($('#monitorAverageMoisture')) {
      $('#monitorAverageMoisture').innerHTML =
        `${average}<span>%</span>`;
    }

    // Perbarui status rata-rata
    if ($('#monitorMoistureStatus')) {
      $('#monitorMoistureStatus').textContent =
        `${statusText} · Calibrated demo`;

      $('#monitorMoistureStatus').className =
        `stat-sub ${
          statusText === 'Within target range'
            ? 'good-text'
            : 'warning-text'
        }`;
    }

    // Perbarui informasi sensor DHT
    if ($('#monitorDhtType')) {
      $('#monitorDhtType').textContent = dht;
    }

    // Perbarui interval pembacaan
    if ($('#monitorIntervalBadge')) {
      $('#monitorIntervalBadge').textContent =
        `SIMULATED · ${interval}s`;
    }

    // Perbarui pembacaan setiap zona
    $$('.monitor-zone-row').forEach((row, index) => {
      const raw = latestSensor && index === 0 ? latestSensor.soil : Number(row.dataset.moisture || 0);
      const value = Math.max(0, Math.min(100, raw + offset));

      // Kolom kelembapan tanah
      const moistureCell = row.children[1];

      if (moistureCell) {
        const strong = moistureCell.querySelector('strong');
        const bar = moistureCell.querySelector('.table-bar span');

        if (strong) strong.textContent = `${value}%`;
        if (bar) bar.style.width = `${value}%`;
      }

      // Kolom status
      const statusCell = row.children[4];

      if (statusCell) {
        let label = 'Healthy';
        let cls = 'healthy';

        if (value < min) {
          label = 'Needs water';
          cls = 'warning';
        } else if (value > max) {
          label = 'Above target';
          cls = 'warning';
        }

        statusCell.innerHTML =
          `<span class="table-status ${cls}">${label}</span>`;
      }
    });

    // Keterangan konfigurasi aktif
    const intro = $('#page-monitoring .intro');

    if (intro) {
      intro.textContent = latestSensor
        ? `Data live dari ESP32 · ${dht}, interval ${interval} detik. Zona pertama memakai sensor fisik; zona lain masih data demo. Kalibrasi tanah ${offset >= 0 ? '+' : ''}${offset}%.`
        : `Monitoring demo · ${dht}, interval ${interval} detik. Kalibrasi tanah ${offset >= 0 ? '+' : ''}${offset}%. Data belum berasal dari perangkat fisik.`;
    }
  }

  // Jalankan kembali setelah pengaturan disimpan
  $('#saveSettings')?.addEventListener('click', () => {
    try {
      const saved = JSON.parse(
        localStorage.getItem('smartIrrigationSettings') || '{}'
      );

      updateMonitoringFromSettings({
        ...settingsDefaults,
        ...saved
      });
    } catch (error) {
      console.error('Gagal membaca pengaturan:', error);
    }
  });

  // Jalankan kembali setelah pengaturan di-reset
  $('#resetSettings')?.addEventListener('click', () => {
    updateMonitoringFromSettings(settingsDefaults);
  });

  // Terapkan konfigurasi tersimpan saat dashboard dibuka
  let initialSettings = {};

  try {
    initialSettings = JSON.parse(
      localStorage.getItem('smartIrrigationSettings') || '{}'
    );
  } catch (error) {
    console.error('Gagal membaca konfigurasi:', error);
  }

  updateMonitoringFromSettings({
    ...settingsDefaults,
    ...initialSettings
  });


  // ==========================================
  // STAGE 3: GATEWAY -> DASHBOARD WEBSOCKET
  // ==========================================
  function setGatewayBadge(label, online) {
    const badge = $('#gatewayStatus') || $('#connectionStatus');
    if (badge) {
      badge.textContent = label;
      badge.classList.toggle('online', Boolean(online));
      badge.classList.toggle('offline', !online);
    }
  }

  function setTextIfExists(selector, value) {
    const el = $(selector);
    if (el) el.textContent = value;
  }

  function applyLiveSensor(data) {
    if (typeof data.soil !== 'number') return;
    latestSensor = {
      soil: Math.max(0, Math.min(100, data.soil)),
      temp: typeof data.temp === 'number' ? data.temp : null,
      hum: typeof data.hum === 'number' ? data.hum : null,
      waterLevel: data.waterLevel || 'UNKNOWN',
      pump: data.pump === 1 ? 1 : data.pump === 0 ? 0 : null
    };

    let settings = { ...settingsDefaults };
    try {
      settings = { ...settings, ...JSON.parse(localStorage.getItem('smartIrrigationSettings') || '{}') };
    } catch {}
    updateMonitoringFromSettings(settings);

    setTextIfExists('#overviewTemperature', latestSensor.temp === null ? '--' : `${latestSensor.temp.toFixed(1)}°C`);
    setTextIfExists('#overviewHumidity', latestSensor.hum === null ? '--' : `${latestSensor.hum.toFixed(0)}%`);
    setTextIfExists('#monitorTemperature', latestSensor.temp === null ? '--' : `${latestSensor.temp.toFixed(1)}°C`);
    setTextIfExists('#monitorHumidity', latestSensor.hum === null ? '--' : `${latestSensor.hum.toFixed(0)}%`);
    setTextIfExists('#monitorDhtReading', latestSensor.temp === null ? '--' : `${latestSensor.temp.toFixed(1)}°C`);
    setTextIfExists('#monitorDhtHumidity', latestSensor.hum === null ? '--' : `${latestSensor.hum.toFixed(0)}% RH`);

    [moistureChart, monitorChart].forEach(chart => {
      if (!chart) return;
      const values = chart.data.datasets[0].data.slice();
      if (values.length) values[values.length - 1] = latestSensor.soil;
      chart.data.datasets[0].data = values;
      chart.update('none');
    });

    if (latestSensor.pump !== null) updatePump(latestSensor.pump === 1);
    setGatewayBadge('ESP32 Connected', true);
  }

  function connectGatewayWebSocket() {
    if (!('WebSocket' in window)) {
      setGatewayBadge('WebSocket unsupported', false);
      return;
    }
    try {
      gatewaySocket = new WebSocket(GATEWAY_WS_URL);
      gatewaySocket.addEventListener('open', () => {
        gatewayConnected = true;
        setGatewayBadge('Gateway Connected', true);
      });
      gatewaySocket.addEventListener('message', event => {
        let message;
        try { message = JSON.parse(event.data); }
        catch { console.warn('[WS] Pesan bukan JSON:', event.data); return; }

        if (message.type === 'sensor') applyLiveSensor(message);
        else if (message.type === 'device') {
          setGatewayBadge(message.online === false ? 'ESP32 Offline' : 'ESP32 Connected', message.online !== false);
        } else if (message.type === 'ack') {
          if (message.pump === 0 || message.pump === 1) updatePump(message.pump === 1);
          toast(message.status === 'success' ? 'Perintah pompa diterima ESP32.' : 'Perintah pompa gagal.');
        } else if (message.type === 'error') {
          toast(`ESP32: ${message.message || 'Terjadi kesalahan.'}`);
        }
      });
      gatewaySocket.addEventListener('close', () => {
        gatewayConnected = false;
        setGatewayBadge('Gateway Disconnected', false);
      });
      gatewaySocket.addEventListener('error', () => {
        gatewayConnected = false;
        setGatewayBadge('Gateway Connection Error', false);
      });
    } catch (error) {
      console.error('[WS] Gagal menghubungkan Gateway:', error);
      setGatewayBadge('Gateway Connection Error', false);
    }
  }

  function sendPumpCommand(on) {
    if (!gatewaySocket || gatewaySocket.readyState !== WebSocket.OPEN) {
      toast('Gateway belum terhubung. Perintah pompa tidak dikirim.');
      return false;
    }
    gatewaySocket.send(JSON.stringify({
      type: 'command',
      to: 'esp32-01',
      cmd: on ? 'PUMP_ON' : 'PUMP_OFF',
      requestId: `pump-${Date.now()}`
    }));
    return true;
  }

  // Saat Gateway aktif, tombol pompa mengirim perintah ke ESP32.
  const liveTogglePump = () => {
    if (!gatewayConnected) {
      toast('Gateway belum terhubung. Pompa fisik tidak dapat dikendalikan.');
      return;
    }
    const nextState = !pumpOn;
    if (sendPumpCommand(nextState)) toast(`Perintah ${nextState ? 'PUMP_ON' : 'PUMP_OFF'} dikirim ke ESP32. Menunggu ACK.`);
  };

  // Lingkaran power menjadi satu-satunya kontrol utama pompa.
  const pumpVisual = $('#pumpVisual');
  if (pumpVisual) {
    pumpVisual.setAttribute('role', 'button');
    pumpVisual.setAttribute('tabindex', '0');
    pumpVisual.setAttribute('aria-label', pumpOn ? 'Matikan pompa' : 'Nyalakan pompa');
    pumpVisual.addEventListener('click', liveTogglePump);
    pumpVisual.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        liveTogglePump();
      }
    });
  }
  $('#pumpToggle')?.removeEventListener('click', togglePump);
  $('#overviewPumpToggle')?.removeEventListener('click', togglePump);
  $('#overviewPumpToggle')?.addEventListener('click', liveTogglePump);

  connectGatewayWebSocket();


  const savedHash = window.location.hash.replace('#','');
  navigate(pageNames[savedHash] ? savedHash : 'dashboard');
  initCharts();
})();
 