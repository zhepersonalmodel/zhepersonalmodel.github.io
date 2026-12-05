﻿﻿﻿﻿﻿﻿﻿/* ============================================================
   原型交互逻辑：路由、节点引擎渲染、全链路测算、关税政策管理
   ============================================================ */
(function () {
  'use strict';

  var DATA = window.APP_DATA || { nodes: [], tradeTerms: [] };
  var NODES = DATA.nodes || [];
  var PH = '【待填充内容】';

  /* 6 个 Tab：名称与顺序固定，不随节点变化 */
  var TABS = [
    { key: 'accounting', label: '做账规范' },
    { key: 'standards', label: '准则依据' },
    { key: 'audit', label: '审计风险清单' },
    { key: 'compliance', label: '跨境合规要点' },
    { key: 'estimates', label: '会计判断依据' },
    { key: 'diff', label: '准则差异与合并处理' }
  ];

  /* 节点画像元数据：图标、一句话说明、关联链路（仅用于展示，不参与测算） */
  var NODE_META = {
    node1: { icon: 'doc', desc: '立项评审、双合同签署与转让定价审批', map: 'cnhk' },
    node2: { icon: 'ship', desc: 'FOB 起运、提单签发、控制权判断', map: 'cnhk' },
    node3: { icon: 'bank', desc: '单证流转，美国付香港、香港付国内', map: 'cnhk us' },
    node4: { icon: 'customs', desc: '美国到港清关，关税资本化计入原材料', map: 'us' },
    node5: { icon: 'factory', desc: '领用原材料投入生产，区分损耗性质', map: 'us' },
    node6: { icon: 'gear', desc: '归集人工与制造费用，产成品入库', map: 'us' },
    node7: { icon: 'sale', desc: '对外销售确认收入，释放未实现毛利', map: 'us' },
    node8: { icon: 'fx', desc: 'CNY 应付按期末汇率重估，确认汇兑损益', map: 'cnhk us' },
    node9: { icon: 'merge', desc: '底稿汇总抵消、毛利台账与外币折算', map: 'cnhk us' }
  };

  function iconSvg(name) {
    var paths = {
      doc: '<path d="M4 2h7l3 3v11H4z"/><path d="M11 2v4h4"/><path d="M7 9h5M7 12h5"/>',
      ship: '<path d="M3 12h12l-2 4H5z"/><path d="M9 3v9"/><path d="M9 4l4 4H9"/>',
      bank: '<path d="M3 8l6-5 6 5"/><path d="M5 8v7M9 8v7M13 8v7"/><path d="M3 16h12"/>',
      customs: '<path d="M3 6l6-3 6 3v9l-6 3-6-3z"/><path d="M3 6l6 3 6-3M9 9v9"/>',
      factory: '<path d="M3 16V8l4 3V8l4 3V8l4 3v5z"/><path d="M3 16h14"/>',
      gear: '<circle cx="9" cy="9" r="3"/><path d="M9 2v3M9 13v3M2 9h3M13 9h3M4 4l2 2M12 12l2 2M14 4l-2 2M6 12l-2 2"/>',
      sale: '<path d="M3 4h7l5 5-7 7-5-5z"/><circle cx="7" cy="8" r="1"/>',
      fx: '<path d="M3 6h10l-3-3M15 12H5l3 3"/>',
      merge: '<path d="M4 3v4a4 4 0 004 4h2"/><path d="M14 3v4a4 4 0 01-4 4h-2"/><path d="M9 11v4"/><path d="M6 13l3 3 3-3"/>'
    };
    return '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.3" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (paths[name] || paths.doc) + '</svg>';
  }

  var state = {
    nodeId: NODES.length ? NODES[0].id : null,
    tab: 'accounting',
    progress: 0,
    products: [],       // 商品清单（顶层）
    selectedProductId: null,  // 当前选中的商品（下拉框联动）
    productSeq: 0,      // 商品编号自增
    tariffSeq: 0,       // 关税条款编号自增
    tariffRisk: false,
    scenario: 'A'       // 当前生效业务假设场景
  };

  /* ---------------- 通用工具 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function phBox(hint) {
    return '<div class="ph-box">' + PH +
      (hint ? '<div class="ph-hint">' + esc(hint) + '</div>' : '') + '</div>';
  }

  function listBlock(items, hint) {
    if (!items || !items.length) return phBox(hint);
    return '<ul class="point-list">' + items.map(function (t) {
      return '<li>' + esc(t) + '</li>';
    }).join('') + '</ul>';
  }

  function block(title, inner) {
    return '<div class="kv-block"><h4>' + title + '</h4>' + inner + '</div>';
  }

  function fmt(v, d) {
    var n = isFinite(v) ? v : 0;
    var digits = d == null ? 2 : d;
    return n.toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function money(v, ccy) {
    return fmt(v) + ' ' + ccy;
  }

  function moneySigned(v, ccy) {
    var n = isFinite(v) ? v : 0;
    return (n > 0 ? '+' : n < 0 ? '-' : '') + fmt(Math.abs(n)) + ' ' + ccy;
  }

  function num(v, d) {
    return fmt(v, d);
  }

  function pct(v) {
    return fmt(v, 2) + '%';
  }

  /* 分录金额上下文：渲染某一分块时按顺序对齐金额 */
  function sectionRender(nodeId, section, fn) {
    var prev = amtCtx;
    amtCtx = { nodeId: nodeId, section: section, seq: 0 };
    var out = fn();
    amtCtx = prev;
    return out;
  }

  /* 富内容渲染：支持 段落 / 引导句 / 备注 / 分录块 / 子分组 */
  function renderItem(it) {
    if (it == null || it === '') return '';
    if (typeof it === 'string') {
      return '<p class="ct">' + esc(it).replace(/\n/g, '<br>') + '</p>';
    }
    if (it.journal) {
      var head = it.title ? '<div class="ct-sub">' + esc(it.title) + '</div>' : '';
      var amts = null;
      if (amtCtx) {
        var sec = (amountMap[amtCtx.nodeId] || {})[amtCtx.section];
        amts = sec ? sec[amtCtx.seq] : null;
        amtCtx.seq += 1;
      }
      return head + '<div class="journal">' + it.journal.map(function (line, li) {
        var cls = 'j-line';
        if (/^贷[：:]/.test(line)) cls += ' j-cr';
        else if (!/^借[：:]/.test(line)) cls += ' j-cont';
        var a = amts && amts[li] ? amts[li] : '';
        return '<div class="' + cls + '">' +
          '<span class="j-txt">' + esc(line) + '</span>' +
          (a ? '<span class="j-amt">' + esc(a) + '</span>' : '') +
          '</div>';
      }).join('') + '</div>';
    }
    if (it.note) {
      var na = /无账务处理/.test(it.note);
      return '<div class="note' + (na ? ' note-na' : '') + '">' + esc(it.note) + '</div>';
    }
    if (it.lead) return '<p class="ct ct-lead">' + esc(it.lead) + '</p>';
    if (it.title) {
      return '<div class="ct-group"><div class="ct-sub">' + esc(it.title) + '</div>' +
        richItems(it.items || []) + '</div>';
    }
    return '';
  }

  function richItems(items, hint) {
    if (!items || !items.length) return phBox(hint);
    return '<div class="ct-wrap">' + items.map(renderItem).join('') + '</div>';
  }

  /* 编号列表：支持字符串与结构化对象 */
  function numberedItems(items) {
    if (!items || !items.length) return phBox();
    return '<ol class="ol-list">' + items.map(function (it) {
      if (typeof it === 'string') return '<li>' + esc(it) + '</li>';
      var text = esc(it.item || '');
      var extra = '';
      if (it.assertion) extra += '｜涉及认定：' + esc(it.assertion);
      if (it.level) extra += '｜风险等级：' + esc(it.level);
      if (it.response) extra += '｜应对措施：' + esc(it.response);
      if (it.basis) extra += '｜判断依据：' + esc(it.basis);
      if (it.assumption) extra += '｜关键假设：' + esc(it.assumption);
      if (it.uncertainty) extra += '｜不确定性：' + esc(it.uncertainty);
      return '<li>' + text + extra + '</li>';
    }).join('') + '</ol>';
  }

  /* ---------------- 路由 ---------------- */

  var ROUTES = ['policy', 'nodes', 'tariff', 'results', 'journal'];

  function routeFromHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var first = h.split('/')[0].split('?')[0];
    return ROUTES.indexOf(first) === -1 ? 'policy' : first;
  }

  function setRoute(route) {
    ROUTES.forEach(function (r) {
      var page = document.getElementById('page-' + r);
      if (page) page.classList.toggle('hidden', r !== route);
    });
    document.querySelectorAll('.nav-link[data-route]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-route') === route);
    });
    document.body.classList.toggle('gj-mode', route === 'journal');
    if (route === 'nodes') { renderNodeList(); renderNodePanel(); }
    if (route === 'tariff') { renderTariffModule(); }
    if (route === 'results' && window.V038) { window.V038.renderResults(); }
    if (route === 'journal' && window.JOURNAL) { window.JOURNAL.mount(); }
    window.scrollTo(0, 0);
  }

  /* ============================================================
     全局参数与全链路测算
     ============================================================ */

  var DEFAULT_PARAMS = {
    costCNY: 7000,
    fxTrade: 7.1,
    fxClose: 7.2,
    dutyRate: 5,
    addCost: 150,
    endPrice: 1400,
    freight: 0,
    tpm: 8
  };

  var PARAM_FIELDS = [
    { key: 'costCNY', id: 'gCostCNY' },
    { key: 'fxTrade', id: 'gFxTrade' },
    { key: 'fxClose', id: 'gFxClose' },
    { key: 'addCost', id: 'gAddCost' },
    { key: 'endPrice', id: 'gEndPrice' },
    { key: 'freight', id: 'gFreight' }
  ];

  var params = {};
  var model = null;
  var amountMap = {};
  var amtCtx = null;

  function getScenario() {
    var list = DATA.scenarios || {};
    return list[state.scenario] || list.A || {
      key: 'A', up: 'FOB', down: 'CIF', tpm: 8, settlement: '赊销 60 天',
      label: '香港独立贸易主体｜上游 FOB / 下游 CIF'
    };
  }

  function getTerms() {
    var sc = getScenario();
    var tpm = document.getElementById('tpmRate');
    var rate = tpm && tpm.value !== '' ? parseFloat(tpm.value) : NaN;
    return {
      up: sc.up || 'FOB',
      down: sc.down || 'CIF',
      hkRole: sc.hkRole || 'independent',
      tpm: isFinite(rate) ? rate : (isFinite(sc.tpm) ? sc.tpm : 8)
    };
  }

  /* 按场景合并预置内容：A 为独立主体基线，B 覆盖条款差异；
     C 覆盖代理人口径，D 继承 C 后覆盖下游 FOB 差异。
     这里只合并 data.js 中已预置的 Tab，不在前端生成业务文本。 */
  function scenarioView(node) {
    if (!node) return node;
    var overrides = DATA.scenarioOverrides || {};
    var byNode = overrides[node.id] || {};
    var chain = ['A'];
    if (state.scenario === 'B') chain.push('B');
    if (state.scenario === 'C') chain.push('C');
    if (state.scenario === 'D') chain.push('C', 'D');
    var view = {};
    Object.keys(node).forEach(function (k) { view[k] = node[k]; });
    chain.forEach(function (key) {
      var ov = byNode[key];
      if (!ov) return;
      Object.keys(ov).forEach(function (k) { view[k] = ov[k]; });
    });
    return view;
  }

  function readParams() {
    var p = {};
    PARAM_FIELDS.forEach(function (f) {
      var el = document.getElementById(f.id);
      var v = el ? parseFloat(el.value) : NaN;
      p[f.key] = isFinite(v) ? v : DEFAULT_PARAMS[f.key];
    });
    // 关税税率由业务前置假设面板的定量参数注入
    var dutyEl = document.getElementById('gDutyRate');
    var duty = dutyEl ? parseFloat(dutyEl.value) : NaN;
    p.dutyRate = isFinite(duty) && duty >= 0 ? Math.min(duty, 100) : DEFAULT_PARAMS.dutyRate;
    return p;
  }

  /* 全链路测算：
     ① 国内货值折 USD → ② 香港加价（货值 × 转让定价比例）→ ③ 香港对美售价
     → ④ 关税资本化 → ⑤ 美国产成品成本 → ⑥ 集团毛利 → ⑦ 汇兑损益 */
  function computeModel(p, t) {
    var fxT = p.fxTrade > 0 ? p.fxTrade : 0;
    var domUsd = fxT ? p.costCNY / fxT : 0;

    var isAgent = t.hkRole === 'agent';
    /* 代理场景不形成香港购销加价；同一定量比例仅作为代理服务费测算口径 */
    var markup = isAgent ? 0 : domUsd * t.tpm / 100;
    var agentFee = isAgent ? domUsd * t.tpm / 100 : 0;

    var hkBearsFreight = t.down !== 'FOB';
    var freightHK = hkBearsFreight ? p.freight : 0;
    var freightUS = hkBearsFreight ? 0 : p.freight;

    var hkCost = domUsd + freightHK;
    var hkSale = domUsd + markup + freightHK;

    var duty = hkSale * p.dutyRate / 100;
    var usRaw = hkSale + duty + freightUS;
    var usProdCost = usRaw + p.addCost;

    /* 集团真实经营毛利：剔除内部加价，仅保留对外交易 */
    var groupGross = p.endPrice - (domUsd + p.freight + duty + p.addCost);

    /* 香港 CNY 应付重估：交易日入账、期末重估，差异为汇兑损益（正数为收益） */
    var fxGain = (fxT && p.fxClose > 0) ? (p.costCNY / fxT - p.costCNY / p.fxClose) : 0;

    /* 国内 USD 应收重估（CNY 口径） */
    var domFxGainCNY = domUsd * (p.fxClose - p.fxTrade);

    return {
      domUsd: domUsd,
      markup: markup,
      agentFee: agentFee,
      hkCost: hkCost,
      hkSale: hkSale,
      hkBearsFreight: hkBearsFreight,
      freightHK: freightHK,
      freightUS: freightUS,
      duty: duty,
      usRaw: usRaw,
      usProdCost: usProdCost,
      endPrice: p.endPrice,
      groupGross: groupGross,
      groupGrossRate: p.endPrice ? groupGross / p.endPrice * 100 : 0,
      fxGain: fxGain,
      domFxGainCNY: domFxGainCNY,
      /* 当期产成品全部对外销售：未实现毛利全额释放，期末余额为 0 */
      unrealizedOpening: markup,
      unrealizedReleased: markup,
      unrealizedEnd: 0,
      pretax: groupGross + fxGain
    };
  }

  function buildAmounts(m) {
    var CNY = 'CNY';
    var USD = 'USD';
    var half = m.addCost / 2;
    var zero = '—';

    var map = {
      /* ② 起运、货权转移 */
      node2: {
        hq: [
          [money(params.costCNY, CNY), money(params.costCNY, CNY)],
          [money(params.costCNY, CNY), money(params.costCNY, CNY)]
        ],
        hk: [
          [money(m.hkCost, USD), money(m.domUsd, USD)]
        ],
        diff: [
          [money(params.costCNY, CNY), money(params.costCNY, CNY), money(m.markup, USD)],
          [money(m.domUsd, USD), money(m.domUsd, USD)],
          [money(m.hkSale, USD), money(m.hkCost, USD), money(0, USD)]
        ]
      },
      /* ③ 单证流转、两段付汇 */
      node3: {
        hq: [
          [money(params.costCNY, CNY), money(0, CNY), zero, money(m.domUsd, USD)]
        ],
        hk: [
          [money(m.domUsd, USD), zero, money(m.domUsd, USD)],
          [money(m.domUsd, USD), money(0, USD), zero, money(m.domUsd, USD)]
        ],
        us: [
          [money(m.domUsd, USD), zero, money(m.domUsd, USD)]
        ],
        diff: [
          [money(m.domUsd, USD), money(m.domUsd, USD)]
        ]
      },
      /* ④ 到港、清关、原材料入库 */
      node4: {
        us: [
          [money(m.usRaw, USD), money(m.hkSale, USD), money(m.duty + m.freightUS, USD)]
        ],
        diff: [
          [money(m.hkSale, USD), money(m.hkCost, USD), money(m.markup, USD)]
        ]
      },
      /* ⑤ 领用、投入加工 */
      node5: {
        us: [
          [money(m.usRaw, USD), money(m.usRaw, USD)]
        ]
      },
      /* ⑥ 在制品、半成品、产成品入库 */
      node6: {
        us: [
          [money(half, USD), money(half, USD), money(m.addCost, USD)],
          [money(m.usProdCost, USD), money(m.usRaw, USD), money(half, USD), money(half, USD)]
        ]
      },
      /* ⑦ 产成品外销、确认收入 */
      node7: {
        us: [
          [money(m.endPrice, USD), money(m.endPrice, USD)],
          [money(m.usProdCost, USD), money(m.usProdCost, USD)]
        ],
        diff: [
          [money(m.hkSale, USD), money(m.hkCost, USD), money(m.markup, USD)],
          [money(m.unrealizedReleased, USD), money(m.unrealizedReleased, USD)],
          [money(m.unrealizedReleased, USD), money(m.unrealizedReleased, USD)]
        ]
      },
      /* ⑧ 期末外币重估 */
      node8: {
        hq: [
          [moneySigned(m.domFxGainCNY, CNY), moneySigned(m.domFxGainCNY, CNY)],
          [moneySigned(m.domFxGainCNY, CNY), moneySigned(m.domFxGainCNY, CNY)]
        ],
        hk: [
          [moneySigned(m.fxGain, USD), moneySigned(m.fxGain, USD)],
          [moneySigned(m.fxGain, USD), moneySigned(m.fxGain, USD)]
        ]
      },
      /* ⑨ 集团合并抵消 */
      node9: {
        diff: [
          [money(m.hkSale, USD), money(m.hkCost, USD), money(m.markup, USD)],
          [money(m.domUsd, USD), money(m.domUsd, USD)],
          [money(m.unrealizedReleased, USD), money(m.unrealizedReleased, USD)],
          [zero, zero]
        ]
      }
    };

    /* 代理场景的分录含义不同，不能沿用独立主体按索引注入的金额。
       代理服务费使用同一定量比例测算，默认场景比例为 0，仍显示 0.00 而非空值。 */
    if (getScenario().hkRole === 'agent') {
      var fee = isFinite(m.agentFee) ? m.agentFee : 0;
      var total = m.hkSale + fee;
      var cnySale = m.hkSale * params.fxTrade;
      /* 起运仅确认货款往来；代理服务费在节点③服务完成及结算时确认。 */
      map.node2.hq = [
        [money(cnySale, CNY), money(cnySale, CNY)],
        [money(params.costCNY, CNY), money(params.costCNY, CNY)]
      ];
      map.node2.hk = [[money(m.hkSale, USD), money(m.hkSale, USD)]];
      map.node2.diff = [[money(m.hkSale, USD), money(m.hkSale, USD)]];
      map.node3.hq = [[money(cnySale, CNY), money(0, CNY), zero, money(cnySale, CNY)]];
      map.node3.hk = [
        [money(total, USD), money(m.hkSale, USD), money(fee, USD)],
        [money(m.hkSale, USD), money(0, USD), zero, money(m.hkSale, USD)]
      ];
      map.node3.us = [[money(m.hkSale, USD), money(fee, USD), zero, money(total, USD)]];
      map.node3.diff = [[money(m.hkSale, USD), money(m.hkSale, USD)]];
      map.node4.diff = [];
      map.node7.diff = [[money(fee, USD), money(fee, USD)]];
      map.node9.diff = [
        [money(total, USD), money(total, USD)],
        [money(m.hkSale, USD), money(m.hkSale, USD)],
        [money(fee, USD), money(fee, USD)],
        [zero, zero]
      ];
    }
    return map;
  }

  function updateParamsSummary() {
    var el = document.getElementById('paramSummary');
    if (!el || !model) return;
    var t = getTerms();
    var sc = getScenario();
    var isAgent = sc.hkRole === 'agent';
    el.textContent = '当前场景：' + sc.label +
      '｜上游（国内总部 → 香港平台）' + t.up +
      '；下游（香港平台 → 美国工厂）' + t.down +
      '；' + (isAgent ? '代理服务费率 ' : '转让定价加价比例 ') + fmt(t.tpm, 2) + '%' +
      '｜' + (isAgent ? '代收货款（含适用运保） ' : '香港对美售价 ') + money(model.hkSale, 'USD') +
      '；美国产成品成本 ' + money(model.usProdCost, 'USD') +
      '；合并税前利润 ' + money(model.pretax, 'USD');
  }

  /* 顶部常驻摘要条 */
  function updateAssumeBar() {
    var el = document.getElementById('assumeBarText');
    if (!el) return;
    var sc = getScenario();
    window.CURRENT_SCENARIO = state.scenario;
    el.textContent = sc.label;
  }

  function recalc(showMsg) {
    params = readParams();
    var t = getTerms();
    model = computeModel(params, t);
    amountMap = buildAmounts(model);
    updateParamsSummary();

    var nodesPage = document.getElementById('page-nodes');
    if (nodesPage && !nodesPage.classList.contains('hidden')) renderNodePanel();

    if (showMsg) {
      showToast('测算已更新：合并税前利润 ' + money(model.pretax, 'USD'));
    }
  }

  /* ---------------- 供应链节点引擎 ---------------- */

  function currentNode() {
    for (var i = 0; i < NODES.length; i++) {
      if (NODES[i].id === state.nodeId) return NODES[i];
    }
    return NODES[0] || null;
  }

  function renderNodeList() {
    var el = document.getElementById('nodeList');
    if (el) {
      el.innerHTML = NODES.map(function (n, i) {
        var done = i < state.progress;
        return '<li>' +
          '<button type="button" class="node-item' + (n.id === state.nodeId ? ' active' : '') +
          (done ? ' done' : '') + '" data-node="' + n.id + '">' +
          '<span class="node-seq">' + esc(n.seq) + '</span>' + esc(n.title) +
          (done ? '<span class="node-check">✓</span>' : '') +
          '</button></li>';
      }).join('');
    }
    renderFlow();
    renderMap();
  }

  /* 全链路节点流程卡片 */
  function renderFlow() {
    var el = document.getElementById('flowTrack');
    if (!el) return;
    el.innerHTML = NODES.map(function (n) {
      var meta = NODE_META[n.id] || {};
      return '<button type="button" class="flow-card' + (n.id === state.nodeId ? ' active' : '') +
        '" data-node="' + n.id + '" data-tip="' + esc(meta.desc || '') + '">' +
        '<span class="flow-card-top">' +
        '<span class="flow-ico">' + iconSvg(meta.icon) + '</span>' +
        '<span class="flow-num">' + esc(n.seq) + '</span>' +
        '</span>' +
        '<span class="flow-name">' + esc(n.title) + '</span>' +
        '<span class="flow-desc">' + esc(meta.desc || '') + '</span>' +
        '</button>';
    }).join('');
  }

  /* 地图链路与节点标记联动 */
  function renderMap() {
    var meta = NODE_META[state.nodeId] || {};
    var segs = (meta.map || '').split(' ');
    var has = function (k) { return segs.indexOf(k) !== -1; };

    document.querySelectorAll('[data-seg]').forEach(function (el) {
      el.classList.toggle('active', has(el.getAttribute('data-seg')));
    });

    document.querySelectorAll('[data-pin]').forEach(function (el) {
      var pin = el.getAttribute('data-pin');
      var on = pin === 'cn' ? has('cnhk') : (pin === 'hk' ? (has('cnhk') || has('us')) : has('us'));
      el.classList.toggle('active', on);
    });
  }

  function nodeStats(n) {
    var a = n.accounting || {};
    var journals = 0;
    ['hq', 'hk', 'us', 'consolidation'].forEach(function (k) {
      (a[k] || []).forEach(function (it) { if (it && it.journal) journals += 1; });
    });
    ((n.diff || {}).entries || []).forEach(function (it) { if (it && it.journal) journals += 1; });

    var s = n.standards || {};
    var standards = ['hq', 'hk', 'us', 'consolidation'].reduce(function (acc, k) {
      return acc + ((s[k] || []).length);
    }, 0);

    return {
      journals: journals,
      standards: standards,
      risks: (n.auditRisks || []).length,
      estimates: (n.estimates || []).length
    };
  }

  function selectNode(id) {
    if (!id) return;
    state.nodeId = id;
    state.tab = 'accounting';
    renderNodeList();
    renderNodePanel();
  }

  function renderNodePanel() {
    var panel = document.getElementById('nodePanel');
    if (!panel) return;
    var node = scenarioView(currentNode());
    if (!node) { panel.innerHTML = phBox('未加载节点数据'); return; }

    var meta = NODE_META[node.id] || {};
    var st = nodeStats(node);
    if (node.id === 'node2') st.journals = 3;

    panel.innerHTML =
      '<div class="portrait-head">' +
        '<div class="portrait-seq">' + esc(node.seq) + '</div>' +
        '<div class="portrait-main">' +
          '<div class="portrait-kicker">节点画像</div>' +
          '<h3>' + esc(node.title) + '</h3>' +
          '<div class="portrait-desc">' + esc(meta.desc || '') + '</div>' +
          '<div class="portrait-chips">' +
            '<span class="chip">业务动作<b>' + (meta.map ? (meta.map.indexOf('cnhk') !== -1 && meta.map.indexOf('us') !== -1 ? '国内 · 香港 · 美国' : meta.map.indexOf('cnhk') !== -1 ? '国内 · 香港' : '香港 · 美国') : '集团口径') + '</b></span>' +
            '<span class="chip">会计分录<b>' + st.journals + ' 组</b></span>' +
            '<span class="chip">准则依据<b>' + st.standards + ' 项</b></span>' +
            '<span class="chip">审计风险<b>' + st.risks + ' 条</b></span>' +
            '<span class="chip">关键判断<b>' + st.estimates + ' 条</b></span>' +
          '</div>' +
        '</div>' +
        '<div class="portrait-note">金额按当前输入实时测算<br>业务条件见顶部假设条</div>' +
      '</div>' +
      '<div class="read-order">' +
        '<span class="read-order-label">阅读顺序</span>' +
        '<span>业务背景</span><i>→</i><span>会计处理</span><i>→</i><span>报表影响</span><i>→</i><span>风险与控制</span>' +
        '<span class="read-order-hint">会计处理见「做账规范」，报表影响见「准则差异与合并处理」，风险与证据见「审计风险清单」</span>' +
      '</div>' +
      (node.id === 'node2' && window.NODE2_CASE ? window.NODE2_CASE.panelHtml() : '') +
      '<div class="tabs">' +
        TABS.map(function (t) {
          return '<button type="button" class="tab-btn' + (state.tab === t.key ? ' active' : '') +
            '" data-tab="' + t.key + '">' + t.label + '</button>';
        }).join('') +
      '</div>' +
      '<div class="tab-body">' + renderTab(node, state.tab) + '</div>';
  }

  function renderTab(node, key) {
    /* 节点②以计算引擎输出的分录为唯一权威版本，不再叠加 data.js 中的静态分录，
       避免同一主体、同一时点的会计处理出现两套内容。 */
    if (node.id === 'node2' && window.NODE2_CASE) {
      return window.NODE2_CASE.tabHtml(key);
    }
    if (key === 'accounting') {
      var base = tabAccounting(node);
      if (node.id === 'node3' && window.NODE2_CASE) {
        base += window.NODE2_CASE.settlementSummaryHtml();
      }
      return base;
    }
    if (key === 'standards') return tabStandards(node);
    if (key === 'audit') return tabAudit(node);
    if (key === 'compliance') return tabCompliance(node);
    if (key === 'estimates') return tabEstimates(node);
    return tabDiff(node);
  }

  /* 纵向分块容器：大标题 + 若干顺序排列的分部 */
  function sectionPart(title, inner) {
    return '<section class="sec-part">' +
      '<h5 class="sec-part-title">' + title + '</h5>' +
      '<div class="sec-part-body">' + inner + '</div>' +
      '</section>';
  }

  /* 主体无账务处理时的显式标注 */
  function entityBody(items, entity) {
    if (!items || !items.length) {
      return '<div class="no-entry">' +
        '<span class="no-entry-tag">【本节点' + esc(entity) + '无账务处理】</span>' +
        '<span class="no-entry-why">该主体在本节点未发生需入账的交易或事项，故不编制会计分录，仅保留业务台账备查。</span>' +
        '</div>';
    }
    return richItems(items);
  }

  /* Tab1 做账规范：国内总部 → 香港子公司 → 美国工厂 → 集团合并，纵向四段 */
  function tabAccounting(node) {
    var a = node.accounting || {};
    var intro = a.intro ? '<div class="sec-lead">' + renderItem(a.intro) + '</div>' : '';
    return '<h3 class="sec-title">做账规范</h3>' + intro +
      '<p class="sec-note">当前业务条件：' + esc(getScenario().label) + '。以下按核算主体列示本节点的业务环节与会计分录。</p>' +
      '<div class="sec-flow">' +
      sectionPart('第一部分 · 国内总部（法人单体 · 本位币 CNY）',
        sectionRender(node.id, 'hq', function () {
          return entityBody(a.hq, '国内总部');
        })) +
      sectionPart('第二部分 · 香港子公司（法人单体 · 本位币 USD）',
        sectionRender(node.id, 'hk', function () {
          return entityBody(a.hk, '香港子公司');
        })) +
      sectionPart('第三部分 · 美国工厂（法人单体 · 本位币 USD）',
        sectionRender(node.id, 'us', function () {
          return entityBody(a.us, '美国工厂');
        })) +
      sectionPart('第四部分 · 集团合并层面（集团报告口径）',
        sectionRender(node.id, 'consolidation', function () {
          return entityBody(a.consolidation, '集团合并层面');
        })) +
      '</div>';
  }

  /* Tab2 准则依据：法人单体账簿口径 + 集团合并报告口径，纵向四段 */
  function tabStandards(node) {
    var s = node.standards || {};
    return '<h3 class="sec-title">准则依据</h3>' +
      '<p class="sec-note">CAS、HKFRS / HKAS、US GAAP（ASC）分别适用于三个法人主体的单体账簿；集团合并层面按集团报告口径单独列示。</p>' +
      '<div class="sec-flow">' +
      sectionPart('第一部分 · 国内总部（CAS 企业会计准则 · 单体账簿口径）',
        standardsBlock(s.hq, '本节点国内总部无适用准则条目')) +
      sectionPart('第二部分 · 香港子公司（HKFRS / HKAS · 单体账簿口径）',
        standardsBlock(s.hk, '本节点香港子公司无适用准则条目')) +
      sectionPart('第三部分 · 美国工厂（US GAAP · ASC · 单体账簿口径）',
        standardsBlock(s.us, '本节点美国工厂无适用准则条目')) +
      sectionPart('第四部分 · 集团合并层面（集团报告口径）',
        standardsBlock(s.consolidation, '本节点合并层面无适用准则条目')) +
      '</div>';
  }

  /* 准则条目：标题 + 本节点应用释义 */
  function standardsBlock(items, placeholder) {
    if (!items || !items.length) return phBox(placeholder);
    return '<div class="std-list">' + items.map(function (it) {
      if (typeof it === 'string') {
        return '<div class="std-item"><div class="std-title">' + esc(it) + '</div></div>';
      }
      return '<div class="std-item">' +
        '<div class="std-title">' + esc(it.title || '') + '</div>' +
        (it.detail ? '<p class="std-detail">' + esc(it.detail) + '</p>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  /* 审计风险补充字段：[成因, 内控关注, 审计证据]，与 data.js 中各节点 auditRisks 顺序一一对应 */
  var AUDIT_DETAIL = {
    node1: [
      ['上下游合同由不同业务团队分别谈判，缺少条款交叉比对，FOB / CIF 的装运港控制权与运保责任约定不清。',
        '立项阶段法务与财务联合会签，使用 Incoterms 对照检查表逐项勾稽两套合同后方可盖章生效。',
        '上游销售合同、下游采购合同原件、Incoterms 对照检查表、合同评审会签记录。'],
      ['香港加价由业务口头确定，未履行关联交易定价审批，也未准备 CUP 可比分析与同期资料。',
        '加价率纳入集团关联交易定价审批流程，年度更新可比分析并归档同期资料。',
        '关联交易定价审批单、CUP 可比分析报告、同期资料、税务顾问意见。'],
      ['以简式订单替代正式合同，定价、汇率、质保、索赔等关键条款依赖邮件确认。',
        '启用跨境销售合同标准模板，关键条款清单式核对，缺项不得进入执行环节。',
        '标准合同模板、条款核对清单、补充协议及邮件往来、法务审查意见。'],
      ['立项以业务会议口头决策，未设评审节点与审批流，资料散落在个人邮箱。',
        '建立立项评审机制与线上审批流，明确风险评估、法务、财务会签节点，资料集中归档。',
        '立项申请单、评审会议纪要、审批流记录、风险评估表、归档清单。'],
      ['报价以人民币成本倒推，签约时未识别外币敞口，也未约定汇率调整或锁汇机制。',
        '立项时测算外币敞口与汇率敏感性，合同加入汇率调整条款，财务复核后方可签署。',
        '汇率敞口测算表、敏感性分析、远期结售汇协议、合同汇率条款。'],
      ['业务只关注成交价，未在报价前核查 HS 编码、原产地规则及 301 / 反倾销清单。',
        '建立商品合规预审机制，HS 归类意见与原产地判定作为立项必备附件。',
        'HS 归类意见、原产地判定说明、关税测算表、USTR / CBP 清单检索记录。']
    ],
    node2: [
      ['销售人员按开票或报关时点确认收入，未核对 FOB / CIF 装运港控制权转移证据，或将 CIF 误认为目的港交付。',
        '收入确认政策按 FOB / CIF 统一以已装船提单判断控制权，月末由财务复核，CIF 仅另行核对运保承担。',
        '销售合同、出口报关单、已装船提单、贸易条款检查表、收入确认复核表。'],
      ['出货后未取得已装船提单，仅凭合同与发票入账，物流单据未归档。',
        '出运后三个工作日内归档提单与装箱单，系统校验提单号与报关单一致性。',
        '已装船提单（B/L）、装箱单、报关单、货代交接记录。'],
      ['应收应付跨币种，交易日汇率取数口径未统一，期末重估由不同人员分别处理。',
        '统一汇率来源与交易日定义，期末由财务共享中心集中重估并双人复核。',
        '交易日与期末汇率表、外币往来明细账、重估计算表、复核签字记录。'],
      ['香港加价按固定比例加成，未做功能风险分析与可比公司筛选。',
        '年度转让定价政策经审批，留存可比分析与本地文档，按年复核加价合理性。',
        '转让定价政策文件、可比公司分析、本地文档、关联交易明细账。'],
      ['两层内部交易由不同主体记账，合并底稿只取直接购销，未穿透至最终存货。',
        '建立内部交易与存货流转台账，合并前完成内部往来对账并清理差异。',
        '内部购销明细、往来对账单、未实现毛利台账、合并抵消底稿。'],
      ['报关单、发票、收汇水单由不同部门维护，信息不一致，退税申报前未勾稽。',
        '实行报关单、发票、收汇水单三单匹配校验，异常票据挂起待查。',
        '出口报关单、增值税专用发票、收汇水单、退税申报表、三单核对记录。']
    ],
    node3: [
      ['银行手续费按付款方默认承担，未按合同 SHA / OUR / BEN 约定区分采购相关与融资相关。',
        '付汇前核对手续费承担条款，财务按性质分别归集资本化或费用化。',
        '付汇合同条款、银行手续费回单、费用归集凭证、会计政策说明。'],
      ['付款日与记账日跨日，出纳直接取当日中间价，未按交易日即期汇率折算。',
        '明确交易日即期汇率取数规则，付款凭证附汇率截图并由复核人确认。',
        '付汇水单、汇率截图、外币应付明细账、折算计算表。'],
      ['合同主体、发票开具方、收付款方、提单发货人分属不同主体，业务未做一致性校验。',
        '建立合同、发票、资金、物流四流匹配检查表，差异需业务与法务书面说明。',
        '合同、发票、银行水单、提单、四流匹配表、差异说明。'],
      ['业务人员不熟悉跨境清算模式，佣金与手续费混记，存在重复报销。',
        '付汇申请单固化手续费模式字段，财务按模式核对到账金额后入账。',
        '付汇指令、SWIFT 报文、银行扣费明细、到账金额核对表。'],
      ['付汇通过网银批量操作，业务背景资料未随单归档，事后补录不及时。',
        '付款前完成单证齐套审核，未齐套不得放款，档案按月装订归档。',
        '付款申请单、合同与发票、银行水单、业务背景说明、档案清单。'],
      ['集团内部资金调拨以口头安排为主，未签结算协议，往来长期挂账。',
        '关联方资金往来签订结算协议，约定账期与计息规则，按月对账。',
        '资金结算协议、往来对账单、计息计算表、董事会决议。']
    ],
    node4: [
      ['清关代理合并开票，仓储费、滞港费与关税混列，财务按发票总额入账。',
        '按入库前与入库后划分费用清单，代理费按明细拆分，超期费用单独审批。',
        '清关代理发票及明细、仓储与滞港费单据、入库单、费用分摊表。'],
      ['关税由代理垫付后月结，财务未按报关单逐票核对，误计入期间费用。',
        '关税按报关单逐票入账并资本化至存货，月末与代理对账单勾稽。',
        '报关单、关税缴款书、代理对账单、存货成本计算表。'],
      ['出口方提供的原产地证与实际生产地不符，进口申报沿用香港中转信息。',
        '申报前核验原产地证与生产记录，HS 编码与原产地实行双人复核。',
        '原产地证书、生产工单、供应商声明、进口申报表、CBP 问询记录。'],
      ['仓储与生产部门按到货日移交，财务误将 CIF 按目的港交付确认，未区分 FOB / CIF 的装运港控制权时点。',
        'FOB 与 CIF 均以已装船提单判断控制权，到货签收仅用于清关及入库核对。',
        '提单、到货签收单、入库单、FOB / CIF 贸易条款判定表。'],
      ['清关资料由货代单线保管，未回传企业归档，存货入账缺少外部凭证。',
        '清关完成后五个工作日内回传全套单据，系统挂接存货凭证号。',
        '报关单、关税税单、提单、到货签收单、代理资料交接清单。'],
      ['货值、关税、杂费由不同人员分别录入，汇率与分摊口径不一致。',
        '使用存货成本计算模板，货值加关税加运费统一口径，财务经理复核。',
        '商业发票、关税税单、运费发票、成本计算表、复核记录。']
    ],
    node5: [
      ['生产部门将报废、毁损统一填为正常损耗，财务未区分非正常损失。',
        '损耗按正常与非正常分类审批，非正常损失单独走审批与责任认定流程。',
        '领料单、报废单、损耗审批表、责任认定报告、成本计算表。'],
      ['车间手工领料，月末一次性补录，工单与库存台账未做数量勾稽。',
        '领料扫码过账，工单与领料单数量日清日结，月末盘点并分析差异。',
        '领料单、生产工单、库存台账、盘点表、账实差异分析。'],
      ['损耗分摊比例每期由车间自行确定，未形成书面分摊规则。',
        '固化损耗分摊方法并纳入会计政策，方法变更需审批并说明理由。',
        '成本分摊规则文件、分摊计算表、政策变更审批、各期口径对比分析。'],
      ['质检发现瑕疵仅作退料处理，未同步触发存货减值评估流程。',
        '质检不合格与减值评估联动，月末跌价测试覆盖在库原材料。',
        '质检报告、退料单、存货跌价测试表、可变现净值测算依据。'],
      ['在制品跨主体流转，合并层面未按存货状态更新未实现毛利台账。',
        '按原材料、在制品、产成品分状态维护毛利台账，月度更新并复核。',
        '未实现毛利台账、存货状态表、内部交易明细、合并调整底稿。'],
      ['车间辅料与线边仓未纳入盘点范围，账实差异长期未清理。',
        '实行月度循环盘点与年度全面盘点，差异经审批后调整账面记录。',
        '盘点计划与盘点表、账实差异表、盘盈盘亏审批、调整凭证。']
    ],
    node6: [
      ['车间费用与总部管理费用共用报销科目，月末按比例粗放分摊。',
        '设置制造费用明细科目与归集规则，期间费用不得计入生产成本。',
        '费用报销单、制造费用明细账、分摊表、科目对照表。'],
      ['标准成本年度未更新，成本差异全部结转损益，未在存货与销货成本间分摊。',
        '年度复核标准成本，差异按存货与销货比例分摊，重大差异专项分析。',
        '标准成本卡、成本差异计算表、差异分摊底稿、差异分析报告。'],
      ['完工程度由车间主任经验估计，无工时或投料记录支撑。',
        '以工时与投料进度作为完工率依据，月末由成本会计复核。',
        '工时记录、投料单、完工程度计算表、复核签字。'],
      ['工序间移转凭口头交接，无转移单，结转数量依靠倒挤。',
        '工序转移单随物流流转并扫码过账，月末核对数量。',
        '工序转移单、生产工单、库存台账、数量核对表。'],
      ['销售端滞销信息未反馈至财务，跌价测试仅按年度执行。',
        '建立库龄与滞销预警，按季度执行跌价测试，异常品单独评估。',
        '库龄分析表、销售订单与预测、跌价测试表、可变现净值依据。'],
      ['合并底稿按固定比例抵消，未按对外销售数量释放未实现内部毛利。',
        '按产成品对外销售比例逐笔释放未实现毛利，月末复核台账余额。',
        '未实现毛利台账、对外销售明细、抵消与转回计算表、合并底稿索引。']
    ],
    node7: [
      ['以开票或收款作为确认依据，未取得客户签收或控制权转移证据。',
        '收入确认以签收单或提单为准，月末收入清单由财务复核后入账。',
        '外销合同、提单、客户签收单、销售发票、收入确认复核表。'],
      ['折扣返利按实际发生处理，未在确认收入时估计可变对价。',
        '建立折扣返利台账，按期望值或最可能金额估计可变对价并复核。',
        '合同返利条款、返利台账、可变对价估计表、历史赔付数据。'],
      ['收入按订单确认，成本按月末汇总结转，订单与批次未建立对应关系。',
        '收入与成本按批次配比结转，系统校验收入成本匹配率。',
        '销售明细账、成本结转表、批次对应表、毛利分析。'],
      ['已计提跌价的产成品对外销售时，未同步转销存货跌价准备。',
        '销售结转时同步结转跌价准备，月末复核准备余额合理性。',
        '存货跌价准备明细账、销售成本结转凭证、跌价转销计算表。'],
      ['单证由货代与销售分别保管，收入凭证未挂接物流单据。',
        '收入凭证必须挂接合同、提单与签收单，缺件不得确认收入。',
        '外销合同、提单、签收单、发票、单证齐套检查表。'],
      ['合并抵消按期末余额一刀切，未考虑本期已对外销售部分应释放的毛利。',
        '按本期对外销售比例计算应释放毛利，编制抵消与转回分录。',
        '未实现毛利台账、对外销售比例计算表、抵消分录、合并底稿。']
    ],
    node8: [
      ['将存货、固定资产等非货币性项目一并重估，混淆货币性项目定义。',
        '重估清单按科目性质预先固化，非货币性项目排除并单独复核。',
        '外币科目清单、重估范围确认表、准则依据说明、复核记录。'],
      ['期末重估误用平均汇率或交易日汇率，汇率来源不统一。',
        '统一取资产负债表日央行或权威机构即期汇率，附汇率截图备查。',
        '期末汇率表、汇率来源截图、重估计算表。'],
      ['内部往来汇兑差额被直接抵消，净投资折算差额计入当期损益。',
        '严格区分交易汇兑损益与其他综合收益，列报前由合并会计复核。',
        '汇兑损益明细表、列报底稿、其他综合收益明细账、复核签字。'],
      ['外币应收应付按历史汇率挂账，月末未生成重估清单，漏做重估。',
        '科目属性维护货币性标识，月末自动生成重估清单并核对总账。',
        '科目属性表、外币往来明细账、重估清单、差异调整凭证。'],
      ['香港对国内 CNY 应付未单独设台账，汇兑损益无法与往来余额匹配。',
        '建立 CNY 应付敞口台账，按月重估并与总账、往来账核对。',
        '敞口台账、往来对账单、重估计算表、总账核对表。'],
      ['合并折算由报表岗手工处理，未区分境外经营折算与交易汇兑损益。',
        '折算差额单独归集至其他综合收益，交易汇兑损益计入财务费用，双人复核。',
        '合并折算工作底稿、其他综合收益明细账、财务费用明细账、复核记录。']
    ],
    node9: [
      ['各主体记账时点不一致，往来余额未对账，抵消仅取单边数据。',
        '合并前完成三方往来对账，差异逐笔清理并留痕，未清理不得出表。',
        '内部往来对账单、差异调节表、抵消分录、合并底稿。'],
      ['台账未按存货状态更新，新增、释放、期末留存毛利混在一起。',
        '按原材料、在制品、产成品、已对外销售分状态维护台账，月度结转。',
        '未实现毛利台账、存货状态表、毛利释放计算表、合并底稿索引。'],
      ['损益项目误用期末汇率折算，未采用交易发生日或近似平均汇率。',
        '折算规则固化在合并模板，资产负债表与损益表分列适用汇率。',
        '折算汇率表、合并折算底稿、复核记录。'],
      ['合并层未区分境外经营折算差额与集团内部往来汇兑损益。',
        '折算差额归集至其他综合收益，内部往来汇兑损益计入财务费用，合并前复核。',
        '折算差额计算表、汇兑损益明细、其他综合收益明细账。'],
      ['合并底稿先做对外销售再抵消内部交易，毛利释放顺序错误。',
        '固化先抵消内部交易、再结转对外销售的底稿顺序并设置复核节点。',
        '合并抵消底稿、抵消顺序说明、毛利释放计算表。'],
      ['抵消分录未标注来源主体与业务节点，无法追溯至单体数据。',
        '抵消分录统一编号并挂接单体凭证号与节点索引，出表前交叉核对。',
        '抵消分录索引表、单体记账凭证、节点测算底稿、交叉索引核对表。']
    ]
  };

  /* 审计风险在线编辑缓存：nodeId -> [{no,item,cause,control,evidence}]，与 data.js 原文同序 */
  var AUDIT_EDIT = {};

  function getAuditRows(node) {
    var key = node.id + '|' + state.scenario;
    if (AUDIT_EDIT[key]) return AUDIT_EDIT[key];
    var detail = node.auditDetails || AUDIT_DETAIL[node.id] || [];
    var nodeNo = (node.id || '').replace('node', '');
    AUDIT_EDIT[key] = (node.auditRisks || []).map(function (r, i) {
      var o = (typeof r === 'string') ? { item: r } : r;
      var d = detail[i] || ['', '', ''];
      return {
        no: 'R' + nodeNo + '-' + pad2(i + 1),
        item: o.item || '',
        cause: d[0] || '',
        control: d[1] || '',
        evidence: d[2] || ''
      };
    });
    return AUDIT_EDIT[key];
  }

  /* Tab3 审计风险清单：五列全单元格可编辑 */
  function tabAudit(node) {
    var rowsData = getAuditRows(node);
    if (!rowsData.length) return phBox('本节点暂无审计风险事项');

    var cell = function (i, field, rows) {
      var value = rowsData[i][field] || '';
      if (field === 'no') {
        return '<input type="text" class="audit-input audit-input-no" rows="1"' +
          ' data-a-key="' + node.id + '|' + state.scenario + '" data-a-i="' + i + '" data-a-f="no"' +
          ' value="' + esc(value) + '">';
      }
      return '<textarea class="audit-input" rows="' + rows + '"' +
        ' data-a-key="' + node.id + '|' + state.scenario + '" data-a-i="' + i + '" data-a-f="' + field + '">' +
        esc(value) + '</textarea>';
    };

    var body = rowsData.map(function (r, i) {
      return '<tr>' +
        '<td>' + cell(i, 'no', 1) + '</td>' +
        '<td>' + cell(i, 'item', 3) + '</td>' +
        '<td>' + cell(i, 'cause', 3) + '</td>' +
        '<td>' + cell(i, 'control', 3) + '</td>' +
        '<td>' + cell(i, 'evidence', 3) + '</td>' +
        '</tr>';
    }).join('');

    return '<h3 class="sec-title">审计风险清单</h3>' +
      '<p class="sec-note">按成因、内控关注与审计证据列示本节点风险；单元格支持在线编辑。</p>' +
      '<div class="tbl-wrap audit-wrap"><table class="tbl audit-table"><thead><tr>' +
      '<th class="audit-col-no">风险编号</th><th class="audit-col-item">风险事项</th>' +
      '<th class="audit-col-txt">成因</th><th class="audit-col-txt">内控关注</th><th class="audit-col-txt">审计证据</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  /* Tab4 跨境合规要点：内地 / 香港 / 美国 纵向分块 */
  function tabCompliance(node) {
    var c = node.compliance || {};
    return '<h3 class="sec-title">跨境合规要点</h3>' +
      '<div class="sec-flow">' +
      sectionPart('第一部分 · 内地（海关、外汇、税务）',
        listBlock(c.mainland, '本节点内地无专项合规要求')) +
      sectionPart('第二部分 · 香港（离岸贸易、公司注册、税务）',
        listBlock(c.hk, '本节点香港无专项合规要求')) +
      sectionPart('第三部分 · 美国（进口清关、关税、加工制造）',
        listBlock(c.us, '本节点美国无专项合规要求')) +
      '</div>';
  }

  /* Tab5 管理层会计估计与判断依据：替代情景与例外情形以文本列示 */
  function tabEstimates(node) {
    return '<h3 class="sec-title">会计判断依据</h3>' +
      '<p class="sec-note">列示本节点的会计判断、替代情景与例外情形；结论以当前业务条件为前提。</p>' +
      numberedItems(node.estimates || []);
  }

  /* Tab6 准则差异 & 合并处理 */
  function tabDiff(node) {
    var d = node.diff || {};
    var note = '';
    if (d.note) {
      var notes = Array.isArray(d.note) ? d.note : [d.note];
      note = notes.map(function (t) {
        return '<div class="note">' + esc(t) + '</div>';
      }).join('');
    }
    return '<h3 class="sec-title">准则差异与合并处理</h3>' +
      '<p class="sec-note">按当前业务条件区分内部购销、内部往来、未实现毛利与折算差额；递延所得税影响需结合集团税务政策单独评估。</p>' +
      '<div class="kv-block"><h4>准则差异</h4>' +
      richItems(d.differences, '本节点无同一交易的准则确认与计量差异') +
      '</div>' +
      '<div class="kv-block mt-4"><h4>集团合并调整分录</h4>' +
      sectionRender(node.id, 'diff', function () {
        return entityBody(d.entries, '集团合并层面');
      }) +
      '</div>' + note;
  }

  /* ---------------- 业务前置假设选择器 ---------------- */

  var pendingScenario = 'A';

  function renderScenarioOptions() {
    var el = document.getElementById('scenarioList');
    if (!el) return;
    var map = DATA.scenarios || {};
    var order = DATA.scenarioOrder || Object.keys(map);
    el.innerHTML = order.map(function (k) {
      var s = map[k];
      if (!s) return '';
      var active = pendingScenario === k;
      return '<label class="scenario-opt' + (active ? ' active' : '') + '">' +
        '<input type="radio" name="scenario" value="' + k + '"' + (active ? ' checked' : '') + '>' +
        '<span class="scenario-badge">场景 ' + k + '</span>' +
        '<span class="scenario-text scenario-label">' + esc(s.label) + '</span>' +
        (s.brief ? '<span class="scenario-brief">' + esc(s.brief) + '</span>' : '') +
        '</label>';
    }).join('');
  }

  /* 场景切换时同步节点②的角色输入，避免场景卡片与计算引擎不一致 */
  function syncCaseRole(sc) {
    if (!window.NODE2_CASE || !window.NODE2_CASE.state || !window.NODE2_CASE.state.inputs) return;
    window.NODE2_CASE.state.inputs.hkRole = sc && sc.hkRole === 'agent' ? 'agent' : 'principal';
  }

  function applyScenario() {
    state.scenario = pendingScenario;
    AUDIT_EDIT = {};
    var sc = getScenario();
    syncCaseRole(sc);
    var tpm = document.getElementById('tpmRate');
    if (tpm && isFinite(sc.tpm)) tpm.value = sc.tpm;
    recalc(false);
    renderNodeList();
    renderNodePanel();
    updateAssumeBar();
    updateParamsSummary();
    if (window.V038) {
      window.V038.renderPolicySections();
      window.V038.renderResults();
    }
    showToast('已切换业务条件：' + sc.label);
  }

  function resetScenario() {
    pendingScenario = 'A';
    state.scenario = 'A';
    AUDIT_EDIT = {};
    PARAM_FIELDS.forEach(function (f) {
      var el = document.getElementById(f.id);
      if (el) el.value = DEFAULT_PARAMS[f.key];
    });
    var tpm = document.getElementById('tpmRate');
    if (tpm) tpm.value = DEFAULT_PARAMS.tpm;
    var duty = document.getElementById('gDutyRate');
    if (duty) duty.value = DEFAULT_PARAMS.dutyRate;
    syncCaseRole(getScenario());
    renderScenarioOptions();
    recalc(false);
    renderNodeList();
    renderNodePanel();
    updateAssumeBar();
    updateParamsSummary();
    if (window.V038) {
      window.V038.renderPolicySections();
      window.V038.renderResults();
    }
    showToast('已恢复默认业务条件');
  }

  function bindAssumptionPanel() {
    var toggle = document.getElementById('assumptionToggle');
    var body = document.getElementById('assumptionBody');
    var caret = document.getElementById('assumptionCaret');
    if (toggle && body) {
      toggle.addEventListener('click', function () {
        var collapsed = body.classList.toggle('hidden');
        toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        if (caret) caret.textContent = collapsed ? '展开 ▾' : '收起 ▴';
      });
    }

    var list = document.getElementById('scenarioList');
    if (list) {
      list.addEventListener('change', function (e) {
        var radio = e.target.closest('input[name="scenario"]');
        if (!radio) return;
        pendingScenario = radio.value;
        renderScenarioOptions();
        applyScenario();
      });
    }

    var btnApply = document.getElementById('btnApplyAssumption');
    if (btnApply) btnApply.addEventListener('click', applyScenario);

    var btnReset = document.getElementById('btnResetScenario');
    if (btnReset) btnReset.addEventListener('click', resetScenario);
  }

  var runTimer = null;

  /* 运行测算后按业务时序点亮节点目录 */
  function runProgressSequence() {
    if (runTimer) clearInterval(runTimer);
    state.progress = 0;
    renderNodeList();
    var i = 0;
    runTimer = setInterval(function () {
      i += 1;
      state.progress = i;
      renderNodeList();
      if (i >= NODES.length) {
        clearInterval(runTimer);
        runTimer = null;
      }
    }, 90);
  }

  function bindGlobalParams() {
    PARAM_FIELDS.forEach(function (f) {
      var el = document.getElementById(f.id);
      if (el) el.addEventListener('input', function () { recalc(false); });
    });

    ['tpmRate', 'upTerm', 'downTerm'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(id === 'tpmRate' ? 'input' : 'change', function () { recalc(false); });
    });

    var btnCalc = document.getElementById('btnCalc');
    if (btnCalc) {
      btnCalc.addEventListener('click', function () {
        recalc(true);
        runProgressSequence();
      });
    }

    var btnReset = document.getElementById('btnReset');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        PARAM_FIELDS.forEach(function (f) {
          var el = document.getElementById(f.id);
          if (el) el.value = DEFAULT_PARAMS[f.key];
        });
        if (runTimer) { clearInterval(runTimer); runTimer = null; }
        state.progress = 0;
        state.tariffRisk = false;
        // 重置关税商品数据
        state.products = [];
        state.selectedProductId = null;
        state.productSeq = 0;
        state.tariffSeq = 0;
        initProductsData();
        renderProducts();
        recalc(false);
        renderNodeList();
        showToast('已恢复默认参数');
      });
    }
  }

  /* ---------------- 关税政策管理（独立模块 v2） ---------------- */
  var CLAUSE_TYPES = ['MFN基础关税', '301加征关税', '豁免', '其他'];
  var CLAUSE_STATUS = ['生效中', '临时加征', '已到期', '豁免'];
  var VERIFY_STATUS = ['已核验', '待核验', '需复核'];

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayPlus(n) { var d = new Date(); d.setDate(d.getDate() + n); return fmtDate(d); }

  function daysTo(dateStr) {
    if (!dateStr) return null;
    var p = String(dateStr).split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d.getTime())) return null;
    var t = new Date();
    t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }

  /* 判断条款是否计入综合税率：checked + status != 已到期 + clauseType != 豁免 */
  function isClauseCountable(c) {
    if (!c || !c.checked) return false;
    if (c.status === '已到期') return false;
    if (c.clauseType === '豁免') return false;
    return true;
  }

  /* 条款是否可能适用于该商品：
     checked + 未到期 + 非豁免类型 + 原产地可匹配（原产地为空视为未限定）。
     注意：可适用不等于已核验，未核验条款不进入综合税率计算。 */
  function isClauseApplicable(c, product) {
    if (!c || !c.checked) return false;
    if (c.status === '已到期') return false;
    if (c.clauseType === '豁免') return false;
    var co = (c.origin || '').trim();
    var po = ((product && product.origin) || '').trim();
    if (co && po && co !== po) return false;
    return true;
  }

  /* 综合税率明细：仅累计「已核验且适用」的条款；
     MFN 基础关税同一商品只取一条（取最高适用税率），不叠加；
     301 / 临时附加税 / 其他措施可叠加，但适用条件、原产地与排除条款须已核验。
     存在待核验条款时，状态为「待核验」，前端不得输出确定的综合税率。 */
  function getProductRateDetail(product) {
    var out = { mfn: 0, add: 0, exempt: 0, total: 0, pending: 0, pendingRate: 0, pendingMfn: 0, pendingAdd: 0, applied: 0, status: '已核验', finalStatus: '已确认适用' };
    if (!product || !product.clauses) { out.status = '待核验'; out.finalStatus = '待核验，税负可能低估'; return out; }
    product.clauses.forEach(function (c) {
      if (c.clauseType === '豁免') {
        if (c.checked && c.status !== '已到期') out.exempt += Number(c.rate) || 0;
        return;
      }
      if (!isClauseApplicable(c, product)) return;
      var val = Number(c.rate) || 0;
      if (c.verify !== '已核验') {
        // 待核验条款单独累计，作为潜在税率提示，不并入已确认税率
        out.pending += 1;
        if (c.clauseType === 'MFN基础关税') out.pendingMfn = Math.max(out.pendingMfn, val);
        else out.pendingAdd += val;
        return;
      }
      out.applied += 1;
      if (c.clauseType === 'MFN基础关税') out.mfn = Math.max(out.mfn, val);
      else out.add += val;
    });
    out.total = Math.round(Math.min(100, out.mfn + out.add) * 100) / 100;
    out.pendingRate = Math.round(Math.min(100, out.pendingMfn + out.pendingAdd) * 100) / 100;
    out.status = out.pending > 0 ? '待核验' : '已核验';
    out.finalStatus = out.pending > 0 ? '待核验，税负可能低估' : '已确认适用';
    return out;
  }

  /* 计算单个商品的综合关税税率（仅已核验部分，供模型测算使用） */
  function getProductRate(product) {
    return getProductRateDetail(product).total;
  }

  /* 获取 MFN / 301 / 豁免 分项税率 */
  function getProductBreakdown(product) {
    return getProductRateDetail(product);
  }

  /* 获取当前选中商品的综合税率，供 readParams 调用 */
  function getSelectedProductRate() {
    var p = null;
    for (var i = 0; i < state.products.length; i++) {
      if (state.products[i].productId === state.selectedProductId) { p = state.products[i]; break; }
    }
    return getProductRate(p);
  }

  /* 查找任意商品 */
  function findProduct(id) {
    for (var i = 0; i < state.products.length; i++) {
      if (state.products[i].productId === id) return state.products[i];
    }
    return null;
  }

  /* 查找 HS 编码是否已存在 */
  function hsCodeExists(pid, hs) {
    if (!hs) return false;
    for (var i = 0; i < state.products.length; i++) {
      if (state.products[i].hsCode === hs && state.products[i].productId !== pid) return true;
    }
    return false;
  }

  /* 初始化：预置一条阀门商品（HS 8481.23.11）+ 3 条条款 */
  function initProductsData() {
    if (state.products.length) return;
    state.productSeq = 1;
    state.tariffSeq = 3;
    state.products = [
      {
        productId: 'P' + String(state.productSeq).padStart(4, '0'),
        productName: '阀门',
        hsCode: '8481.23.11',
        origin: '中国',
        expanded: true,
        selected: true,
        clauses: [
          { id: 'cl1', checked: true, effectiveDate: '2025-01-01', rate: 5, clauseType: 'MFN基础关税', note: '美国最惠国基础税率', sourceUrl: '', status: '生效中', expiryDate: '',
            classification: 'HTSUS 8481.23.11 阀门及类似装置', includeCond: '原产于中国的工业阀门', excludeCond: '无', verify: '已核验' },
          { id: 'cl2', checked: true, effectiveDate: '2026-01-15', rate: 12, clauseType: '301加征关税', note: '301调查对华加征临时关税', sourceUrl: 'https://ustr.gov/', status: '临时加征', expiryDate: todayPlus(20),
            classification: '依据 USTR 301 清单归类，HTSUS 8481.23.11', includeCond: '原产于中国、列入 301 清单四的阀门', excludeCond: '经第三国实质性改变并取得原产地证明', verify: '待核验' },
          { id: 'cl3', checked: false, effectiveDate: '2026-06-01', rate: 3, clauseType: '豁免', note: '部分零部件品类临时豁免', sourceUrl: 'https://www.cbp.gov/', status: '豁免', expiryDate: todayPlus(180),
            classification: 'CBP 排除公告项下归类', includeCond: '符合公告描述的部分零部件', excludeCond: '整机成品不适用', verify: '需复核' }
        ]
      },
      {
        productId: 'P' + String(2).padStart(4, '0'),
        productName: '精密齿轮',
        hsCode: '8483.30.10',
        origin: '中国',
        expanded: false,
        selected: false,
        clauses: [
          { id: 'cl4', checked: true, effectiveDate: '2025-01-01', rate: 8, clauseType: 'MFN基础关税', note: '精密机械零部件 MFN', sourceUrl: '', status: '生效中', expiryDate: '',
            classification: 'HTSUS 8483.30.10 齿轮及传动元件', includeCond: '原产于中国的精密齿轮', excludeCond: '无', verify: '已核验' }
        ]
      }
    ];
    state.selectedProductId = state.products[0].productId;
  }

  /* 渲染全局参数区的商品下拉选择（读取关税政策管理模块的商品档案） */
  function renderProductSelect() {
    var sel = document.getElementById('gProductSelect');
    if (!sel) return;
    sel.innerHTML = state.products.map(function (p) {
      var rate = getProductRate(p);
      return '<option value="' + p.productId + '"' + (p.productId === state.selectedProductId ? ' selected' : '') + '>' +
        esc(p.productName) + '（HS ' + esc(p.hsCode) + '｜综合 ' + fmt(rate, 2) + '%）' +
        '</option>';
    }).join('');
  }

  /* 渲染商品编辑区（区域 C：商品清单 + 条款子表格） */
  function renderProducts() {
    renderProductSelect(); // 同步全局参数下拉

    var body = document.getElementById('productBody');
    if (!body) return;

    body.innerHTML = state.products.map(function (p) {
      var rate = getProductRate(p);
      var brk = getProductBreakdown(p);
      var effectiveCount = p.clauses.filter(function (c) { return c.checked && c.status !== '已到期' && c.clauseType !== '豁免'; }).length;
      var rows = '';

      if (p.expanded) {
        rows = '<tr class="tariff-sub-header"><th colspan="12">关税条款子表格（' + esc(p.productName) + '）</th></tr>' +
          '<tr class="tariff-sub-thead">' +
          '<th class="w-10">勾选</th>' +
          '<th class="w-[120px]">生效日期</th>' +
          '<th class="w-[80px]">税率(%)</th>' +
          '<th class="w-[110px]">税率类型</th>' +
          '<th class="w-[90px]">原产地</th>' +
          '<th class="w-[180px]">税则归类依据</th>' +
          '<th class="w-[160px]">适用条件</th>' +
          '<th class="w-[160px]">排除条件</th>' +
          '<th class="w-[100px]">核验状态</th>' +
          '<th class="w-[180px]">备注 / 政策来源</th>' +
          '<th class="w-[110px]">政策状态</th>' +
          '<th class="w-[170px]">到期日期 / 剩余天数</th>' +
          '</tr>' +
          (p.clauses.length ? p.clauses.map(function (c) {
            var days = daysTo(c.expiryDate);
            var statusTier = c.status === '已到期' ? 'tariff-grey' :
              (days !== null && days <= 7 ? 'tariff-danger' :
               (days !== null && days <= 30 ? 'tariff-near' : ''));
            var typeOpts = CLAUSE_TYPES.map(function (s) {
              return '<option value="' + s + '"' + (c.clauseType === s ? ' selected' : '') + '>' + s + '</option>';
            }).join('');
            var statusOpts = CLAUSE_STATUS.map(function (s) {
              return '<option value="' + s + '"' + (c.status === s ? ' selected' : '') + '>' + s + '</option>';
            }).join('');
            var verifyOpts = VERIFY_STATUS.map(function (s) {
              return '<option value="' + s + '"' + (c.verify === s ? ' selected' : '') + '>' + s + '</option>';
            }).join('');
            var txt = function (key, ph) {
              return '<input type="text" class="field-input" data-c-field="' + key + '" data-c="' + p.productId + ':' + c.id + '" placeholder="' + ph + '" value="' + esc(c[key] || '') + '">';
            };
            return '<tr class="tariff-sub-row ' + statusTier + '">' +
              '<td class="text-center"><input type="checkbox" data-c-check="' + p.productId + ':' + c.id + '"' +
              (c.checked ? ' checked' : '') + '></td>' +
              '<td><input type="date" class="field-input" data-c-field="effectiveDate" data-c="' + p.productId + ':' + c.id + '" value="' + c.effectiveDate + '"></td>' +
              '<td><input type="number" step="0.01" min="0" max="100" class="field-input" data-c-field="rate" data-c="' + p.productId + ':' + c.id + '" value="' + c.rate + '"></td>' +
              '<td><select class="field-select" data-c-field="clauseType" data-c="' + p.productId + ':' + c.id + '">' + typeOpts + '</select></td>' +
              '<td>' + txt('origin', '原产地') + '</td>' +
              '<td>' + txt('classification', '税则归类依据') + '</td>' +
              '<td>' + txt('includeCond', '适用条件') + '</td>' +
              '<td>' + txt('excludeCond', '排除条件') + '</td>' +
              '<td><select class="field-select" data-c-field="verify" data-c="' + p.productId + ':' + c.id + '">' + verifyOpts + '</select></td>' +
              '<td><input type="text" class="field-input" data-c-field="note" data-c="' + p.productId + ':' + c.id + '" placeholder="备注说明" value="' + esc(c.note) + '">' +
              '<input type="url" class="field-input mt-1" data-c-field="sourceUrl" data-c="' + p.productId + ':' + c.id + '" placeholder="https://政策来源URL" value="' + esc(c.sourceUrl) + '">' +
              (c.sourceUrl && /^https?:\/\//i.test(c.sourceUrl)
                ? '<a class="t-link" href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener">打开政策来源</a>' : '') + '</td>' +
              '<td><select class="field-select" data-c-field="status" data-c="' + p.productId + ':' + c.id + '">' + statusOpts + '</select></td>' +
              '<td><div class="tariff-sub-cell">' +
              '<input type="date" class="field-input" data-c-field="expiryDate" data-c="' + p.productId + ':' + c.id + '" value="' + (c.expiryDate || '') + '">' +
              '<span class="tariff-exp-days">' + (days === null
                ? '<span class="t-nodate">长期有效</span>'
                : '<span class="t-near">' + (days < 0 ? '已过期 ' + (-days) + ' 天' : '剩余 ' + days + ' 天') + '</span>') + '</span>' +
              '<button type="button" class="tariff-del-soft" data-del-clause="' + p.productId + ':' + c.id + '">删除</button>' +
              '</div></td>' +
              '</tr>';
          }).join('') : '<tr class="tariff-sub-empty"><td colspan="12">暂无关税条款，点击下方按钮新增</td></tr>') +
          '<tr class="tariff-sub-actions"><td colspan="12">' +
          '<button type="button" class="btn" data-add-clause="' + p.productId + '">新增关税条款</button>' +
          (p.clauses.length ? '<button type="button" class="tariff-del-soft" data-clear-clauses="' + p.productId + '">清空条款</button>' : '') +
          '</td></tr>';
      }

      // 临期高亮判断：任意计入税率的条款 ≤30 天
      var nearAny = p.clauses.some(function (c) {
        if (!c.checked || c.status === '已到期' || c.clauseType === '豁免') return false;
        var d = daysTo(c.expiryDate); return d !== null && d <= 30;
      });

      return '<tr class="' + (p.productId === state.selectedProductId ? 'tariff-product-selected' : '') +
        (nearAny ? ' tariff-near' : '') + '">' +
        '<td class="text-center"><button type="button" class="tariff-expand-btn" data-expand="' + p.productId + '">' +
        (p.expanded ? '收起 ▲' : '展开 ▼') + '</button></td>' +
        '<td>' + esc(p.productId) + '</td>' +
        '<td><input type="text" class="field-input tariff-inline-edit" data-p-field="productName" data-p="' + p.productId + '" value="' + esc(p.productName) + '"></td>' +
        '<td><input type="text" class="field-input tariff-inline-edit" data-p-field="hsCode" data-p="' + p.productId + '" value="' + esc(p.hsCode) + '" placeholder="HS 编码（不要求唯一）"></td>' +
        '<td><input type="text" class="field-input tariff-inline-edit" data-p-field="origin" data-p="' + p.productId + '" value="' + esc(p.origin || '') + '" placeholder="原产地"></td>' +
        '<td class="tariff-rate-cell">' +
        '已确认 ' + fmt(rate, 2) + '%<span class="tariff-rate-breakdown">MFN ' + fmt(brk.mfn, 2) + '+301 ' + fmt(brk.add, 2) +
        (brk.pending > 0 ? '<br>待核验潜在 +' + fmt(brk.pendingRate, 2) + '%（' + brk.pending + ' 条，税负可能低估）' : '') + '</span>' +
        '</td>' +
        '<td class="text-center"><input type="radio" name="productSelect" data-select-product="' + p.productId + '"' +
        (p.productId === state.selectedProductId ? ' checked' : '') + '></td>' +
        '<td>' +
        '<button type="button" class="tariff-del" data-del-product="' + p.productId + '">删除</button>' +
        '</td>' +
        '</tr>' + rows;
    }).join('');

    // 同步汇总表和看板
    renderSummaryTable();
    renderBoard();
    renderCharts();
    renderTariffAlert();
  }

  /* 到期预警：找到勾选 + 未到期 + 临近到期（≤30天）的条款 */
  function renderTariffAlert() {
    // 供应链页面的简化版（tariffAlert）和独立模块的完整版（tariffAlertModule）
    var html = '';
    var nearAll = [];
    state.products.forEach(function (p) {
      p.clauses.forEach(function (c) {
        if (!isClauseCountable(c)) return;
        var d = daysTo(c.expiryDate);
        if (d !== null && d <= 30) nearAll.push({ product: p, clause: c, days: d });
      });
    });
    if (nearAll.length) {
      html += '<div class="tariff-alert">监测提示：本条关税政策临近到期，需要复核美国贸易政策公告，确认税率是否延续或调整。' +
        '<ul>' + nearAll.map(function (x) {
          return '<li>' + esc(x.product.productName) + '（HS ' + esc(x.product.hsCode) + '）｜' +
            esc(x.clause.clauseType) + '｜税率 ' + fmt(x.clause.rate, 2) + '%｜到期 ' + x.clause.expiryDate +
            '（' + (x.days < 0 ? '已过期 ' + (-x.days) + ' 天' : '剩余 ' + x.days + ' 天') + '）</li>';
        }).join('') + '</ul></div>';
    }
    if (state.tariffRisk) html += '<div class="tariff-risk">关税上升抬升入库成本，挤压项目毛利。</div>';

    // 供应链页面的简化提示
    var els = ['tariffAlert', 'tariffAlertModule'];
    els.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = html;
    });
  }

  /* 商品汇总表（区域 B） */
  function renderSummaryTable() {
    var body = document.getElementById('summaryBody');
    if (!body) return;
    body.innerHTML = state.products.map(function (p) {
      var brk = getProductBreakdown(p);
      var effectiveCount = p.clauses.filter(function (c) { return c.checked && c.status !== '已到期' && c.clauseType !== '豁免'; }).length;
      // 最近到期日：所有非空 expiryDate 中最近的
      var nearest = null, nearestDays = null, nearestStatus = '生效中';
      p.clauses.forEach(function (c) {
        if (!c.expiryDate) return;
        var d = daysTo(c.expiryDate);
        if (d === null) return;
        if (nearestDays === null || d < nearestDays) { nearest = c.expiryDate; nearestDays = d; }
      });
      if (nearestDays !== null) {
        if (nearestDays < 0) nearestStatus = '已到期';
        else if (nearestDays <= 7) nearestStatus = '临期预警';
        else if (nearestDays <= 30) nearestStatus = '临期预警';
      }
      var statusCls = nearestStatus === '已到期' ? 'tariff-grey' :
        (nearestStatus === '临期预警' ? 'tariff-near' : '');
      return '<tr class="' + (p.productId === state.selectedProductId ? 'tariff-product-selected' : '') + '">' +
        '<td>' + esc(p.productId) + '</td>' +
        '<td>' + esc(p.productName) + '</td>' +
        '<td>' + esc(p.hsCode) + '</td>' +
        '<td class="text-right">' + fmt(brk.mfn, 2) + '</td>' +
        '<td class="text-right">' + fmt(brk.add, 2) + '</td>' +
        '<td class="text-right">' + fmt(brk.exempt, 2) + '</td>' +
        '<td class="text-right tariff-rate-cell">' + fmt(brk.total, 2) + '</td>' +
        '<td class="text-right tariff-rate-cell">' + (brk.pending > 0 ? fmt(brk.pendingRate, 2) : '—') + '</td>' +
        '<td class="text-center">' + (brk.pending > 0
          ? '<span class="policy-tag pending">待核验，税负可能低估</span>'
          : '<span class="policy-tag">已确认适用</span>') + '</td>' +
        '<td class="text-center">' + effectiveCount + '</td>' +
        '<td>' + (nearest || '永久') + (nearestDays !== null ? ' (' + (nearestDays < 0 ? '已过期' : '剩' + nearestDays + '天') + ')' : '') + '</td>' +
        '<td><span class="tariff-status-chip ' + statusCls + '">' + nearestStatus + '</span></td>' +
        '<td>' +
        '<button type="button" class="tariff-select-btn" data-select-product="' + p.productId + '"' +
        (p.productId === state.selectedProductId ? ' disabled' : '') + '>' +
        (p.productId === state.selectedProductId ? '测算中' : '选中测算') + '</button>' +
        '</td>' +
        '</tr>';
    }).join('');
  }

  /* 可视化看板（区域 A：预警卡片） */
  function renderBoard() {
    // 商品总数
    var totalProducts = state.products.length;

    // 最高综合税率商品
    var maxItem = null;
    state.products.forEach(function (p) {
      var r = getProductRate(p);
      if (!maxItem || r > maxItem.rate) maxItem = { product: p, rate: r };
    });

    // 即将到期条款数（≤30天，计入税率的）
    var nearCount = 0, expiredCount = 0;
    state.products.forEach(function (p) {
      p.clauses.forEach(function (c) {
        var d = daysTo(c.expiryDate);
        if (d === null) return;
        if (d < 0) expiredCount++;
        else if (d <= 30) nearCount++;
      });
    });

    var el1 = document.getElementById('tbcTotalProducts'); if (el1) el1.textContent = totalProducts;
    var el2 = document.getElementById('tbcMaxRate'); if (el2) el2.textContent = maxItem ? fmt(maxItem.rate, 2) + '%' : '—';
    var el2b = document.getElementById('tbcMaxRateName'); if (el2b) el2b.textContent = maxItem ? (maxItem.product.productName + '（' + maxItem.product.productId + '）') : '—';
    var el3 = document.getElementById('tbcNearExpiry'); if (el3) el3.textContent = nearCount;
    var el4 = document.getElementById('tbcExpired'); if (el4) el4.textContent = expiredCount;
  }

  /* ECharts 图表渲染 */
  var chartDutyStack = null, chartTrend = null;
  var selectedChartProducts = null;

  function initECharts() {
    var box1 = document.getElementById('chartDutyStack');
    var box2 = document.getElementById('chartTrend');
    if (box1 && window.echarts) chartDutyStack = echarts.init(box1);
    if (box2 && window.echarts) chartTrend = echarts.init(box2);

    // 趋势图商品多选下拉
    var sel = document.getElementById('chartTrendProducts');
    if (sel) {
      sel.innerHTML = state.products.map(function (p) {
        return '<option value="' + p.productId + '" selected>' + esc(p.productId + ' · ' + p.productName) + '</option>';
      }).join('');
      sel.addEventListener('change', function () {
        selectedChartProducts = Array.from(sel.selectedOptions).map(function (o) { return o.value; });
        renderCharts();
      });
    }
  }

  function renderCharts() {
    if (!window.echarts) return;

    // 堆叠柱状图：各商品 MFN vs 301/其他
    if (chartDutyStack) {
      var cats = state.products.map(function (p) { return p.productId + ' ' + p.productName; });
      var mfnData = state.products.map(function (p) { return getProductBreakdown(p).mfn; });
      var addData = state.products.map(function (p) { return getProductBreakdown(p).add; });
      var totalData = state.products.map(function (p) { return getProductRate(p); });

      chartDutyStack.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { data: ['MFN 基础关税', '301/其他加征', '综合税率'], top: 0 },
        grid: { left: 40, right: 20, bottom: 60, top: 36 },
        xAxis: { type: 'category', data: cats, axisLabel: { rotate: 0, fontSize: 11 } },
        yAxis: { type: 'value', name: '税率 (%)', nameTextStyle: { fontSize: 11 } },
        series: [
          { name: 'MFN 基础关税', type: 'bar', stack: 'total', data: mfnData, itemStyle: { color: '#165dff' }, barMaxWidth: 40 },
          { name: '301/其他加征', type: 'bar', stack: 'total', data: addData, itemStyle: { color: '#f0a020' }, barMaxWidth: 40 },
          { name: '综合税率', type: 'line', data: totalData, symbol: 'circle', symbolSize: 8, itemStyle: { color: '#1d2129' }, lineStyle: { color: '#1d2129', width: 2 } }
        ]
      });
    }

    // 趋势图：按生效日期排序的累计税率
    if (chartTrend) {
      var products = selectedChartProducts ?
        state.products.filter(function (p) { return selectedChartProducts.indexOf(p.productId) !== -1; }) :
        state.products;

      var trendSeries = products.map(function (p) {
        // 按生效日期排序所有计入税率的条款
        var countable = p.clauses.filter(function (c) { return isClauseCountable(c) && c.effectiveDate; });
        countable.sort(function (a, b) { return a.effectiveDate < b.effectiveDate ? -1 : 1; });
        var cumulative = 0;
        var points = [];
        countable.forEach(function (c) {
          cumulative += Number(c.rate) || 0;
          points.push({ value: [c.effectiveDate, Math.round(cumulative * 100) / 100], name: c.clauseType + '+' + c.rate + '%' });
        });
        // 终点：当前综合税率
        if (countable.length) {
          points.push({ value: [fmtDate(new Date()), getProductRate(p)], name: '当前综合税率' });
        }
        return {
          name: p.productName + '(' + p.productId + ')',
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          data: points
        };
      });

      chartTrend.setOption({
        tooltip: { trigger: 'axis' },
        legend: { data: trendSeries.map(function (s) { return s.name; }), top: 0 },
        grid: { left: 50, right: 20, bottom: 40, top: 36 },
        xAxis: { type: 'time', axisLabel: { fontSize: 11 } },
        yAxis: { type: 'value', name: '累计税率 (%)', nameTextStyle: { fontSize: 11 } },
        series: trendSeries
      });
    }
  }

  /* 导出汇总 xlsx（SheetJS） */
  function exportXlsx() {
    if (!window.XLSX) { showToast('SheetJS 未加载，请检查网络'); return; }
    var now = new Date();
    var fname = '关税汇总_' + now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') + '.xlsx';

    // Sheet1：商品关税汇总
    var summaryRows = [['商品编号', '商品名称', 'HS编码', 'MFN基础税率(%)', '301/加征税率(%)', '豁免税率(%)', '已确认适用税率(%)', '待核验潜在税率(%)', '最终适用税率状态', '有效条款数', '最近到期日', '到期状态']];
    state.products.forEach(function (p) {
      var brk = getProductBreakdown(p);
      var effCount = p.clauses.filter(function (c) { return isClauseCountable(c); }).length;
      var nearest = null, nearestDays = null, nearestStatus = '生效中';
      p.clauses.forEach(function (c) {
        if (!c.expiryDate) return;
        var d = daysTo(c.expiryDate);
        if (d === null) return;
        if (nearestDays === null || d < nearestDays) { nearest = c.expiryDate; nearestDays = d; }
      });
      if (nearestDays !== null) nearestStatus = nearestDays < 0 ? '已到期' : (nearestDays <= 30 ? '临期预警' : '生效中');
      summaryRows.push([p.productId, p.productName, p.hsCode, brk.mfn, brk.add, brk.exempt, brk.total, brk.pending > 0 ? brk.pendingRate : '—', brk.finalStatus, effCount, nearest || '永久', nearestStatus]);
    });

    // Sheet2：关税条款明细
    var detailRows = [['商品编号', '商品名称', 'HS编码', '原产地', '是否勾选', '生效日期', '税率(%)', '税率类型',
      '税则归类依据', '适用条件', '排除条件', '核验状态', '备注', '政策来源URL', '政策状态', '到期日', '剩余天数']];
    state.products.forEach(function (p) {
      p.clauses.forEach(function (c) {
        var days = daysTo(c.expiryDate);
        detailRows.push([
          p.productId, p.productName, p.hsCode, p.origin || c.origin || '',
          c.checked ? '是' : '否',
          c.effectiveDate, c.rate, c.clauseType,
          c.classification || '', c.includeCond || '', c.excludeCond || '', c.verify || '待核验',
          c.note || '', c.sourceUrl || '',
          c.status, c.expiryDate || '',
          days === null ? '—' : (days < 0 ? '已过期 ' + (-days) + ' 天' : '剩余 ' + days + ' 天')
        ]);
      });
    });

    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), '商品关税汇总');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detailRows), '关税条款明细');
    XLSX.writeFile(wb, fname);
    showToast('已导出 ' + fname);
  }

  /* 主渲染函数：串联三个区域 */
  function renderTariffModule() {
    renderBoard();
    renderCharts();
    renderSummaryTable();
    renderProducts();
    renderTariffAlert();
  }

  /* 同步选中商品（V2.1 关税档案不联动节点测算，仅刷新本模块） */
  function syncProductRate() {
    renderTariffModule();
  }

  /* 事件绑定：商品下拉变化（供应链页面） */
  function bindProductsDropdown() {
    initProductsData();
    var gps = document.getElementById('gProductSelect');
    if (gps) {
      gps.addEventListener('change', function () {
        var before = getSelectedProductRate();
        state.selectedProductId = gps.value || null;
        syncProductRate(before);
      });
    }
    renderProductSelect();
  }

  /* 独立模块事件绑定（区域 A/B/C） */
  function bindTariffModule() {
    var panel = document.getElementById('page-tariff');
    if (!panel) return;

    // 导出按钮
    var btnXlsx = document.getElementById('btnExportXlsx');
    if (btnXlsx) btnXlsx.addEventListener('click', exportXlsx);

    // 新增商品
    var btnAdd = document.getElementById('btnAddProduct');
    if (btnAdd) {
      btnAdd.addEventListener('click', function () {
        state.productSeq += 1;
        var id = 'P' + String(state.productSeq).padStart(4, '0');
        state.products.push({
          productId: id,
          productName: '新商品 ' + state.productSeq,
          hsCode: '',
          origin: '',
          expanded: true,
          selected: false,
          clauses: []
        });
        renderProducts();
      });
    }

    // 事件委托（独立模块内的所有编辑）
    panel.addEventListener('change', function (e) {
      // 商品级字段（productName / hsCode 行内编辑）
      var pField = e.target.closest('[data-p-field]');
      if (pField) {
        var ppid = pField.getAttribute('data-p');
        var pKey = pField.getAttribute('data-p-field');
        var pp = findProduct(ppid);
        if (!pp) return;
        if (pKey === 'productName') pp.productName = pField.value;
        else if (pKey === 'hsCode') {
          // HS 编码不要求全库唯一：同一编码可对应不同商品或不同条款，
          // 仅提示确认，便于发现录入重复，不作阻断。
          var hsVal = (pField.value || '').trim();
          if (!hsVal) {
            showToast('HS 编码不能为空');
            pField.value = pp.hsCode;
            return;
          }
          if (hsCodeExists(ppid, hsVal)) {
            showToast('提示：HS 编码 "' + hsVal + '" 已被其他商品使用，请确认是否重复录入');
          }
          pp.hsCode = hsVal;
        } else if (pKey === 'origin') {
          pp.origin = pField.value;
        }
        renderProducts();
        return;
      }
      // 测算选中 radio
      var prodSel = e.target.closest('[data-select-product]');
      if (prodSel && prodSel.tagName === 'INPUT') {
        var before = getSelectedProductRate();
        state.selectedProductId = prodSel.getAttribute('data-select-product');
        var gps2 = document.getElementById('gProductSelect');
        if (gps2) gps2.value = state.selectedProductId;
        syncProductRate(before);
        return;
      }
      // 条款级字段
      var cField = e.target.closest('[data-c-field]');
      if (cField) {
        var pair = cField.getAttribute('data-c') || '';
        var pid = pair.split(':')[0];
        var tid = pair.split(':')[1];
        var p = findProduct(pid);
        if (!p) return;
        var cKey = cField.getAttribute('data-c-field');
        p.clauses.forEach(function (c) {
          if (c.id !== tid) return;
          if (cKey === 'rate') c.rate = parseFloat(cField.value) || 0;
          else c[cKey] = cField.value;
        });
        if (pid === state.selectedProductId) syncProductRate();
        else { renderProducts(); recalc(false); }
        return;
      }
      // 条款勾选
      var cCheck = e.target.closest('[data-c-check]');
      if (cCheck) {
        var pair2 = cCheck.getAttribute('data-c-check') || '';
        var pid2 = pair2.split(':')[0], tid2 = pair2.split(':')[1];
        var p2 = findProduct(pid2); if (!p2) return;
        p2.clauses.forEach(function (c) { if (c.id === tid2) c.checked = cCheck.checked; });
        if (pid2 === state.selectedProductId) syncProductRate();
        else { renderProducts(); recalc(false); }
        return;
      }
    });

    panel.addEventListener('click', function (e) {
      // 展开/收起
      var exp = e.target.closest('[data-expand]');
      if (exp) {
        var ep = findProduct(exp.getAttribute('data-expand'));
        if (ep) { ep.expanded = !ep.expanded; renderProducts(); }
        return;
      }
      // 选中商品 radio（点击标签）
      var prodSelBtn = e.target.closest('[data-select-product]');
      if (prodSelBtn && prodSelBtn.tagName === 'BUTTON') {
        var before = getSelectedProductRate();
        state.selectedProductId = prodSelBtn.getAttribute('data-select-product');
        var gps3 = document.getElementById('gProductSelect');
        if (gps3) gps3.value = state.selectedProductId;
        syncProductRate(before);
        return;
      }
      // 删除商品
      var delP = e.target.closest('[data-del-product]');
      if (delP) {
        if (!confirm('确定删除商品？其全部关税条款将一并移除。')) return;
        var pid3 = delP.getAttribute('data-del-product');
        var wasSel = state.selectedProductId === pid3;
        state.products = state.products.filter(function (p) { return p.productId !== pid3; });
        if (wasSel) {
          state.selectedProductId = state.products.length ? state.products[0].productId : null;
        }
        var gps4 = document.getElementById('gProductSelect');
        if (gps4) gps4.value = state.selectedProductId || '';
        syncProductRate();
        return;
      }
      // 新增条款
      var addC = e.target.closest('[data-add-clause]');
      if (addC) {
        var p4 = findProduct(addC.getAttribute('data-add-clause'));
        if (!p4) return;
        state.tariffSeq += 1;
        p4.clauses.push({
          id: 'cl' + state.tariffSeq,
          checked: true,
          effectiveDate: fmtDate(new Date()),
          rate: 5,
          clauseType: 'MFN基础关税',
          note: '',
          sourceUrl: '',
          status: '生效中',
          expiryDate: '',
          origin: p4.origin || '',
          classification: '',
          includeCond: '',
          excludeCond: '',
          verify: '待核验'
        });
        if (p4.productId === state.selectedProductId) syncProductRate();
        else renderProducts();
        return;
      }
      // 删除条款
      var delC = e.target.closest('[data-del-clause]');
      if (delC) {
        var pair5 = delC.getAttribute('data-del-clause') || '';
        var pid5 = pair5.split(':')[0], tid5 = pair5.split(':')[1];
        var p5 = findProduct(pid5); if (!p5) return;
        p5.clauses = p5.clauses.filter(function (c) { return c.id !== tid5; });
        if (pid5 === state.selectedProductId) syncProductRate();
        else renderProducts();
        return;
      }
      // 清空条款
      var clrC = e.target.closest('[data-clear-clauses]');
      if (clrC) {
        var p6 = findProduct(clrC.getAttribute('data-clear-clauses'));
        if (!p6) return;
        if (!confirm('确定清空该商品的全部关税条款？')) return;
        p6.clauses = [];
        if (p6.productId === state.selectedProductId) syncProductRate();
        else renderProducts();
        return;
      }
      // 堆叠柱状图点击联动汇总表
      var chartBar = e.target.closest('.chart-click-hint');
      if (chartBar) {
        var pid = chartBar.getAttribute('data-chart-pid');
        if (pid) {
          var p7 = findProduct(pid);
          if (p7) { p7.expanded = true; state.selectedProductId = pid; syncProductRate(); }
        }
      }
    });

    // ECharts 窗口 resize
    window.addEventListener('resize', function () {
      if (chartDutyStack) chartDutyStack.resize();
      if (chartTrend) chartTrend.resize();
    });

    initECharts();
  }

  function bindNodeEvents() {
    var list = document.getElementById('nodeList');
    if (list) {
      list.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-node]');
        if (!btn) return;
        selectNode(btn.getAttribute('data-node'));
      });
    }

    var flow = document.getElementById('flowTrack');
    if (flow) {
      flow.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-node]');
        if (!btn) return;
        selectNode(btn.getAttribute('data-node'));
      });
    }

    var panel = document.getElementById('nodePanel');
    if (panel) {
      panel.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-tab]');
        if (!btn) return;
        state.tab = btn.getAttribute('data-tab');
        renderNodePanel();
      });

      /* 审计风险清单：单元格在线编辑，按「节点 + 场景」缓存 */
      panel.addEventListener('input', function (e) {
        var el = e.target.closest('[data-a-f]');
        if (!el) return;
        var key = el.getAttribute('data-a-key');
        var idx = parseInt(el.getAttribute('data-a-i'), 10);
        var field = el.getAttribute('data-a-f');
        var rows = AUDIT_EDIT[key];
        if (rows && rows[idx]) rows[idx][field] = el.value;
      });
    }

    /* 节点②案例：重新计算 / 情形切换后重渲染当前节点面板 */
    document.addEventListener('n2:refresh', function () {
      if (state.nodeId !== 'node2') return;
      var nodesPage = document.getElementById('page-nodes');
      if (!nodesPage || nodesPage.classList.contains('hidden')) return;
      renderNodePanel();
    });

    /* 结果页跳转到节点②完整分录 */
    document.addEventListener('app:goto-node2', function () {
      if ((location.hash || '').indexOf('nodes') === -1) location.hash = '#/nodes';
      setRoute('nodes');
      selectNode('node2');
      var panel = document.getElementById('nodePanel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    /* 案例假设修改：香港角色切换直接驱动业务场景与节点②重算 */
    document.addEventListener('case:assumption', function (e) {
      var d = e.detail || {};
      if (d.key === 'hkRole' || d.reset) {
        var target = d.reset ? 'A' : (d.value === 'agent' ? 'C' : 'A');
        pendingScenario = target;
        state.scenario = target;
        AUDIT_EDIT = {};
        var sc = getScenario();
        var tpm = document.getElementById('tpmRate');
        if (tpm && sc && isFinite(sc.tpm)) tpm.value = sc.tpm;
        renderScenarioOptions();
        updateAssumeBar();
        recalc(false);
        renderNodeList();
      }
      if (state.nodeId === 'node2') renderNodePanel();
      if (window.V038 && (location.hash || '').indexOf('results') !== -1) window.V038.renderResults();
    });
  }

  /* ---------------- 预留模块提示 ---------------- */

  var toastTimer = null;

  function showToast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function bindReserved() {
    document.querySelectorAll('[data-reserved]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showToast('二期开发，暂未上线');
      });
    });
  }

  /* ---------------- 初始化 ---------------- */

  function init() {
    /* V2.1：默认参数一次性渲染，节点目录默认全部点亮 */
    state.progress = NODES.length;
    bindNodeEvents();
    bindGlobalParams();
    bindAssumptionPanel();
    renderScenarioOptions();
    updateAssumeBar();
    bindProductsDropdown();
    bindTariffModule();
    bindReserved();

    window.addEventListener('hashchange', function () {
      setRoute(routeFromHash());
    });

    recalc(false);

    if (!location.hash) {
      location.hash = '#/policy';
    }
    setRoute(routeFromHash());
  }

  // 风险地图：点击供应链主体，展开该主体关联的全部风险领域
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-risk-target]') : null;
    if (!t) return;
    var ids = (t.getAttribute('data-risk-target') || '').split(',');
    var first = null;
    ids.forEach(function (id) {
      var el = document.getElementById(id.trim());
      if (!el) return;
      el.open = true;
      if (!first) first = el;
    });
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  init();
})();
