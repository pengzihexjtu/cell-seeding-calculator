/**
 * 细胞铺板稀释计算器 - UI 交互与状态管理
 */
(function () {
  'use strict';

  const Calc = window.CellCalculator;
  if (!Calc) return;

  const STORAGE_KEY = 'cell_seeding_calc_state_v1';
  const THEME_KEY = 'cell_seeding_calc_theme_v1';

  // 应用状态
  const state = {
    plateType: 96,
    quads: ['', '', '', ''],
    cellsPerWell: 5000,
    wells: 96,
    volumePerWellMl: 0.1,
    countDilution: 1,
    overagePercent: 10,
    stockVolumeMl: ''
  };

  let latestResult = null;
  let copyTimer = null;

  // DOM 引用
  const els = {
    plateButtons: Array.from(document.querySelectorAll('.plate-option')),
    quadInputs: [
      document.getElementById('quad1'),
      document.getElementById('quad2'),
      document.getElementById('quad3'),
      document.getElementById('quad4')
    ],
    countSummaryBadge: document.getElementById('countSummaryBadge'),
    countDilutionChips: document.getElementById('countDilutionChips'),
    customCountDilution: document.getElementById('customCountDilution'),

    cellsPerWell: document.getElementById('cellsPerWell'),
    targetReadableHint: document.getElementById('targetReadableHint'),
    presetsLabel: document.getElementById('presetsLabel'),
    cellsPresets: document.getElementById('cellsPresets'),

    advancedBrief: document.getElementById('advancedBrief'),
    wellCountHint: document.getElementById('wellCountHint'),
    wellCount: document.getElementById('wellCount'),
    btnWellMinus: document.getElementById('btnWellMinus'),
    btnWellPlus: document.getElementById('btnWellPlus'),
    wellCountPresets: document.getElementById('wellCountPresets'),
    volumePerWell: document.getElementById('volumePerWell'),
    volumePresets: document.getElementById('volumePresets'),
    overageChips: document.getElementById('overageChips'),
    stockVolume: document.getElementById('stockVolume'),

    resultSection: document.getElementById('resultSection'),
    emptyState: document.getElementById('emptyState'),
    resultContent: document.getElementById('resultContent'),

    metricStockConc: document.getElementById('metricStockConc'),
    metricStockSub: document.getElementById('metricStockSub'),
    metricTargetConc: document.getElementById('metricTargetConc'),
    metricDilutionFactor: document.getElementById('metricDilutionFactor'),
    metricTotalVol: document.getElementById('metricTotalVol'),
    metricTotalVolSub: document.getElementById('metricTotalVolSub'),
    metricTotalCells: document.getElementById('metricTotalCells'),
    metricPlateSummary: document.getElementById('metricPlateSummary'),

    alertsContainer: document.getElementById('alertsContainer'),
    strategyBadge: document.getElementById('strategyBadge'),
    protocolTitle: document.getElementById('protocolTitle'),
    protocolReason: document.getElementById('protocolReason'),
    protocolSteps: document.getElementById('protocolSteps'),
    alternativeNote: document.getElementById('alternativeNote'),
    consumableSummary: document.getElementById('consumableSummary'),

    btnCopyProtocol: document.getElementById('btnCopyProtocol'),
    copyBtnText: document.getElementById('copyBtnText'),
    btnReset: document.getElementById('btnReset'),
    btnLoadDemo: document.getElementById('btnLoadDemo'),
    btnTheme: document.getElementById('btnTheme'),
    themeIconSun: document.getElementById('themeIconSun'),
    themeIconMoon: document.getElementById('themeIconMoon'),

    mobileStickyBar: document.getElementById('mobileStickyBar'),
    stickyStrategy: document.getElementById('stickyStrategy'),
    stickyHeadline: document.getElementById('stickyHeadline'),
    btnJumpResult: document.getElementById('btnJumpResult')
  };

  /* ======================== 初始化与主题 ======================== */

  function init() {
    initTheme();
    loadState();
    bindEvents();
    syncInputsFromState();
    renderPlateDependentPresets();
    recalculateAndRender();
    setupStickyObserver();
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (_) {}
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const isDark = theme === 'dark';
    els.themeIconSun.classList.toggle('hidden', !isDark);
    els.themeIconMoon.classList.toggle('hidden', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0b121b' : '#f3f7fa');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Calc.PLATE_SPECS[parsed.plateType]) {
        state.plateType = Number(parsed.plateType);
        state.quads = Array.isArray(parsed.quads) ? parsed.quads.slice(0, 4) : ['', '', '', ''];
        state.cellsPerWell = parsed.cellsPerWell || Calc.PLATE_SPECS[state.plateType].defaultCellsPerWell;
        state.wells = parsed.wells || Calc.PLATE_SPECS[state.plateType].defaultWells;
        state.volumePerWellMl =
          parsed.volumePerWellMl || Calc.PLATE_SPECS[state.plateType].defaultVolumeMl;
        state.countDilution = Number(parsed.countDilution) >= 1 ? Number(parsed.countDilution) : 1;
        state.overagePercent =
          Number.isFinite(Number(parsed.overagePercent)) ? Number(parsed.overagePercent) : 10;
        state.stockVolumeMl = parsed.stockVolumeMl ?? '';
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  /* ======================== 事件绑定 ======================== */

  function bindEvents() {
    // 主题切换
    els.btnTheme.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // 重置计数（保留孔板规格与偏好，清空四个角细胞数方便测下一管）
    els.btnReset.addEventListener('click', () => {
      state.quads = ['', '', '', ''];
      state.stockVolumeMl = '';
      syncInputsFromState();
      recalculateAndRender();
      saveState();
      els.quadInputs[0].focus();
    });

    // 填入示例数据体验
    els.btnLoadDemo.addEventListener('click', () => {
      const demoMap = {
        6: { quads: ['62', '58', '65', '61'], cells: 200000 },
        12: { quads: ['78', '84', '81', '77'], cells: 100000 },
        24: { quads: ['92', '88', '95', '91'], cells: 50000 },
        96: { quads: ['84', '79', '86', '83'], cells: 5000 }
      };
      const demo = demoMap[state.plateType] || demoMap[96];
      state.quads = [...demo.quads];
      state.cellsPerWell = demo.cells;
      syncInputsFromState();
      renderPlateDependentPresets();
      recalculateAndRender();
      saveState();
    });

    // 孔板选择
    els.plateButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPlate = Number(btn.dataset.plate);
        if (!Calc.PLATE_SPECS[nextPlate]) return;
        const spec = Calc.PLATE_SPECS[nextPlate];

        state.plateType = nextPlate;
        state.wells = spec.defaultWells;
        state.volumePerWellMl = spec.defaultVolumeMl;
        state.cellsPerWell = spec.defaultCellsPerWell;

        syncInputsFromState();
        renderPlateDependentPresets();
        recalculateAndRender();
        saveState();
      });
    });

    // 四个角细胞数输入 + 回车自动跳转下一格
    els.quadInputs.forEach((input, index) => {
      input.addEventListener('input', () => {
        // 阻止负数
        if (Number(input.value) < 0) input.value = '0';
        state.quads[index] = input.value;
        recalculateAndRender();
        saveState();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (index < 3) {
            els.quadInputs[index + 1].focus();
            els.quadInputs[index + 1].select();
          } else {
            els.cellsPerWell.focus();
            els.cellsPerWell.select();
          }
        }
      });

      input.addEventListener('focus', () => {
        // 方便移动端点击直接覆写旧值
        if (input.value) {
          setTimeout(() => input.select(), 0);
        }
      });
    });

    // 计数前预稀释快捷芯片
    els.countDilutionChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.countDilution = Number(btn.dataset.val) || 1;
      els.customCountDilution.value = state.countDilution;
      updateChipActive(els.countDilutionChips, state.countDilution);
      recalculateAndRender();
      saveState();
    });

    els.customCountDilution.addEventListener('input', () => {
      const val = Number(els.customCountDilution.value);
      if (val >= 1) {
        state.countDilution = val;
        updateChipActive(els.countDilutionChips, val);
        recalculateAndRender();
        saveState();
      }
    });

    // 每孔目标细胞数
    els.cellsPerWell.addEventListener('input', () => {
      state.cellsPerWell = els.cellsPerWell.value === '' ? '' : Number(els.cellsPerWell.value);
      updateChipActive(els.cellsPresets, state.cellsPerWell);
      recalculateAndRender();
      saveState();
    });

    // 铺板孔数（支持手输与步进器）
    const applyWells = (nextVal) => {
      const clamped = Math.max(1, Math.min(1000, Math.round(nextVal)));
      state.wells = clamped;
      els.wellCount.value = clamped;
      updateChipActive(els.wellCountPresets, state.wells);
      recalculateAndRender();
      saveState();
    };

    els.wellCount.addEventListener('input', () => {
      const val = Number(els.wellCount.value);
      if (val > 0) {
        state.wells = Math.min(1000, Math.round(val));
        updateChipActive(els.wellCountPresets, state.wells);
        recalculateAndRender();
        saveState();
      }
    });

    els.wellCount.addEventListener('blur', () => {
      const val = Number(els.wellCount.value);
      if (!Number.isFinite(val) || val < 1) {
        applyWells(state.wells || Calc.PLATE_SPECS[state.plateType].defaultWells);
      } else {
        applyWells(val);
      }
    });

    els.wellCount.addEventListener('focus', () => {
      if (els.wellCount.value) {
        setTimeout(() => els.wellCount.select(), 0);
      }
    });

    els.btnWellMinus.addEventListener('click', () => {
      applyWells((Number(state.wells) || 1) - 1);
    });

    els.btnWellPlus.addEventListener('click', () => {
      applyWells((Number(state.wells) || 1) + 1);
    });

    // 进阶参数：单孔体积
    els.volumePerWell.addEventListener('input', () => {
      const val = Number(els.volumePerWell.value);
      if (val > 0) {
        state.volumePerWellMl = val;
        updateChipActive(els.volumePresets, state.volumePerWellMl);
        recalculateAndRender();
        saveState();
      }
    });

    // 进阶参数：损耗余量
    els.overageChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.overagePercent = Number(btn.dataset.val);
      updateChipActive(els.overageChips, state.overagePercent);
      recalculateAndRender();
      saveState();
    });

    // 进阶参数：原液体积
    els.stockVolume.addEventListener('input', () => {
      state.stockVolumeMl = els.stockVolume.value;
      recalculateAndRender();
      saveState();
    });

    // 复制稀释方案
    els.btnCopyProtocol.addEventListener('click', copyProtocolToClipboard);

    // 移动端跳转查看结果
    els.btnJumpResult.addEventListener('click', () => {
      els.resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ======================== 界面同步 ======================== */

  function syncInputsFromState() {
    els.plateButtons.forEach((btn) => {
      const active = Number(btn.dataset.plate) === state.plateType;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    els.quadInputs.forEach((input, idx) => {
      input.value = state.quads[idx] ?? '';
    });

    els.cellsPerWell.value = state.cellsPerWell === '' ? '' : state.cellsPerWell;
    els.wellCount.value = state.wells;
    els.volumePerWell.value = state.volumePerWellMl;
    els.customCountDilution.value = state.countDilution;
    els.stockVolume.value = state.stockVolumeMl ?? '';

    updateChipActive(els.countDilutionChips, state.countDilution);
    updateChipActive(els.overageChips, state.overagePercent);
  }

  function renderPlateDependentPresets() {
    const spec = Calc.PLATE_SPECS[state.plateType];
    els.presetsLabel.textContent = `${spec.name}常用每孔细胞数：`;

    // 1. 每孔细胞数预设
    els.cellsPresets.innerHTML = '';
    spec.cellsPresets.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.val = preset.value;
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        state.cellsPerWell = preset.value;
        els.cellsPerWell.value = preset.value;
        updateChipActive(els.cellsPresets, preset.value);
        recalculateAndRender();
        saveState();
      });
      els.cellsPresets.appendChild(btn);
    });
    updateChipActive(els.cellsPresets, state.cellsPerWell);

    // 2. 孔数快捷预设
    els.wellCountPresets.innerHTML = '';
    spec.wellPresets.forEach((w) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.val = w;
      if (w === 60 && spec.id === 96) {
        btn.textContent = '60孔 (去边缘)';
      } else if (w === spec.defaultWells) {
        btn.textContent = `${w}孔 (整板)`;
      } else {
        btn.textContent = `${w} 孔`;
      }
      btn.addEventListener('click', () => {
        state.wells = w;
        els.wellCount.value = w;
        updateChipActive(els.wellCountPresets, w);
        recalculateAndRender();
        saveState();
      });
      els.wellCountPresets.appendChild(btn);
    });
    updateChipActive(els.wellCountPresets, state.wells);

    // 3. 单孔体积快捷预设
    els.volumePresets.innerHTML = '';
    spec.volumePresetsMl.forEach((vol) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.val = vol;
      btn.textContent = Calc.formatVolume(vol);
      btn.addEventListener('click', () => {
        state.volumePerWellMl = vol;
        els.volumePerWell.value = vol;
        updateChipActive(els.volumePresets, vol);
        recalculateAndRender();
        saveState();
      });
      els.volumePresets.appendChild(btn);
    });
    updateChipActive(els.volumePresets, state.volumePerWellMl);
  }

  function updateChipActive(container, currentVal) {
    const chips = container.querySelectorAll('.chip');
    chips.forEach((chip) => {
      const match = Number(chip.dataset.val) === Number(currentVal);
      chip.classList.toggle('active', match);
    });
  }

  /* ======================== 核心计算与渲染 ======================== */

  function recalculateAndRender() {
    // 更新辅助提示
    const spec = Calc.PLATE_SPECS[state.plateType];
    const netVolMl = state.wells * state.volumePerWellMl;
    const plateRatioText =
      state.wells === spec.defaultWells
        ? `整板 ${state.wells} 孔`
        : state.wells < spec.defaultWells
          ? `${state.wells}/${spec.defaultWells} 孔`
          : `${state.wells} 孔`;
    els.wellCountHint.textContent = `${plateRatioText} · 净 ${Calc.formatVolume(netVolMl)}`;
    els.advancedBrief.textContent = `${Calc.formatVolume(state.volumePerWellMl)}/孔 · +${state.overagePercent}%余量`;
    const cellsNum = Number(state.cellsPerWell);
    if (cellsNum > 0) {
      const wanHint = cellsNum >= 10000 ? ` (${Calc.roundTo(cellsNum / 10000, 2)}万)` : '';
      els.targetReadableHint.textContent = `${Calc.formatScientific(cellsNum)}${wanHint}`;
    } else {
      els.targetReadableHint.textContent = '';
    }

    // 计数摘要徽章
    const validQuads = state.quads
      .map((v) => (v === '' ? NaN : Number(v)))
      .filter((n) => Number.isFinite(n) && n >= 0);

    if (validQuads.length === 0) {
      els.countSummaryBadge.textContent = '待输入';
    } else {
      const sum = validQuads.reduce((a, b) => a + b, 0);
      const avg = Calc.roundTo(sum / validQuads.length, 1);
      els.countSummaryBadge.textContent = `总计 ${sum} · 均值 ${avg}`;
    }

    const res = Calc.calculatePlan({
      quads: state.quads,
      plateType: state.plateType,
      cellsPerWell: state.cellsPerWell,
      wells: state.wells,
      volumePerWellMl: state.volumePerWellMl,
      countDilution: state.countDilution,
      overagePercent: state.overagePercent,
      stockVolumeMl: state.stockVolumeMl
    });

    latestResult = res.ready ? res : null;

    if (!res.ready) {
      els.emptyState.classList.remove('hidden');
      els.resultContent.classList.add('hidden');
      els.mobileStickyBar.classList.add('hidden');
      return;
    }

    els.emptyState.classList.add('hidden');
    els.resultContent.classList.remove('hidden');

    renderMetrics(res);
    renderAlerts(res);
    renderProtocol(res);
    renderConsumables(res);
    updateMobileStickyBar(res);
  }

  function renderMetrics(res) {
    const { input, metrics } = res;

    els.metricStockConc.textContent = Calc.formatScientific(metrics.stockConc);
    els.metricStockSub.textContent = `cells/mL · 均值 ${Calc.roundTo(input.quadAvg, 1)}${input.countDilution > 1 ? ` × ${input.countDilution}×` : ''}`;

    els.metricTargetConc.textContent = Calc.formatScientific(metrics.targetConc);
    els.metricDilutionFactor.textContent =
      metrics.dilutionFactor < 1
        ? `需浓缩 ${Calc.roundTo(1 / metrics.dilutionFactor, 2)}×`
        : `总稀释 ${Calc.roundTo(metrics.dilutionFactor, 1)}×`;

    els.metricTotalVol.textContent = Calc.formatVolume(metrics.totalWorkingMl);
    els.metricTotalVolSub.textContent =
      input.overagePercent > 0
        ? `净需 ${Calc.formatVolume(metrics.netWorkingMl)} + ${input.overagePercent}%`
        : '不含额外余量';

    els.metricTotalCells.textContent = Calc.formatScientific(metrics.totalCellsNeeded);
    els.metricPlateSummary.textContent = `${input.plateSpec.name} · ${input.wells} 孔`;
  }

  function renderAlerts(res) {
    els.alertsContainer.innerHTML = '';
    if (!res.alerts || res.alerts.length === 0) {
      els.alertsContainer.classList.add('hidden');
      return;
    }

    els.alertsContainer.classList.remove('hidden');
    const iconMap = {
      danger: '⚠',
      warn: '!',
      info: 'i'
    };

    res.alerts.forEach((alert) => {
      const div = document.createElement('div');
      div.className = `alert-banner ${alert.level}`;
      div.innerHTML = `<span class="alert-icon" aria-hidden="true">${iconMap[alert.level] || 'i'}</span><span>${escapeHtml(alert.text)}</span>`;
      els.alertsContainer.appendChild(div);
    });
  }

  function renderProtocol(res) {
    const { protocol } = res;

    els.strategyBadge.textContent = protocol.strategyLabel;
    els.strategyBadge.className = 'strategy-pill';
    if (protocol.strategy === 'serial') els.strategyBadge.classList.add('is-serial');
    else if (protocol.strategy === 'concentrate') els.strategyBadge.classList.add('is-concentrate');
    else if (protocol.strategy === 'direct-use') els.strategyBadge.classList.add('is-direct-use');

    els.protocolTitle.textContent = protocol.title;
    els.protocolReason.textContent = protocol.reason;

    els.protocolSteps.innerHTML = '';
    protocol.steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'sop-step';

      const itemsHtml = step.items
        .map((item) => {
          let cls = 'single-action';
          if (item.kind === 'cell') cls = 'cell-liquid';
          else if (item.kind === 'media') cls = 'media-liquid';

          return `
            <div class="mix-pill ${cls}">
              <span class="mix-label">${escapeHtml(item.label)}</span>
              <strong class="mix-amount">${escapeHtml(item.amount)}</strong>
              <span class="mix-tool">${escapeHtml(item.tool)}</span>
            </div>
          `;
        })
        .join('');

      li.innerHTML = `
        <div class="sop-step-head">
          <div class="sop-step-title">
            <span class="sop-num">${idx + 1}</span>
            <span>${escapeHtml(step.title)}</span>
          </div>
          <span class="sop-vessel">${escapeHtml(step.vessel)}</span>
        </div>
        <div class="mix-grid">${itemsHtml}</div>
        <p class="sop-step-note">${step.note}</p>
      `;

      els.protocolSteps.appendChild(li);
    });

    if (protocol.alternativeNote) {
      els.alternativeNote.textContent = protocol.alternativeNote;
      els.alternativeNote.classList.remove('hidden');
    } else {
      els.alternativeNote.classList.add('hidden');
    }
  }

  function renderConsumables(res) {
    const { input, metrics } = res;
    const rows = [
      ['细胞原液总消耗', Calc.formatVolumeDetail(metrics.totalStockUsedMl)],
      ['新鲜培养基总消耗', Calc.formatVolumeDetail(metrics.totalMediaUsedMl)],
      [
        '铺板规格与体积',
        `${input.plateSpec.name} × ${input.wells} 孔（${Calc.formatVolume(input.volumePerWellMl)}/孔）`
      ],
      ['单孔实际接种量', `${Calc.formatScientific(input.cellsPerWell)} cells / 孔`]
    ];

    els.consumableSummary.innerHTML = rows
      .map(
        ([label, val]) =>
          `<div class="summary-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(val)}</strong></div>`
      )
      .join('');
  }

  function updateMobileStickyBar(res) {
    els.stickyStrategy.textContent = res.protocol.strategyLabel;
    const firstStep = res.protocol.steps[0];
    if (firstStep && firstStep.items.length >= 2) {
      els.stickyHeadline.textContent = `原液 ${firstStep.items[0].amount} + 培养基 ${firstStep.items[1].amount}`;
    } else if (firstStep && firstStep.items.length === 1) {
      els.stickyHeadline.textContent = `${firstStep.items[0].label} ${firstStep.items[0].amount}`;
    } else {
      els.stickyHeadline.textContent = res.protocol.title;
    }
    refreshStickyVisibility();
  }

  /* ======================== 移动端吸底条显隐控制 ======================== */

  let isResultVisibleInViewport = false;

  function setupStickyObserver() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          isResultVisibleInViewport = entry.isIntersecting;
          refreshStickyVisibility();
        });
      },
      { threshold: 0.15 }
    );
    observer.observe(els.resultSection);
  }

  function refreshStickyVisibility() {
    if (!latestResult || window.innerWidth >= 900 || isResultVisibleInViewport) {
      els.mobileStickyBar.classList.add('hidden');
    } else {
      els.mobileStickyBar.classList.remove('hidden');
    }
  }

  window.addEventListener('resize', refreshStickyVisibility);

  /* ======================== 复制方案 ======================== */

  function copyProtocolToClipboard() {
    if (!latestResult || !latestResult.plainTextReport) return;
    const text = latestResult.plainTextReport;

    const onSuccess = () => {
      els.btnCopyProtocol.classList.add('copied');
      els.copyBtnText.textContent = '已复制';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        els.btnCopyProtocol.classList.remove('copied');
        els.copyBtnText.textContent = '复制方案';
      }, 1800);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onSuccess).catch(() => fallbackCopy(text, onSuccess));
    } else {
      fallbackCopy(text, onSuccess);
    }
  }

  function fallbackCopy(text, onSuccess) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      onSuccess();
    } catch (_) {}
    document.body.removeChild(textarea);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 启动应用
  init();
})();
