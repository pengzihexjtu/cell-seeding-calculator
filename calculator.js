/**
 * 细胞计数与铺板最佳稀释方案计算引擎
 * 纯函数设计，无 DOM 依赖，兼容浏览器全局变量与 CommonJS 单元测试
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CellCalculator = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 孔板标准规格配置 */
  const PLATE_SPECS = {
    6: {
      id: 6,
      name: '6 孔板',
      defaultWells: 6,
      defaultVolumeMl: 2.0,
      maxSafeVolumeMl: 3.0,
      defaultCellsPerWell: 200000,
      wellPresets: [1, 2, 3, 4, 6],
      volumePresetsMl: [1.5, 2.0, 2.5, 3.0],
      cellsPresets: [
        { label: '500', value: 500 },
        { label: '1000', value: 1000 },
        { label: '1×10⁵', value: 100000 },
        { label: '2×10⁵', value: 200000 },
        { label: '3×10⁵', value: 300000 },
        { label: '5×10⁵', value: 500000 }
      ]
    },
    12: {
      id: 12,
      name: '12 孔板',
      defaultWells: 12,
      defaultVolumeMl: 1.0,
      maxSafeVolumeMl: 2.0,
      defaultCellsPerWell: 100000,
      wellPresets: [3, 4, 6, 8, 12],
      volumePresetsMl: [0.8, 1.0, 1.5, 2.0],
      cellsPresets: [
        { label: '5×10⁴', value: 50000 },
        { label: '1×10⁵', value: 100000 },
        { label: '1.5×10⁵', value: 150000 },
        { label: '2×10⁵', value: 200000 }
      ]
    },
    24: {
      id: 24,
      name: '24 孔板',
      defaultWells: 24,
      defaultVolumeMl: 0.5,
      maxSafeVolumeMl: 1.0,
      defaultCellsPerWell: 50000,
      wellPresets: [6, 8, 12, 16, 24],
      volumePresetsMl: [0.4, 0.5, 0.75, 1.0],
      cellsPresets: [
        { label: '2×10⁴', value: 20000 },
        { label: '5×10⁴', value: 50000 },
        { label: '8×10⁴', value: 80000 },
        { label: '1×10⁵', value: 100000 }
      ]
    },
    96: {
      id: 96,
      name: '96 孔板',
      defaultWells: 96,
      defaultVolumeMl: 0.1,
      maxSafeVolumeMl: 0.2,
      defaultCellsPerWell: 5000,
      wellPresets: [12, 24, 48, 60, 96],
      volumePresetsMl: [0.1, 0.15, 0.2],
      cellsPresets: [
        { label: '1000', value: 1000 },
        { label: '2×10³', value: 2000 },
        { label: '3×10³', value: 3000 },
        { label: '5×10³', value: 5000 },
        { label: '1×10⁴', value: 10000 }
      ]
    }
  };

  /** 格式化体积：自动选择最清晰的 µL 或 mL 表示 */
  function formatVolume(ml) {
    if (!Number.isFinite(ml) || ml <= 0) return '0 µL';
    const ul = ml * 1000;
    if (ul < 1) {
      return `${roundTo(ul, 2)} µL`;
    }
    if (ul < 10) {
      return `${roundTo(ul, 1)} µL`;
    }
    if (ul < 1000) {
      // 小于 1 mL 用 µL，大数值保留整数或最多 1 位小数
      const rounded = ul >= 100 ? Math.round(ul) : roundTo(ul, 1);
      return `${trimZero(rounded)} µL`;
    }
    if (ml < 10) {
      return `${trimZero(roundTo(ml, 2))} mL`;
    }
    return `${trimZero(roundTo(ml, 2))} mL`;
  }

  /** 精确体积文本（用于体积较大但含小数的补注） */
  function formatVolumeDetail(ml) {
    const primary = formatVolume(ml);
    if (ml >= 1 && ml < 5) {
      const ul = Math.round(ml * 1000);
      if (ul % 100 !== 0) {
        return `${primary} (${ul} µL)`;
      }
    }
    return primary;
  }

  /** 科学计数法格式化（适合细胞浓度与总数） */
  function formatScientific(num) {
    if (!Number.isFinite(num) || num <= 0) return '0';
    if (num < 1000) {
      return `${trimZero(roundTo(num, 1))}`;
    }
    const exp = Math.floor(Math.log10(num));
    const mantissa = num / Math.pow(10, exp);
    const roundedMantissa = roundTo(mantissa, 2);
    if (roundedMantissa >= 10) {
      return `1.00 × 10${toSuperscript(exp + 1)}`;
    }
    return `${roundedMantissa.toFixed(2).replace(/\.?0+$/, '')} × 10${toSuperscript(exp)}`;
  }

  /** 将整数转为 Unicode 上标字符 */
  function toSuperscript(n) {
    const map = {
      '-': '⁻',
      '0': '⁰',
      '1': '¹',
      '2': '²',
      '3': '³',
      '4': '⁴',
      '5': '⁵',
      '6': '⁶',
      '7': '⁷',
      '8': '⁸',
      '9': '⁹'
    };
    return String(n)
      .split('')
      .map((ch) => map[ch] || ch)
      .join('');
  }

  function roundTo(val, digits) {
    const factor = Math.pow(10, digits);
    return Math.round((val + Number.EPSILON) * factor) / factor;
  }

  function trimZero(num) {
    return String(num);
  }

  /** 推荐移液器或移液管量程 */
  function suggestPipette(ml) {
    const ul = ml * 1000;
    if (ul <= 2) return 'P2 / P10 移液器（微量误差偏大）';
    if (ul <= 10) return 'P10 移液器';
    if (ul <= 20) return 'P20 移液器';
    if (ul <= 200) return 'P200 移液器';
    if (ul <= 1000) return 'P1000 移液器';
    if (ml <= 5) return '5 mL 移液管 / 分次 P1000';
    if (ml <= 10) return '10 mL 移液管';
    if (ml <= 25) return '25 mL 移液管';
    return '50 mL 移液管 / 无菌量筒';
  }

  /** 推荐混合容器（各档均预留 ≥ 20% 冗余空间，避免吹打混匀时起泡溢出） */
  function suggestVessel(totalMl) {
    if (totalMl <= 1.2) return '1.5 mL EP 管';
    if (totalMl <= 1.6) return '2 mL EP 管';
    if (totalMl <= 4.0) return '5 mL 离心管';
    if (totalMl <= 12.0) return '15 mL 离心管';
    if (totalMl <= 40.0) return '50 mL 离心管';
    return '无菌培养基瓶 / 多支 50 mL 管';
  }

  /**
   * 寻找最优两步稀释（第1步预稀释 D1 -> 第2步配制工作液）
   * @param {number} stockConc 当前起始液浓度 (cells/mL)
   * @param {number} targetConc 目标工作液浓度 (cells/mL)
   * @param {number} totalWorkingMl 目标工作液总体积 (mL)
   * @param {number|null} maxAvailableStockMl 可用起始液上限 (mL)
   */
  function findBestTwoStepPlan(stockConc, targetConc, totalWorkingMl, maxAvailableStockMl) {
    const totalFactor = stockConc / targetConc;
    const directCellMl = totalWorkingMl / totalFactor;

    const candidateFactors = [5, 10, 20, 25, 40, 50, 100];
    const cleanIntermediateVols = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 10.0];

    let best = null;

    for (const d1 of candidateFactors) {
      if (d1 >= totalFactor * 0.92) continue;

      const take2Ml = directCellMl * d1; // 第2步从中间液吸取的体积
      const media2Ml = totalWorkingMl - take2Ml;
      if (media2Ml <= 0) continue;
      // 第2步吸取体积不能小于 20 µL，也不宜占总工作液 85% 以上
      if (take2Ml < 0.02 || take2Ml > totalWorkingMl * 0.85) continue;

      // 中间液最少需保证：1) 足够第2步吸取并留出至少 20% 死体积；2) 第1步吸取原液尽量 >= 20 µL
      const minMidForStep2 = Math.max(take2Ml * 1.25, take2Ml + 0.1, 0.5);
      const minMidForStep1 = 0.02 * d1;
      const requiredMidMl = Math.max(minMidForStep2, minMidForStep1);

      let chosenMidMl = cleanIntermediateVols.find((v) => v >= requiredMidMl);
      if (!chosenMidMl) {
        chosenMidMl = Math.ceil(requiredMidMl);
      }

      const take1Ml = chosenMidMl / d1;
      const media1Ml = chosenMidMl - take1Ml;

      if (take1Ml < 0.02 || media1Ml <= 0) continue;
      if (maxAvailableStockMl && take1Ml > maxAvailableStockMl) continue;

      // 评分函数（越高越佳）
      let score = 100;

      // 优先经典 10× / 20× / 50× / 100× 稀释（好记不易出错）
      if (d1 === 10) score += 28;
      else if (d1 === 20 || d1 === 50 || d1 === 100) score += 16;
      else score += 6;

      // 第1步吸取量越在 50–500 µL 黄金区间越稳
      if (take1Ml >= 0.05 && take1Ml <= 0.5) score += 22;
      else if (take1Ml >= 0.02 && take1Ml <= 1.0) score += 10;

      // 第2步吸取量越在 100 µL – 2 mL 越顺手
      if (take2Ml >= 0.1 && take2Ml <= 2.0) score += 26;
      else if (take2Ml >= 0.05 && take2Ml <= 4.0) score += 14;
      else score -= 8;

      // 鼓励 1 mL 整洁 EP 管预稀释（例如 100 µL + 900 µL = 1 mL）
      if (chosenMidMl === 1.0) score += 18;
      else if (chosenMidMl <= 2.0) score += 10;
      else score -= (chosenMidMl - 2.0) * 3;

      // 尽量减少中间液多余浪费
      const wasteMl = chosenMidMl - take2Ml;
      score -= wasteMl * 2.5;

      // 若第1步原液体积是整 10 µL 倍数则加分
      const take1Ul = take1Ml * 1000;
      if (Math.abs(take1Ul - Math.round(take1Ul / 10) * 10) < 0.01) {
        score += 8;
      }

      if (!best || score > best.score) {
        best = {
          score,
          d1,
          midConc: stockConc / d1,
          midTotalMl: chosenMidMl,
          take1Ml,
          media1Ml,
          take2Ml,
          media2Ml
        };
      }
    }

    return best;
  }

  /**
   * 核心主函数：计算细胞密度与最佳铺板稀释方案
   * @param {Object} input
   * @param {(number|null|string)[]} input.quads 四个角细胞数数组 [q1, q2, q3, q4]
   * @param {number} input.plateType 6 | 12 | 24 | 96
   * @param {number} input.cellsPerWell 每孔目标细胞数
   * @param {number} [input.wells] 铺板孔数
   * @param {number} [input.volumePerWellMl] 单孔体积 (mL)
   * @param {number} [input.countDilution=1] 计数前稀释倍数
   * @param {number} [input.overagePercent=10] 移液损耗余量百分比
   * @param {number|null} [input.stockVolumeMl=null] 现有细胞原液体积 (mL)
   */
  function calculatePlan(input) {
    const spec = PLATE_SPECS[input.plateType] || PLATE_SPECS[96];

    // 1. 解析四个角计数
    const rawQuads = Array.isArray(input.quads) ? input.quads.slice(0, 4) : [];
    const validQuads = rawQuads
      .map((v) => (v === '' || v === null || v === undefined ? NaN : Number(v)))
      .filter((n) => Number.isFinite(n) && n >= 0);

    const cellsPerWell = Number(input.cellsPerWell);
    const wells = Number(input.wells) > 0 ? Math.round(Number(input.wells)) : spec.defaultWells;
    const volumePerWellMl =
      Number(input.volumePerWellMl) > 0 ? Number(input.volumePerWellMl) : spec.defaultVolumeMl;
    const countDilution = Number(input.countDilution) >= 1 ? Number(input.countDilution) : 1;
    const overagePercent =
      Number.isFinite(Number(input.overagePercent)) && Number(input.overagePercent) >= 0
        ? Number(input.overagePercent)
        : 10;
    const stockVolumeMl =
      input.stockVolumeMl !== '' &&
      input.stockVolumeMl !== null &&
      input.stockVolumeMl !== undefined &&
      Number(input.stockVolumeMl) > 0
        ? Number(input.stockVolumeMl)
        : null;

    if (validQuads.length === 0) {
      return { ready: false, reason: 'EMPTY_QUADS' };
    }

    const quadSum = validQuads.reduce((a, b) => a + b, 0);
    const quadAvg = quadSum / validQuads.length;

    if (quadAvg <= 0) {
      return { ready: false, reason: 'ZERO_CELLS' };
    }

    if (!Number.isFinite(cellsPerWell) || cellsPerWell <= 0) {
      return { ready: false, reason: 'INVALID_TARGET' };
    }

    // 2. 细胞计数质控评估
    const alerts = [];
    if (validQuads.length < 4) {
      alerts.push({
        level: 'info',
        text: `当前仅填写了 ${validQuads.length}/4 个角，已按已填格均值（${roundTo(quadAvg, 1)}）预估，补全四个角结果更准确。`
      });
    }

    let cvPercent = 0;
    if (validQuads.length >= 2) {
      const variance =
        validQuads.reduce((acc, v) => acc + Math.pow(v - quadAvg, 2), 0) / validQuads.length;
      const sd = Math.sqrt(variance);
      cvPercent = (sd / quadAvg) * 100;
      if (cvPercent > 25) {
        alerts.push({
          level: 'warn',
          text: `四个角细胞数差异较大（CV = ${roundTo(cvPercent, 1)}%），悬液可能未吹打均匀，建议重新混匀后复核计数。`
        });
      }
    }

    if (quadAvg < 15) {
      alerts.push({
        level: 'info',
        text: `单大格平均细胞数偏低（${roundTo(quadAvg, 1)} 个/格），抽样统计误差相对偏大，计数时注意仔细核对。`
      });
    } else if (quadAvg > 150) {
      alerts.push({
        level: 'warn',
        text: `单大格平均细胞数偏高（${roundTo(quadAvg, 1)} 个/格），细胞过密易漏数或重叠，建议适当稀释原液后重新计数。`
      });
    }

    // 3. 基础浓度与体积需求
    const stockConc = quadAvg * 1e4 * countDilution; // cells/mL
    const targetConc = cellsPerWell / volumePerWellMl; // cells/mL
    const overageFactor = 1 + overagePercent / 100;

    const netWorkingMl = wells * volumePerWellMl;
    const totalWorkingMl = netWorkingMl * overageFactor;
    const netCellsNeeded = wells * cellsPerWell;
    const totalCellsNeeded = netCellsNeeded * overageFactor;

    const dilutionFactor = stockConc / targetConc;
    const directCellMl = totalCellsNeeded / stockConc; // 等价于 totalWorkingMl / dilutionFactor
    const directMediaMl = totalWorkingMl - directCellMl;

    // 4. 校验现有原液体积（若用户填写）
    let stockInsufficient = false;
    if (stockVolumeMl !== null) {
      const availableCells = stockConc * stockVolumeMl;
      if (directCellMl > stockVolumeMl * 1.0001) {
        stockInsufficient = true;
        const maxWellsWithOverage = Math.floor(
          availableCells / (cellsPerWell * overageFactor)
        );
        const maxWellsNet = Math.floor(availableCells / cellsPerWell);
        alerts.push({
          level: 'danger',
          text: `现有细胞原液不足！共需原液 ${formatVolume(directCellMl)}（${formatScientific(totalCellsNeeded)} 个细胞），但当前仅有 ${formatVolume(stockVolumeMl)}（约 ${formatScientific(availableCells)} 个细胞）。按当前每孔细胞数，最多仅可铺 ${maxWellsWithOverage} 孔（不含余量最多 ${maxWellsNet} 孔）。`
        });
      }
    }

    // 5. 自动决策最佳稀释策略
    let strategy = '';
    let strategyLabel = '';
    let title = '';
    let reason = '';
    let steps = [];
    let alternativeNote = '';
    let totalStockUsedMl = directCellMl;
    let totalMediaUsedMl = Math.max(0, directMediaMl);

    if (dilutionFactor < 0.98) {
      // === 策略 A：原液偏稀，需要离心浓缩重悬 ===
      strategy = 'concentrate';
      strategyLabel = '离心浓缩重悬';
      title = '原液浓度偏低 · 建议离心浓缩';
      reason = `原液密度（${formatScientific(stockConc)} cells/mL）低于目标工作液密度（${formatScientific(targetConc)} cells/mL），无法直接稀释，需离心去上清后用较小体积重悬。`;

      totalStockUsedMl = directCellMl;
      totalMediaUsedMl = totalWorkingMl;

      steps = [
        {
          title: '量取细胞原液并离心',
          vessel: suggestVessel(directCellMl),
          items: [
            {
              kind: 'cell',
              label: '吸取细胞原液',
              amount: formatVolumeDetail(directCellMl),
              tool: suggestPipette(directCellMl)
            }
          ],
          note: `将 ${formatVolume(directCellMl)} 细胞原液转入离心管，<strong>300g（约 1000 rpm）离心 5 分钟</strong>，小心吸弃上清液（注意不要吸走管底细胞沉淀）。`
        },
        {
          title: '新鲜培养基重悬细胞沉淀',
          vessel: suggestVessel(totalWorkingMl),
          items: [
            {
              kind: 'media',
              label: '加入完全培养基重悬',
              amount: formatVolumeDetail(totalWorkingMl),
              tool: suggestPipette(totalWorkingMl)
            }
          ],
          note: `轻柔吹打混匀，得到 <strong>${formatVolume(totalWorkingMl)}</strong> 目标悬液（密度 ${formatScientific(targetConc)} cells/mL）。`
        },
        {
          title: `铺入 ${spec.name}`,
          vessel: `${spec.name} × ${wells} 孔`,
          items: [
            {
              kind: 'single',
              label: '每孔接种体积',
              amount: `${formatVolume(volumePerWellMl)} / 孔`,
              tool: `${suggestPipette(volumePerWellMl)}（共 ${wells} 孔）`
            }
          ],
          note: `每孔接种约 <strong>${formatScientific(cellsPerWell)}</strong> 个细胞（已预留 ${overagePercent}% 移液余量）。`
        }
      ];

      // 附注：如果增大单孔体积即可免离心，给出免离心提示
      const noCentrifugeVolMl = cellsPerWell / stockConc;
      if (noCentrifugeVolMl <= spec.maxSafeVolumeMl) {
        alternativeNote = `免离心参考：若不想离心，${spec.name}每孔可直接改加 ${formatVolume(noCentrifugeVolMl)} 原液（在安全容积 ${formatVolume(spec.maxSafeVolumeMl)} 内），即可获得相同的每孔细胞数。`;
      }
    } else if (dilutionFactor <= 1.03) {
      // === 策略 B：原液密度刚好匹配目标密度 ===
      strategy = 'direct-use';
      strategyLabel = '免稀释直接铺板';
      title = '原液密度匹配 · 直接分装铺板';
      reason = `原液密度（${formatScientific(stockConc)} cells/mL）与目标工作液密度（${formatScientific(targetConc)} cells/mL）几乎一致（误差在 3% 以内），无需额外稀释。`;

      totalStockUsedMl = totalWorkingMl;
      totalMediaUsedMl = 0;

      steps = [
        {
          title: '混匀细胞原液',
          vessel: suggestVessel(totalWorkingMl),
          items: [
            {
              kind: 'cell',
              label: '直接使用细胞原液',
              amount: formatVolumeDetail(totalWorkingMl),
              tool: suggestPipette(totalWorkingMl)
            }
          ],
          note: `轻柔上下吹打细胞原液 5–8 次，确保细胞呈单细胞均匀悬浮，准备至少 <strong>${formatVolume(totalWorkingMl)}</strong>。`
        },
        {
          title: `铺入 ${spec.name}`,
          vessel: `${spec.name} × ${wells} 孔`,
          items: [
            {
              kind: 'single',
              label: '每孔接种体积',
              amount: `${formatVolume(volumePerWellMl)} / 孔`,
              tool: `${suggestPipette(volumePerWellMl)}（共 ${wells} 孔）`
            }
          ],
          note: `分装过程中每铺 1–2 排建议轻吹一次防止细胞沉降。每孔约 <strong>${formatScientific(cellsPerWell)}</strong> 个细胞。`
        }
      ];
    } else if (directCellMl >= 0.02 && dilutionFactor <= 100) {
      // === 策略 C：一步直接稀释最优 ===
      strategy = 'one-step';
      strategyLabel = '一步稀释 · 最优';
      title = '一步直接稀释方案';
      reason = `所需原液体积充足（${formatVolume(directCellMl)} ≥ 20 µL）且稀释倍数适中（${roundTo(dilutionFactor, 1)}×），一步混匀步骤最少、细胞损耗最低。`;

      totalStockUsedMl = directCellMl;
      totalMediaUsedMl = directMediaMl;

      steps = [
        {
          title: '一步配制铺板工作液',
          vessel: suggestVessel(totalWorkingMl),
          items: [
            {
              kind: 'cell',
              label: '细胞原液',
              amount: formatVolumeDetail(directCellMl),
              tool: suggestPipette(directCellMl)
            },
            {
              kind: 'media',
              label: '新鲜完全培养基',
              amount: formatVolumeDetail(directMediaMl),
              tool: suggestPipette(directMediaMl)
            }
          ],
          note: `先加培养基，再加入细胞原液，轻柔吹打混匀，共得 <strong>${formatVolume(totalWorkingMl)}</strong>（密度 ${formatScientific(targetConc)} cells/mL）。`
        },
        {
          title: `铺入 ${spec.name}`,
          vessel: `${spec.name} × ${wells} 孔`,
          items: [
            {
              kind: 'single',
              label: '每孔接种体积',
              amount: `${formatVolume(volumePerWellMl)} / 孔`,
              tool: `${suggestPipette(volumePerWellMl)}（共 ${wells} 孔）`
            }
          ],
          note: `每孔接种 <strong>${formatScientific(cellsPerWell)}</strong> 个细胞，共铺 ${wells} 孔（已含 ${overagePercent}% 移液余量）。`
        }
      ];
    } else {
      // === 策略 D：自动优化两步 / 三步梯度稀释 ===
      const twoStep = findBestTwoStepPlan(stockConc, targetConc, totalWorkingMl, stockVolumeMl);

      if (twoStep) {
        strategy = 'serial';
        strategyLabel = '两步梯度稀释 · 最优';
        title = `两步梯度稀释（先 ${twoStep.d1}× 预稀释）`;
        reason =
          directCellMl < 0.02
            ? `若一步直接稀释仅需吸取 ${formatVolume(directCellMl)} 原液（< 20 µL），移液误差显著；已自动优化为两步梯度稀释，每步移液量均在精准量程内。`
            : `总稀释倍数高达 ${roundTo(dilutionFactor, 1)}×（> 100×），一步混合易出现分布不均，采用两步梯度稀释更稳定精准。`;

        totalStockUsedMl = twoStep.take1Ml;
        totalMediaUsedMl = twoStep.media1Ml + twoStep.media2Ml;

        steps = [
          {
            title: `第 1 步：配制 ${twoStep.d1}× 中间悬液`,
            vessel: suggestVessel(twoStep.midTotalMl),
            items: [
              {
                kind: 'cell',
                label: '细胞原液',
                amount: formatVolumeDetail(twoStep.take1Ml),
                tool: suggestPipette(twoStep.take1Ml)
              },
              {
                kind: 'media',
                label: '新鲜培养基',
                amount: formatVolumeDetail(twoStep.media1Ml),
                tool: suggestPipette(twoStep.media1Ml)
              }
            ],
            note: `混匀得 <strong>${formatVolume(twoStep.midTotalMl)}</strong> 中间悬液（密度降至 ${formatScientific(twoStep.midConc)} cells/mL）。`
          },
          {
            title: '第 2 步：配制最终铺板工作液',
            vessel: suggestVessel(totalWorkingMl),
            items: [
              {
                kind: 'cell',
                label: `取上述 ${twoStep.d1}× 中间悬液`,
                amount: formatVolumeDetail(twoStep.take2Ml),
                tool: suggestPipette(twoStep.take2Ml)
              },
              {
                kind: 'media',
                label: '新鲜培养基',
                amount: formatVolumeDetail(twoStep.media2Ml),
                tool: suggestPipette(twoStep.media2Ml)
              }
            ],
            note: `轻柔混匀，共得 <strong>${formatVolume(totalWorkingMl)}</strong> 最终工作液（密度 ${formatScientific(targetConc)} cells/mL）。`
          },
          {
            title: `第 3 步：铺入 ${spec.name}`,
            vessel: `${spec.name} × ${wells} 孔`,
            items: [
              {
                kind: 'single',
                label: '每孔接种体积',
                amount: `${formatVolume(volumePerWellMl)} / 孔`,
                tool: `${suggestPipette(volumePerWellMl)}（共 ${wells} 孔）`
              }
            ],
            note: `每孔接种 <strong>${formatScientific(cellsPerWell)}</strong> 个细胞，共铺 ${wells} 孔（已含 ${overagePercent}% 移液余量）。`
          }
        ];

        alternativeNote = `一步法对比参考：若直接稀释需吸取 ${formatVolume(directCellMl)} 原液 + ${formatVolume(directMediaMl)} 培养基（总稀释 ${roundTo(dilutionFactor, 1)}×），不推荐直接操作。`;
      } else if (stockVolumeMl !== null && stockVolumeMl < 0.02 && directCellMl <= stockVolumeMl) {
        // 现有原液体积本身不足 20 µL，无法再分装预稀释，采用省液一步法并提示
        strategy = 'one-step';
        strategyLabel = '省液一步稀释';
        title = '微量一步稀释（受限于剩余原液体积）';
        reason = `由于当前可用原液仅 ${formatVolume(stockVolumeMl)}，为避免预稀释消耗导致细胞不足，采用一步直接稀释，请使用小量程移液器精准吸取并充分润洗枪头。`;

        totalStockUsedMl = directCellMl;
        totalMediaUsedMl = directMediaMl;

        steps = [
          {
            title: '微量一步配制铺板工作液',
            vessel: suggestVessel(totalWorkingMl),
            items: [
              {
                kind: 'cell',
                label: '细胞原液',
                amount: formatVolumeDetail(directCellMl),
                tool: suggestPipette(directCellMl)
              },
              {
                kind: 'media',
                label: '新鲜完全培养基',
                amount: formatVolumeDetail(directMediaMl),
                tool: suggestPipette(directMediaMl)
              }
            ],
            note: `吸取原液后在培养基液面内多次吹吸润洗枪头，充分混匀得 <strong>${formatVolume(totalWorkingMl)}</strong>，按每孔 <strong>${formatVolume(volumePerWellMl)}</strong> 铺入 ${wells} 孔。`
          }
        ];
      } else {
        strategy = 'serial';
        // 极端超高倍率（如单克隆筛选 1000× ~ 100000×）：自动拆分为三步稀释
        const preD1 = dilutionFactor > 20000 ? 50 : dilutionFactor > 4000 ? 20 : 10;
        const preMidVol = 1.0; // 1 mL 经典管
        const preTake1 = preMidVol / preD1; // 100 µL / 50 µL / 20 µL
        const preMedia1 = preMidVol - preTake1;
        const concAfter1 = stockConc / preD1;

        const nextTwoStep = findBestTwoStepPlan(concAfter1, targetConc, totalWorkingMl, preMidVol);

        if (nextTwoStep) {
          strategyLabel = '三步梯度稀释 · 最优';
          title = `三步梯度稀释（${preD1}× → ${nextTwoStep.d1}× → 工作液）`;
          reason = `总稀释倍数极高（${formatScientific(dilutionFactor)}×），一步或两步均会出现微量移液误差，已自动拆分为三步精准梯度稀释。`;

          totalStockUsedMl = preTake1;
          totalMediaUsedMl = preMedia1 + nextTwoStep.media1Ml + nextTwoStep.media2Ml;

          steps = [
            {
              title: `第 1 步：配制 ${preD1}× 一级中间液`,
              vessel: suggestVessel(preMidVol),
              items: [
                {
                  kind: 'cell',
                  label: '细胞原液',
                  amount: formatVolumeDetail(preTake1),
                  tool: suggestPipette(preTake1)
                },
                {
                  kind: 'media',
                  label: '新鲜培养基',
                  amount: formatVolumeDetail(preMedia1),
                  tool: suggestPipette(preMedia1)
                }
              ],
              note: `混匀得 <strong>${formatVolume(preMidVol)}</strong> 一级中间液（密度 ${formatScientific(concAfter1)} cells/mL）。`
            },
            {
              title: `第 2 步：配制 ${preD1 * nextTwoStep.d1}× 二级中间液`,
              vessel: suggestVessel(nextTwoStep.midTotalMl),
              items: [
                {
                  kind: 'cell',
                  label: '取一级中间液',
                  amount: formatVolumeDetail(nextTwoStep.take1Ml),
                  tool: suggestPipette(nextTwoStep.take1Ml)
                },
                {
                  kind: 'media',
                  label: '新鲜培养基',
                  amount: formatVolumeDetail(nextTwoStep.media1Ml),
                  tool: suggestPipette(nextTwoStep.media1Ml)
                }
              ],
              note: `混匀得 <strong>${formatVolume(nextTwoStep.midTotalMl)}</strong> 二级中间液（密度 ${formatScientific(nextTwoStep.midConc)} cells/mL）。`
            },
            {
              title: '第 3 步：配制最终工作液并铺板',
              vessel: suggestVessel(totalWorkingMl),
              items: [
                {
                  kind: 'cell',
                  label: '取二级中间液',
                  amount: formatVolumeDetail(nextTwoStep.take2Ml),
                  tool: suggestPipette(nextTwoStep.take2Ml)
                },
                {
                  kind: 'media',
                  label: '新鲜培养基',
                  amount: formatVolumeDetail(nextTwoStep.media2Ml),
                  tool: suggestPipette(nextTwoStep.media2Ml)
                }
              ],
              note: `混匀得 <strong>${formatVolume(totalWorkingMl)}</strong> 最终工作液（密度 ${formatScientific(targetConc)} cells/mL），按每孔 <strong>${formatVolume(volumePerWellMl)}</strong> 铺入 ${wells} 孔。`
            }
          ];

          alternativeNote = `一步法对比参考：直接稀释仅需 ${formatVolume(directCellMl)} 原液，无法准确移取，已自动升级为三步梯度稀释。`;
        } else {
          // 极端罕见情况兜底（例如极高浓度且极微小体积）：采用多级 10× 串联直到可移取
          strategyLabel = '多步 10× 梯度稀释';
          title = '多级 10× 梯度稀释方案';
          reason = `总稀释倍数极大（${formatScientific(dilutionFactor)}×），自动按标准 10× 串联预稀释，保证每步吸液量稳定在 100 µL 以上。`;

          let currentConc = stockConc;
          let stepIndex = 1;
          let accMedia = 0;
          const serialSteps = [];

          while (totalWorkingMl / (currentConc / targetConc) < 0.05 && stepIndex <= 5) {
            const take = 0.1;
            const media = 0.9;
            currentConc = currentConc / 10;
            accMedia += media;
            serialSteps.push({
              title: `第 ${stepIndex} 步：10× 梯度稀释`,
              vessel: '1.5 mL EP 管',
              items: [
                {
                  kind: 'cell',
                  label: stepIndex === 1 ? '细胞原液' : `取第 ${stepIndex - 1} 步悬液`,
                  amount: '100 µL',
                  tool: 'P200 移液器'
                },
                {
                  kind: 'media',
                  label: '新鲜培养基',
                  amount: '900 µL',
                  tool: 'P1000 移液器'
                }
              ],
              note: `混匀得 <strong>1 mL</strong>（密度 ${formatScientific(currentConc)} cells/mL）。`
            });
            stepIndex++;
          }

          const finalTake = totalWorkingMl / (currentConc / targetConc);
          const finalMedia = Math.max(0, totalWorkingMl - finalTake);
          accMedia += finalMedia;
          totalStockUsedMl = 0.1;
          totalMediaUsedMl = accMedia;

          serialSteps.push({
            title: `第 ${stepIndex} 步：配制工作液并铺板`,
            vessel: suggestVessel(totalWorkingMl),
            items: [
              {
                kind: 'cell',
                label: `取第 ${stepIndex - 1} 步悬液`,
                amount: formatVolumeDetail(finalTake),
                tool: suggestPipette(finalTake)
              },
              {
                kind: 'media',
                label: '新鲜培养基',
                amount: formatVolumeDetail(finalMedia),
                tool: suggestPipette(finalMedia)
              }
            ],
            note: `混匀得 <strong>${formatVolume(totalWorkingMl)}</strong> 工作液，按每孔 <strong>${formatVolume(volumePerWellMl)}</strong> 铺入 ${wells} 孔。`
          });

          steps = serialSteps;
          alternativeNote = `总稀释倍数 ${formatScientific(dilutionFactor)}×，每步均为标准 10× 稀释，操作重复性高。`;
        }
      }
    }

    // 6. 组装结果对象
    const result = {
      ready: true,
      input: {
        plateSpec: spec,
        quads: validQuads,
        quadCount: validQuads.length,
        quadSum,
        quadAvg,
        cvPercent,
        countDilution,
        cellsPerWell,
        wells,
        volumePerWellMl,
        overagePercent,
        stockVolumeMl
      },
      metrics: {
        stockConc,
        targetConc,
        dilutionFactor,
        netWorkingMl,
        totalWorkingMl,
        netCellsNeeded,
        totalCellsNeeded,
        directCellMl,
        directMediaMl,
        totalStockUsedMl,
        totalMediaUsedMl
      },
      stockInsufficient,
      alerts,
      protocol: {
        strategy,
        strategyLabel,
        title,
        reason,
        steps,
        alternativeNote
      }
    };

    result.plainTextReport = buildPlainTextReport(result);
    return result;
  }

  /** 生成可一键复制到实验记录本/微信的纯文本方案 */
  function buildPlainTextReport(res) {
    const { input, metrics, protocol } = res;
    const lines = [
      `【细胞铺板稀释方案 · ${input.plateSpec.name}】`,
      `• 计数板读数：${input.quads.join(' / ')}（均值 ${roundTo(input.quadAvg, 1)}，预稀释 ${input.countDilution}×）`,
      `• 原液密度：${formatScientific(metrics.stockConc)} cells/mL`,
      `• 铺板目标：${input.wells} 孔 × ${formatScientific(input.cellsPerWell)} cells/孔（${formatVolume(input.volumePerWellMl)}/孔，含 ${input.overagePercent}% 余量）`,
      `• 目标工作液：${formatVolume(metrics.totalWorkingMl)}（${formatScientific(metrics.targetConc)} cells/mL，稀释 ${roundTo(metrics.dilutionFactor, 1)}×）`,
      '',
      `▶ 推荐策略：${protocol.title}`
    ];

    protocol.steps.forEach((step, idx) => {
      const mixDesc = step.items.map((it) => `${it.label} ${it.amount}`).join(' + ');
      lines.push(`${idx + 1}. ${step.title} [${step.vessel}]`);
      lines.push(`   配制：${mixDesc}`);
      lines.push(`   说明：${step.note.replace(/<[^>]+>/g, '')}`);
    });

    lines.push('');
    lines.push(
      `总耗材估算：细胞原液 ${formatVolume(metrics.totalStockUsedMl)}，新鲜培养基 ${formatVolume(metrics.totalMediaUsedMl)}`
    );

    return lines.join('\n');
  }

  return {
    PLATE_SPECS,
    calculatePlan,
    formatVolume,
    formatVolumeDetail,
    formatScientific,
    roundTo
  };
});
