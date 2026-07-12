(function () {
  // @ts-ignore
  const vscode = acquireVsCodeApi();

  // Current view mode
  var viewMode = 'detailed';

  // Process name -> fixed color mapping
  const PROC_COLORS = {
    ollama: '#4ade80',
    node: '#22d3ee',
    claude: '#f97316',
    cloudcode_cli: '#f97316',
    Finder: '#60a5fa',
    Spotlight: '#fbbf24',
    corespotlightd: '#fbbf24',
    iTerm2: '#a78bfa',
    Safari: '#38bdf8',
    WindowServer: '#fb7185',
    kernel_task: '#e879f9',
  };
  const FALLBACK_COLORS = ['#34d399', '#67e8f9', '#c084fc', '#fca5a1', '#fde68a'];
  var colorIndex = 0;
  var dynamicColorMap = {};

  // Compact view color scheme (matches icon)
  const COMPACT_COLORS = {
    cpu: { gradient: 'linear-gradient(90deg, #4ade80, #22c55e)', solid: '#4ade80' },
    gpu: { gradient: 'linear-gradient(90deg, #22d3ee, #06b6d4)', solid: '#22d3ee' },
    mem: { gradient: 'linear-gradient(90deg, #fbbf24, #f59e0b)', solid: '#fbbf24', cache: '#b8860b' },
    disk: { gradient: 'linear-gradient(90deg, #a78bfa, #8b5cf6)', solid: '#a78bfa' },
  };

  function getProcColor(name) {
    if (PROC_COLORS[name]) { return PROC_COLORS[name]; }
    if (!dynamicColorMap[name]) {
      dynamicColorMap[name] = FALLBACK_COLORS[colorIndex % FALLBACK_COLORS.length];
      colorIndex++;
    }
    return dynamicColorMap[name];
  }

  function formatUptime(ms) {
    var days = Math.floor(ms / 86400000);
    var hours = Math.floor((ms % 86400000) / 3600000);
    var minutes = Math.floor((ms % 3600000) / 60000);
    if (days > 0) { return days + 'd ' + hours + 'h'; }
    return hours + 'h ' + minutes + 'm';
  }

  // ===== DOM helpers (no inline style attributes) =====

  function el(tag, className) {
    var e = document.createElement(tag);
    if (className) { e.className = className; }
    return e;
  }

  function setText(id, text) {
    var e = document.getElementById(id);
    if (e) { e.textContent = text; }
  }

  function setBarWidth(id, percent) {
    var e = document.getElementById(id);
    if (e) { e.style.width = percent + '%'; }
  }

  function applyThreshold(id, value) {
    var e = document.getElementById(id);
    if (!e) { return; }
    e.classList.remove('mp-metric--warning', 'mp-metric--critical');
    if (value > 95) { e.classList.add('mp-metric--critical'); }
    else if (value > 80) { e.classList.add('mp-metric--warning'); }
  }

  /** Create a process row DOM node */
  function createProcRow(label, value, color) {
    var row = el('div', 'mp-proc');

    var nameSpan = el('span', 'mp-proc__name');
    var dot = el('span', 'mp-proc__dot');
    dot.style.backgroundColor = color;
    var nameText = el('span');
    nameText.style.color = color;
    nameText.textContent = label;
    nameSpan.appendChild(dot);
    nameSpan.appendChild(nameText);

    var valSpan = el('span', 'mp-proc__value');
    valSpan.style.color = color;
    valSpan.textContent = value;

    row.appendChild(nameSpan);
    row.appendChild(valSpan);
    return row;
  }

  /** Create a tooltip row DOM node */
  function createTooltipRow(name, stat1, stat2, color) {
    var row = el('div', 'mp-tooltip__row');

    var nameSpan = el('span', 'mp-tooltip__name');
    var dot = el('span', 'mp-proc__dot');
    dot.style.backgroundColor = color;
    var nameText = el('span');
    nameText.style.color = color;
    nameText.textContent = name;
    nameSpan.appendChild(dot);
    nameSpan.appendChild(nameText);

    var stats = el('span', 'mp-tooltip__stats');
    var mb = el('span', 'mp-tooltip__mb');
    mb.style.color = color;
    mb.textContent = stat1;
    var pct = el('span', 'mp-tooltip__pct');
    pct.style.color = color;
    pct.textContent = stat2;
    stats.appendChild(mb);
    stats.appendChild(pct);

    row.appendChild(nameSpan);
    row.appendChild(stats);
    return row;
  }

  /** Create a tooltip header DOM node */
  function createTooltipHeader(left, right) {
    var header = el('div', 'mp-tooltip__header');
    var l = el('span');
    l.textContent = left;
    var r = el('span');
    r.textContent = right;
    header.appendChild(l);
    header.appendChild(r);
    return header;
  }

  /** Create a memory bar segment DOM node */
  function createBarSeg(widthPct, color) {
    var seg = el('div', 'mp-bar-seg');
    seg.style.width = widthPct + '%';
    seg.style.backgroundColor = color;
    seg.style.boxShadow = '0 0 6px ' + color + '40';
    return seg;
  }

  /** Replace all children of a container */
  function replaceChildren(container, children) {
    container.textContent = '';
    for (var i = 0; i < children.length; i++) {
      container.appendChild(children[i]);
    }
  }

  // ===== View mode switching =====

  function setViewMode(mode) {
    viewMode = mode;
    var detailed = document.querySelector('.mp-detailed');
    var compact = document.querySelector('.mp-compact');
    if (detailed) { detailed.style.display = mode === 'detailed' ? '' : 'none'; }
    if (compact) { compact.style.display = mode === 'compact' ? '' : 'none'; }
  }

  // ===== Compact view update =====

  function formatMB(mb) {
    if (mb >= 1024) { return (mb / 1024).toFixed(1) + 'G'; }
    return Math.round(mb) + 'M';
  }

  function updateCompactRow(id, percent, colorKey, pctText, valText, rightText) {
    var row = document.getElementById(id);
    if (!row) { return; }
    var fill = row.querySelector('.mp-compact__bar-fill:not(.mp-compact__bar-cache)');
    var colors = COMPACT_COLORS[colorKey];
    if (fill) {
      fill.style.width = Math.round(percent) + '%';
      fill.style.background = colors.gradient;
      fill.style.boxShadow = '0 0 8px ' + colors.solid + '60';
    }
    // Inner labels: pct (fixed width) + val
    var pctEl = row.querySelector('.mp-compact__bar-pct');
    var valEl = row.querySelector('.mp-compact__bar-val');
    var innerRight = row.querySelector('.mp-compact__bar-inner-right');
    if (pctEl) { pctEl.textContent = pctText || ''; }
    if (valEl) { valEl.textContent = valText || ''; }
    if (innerRight) { innerRight.textContent = rightText || ''; }
    // Label color
    var label = row.querySelector('.mp-compact__label');
    if (label) { label.style.color = colors.solid; }
  }

  function updateCompact(data) {
    // CPU: total load across all cores (htop style)
    var nCores = data.cpuCores ? data.cpuCores.length : 1;
    var cpuTotal = Math.round(data.cpu * nCores / 100);
    var cpuMax = nCores * 100;
    updateCompactRow('mpc-cpu', data.cpu, 'cpu',
      cpuTotal + '%', '', cpuMax + '%');

    // MEM: used + cached segments
    var mem = data.memory;
    var usedPct = mem.totalMB > 0 ? (mem.usedMB / mem.totalMB) * 100 : mem.percent;
    var cachedPct = mem.totalMB > 0 ? (mem.cachedMB / mem.totalMB) * 100 : 0;
    updateCompactRow('mpc-mem', usedPct, 'mem',
      Math.round(usedPct) + '%', formatMB(mem.usedMB), formatMB(mem.totalMB));
    // Cache segment
    var memRow = document.getElementById('mpc-mem');
    if (memRow) {
      var cacheFill = memRow.querySelector('.mp-compact__bar-cache');
      if (cacheFill && mem.cachedMB > 0) {
        cacheFill.style.width = Math.round(cachedPct) + '%';
        cacheFill.style.background = COMPACT_COLORS.mem.cache;
        cacheFill.style.opacity = '0.5';
        cacheFill.style.display = '';
      } else if (cacheFill) {
        cacheFill.style.display = 'none';
      }
    }

    // DISK: left=used, right=total
    var disk = data.disk;
    updateCompactRow('mpc-disk', disk.percent, 'disk',
      Math.round(disk.percent) + '%', disk.used, disk.total);

    // GPU row visibility
    var gpuRow = document.getElementById('mpc-gpu');
    if (gpuRow) {
      if (data.gpu === null && !data.ollama) {
        gpuRow.style.display = 'none';
      } else {
        gpuRow.style.display = '';
        var gpuPct = Math.round(data.gpu || 0) + '%';
        var gpuVal = data.gpuVramUsedMB != null ? formatMB(data.gpuVramUsedMB) : '';
        var gpuRight = '';
        if (data.gpuVramGB) {
          gpuRight = data.platform === 'darwin'
            ? 'shared ' + data.gpuVramGB + 'G'
            : data.gpuVramGB + 'G';
        }
        updateCompactRow('mpc-gpu', data.gpu || 0, 'gpu', gpuPct, gpuVal, gpuRight);
      }
    }

    setText('mp-last-update', new Date().toLocaleTimeString());
  }

  // ===== Main update logic (detailed view) =====

  function updateDetailed(data) {
    // CPU
    setText('mp-cpu-value', Math.round(data.cpu) + '%');
    setBarWidth('mp-cpu-bar', data.cpu);

    // Per-core CPU
    var coresEl = document.getElementById('mp-cpu-cores');
    if (coresEl && data.cpuCores && data.cpuCores.length > 0) {
      var coreNodes = data.cpuCores.map(function (c) {
        var pct = Math.round(c.usage);
        var color = c.core < 4 ? '#4ade80' : '#22d3ee';

        var col = el('div', 'mp-cpu-core');
        var bar = el('div', 'mp-cpu-core__bar');
        var fill = el('div', 'mp-cpu-core__fill');
        fill.style.height = Math.max(pct, 2) + '%';
        fill.style.backgroundColor = color;
        fill.style.boxShadow = '0 0 4px ' + color + '40';
        bar.appendChild(fill);

        var val = el('div', 'mp-cpu-core__val');
        val.style.color = color;
        val.textContent = String(pct);

        col.appendChild(bar);
        col.appendChild(val);
        return col;
      });
      replaceChildren(coresEl, coreNodes);
    }

    // GPU
    var gpuSection = document.getElementById('mp-gpu-section');
    if (gpuSection) {
      if (data.gpu === null && !data.ollama) {
        gpuSection.classList.add('mp-metric--hidden');
      } else {
        gpuSection.classList.remove('mp-metric--hidden');
        setText('mp-gpu-value', data.gpu !== null ? Math.round(data.gpu) + '%' : '--');
        setBarWidth('mp-gpu-bar', data.gpu || 0);

        var gpuBreakdown = document.getElementById('mp-gpu-breakdown');
        var gpuTooltip = document.getElementById('mp-gpu-tooltip');
        var ollamaRunning = (data.ollama && data.ollama.models) || [];
        var ollamaInstalled = ((data.ollama && data.ollama.installed) || [])
          .slice().sort(function (a, b) { return b.sizeGB - a.sizeGB; });
        var runningNames = new Set(ollamaRunning.map(function (m) { return m.model; }));

        if (gpuBreakdown) {
          if (ollamaInstalled.length > 0) {
            var rows = ollamaInstalled.slice(0, 3).map(function (m) {
              var active = runningNames.has(m.model);
              var color = active ? '#fff' : '#ddd';
              var label = m.parameterSize ? m.model + ' (' + m.parameterSize + ')' : m.model;
              return createProcRow(label, m.sizeGB + 'GB', color);
            });
            replaceChildren(gpuBreakdown, rows);
          } else {
            gpuBreakdown.textContent = '';
          }
        }

        if (gpuTooltip) {
          if (ollamaInstalled.length > 0) {
            var nodes = [createTooltipHeader('Ollama Models', ollamaInstalled.length + ' installed')];
            ollamaInstalled.forEach(function (m) {
              var active = runningNames.has(m.model);
              var color = active ? '#fff' : '#ddd';
              var label = m.parameterSize ? m.model + ' (' + m.parameterSize + ')' : m.model;
              var status = active ? 'running' : 'idle';
              nodes.push(createTooltipRow(label, m.sizeGB + 'GB', status, color));
            });
            replaceChildren(gpuTooltip, nodes);
          } else {
            gpuTooltip.textContent = '';
          }
        }
      }
    }

    // Memory
    var mem = data.memory;
    setText('mp-mem-value', Math.round(mem.percent) + '%');
    var etcColor = '#aaa';

    // Stacked bar
    var barEl = document.getElementById('mp-mem-bar');
    if (barEl) {
      var segs = mem.top.map(function (t) {
        return createBarSeg(t.percent, getProcColor(t.name));
      });
      segs.push(createBarSeg(mem.etc.percent, etcColor));
      replaceChildren(barEl, segs);
    }

    // Memory breakdown overlay
    var memBreakdown = document.getElementById('mp-mem-breakdown');
    if (memBreakdown) {
      var procNodes = mem.top.map(function (t) {
        var c = getProcColor(t.name);
        return createProcRow(t.name, t.mb + 'MB ' + Math.round(t.percent) + '%', c);
      });
      procNodes.push(createProcRow('etc', mem.etc.mb + 'MB ' + Math.round(mem.etc.percent) + '%', etcColor));
      replaceChildren(memBreakdown, procNodes);
    }

    // Memory tooltip
    var memTooltip = document.getElementById('mp-mem-tooltip');
    if (memTooltip) {
      var allProcs = mem.all || mem.top;
      var ttNodes = [createTooltipHeader('Process Memory', Math.round(mem.percent) + '% / ' + mem.totalMB + 'MB')];
      allProcs.forEach(function (t) {
        ttNodes.push(createTooltipRow(t.name, t.mb + 'MB', Math.round(t.percent) + '%', getProcColor(t.name)));
      });
      ttNodes.push(createTooltipRow('etc', mem.etc.mb + 'MB', Math.round(mem.etc.percent) + '%', etcColor));
      replaceChildren(memTooltip, ttNodes);
    }

    // Disk
    var disk = data.disk;
    setText('mp-disk-value', Math.round(disk.percent) + '%');
    setBarWidth('mp-disk-bar', disk.percent);
    var diskBreakdown = document.getElementById('mp-disk-breakdown');
    if (diskBreakdown) {
      var dc = '#ddd';
      var la = data.loadAvg || [0, 0, 0];
      replaceChildren(diskBreakdown, [
        createProcRow('IO', disk.ioReadMBs + ' MB/s', dc),
        createProcRow(disk.used + ' / ' + disk.total, 'avail ' + disk.avail, dc),
        createProcRow('Load', la[0].toFixed(1) + ' ' + la[1].toFixed(1) + ' ' + la[2].toFixed(1), dc),
      ]);
    }

    // Last update timestamp
    setText('mp-last-update', new Date().toLocaleTimeString());

    // Apply warning/critical threshold classes
    applyThreshold('mp-cpu-section', data.cpu);
    applyThreshold('mp-mem-section', mem.percent);
    applyThreshold('mp-disk-section', disk.percent);
  }

  // ===== Dispatch to current view =====

  function updateHeader(data) {
    // Chip name (shared across views)
    setText('mp-chip-name', data.chipName || '--');
    // Uptime with pulse indicator
    var uptimeEl = document.getElementById('mp-uptime');
    if (uptimeEl) {
      uptimeEl.textContent = '';
      var pulse = el('span', 'mp-pulse');
      uptimeEl.appendChild(pulse);
      uptimeEl.appendChild(document.createTextNode(formatUptime(data.uptime)));
    }
  }

  function updateDashboard(data) {
    updateHeader(data);
    if (viewMode === 'compact') {
      updateCompact(data);
    } else {
      updateDetailed(data);
    }
  }

  // Listen for messages from extension host
  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (msg.type === 'metricsUpdate') {
      updateDashboard(msg.data);
    } else if (msg.type === 'viewModeChange') {
      setViewMode(msg.mode);
    }
  });

  // Toggle button
  var toggleBtn = document.getElementById('mp-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      vscode.postMessage({ type: 'toggleViewMode' });
    });
  }

  // Notify extension that webview is ready
  vscode.postMessage({ type: 'ready' });
})();
