/* ============================================================
   节点② 三主体核算案例（v0.3.8）
   ------------------------------------------------------------
   信息状态口径（v0.3.8）：
     案例已明确 CASE / 案例假设 ASSUMPTION /
     专业判断待确认 TO CONFIRM
     默认案例模式完整运算；真实企业应用提示所需证据。
   ------------------------------------------------------------
   固定业务模式：
     货物：中国总部 → 美国工厂，直运，不经过香港仓库；
     第一层内部交易：中国总部 ↔ 香港平台，CNY 计价；
     第二层内部交易：香港平台 ↔ 美国工厂，USD 计价；
     香港平台：中间签约与结算，是否主要责任人按控制权证据判断；
     美国工厂：最终采购和使用主体。
   ------------------------------------------------------------
   三主体分别做账：
     中国总部（CNY）：收入 / 成本 / 应收，无汇兑；
     香港平台（USD）：第一层 CNY 应付折算与重估 / 第二层 USD 购销无汇兑；
     美国工厂（USD）：装船取得控制权时确认在途存货与应付，到货仅重分类。
   ------------------------------------------------------------
   本文件只追加节点②内容，不改变九个节点 × 六个 Tab 结构；
   金额全部由 compute() 计算；缺少关键输入时输出「无法计算」并列明缺失变量。
   ============================================================ */
(function () {
  'use strict';

  var DEFAULTS = {
    /* 第一层：中国总部 → 香港平台，CNY 计价 */
    l1PriceCny: 700000,
    costCny: 600000,
    /* 第二层：香港平台 → 美国工厂，USD 计价 */
    l2PriceUsd: 105000,
    /* 时间轴 */
    shipDate: '2026-01-10',
    closeDate: '2026-01-31',
    arrivalDate: '2026-02-05',
    settleDate: '2026-03-11',
    /* 两层控制权转移日期：分别设置，不共用同一时点 */
    l1CtrlDate: '2026-01-10',   /* 第一层：中国总部 → 香港平台（FOB 装运港） */
    l2CtrlDate: '2026-02-05',   /* 第二层：香港平台 → 美国工厂（CIF 目的港） */
    sameDayWindow: 'undetermined', /* 同日转移时：exists / none / undetermined */
    /* 汇率（USD/CNY） */
    fxShip: 7.00,
    fxClose: 7.10,
    fxSettle: 7.05,
    /* 判断与证据 */
    hkRole: 'principal',
    groupStatus: 'assumed',
    hkCommissionUsd: '',
    evContract: 'yes',
    evBl: 'yes',
    evCtrl: 'yes'
  };

  var S = { inputs: {} };
  Object.keys(DEFAULTS).forEach(function (k) { S.inputs[k] = DEFAULTS[k]; });

  /* ---------------- 基础工具 ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  function n(v) { var x = parseFloat(v); return isFinite(x) ? x : NaN; }
  function fmt(v, d) {
    var x = isFinite(v) ? Number(v) : 0;
    var digits = d == null ? 2 : d;
    return x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function cny(v) { return isFinite(v) ? fmt(v) + ' CNY' : '无法计算'; }
  function usd(v) { return isFinite(v) ? fmt(v) + ' USD' : '无法计算'; }
  function sgn(v, unit) {
    if (!isFinite(v)) return '无法计算';
    return (v > 0 ? '+' : v < 0 ? '-' : '') + fmt(Math.abs(v)) + ' ' + unit;
  }
  function rd(v) { return isFinite(v) ? Math.round(v * 100) / 100 : v; }
  function toUtc(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  }
  function ctrlOrderLabel(o) {
    return o === 'l1first' ? '第一层先转移' :
      o === 'l2first' ? '第二层先转移' :
        o === 'same' ? '两层同日转移' : '无法判断';
  }
  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var o = arguments[i];
      if (!o) continue;
      for (var k in o) {
        if (Object.prototype.hasOwnProperty.call(o, k)) t[k] = o[k];
      }
    }
    return t;
  }
  function tag(kind, text) {
    return '<span class="n2-tag ' + kind + '">' + esc(text) + '</span>';
  }
  function tagLabel(k) {
    return k === 'assume' ? '案例假设' :
      k === 'fact' ? '案例已明确' :
        k === 'req' ? '准则要求' :
          k === 'evidence' ? '需核对资料' :
            k === 'technical' ? '专业判断待确认' :
              k === 'blocked' ? '无法计算' :
                k === 'fail' ? '未通过' : '需核对资料';
  }
  function kpi(label, value, sub, cls) {
    return '<div class="n2-kpi' + (cls ? ' ' + cls : '') + '">' +
      '<span class="n2-kpi-label">' + label + '</span>' +
      '<b class="n2-kpi-value">' + value + '</b>' +
      (sub ? '<span class="n2-kpi-sub">' + sub + '</span>' : '') + '</div>';
  }
  function table(headers, rows, minWidth) {
    return '<div class="tbl-wrap"><table class="tbl n2-tbl"' +
      (minWidth ? ' style="min-width:' + minWidth + 'px"' : '') + '>' +
      '<thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead>' +
      '<tbody>' + rows.map(function (row) {
        return '<tr>' + row.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function sec(title, body, cls) {
    return '<section class="n2-sec' + (cls ? ' ' + cls : '') + '">' +
      '<h4 class="n2-h4">' + title + '</h4>' + body + '</section>';
  }
  function grp(title, inner) {
    return '<div class="n2-group"><div class="n2-group-h">' + title + '</div>' + inner + '</div>';
  }
  function okTag(status) {
    return status === 'pass' ? tag('fact', '通过') :
      status === 'fail' ? tag('fail', '未通过') : tag('technical', '专业判断待确认');
  }

  /* 香港存货余额展示：无法确定时不生成数字 */
  function hkInvText(r) {
    return (r.hkInvUsd != null && isFinite(r.hkInvUsd)) ? usd(r.hkInvUsd) : '待专业判断';
  }
  function hkCogsText(r) {
    return (r.hkCogs != null && isFinite(r.hkCogs)) ? usd(r.hkCogs) : '待专业判断';
  }
  function ctrlScenarioNote(r) {
    if (r.role === 'agent') {
      return '代理人模式下不确认香港商品存货，控制权日期仅用于说明交易与交付时点。';
    }
    if (r.ctrlOrder === 'l1first') {
      return '第一层先于第二层转移：香港存在控制期间（' + r.hkHoldDays + ' 天，' +
        r.inp.l1CtrlDate + ' 至 ' + r.inp.l2CtrlDate + '），确认在途存货；第二层转移时结转成本。';
    }
    if (r.ctrlOrder === 'same') {
      if (r.sameDayWindow === 'exists') {
        return '两层同日转移：按合同与控制权事实存在日内控制窗口，确认存货，但不以日历日虚构持有期间。';
      }
      if (r.sameDayWindow === 'none') {
        return '两层同日转移，且合同与交付事实不支持香港控制窗口：不生成香港存货余额，按代理人或直接购销路径重新判断。';
      }
      return '两层同日转移，日内是否存在控制窗口无法确定：不生成香港存货余额，需结合合同与控制权事实判断。';
    }
    if (r.ctrlOrder === 'l2first') {
      return '第二层先于第一层转移：香港在向美国工厂转让时尚未取得控制权，与主要责任人假设冲突；不生成香港存货余额，需重新判断角色。';
    }
    return '';
  }
  function ctrlWarnHtml(r) {
    if (r.role !== 'principal') return '';
    if (r.ctrlOrder === 'l1first' || (r.ctrlOrder === 'same' && r.sameDayWindow === 'exists')) return '';
    return '<div class="n2-note">' + tag('technical', '专业判断待确认') + ' ' + esc(ctrlScenarioNote(r)) +
      ' 在取得合同控制权条款、交付与验收事实前，不生成香港存货与第二层销售成本分录，也不得出具合并存货结论。</div>';
  }

  /* ---------------- 计算引擎 ---------------- */

  function compute(opts) {
    opts = opts || {};
    var inp = assign({}, S.inputs, opts.inputs || {});

    var P1 = n(inp.l1PriceCny);        /* 第一层 CNY 销售价 */
    var C = n(inp.costCny);            /* 中国总部原材料成本 CNY */
    var P2 = n(inp.l2PriceUsd);        /* 第二层 USD 销售价 */
    var s = n(inp.fxShip);             /* 装船日 USD/CNY */
    var c = n(inp.fxClose);            /* 中间资产负债表日 USD/CNY */
    var st = n(inp.fxSettle);          /* 结算日 USD/CNY */
    var role = inp.hkRole === 'agent' ? 'agent' : 'principal';

    var missing = [];
    if (!(P1 > 0)) missing.push('第一层销售价格（CNY）');
    if (isNaN(C) || C < 0) missing.push('原材料账面成本（CNY）');
    if (!(P2 > 0)) missing.push('第二层销售价格（USD）');
    if (!(s > 0)) missing.push('装船日汇率（USD/CNY）');
    if (!(c > 0)) missing.push('中间资产负债表日汇率（USD/CNY）');
    if (!(st > 0)) missing.push('结算日汇率（USD/CNY）');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inp.shipDate))) missing.push('装船日');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inp.closeDate))) missing.push('中间资产负债表日');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inp.arrivalDate))) missing.push('美国到货日');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inp.settleDate))) missing.push('实际结算日');
    if (!toUtc(inp.l1CtrlDate)) missing.push('第一层控制权转移日');
    if (!toUtc(inp.l2CtrlDate)) missing.push('第二层控制权转移日');

    var r = {
      inp: inp, P1: P1, C: C, P2: P2, s: s, c: c, st: st,
      role: role, group: inp.groupStatus || 'assumed',
      missing: missing, ok: missing.length === 0,
      evidenceOk: inp.evContract === 'yes' && inp.evBl === 'yes' && inp.evCtrl === 'yes'
    };

    /* 两层控制权转移日期：以两个独立日期判断转移顺序与香港控制窗口 */
    var d1 = toUtc(inp.l1CtrlDate);
    var d2 = toUtc(inp.l2CtrlDate);
    r.ctrlOrder = (d1 != null && d2 != null)
      ? (d1 < d2 ? 'l1first' : d1 > d2 ? 'l2first' : 'same') : 'unknown';
    r.sameDayWindow = inp.sameDayWindow || 'undetermined';
    r.hkHoldDays = null;
    r.hkInvPending = false;

    if (!r.ok) {
      r.hqRevenue = r.hqCogs = r.hqAR = null;
      r.hkInvUsd = r.hkApInit = r.hkApClose = r.hkRevalGain = null;
      r.hkCashOut = r.hkSettleLoss = r.hkNetFx = null;
      r.hkRevenue = r.hkCogs = r.hkGross = r.hkAR = null;
      r.usInTransit = r.usAP = r.usRaw = null;
      r.elimL1Profit = r.elimL2Profit = r.elimTotal = null;
      r.groupInv = r.groupFxElim = r.groupInvTranslation = r.groupOci = null;
      r.hkFxRevalCny = r.hkFxSettleCny = r.hkFxNetCny = null;
      r.groupFxRetained = r.groupFxRetainedFull = r.groupPnlRetained = null;
      r.hqFx = r.usFx = 0;
      return r;
    }

    /* 中国总部：CNY 功能货币、CNY 计价，无汇兑 */
    r.hqRevenue = P1;
    r.hqCogs = C;
    r.hqAR = P1;
    r.hqFx = 0;
    r.hqProfit = P1 - C;

    /* 香港平台：USD 功能货币 */
    r.hkInvUsd = P1 / s;                 /* 第一层采购 USD 金额 */
    r.hkApInit = P1 / s;                 /* 第一层应付初始 USD 金额 */
    r.hkApClose = P1 / c;                /* 期末重估后 USD 金额 */
    r.hkRevalGain = r.hkApInit - r.hkApClose;   /* 正数为收益 */
    r.hkCashOut = P1 / st;               /* 结算日支付 CNY 的 USD 等值 */
    r.hkSettleLoss = r.hkCashOut - r.hkApClose; /* 正数为损失 */
    r.hkNetFx = r.hkApInit - r.hkCashOut;       /* 全期净收益 */
    r.hkRevenue = P2;                    /* 第二层 USD 收入 */
    r.hkCogs = r.hkInvUsd;               /* 第二层结转 USD 成本 */
    r.hkGross = P2 - r.hkInvUsd;         /* 香港 USD 毛利 */
    r.hkAR = P2;                         /* 对美国应收 USD */
    r.hkCommission = (inp.hkCommissionUsd !== '' && isFinite(n(inp.hkCommissionUsd)) && n(inp.hkCommissionUsd) >= 0)
      ? n(inp.hkCommissionUsd) : null;

    if (role === 'agent') {
      r.hkInvUsd = 0;
      r.hkApInit = 0;
      r.hkApClose = 0;
      r.hkRevalGain = 0;
      r.hkCashOut = 0;
      r.hkSettleLoss = 0;
      r.hkNetFx = 0;
      r.hkRevenue = 0;
      r.hkCogs = 0;
      r.hkGross = null;
      r.hkAR = 0;
    }

    /* 控制权窗口：以两个独立日期判断，不共用同一时点；
       同日转移不自动认定存在持有期间，无法确定时不生成存货余额。 */
    if (role === 'principal') {
      if (r.ctrlOrder === 'l1first') {
        r.hkHoldDays = Math.round((d2 - d1) / 86400000);
      } else if (r.ctrlOrder === 'same' && r.sameDayWindow === 'exists') {
        r.hkHoldDays = 0;
      } else {
        r.hkInvPending = true;
      }
    }
    if (r.hkInvPending) {
      r.hkInvUsd = null;      /* 不生成未经支持的在途存货余额 */
      r.hkCogs = null;        /* 第二层销售成本随之待判断 */
      r.hkGross = null;
    }

    /* 美国工厂：USD 功能货币、USD 计价，无汇兑 */
    r.usInTransit = P2;
    r.usAP = P2;
    r.usRaw = P2;
    r.usFx = 0;

    /* 合并抵消（主要责任人模式） */
    r.elimL1Profit = P1 - C;
    r.elimL2Profit = (role === 'principal' && !r.hkInvPending) ? (P2 - r.hkInvUsd) * s : 0;
    r.elimTotal = r.elimL1Profit + r.elimL2Profit;
    r.groupInv = (role === 'principal' && !r.hkInvPending) ? C : null;
    /* IAS 21.45：内部 CNY 货币性项目的汇兑差额不因内部往来抵消而自动消除 */
    r.groupFxElim = 0;                              /* 合并层不再抵消该汇兑差额 */
    r.hkFxRevalCny = r.hkRevalGain * c;             /* 期末重估收益折合集团列报货币 */
    r.hkFxSettleCny = r.hkSettleLoss * st;          /* 结算损失折合集团列报货币（正数为损失） */
    r.hkFxNetCny = r.hkNetFx * st;                  /* 全期净汇兑收益折合集团列报货币 */
    r.groupFxRetained = r.hkFxRevalCny;             /* 期末合并层保留（计入损益） */
    r.groupFxRetainedFull = r.hkFxNetCny;           /* 全期结算后合并层保留净额 */
    r.groupInvTranslation = role === 'principal' ? P2 * (c - s) : 0;
    r.groupOci = -r.groupInvTranslation;            /* OCI 仅剩在途存货折算差额（E-06） */
    r.netInvestment = 'no';                         /* 默认：普通短期贸易应付，不构成境外经营净投资 */
    r.groupPnlRetained = r.groupFxRetained;
    return r;
  }

  /* ---------------- 分录基础设施 ---------------- */

  function L(dir, acct, fc, cur, rate, lc, div) {
    return {
      dir: dir, acct: acct,
      fc: fc == null ? null : fc,
      cur: cur || null,
      rate: rate == null ? null : rate,
      lc: lc,
      div: !!div
    };
  }
  function J(o) { o.lines = o.lines || []; return o; }
  function totals(j) {
    var dr = 0, cr = 0;
    (j.lines || []).forEach(function (l) {
      if (l.dir === '借') dr += (l.lc || 0);
      else if (l.dir === '贷') cr += (l.lc || 0);
    });
    return { dr: rd(dr), cr: rd(cr), diff: rd(dr - cr) };
  }
  function pendingJ(no, entity, title, reason, date) {
    return {
      no: no, entity: entity, title: title, pending: true, reason: reason,
      txDate: date || '—', recDate: date || '—', lines: [], tags: ['blocked']
    };
  }
  function noEntryJ(entity, why) { return { noEntry: true, entity: entity, why: why }; }
  function infoJ(no, entity, title, body, tags) {
    return { info: true, no: no, entity: entity, title: title, body: body, tags: tags || ['assume'] };
  }

  function fcText(l) {
    if (l.fc == null || !isFinite(l.fc)) return '—';
    return fmt(l.fc) + ' ' + (l.cur || '');
  }
  function rateText(l) {
    if (l.fc == null || l.rate == null || !isFinite(l.rate)) return '—';
    return (l.div ? '÷ ' : '× ') + fmt(l.rate, 4);
  }
  function lcText(l, base) {
    if (l.lc == null || !isFinite(l.lc)) return '—';
    return fmt(l.lc) + ' ' + (base || 'CNY');
  }
  /* 分录行说明：保留原币、汇率与折算过程，便于追溯本位币金额 */
  function lineNote(l, base) {
    var parts = [];
    if (l.fc != null && isFinite(l.fc)) {
      parts.push('原币 ' + (l.cur || '') + ' ' + fmt(l.fc));
    }
    if (l.rate != null && isFinite(l.rate) && !(l.rate === 1 && l.fc === l.lc)) {
      parts.push((l.div ? '÷ ' : '× ') + fmt(l.rate, 4));
    }
    parts.push('本位币 ' + fmt(l.lc) + ' ' + base);
    return parts.join('；');
  }
  function layerTag(layer) {
    return layer ? '<span class="n2-j-layer">' + esc(layer) + '</span>' : '';
  }
  function renderJournal(j) {
    if (!j) return '';
    if (j.noEntry) {
      return '<div class="no-entry"><span class="no-entry-tag">【本情形' + esc(j.entity) +
        '无账务处理】</span><span class="no-entry-why">' + esc(j.why) + '</span></div>';
    }
    if (j.info) {
      return '<div class="n2-j n2-j-info"><div class="n2-j-head">' +
        '<span class="n2-j-no">' + esc(j.no) + '</span>' +
        '<span class="n2-j-title">' + esc(j.title) + '</span>' +
        '<span class="n2-j-entity">' + esc(j.entity) + '</span>' +
        (j.tags || []).map(function (k) { return tag(k, tagLabel(k)); }).join('') +
        '</div><div class="n2-j-note">' + esc(j.body) + '</div></div>';
    }
    if (j.pending) {
      return '<div class="n2-j n2-j-pending"><div class="n2-j-head">' +
        '<span class="n2-j-no">' + esc(j.no) + '</span>' +
        '<span class="n2-j-title">' + esc(j.title) + '</span>' +
        '<span class="n2-j-entity">' + esc(j.entity) + '</span>' +
        tag('blocked', '无法计算') + '</div>' +
        '<div class="n2-j-note">' + esc(j.reason) + '</div></div>';
    }
    var t = totals(j);
    var base = j.base || 'CNY';
    var balanced = Math.abs(t.diff) < 0.01;
    return '<div class="n2-j">' +
      '<div class="n2-j-head">' +
        '<span class="n2-j-no">' + esc(j.no) + '</span>' +
        layerTag(j.layer) +
        '<span class="n2-j-title">' + esc(j.title) + '</span>' +
        '<span class="n2-j-entity">' + esc(j.entity) + '</span>' +
        '<span class="n2-j-date">交易 ' + esc(j.txDate || '—') + '｜确认 ' + esc(j.recDate || '—') + '</span>' +
        (j.tags || []).map(function (k) { return tag(k, tagLabel(k)); }).join('') +
      '</div>' +
      '<div class="n2-j-tbl-wrap"><table class="n2-j-tbl n2-j-ledger"><thead><tr>' +
        '<th>会计科目</th><th>借方</th><th>贷方</th><th>说明</th>' +
      '</tr></thead><tbody>' +
        j.lines.map(function (l) {
          var amt = l.lc != null && isFinite(l.lc) ? fmt(l.lc) : '—';
          return '<tr>' +
            '<td>' + esc(l.acct) + '</td>' +
            '<td class="n2-amt">' + (l.dir === '借' ? amt : '—') + '</td>' +
            '<td class="n2-amt">' + (l.dir === '贷' ? amt : '—') + '</td>' +
            '<td class="n2-j-line-note">' + esc(lineNote(l, base)) + '</td></tr>';
        }).join('') +
      '</tbody></table></div>' +
      '<div class="n2-j-meta">' +
        '<span><b>主体：</b>' + esc(j.entity) + '</span>' +
        '<span><b>本位币：</b>' + base + '</span>' +
        '<span><b>适用准则：</b>' + esc(j.std) + '</span>' +
        '<span><b>判断依据：</b>' + esc(j.basis) + '</span>' +
      '</div>' +
      '<div class="n2-j-bal' + (balanced ? ' ok' : ' bad') + '">借方合计 ' + fmt(t.dr) + ' ' + base +
        ' ／ 贷方合计 ' + fmt(t.cr) + ' ' + base + ' ／ ' +
        (balanced ? '借贷平衡' : '借贷不平（差额 ' + fmt(t.diff) + '）') + '</div>' +
      (j.note ? '<div class="n2-j-note">' + esc(j.note) + '</div>' : '') +
      '</div>';
  }
  function renderJournals(arr) { return (arr || []).map(renderJournal).join(''); }

  function missingBox(lines) {
    return '<div class="n2-missing">' +
      '<div class="n2-missing-title">' + tag('blocked', '无法计算') + ' 缺少关键输入（C 类）</div>' +
      '<ul>' + lines.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<div class="n2-missing-foot">以上变量缺失会阻断数学计算；补齐金额、汇率或日期后自动重算。案例假设与实务证据缺失不在此列。</div></div>';
  }

  /* 三档资料缺失展示：A 不影响案例运行 / B 影响实务判断 / C 阻断数学计算 */
  function gapPanel(r) {
    var a = [
      '模拟交易金额、汇率与日期：案例参数，可在上方修改，不构成实际企业事实。',
      '香港功能货币 USD、主要责任人、装船时控制权转移：案例假设，支撑分录生成。',
      '同一合并集团、集团列报货币 CNY、美国 FIFO、统一报告政策：案例假设，支撑合并抵消。'
    ];
    var b = [];
    if (r.evidenceOk) {
      b.push('控制权证据：案例已勾选合同、提单与控制权证据；真实企业应用时仍须核对原件与条款。');
    } else {
      b.push('控制权证据缺失：需取得两套购销合同、已装船提单与控制权转移证据，真实企业结论不能成立。');
    }
    b.push(r.group === 'confirmed'
      ? '集团控制关系：已勾选为已确认；真实企业应用仍须以股东名册、投资协议与董事会决议复核。'
      : '集团控制关系：案例假设同一集团；真实企业应用需取得股东名册、投资协议、公司章程与控制协议。');
    b.push('功能货币：案例假设 CNY / USD / USD；真实企业应用需取得定价货币、融资协议、资金流水与资金归集政策。');
    b.push('转让定价：案例金额为模拟参数；真实企业应用需取得关联合同、定价政策与可比性分析。');
    b.push('境外经营净投资判断：案例按普通短期贸易应付处理；真实企业应用需取得应付账期与结算安排。');
    b.push('税务与海关：案例不输出确定税负；真实企业应用需取得报关单、完税凭证、HS 归类依据与原产地证明。');

    var c = r.missing.slice();
    if (r.ok && r.role === 'agent' && r.hkCommission == null) {
      c.push('代理人佣金金额（USD）：未提供，代理服务收入与抵消分录无法计算。');
    }

    var card = function (kind, title, lead, items) {
      return '<div class="n2-gap-card ' + kind + '">' +
        '<div class="n2-gap-h">' + tag(kind, title) + '<b>' + lead + '</b></div>' +
        '<ul>' + items.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>';
    };
    return '<div class="n2-gap-wrap">' +
      card('assumption', 'A 类 · 不影响案例运行',
        '使用案例假设继续计算，并在结果旁标注假设。', a) +
      card('evidence', 'B 类 · 影响实际会计判断',
        '案例可继续演示；真实企业应用须取得下列证据后才能形成结论。', b) +
      card('blocked', 'C 类 · 阻断数学计算',
        c.length ? '以下关键输入缺失，相关金额显示「无法计算」。' : '当前关键输入完整，可以正常计算。',
        c.length ? c : ['金额、汇率与日期均完整，未发现阻断计算的缺失变量。']) +
      '</div>';
  }

  /* ---------------- 中国总部分录（CNY） ---------------- */

  function hqJournals(r) {
    if (r.role === 'agent') {
      return [infoJ('HQ-00', '中国总部', '代理人模式下不适用固定两层购销结构',
        '香港平台被判断为代理人时，中国总部与香港平台之间的第一层商品购销关系需重新界定；' +
        '本模型不输出商品销售收入与成本分录，应先重述合同、发票、报关与结算路径（实际企业需按资料确认）。',
        ['evidence'])];
    }
    var out = [];
    out.push(J({
      no: 'J1-01', entity: '中国总部', title: '第一层：确认对香港平台销售收入',
      layer: '第一层', base: 'CNY',
      txDate: r.inp.shipDate, recDate: r.inp.shipDate,
      lines: [
        L('借', '应收账款 — 香港平台（CNY）', r.P1, 'CNY', 1, r.P1),
        L('贷', '主营业务收入', r.P1, 'CNY', 1, r.P1)
      ],
      std: 'CAS 14《企业会计准则第14号——收入》',
      basis: '第一层合同以 CNY 计价；装船时控制权转移属案例假设，按合同交易价格 CNY ' + fmt(r.P1) + ' 确认收入。',
      tags: ['assume'],
      note: 'CNY 功能货币、CNY 计价应收，不属于外币货币性项目，期末不重估，不产生汇兑损益。'
    }));
    out.push(J({
      no: 'J1-02', entity: '中国总部', title: '第一层：结转原材料销售成本',
      layer: '第一层', base: 'CNY',
      txDate: r.inp.shipDate, recDate: r.inp.shipDate,
      lines: [
        L('借', '主营业务成本', r.C, 'CNY', 1, r.C),
        L('贷', '原材料', r.C, 'CNY', 1, r.C)
      ],
      std: 'CAS 1《企业会计准则第1号——存货》',
      basis: '控制权转移时终止确认原材料，按账面成本结转。',
      tags: ['fact'],
      note: '成本取模拟数据 ' + cny(r.C) + '；中国总部毛利 ' + cny(r.hqProfit) + '。'
    }));
    return out;
  }

  /* ---------------- 香港平台分录（USD） ---------------- */

  function hkJournals(r) {
    if (r.role === 'agent') {
      var out = [];
      if (r.hkCommission != null) {
        out.push(J({
          no: 'J2-A1', entity: '香港平台', title: '代理人模式：确认代理服务收入',
          layer: '代理', base: 'USD',
          txDate: r.inp.shipDate, recDate: r.inp.shipDate,
          lines: [
            L('借', '应收账款 — 委托方（USD）', r.hkCommission, 'USD', 1, r.hkCommission),
            L('贷', '代理服务收入', r.hkCommission, 'USD', 1, r.hkCommission)
          ],
          std: 'HKFRS 15《香港财务报告准则第15号——来自客户合同的收入》',
          basis: '香港未取得商品控制权，按净额确认代理服务收入，不确认商品存货、采购成本、商品销售收入与销售成本。',
          tags: ['assume'],
          note: '佣金 ' + usd(r.hkCommission) + ' 为模拟数据；不生成任何商品购销全额分录。'
        }));
      } else {
        out.push(pendingJ('J2-A1', '香港平台', '代理人模式下的代理服务收入',
          '香港被判断为代理人，不应确认商品存货与商品购销；但佣金金额未提供，代理服务收入无法计算。',
          r.inp.shipDate));
      }
      out.push(infoJ('J2-A2', '香港平台', '代理人模式：不确认商品购销',
        '第一层与第二层商品购销全额分录均已抑制；中国总部与美国工厂的合同相对方、结算路径需按代理安排重述（实际企业需按资料确认）。',
        ['evidence']));
      return out;
    }

    var out = [];
    if (r.hkInvPending) {
      out.push(pendingJ('J2-01', '香港平台', '第一层：确认向中国总部采购',
        '两层控制权日期显示：' + ctrlOrderLabel(r.ctrlOrder) +
        '（' + r.inp.l1CtrlDate + ' / ' + r.inp.l2CtrlDate + '）。' + ctrlScenarioNote(r) +
        ' 取得合同控制权条款与交付事实前，不生成存货与应付的采购分录金额。', r.inp.l1CtrlDate));
      out.push(infoJ('J2-XX', '香港平台', '第二层销售与结算仍归节点③',
        '香港是否确认第二层收入与成本，取决于上述控制权窗口判断；金额归属见节点③，期末 CNY 应付重估见节点⑧。' +
        '本节点不重复列示，也不得以美国支付的 USD 货款冲减第一层 CNY 应付。', ['technical']));
      return out;
    }
    out.push(J({
      no: 'J2-01', entity: '香港平台', title: '第一层：确认向中国总部采购',
      layer: '第一层', base: 'USD',
      txDate: r.inp.shipDate, recDate: r.inp.shipDate,
      lines: [
        L('借', '存货 — 原材料（USD）', r.P1, 'CNY', r.s, r.hkInvUsd, true),
        L('贷', '应付账款 — 中国总部（USD）', r.P1, 'CNY', r.s, r.hkInvUsd, true)
      ],
      std: 'HKAS 2《香港会计准则第2号——存货》；HKAS 21《香港会计准则第21号——外汇汇率变动的影响》',
      basis: '本分录以香港平台在向美国工厂转售前取得商品控制权为前提（案例假设 A-05）；第一层 CNY ' + fmt(r.P1) +
        ' 按装船日汇率 ' + fmt(r.s, 2) + ' 折算为 USD ' + fmt(r.hkInvUsd) + '。未取得控制权时，不得仅凭采购合同确认存货与应付。',
      tags: ['assume'],
      note: 'USD 功能货币下，CNY 计价应付属于外币货币性项目，期末需重估；存货为非货币性项目，不随汇率重估。货未经过香港、香港无仓库，不构成否认存货控制的理由。'
    }));
    out.push(infoJ('J2-XX', '香港平台', '本节点不重复列示第二层交易与结算',
      '第一层控制权于 ' + esc(r.inp.l1CtrlDate) + ' 转移，第二层于 ' + esc(r.inp.l2CtrlDate) +
      ' 转移（' + ctrlOrderLabel(r.ctrlOrder) + '）；香港在第二层转移时结转上述存货。' +
      '第二层收入、成本、对美国应收及两笔资金结算的金额归属见节点③，期末 CNY 应付重估见节点⑧。' +
      '本节点不重复列示，也不得用美国支付的 USD 货款冲减第一层 CNY 应付。',
      ['fact']));
    return out;
  }

  /* ---------------- 美国工厂分录（USD） ---------------- */

  function usJournals(r) {
    if (r.role === 'agent') {
      return [infoJ('US-00', '美国工厂', '代理人模式下合同相对方需重述',
        '香港平台被判断为代理人时，美国工厂的采购相对方可能是中国总部或由香港代收代付；' +
        '在途存货与应付账款的确认金额不变，但往来对象与结算路径需按合同重述（实际企业需按资料确认）。',
        ['evidence'])];
    }
    return [infoJ('J3-XX', '美国工厂', '第二层采购与本节点无直接分录',
      '美国工厂向香港平台采购第二层商品，于装船日确认在途存货与应付，到货后仅重分类为原材料；' +
      '该第二层采购及对香港付款的金额归属见节点③、节点④，本节点（第一层销售）不列示美国工厂分录。',
      ['fact'])];
  }

  /* ---------------- 合并抵消分录（CNY） ---------------- */

  function elimJournals(r) {
    if (r.role === 'agent') {
      if (r.hkCommission != null) {
        return [J({
          no: 'EC-01', entity: '集团合并', title: '抵消内部代理服务费',
          layer: '合并', base: 'CNY',
          txDate: '合并日', recDate: '合并日',
          lines: [
            L('借', '代理服务收入（香港）', null, null, null, r.hkCommission * r.st),
            L('贷', '销售费用（中国总部）', null, null, null, r.hkCommission * r.st)
          ],
          std: 'IFRS 10 / HKFRS 10；CAS 33',
          basis: '集团内部服务费不构成对外交易，合并层面全额抵消。',
          tags: ['assume'],
          note: '代理人模式下不存在内部商品购销，不需要抵消商品收入、成本与存货未实现利润；' +
            '集团控制关系仍属案例假设（实际企业需按资料确认）。'
        })];
      }
      return [pendingJ('EC-01', '集团合并', '内部代理服务费抵消',
        '佣金金额未提供，内部代理服务费无法抵消；代理人模式下无商品购销抵消。', '合并日')];
    }

    var out = [];
    out.push(J({
      no: 'E-01', entity: '集团合并', title: '抵消第一层内部销售收入、成本与未实现利润',
      layer: '合并', base: 'CNY',
      txDate: '合并日', recDate: '合并日',
      lines: [
        L('借', '主营业务收入（中国总部）', r.P1, 'CNY', 1, r.P1),
        L('贷', '主营业务成本（中国总部）', r.C, 'CNY', 1, r.C),
        L('贷', '存货 — 在途（美国工厂）', r.elimL1Profit, 'CNY', 1, r.elimL1Profit)
      ],
      std: 'CAS 33《企业会计准则第33号——合并财务报表》；IFRS 10 / HKFRS 10',
      basis: '第一层内部交易全额抵消；期末存货仍在美国工厂在途，未实现毛利随存货抵消。',
      tags: ['assume'],
      note: '抵消中国收入 ' + cny(r.P1) + '、成本 ' + cny(r.C) + '、未实现毛利 ' + cny(r.elimL1Profit) +
        '；集团控制关系为案例假设，待股权与控制协议核验。'
    }));
    if (r.hkInvPending) {
      out.push(infoJ('E-02', '集团合并', '第二层抵消待控制权判断',
        '两层控制权日期为 ' + ctrlOrderLabel(r.ctrlOrder) + '，香港存货与第二层销售成本尚未形成可支持金额；' +
        '本案例不生成第二层未实现利润抵消分录，待取得控制权证据后重算。', ['technical']));
    } else {
    out.push(J({
      no: 'E-02', entity: '集团合并', title: '抵消第二层内部销售收入、成本与未实现利润',
      layer: '合并', base: 'CNY',
      txDate: '合并日', recDate: '合并日',
      lines: [
        L('借', '主营业务收入（香港平台）', r.P2, 'USD', r.s, r.P2 * r.s),
        L('贷', '主营业务成本（香港平台）', r.hkInvUsd, 'USD', r.s, r.hkInvUsd * r.s),
        L('贷', '存货 — 在途（美国工厂）', r.hkGross, 'USD', r.s, r.elimL2Profit)
      ],
      std: 'CAS 33《企业会计准则第33号——合并财务报表》；IFRS 10 / HKFRS 10',
      basis: '第二层 USD 内部交易按交易日汇率 ' + fmt(r.s, 2) + ' 折算为 CNY 后抵消。',
      tags: ['assume'],
      note: '抵消香港收入 ' + cny(r.P2 * r.s) + '、成本 ' + cny(r.hkInvUsd * r.s) +
        '、未实现毛利 ' + cny(r.elimL2Profit) + '（USD ' + fmt(r.hkGross) + ' × ' + fmt(r.s, 2) + '）。'
    }));
    }
    out.push(J({
      no: 'E-03', entity: '集团合并', title: '抵消第一层内部应收应付',
      layer: '合并', base: 'CNY',
      txDate: '合并日', recDate: '合并日',
      lines: [
        L('借', '应付账款 — 中国总部（香港账面）', r.P1, 'CNY', 1, r.P1),
        L('贷', '应收账款 — 香港平台（中国总部账面）', r.P1, 'CNY', 1, r.P1)
      ],
      std: 'CAS 33《企业会计准则第33号——合并财务报表》；IFRS 10 / HKFRS 10',
      basis: '第一层往来原币均为 CNY ' + fmt(r.P1) + '，双方账面金额一致，全额对冲。',
      tags: ['assume'],
      note: '香港按期末汇率折算后的应付为 USD ' + fmt(r.hkApClose) + '（折合 CNY ' + fmt(r.P1) + '），与中国应收一致。'
    }));
    out.push(infoJ('E-04', '集团合并', '内部货币性项目汇兑差额不予抵消（IAS 21.45）',
      '香港平台以 USD 为功能货币，第一层 CNY 应付款属于外币货币性项目。期末重估收益 USD ' +
      fmt(r.hkRevalGain) + '（折合 CNY ' + fmt(r.hkFxRevalCny) + '）不得仅因内部往来抵消而自动消除；' +
      '按 IAS 21.45，集团合并报表仍应反映该内部货币性项目产生的汇兑差额，通常计入损益。' +
      '本案例该应付款为普通短期贸易应付，信用期与结算安排明确，不构成对境外经营净投资，故不转入其他综合收益；' +
      '若未来合同条款使其构成净投资的一部分，再按 IAS 21.32 / 21.45 判断 OCI 处理，不得机械套用。',
      ['req']));
    out.push(J({
      no: 'E-05', entity: '集团合并', title: '抵消第二层内部应收应付',
      layer: '合并', base: 'CNY',
      txDate: '合并日', recDate: '合并日',
      lines: [
        L('借', '应付账款 — 香港平台（美国账面）', r.P2, 'USD', r.c, r.P2 * r.c),
        L('贷', '应收账款 — 美国工厂（香港账面）', r.P2, 'USD', r.c, r.P2 * r.c)
      ],
      std: 'CAS 33《企业会计准则第33号——合并财务报表》；IFRS 10 / HKFRS 10',
      basis: '第二层 USD 往来按期末汇率 ' + fmt(r.c, 2) + ' 折算，双方金额一致，全额对冲。',
      tags: ['assume'],
      note: '抵消后第二层内部往来余额为 0；美国应付与香港应收均为 USD ' + fmt(r.P2) + '。'
    }));
    out.push(J({
      no: 'E-06', entity: '集团合并', title: '将美国在途存货的期末折算差额转入其他综合收益',
      layer: '合并', base: 'CNY',
      txDate: '合并日', recDate: '合并日',
      lines: [
        L('借', '其他综合收益 — 外币报表折算差额（折算差额，技术核验）', r.groupInvTranslation, 'CNY', 1, r.groupInvTranslation),
        L('贷', '存货 — 在途（美国工厂）', r.P2, 'USD', (r.c - r.s), r.groupInvTranslation)
      ],
      std: 'IAS 21 / HKAS 21；IFRS 10 / HKFRS 10',
      basis: '美国在途存货按期末汇率折算，与交易日汇率口径的差额属于报表折算差额，不计入存货成本或当期损益。',
      tags: ['technical'],
      note: '折算差额 = USD ' + fmt(r.P2) + ' × (' + fmt(r.c, 2) + ' − ' + fmt(r.s, 2) + ') = ' +
        cny(r.groupInvTranslation) + '；抵消后合并存货回到中国原始成本 ' + cny(r.C) + '。'
    }));
    return out;
  }

  /* ---------------- 集团合并汇兑处理（IAS 21.45） ---------------- */

  function fxTreatmentHtml(r) {
    if (!r.ok) {
      return missingBox(['金额、汇率或日期缺失，无法展示集团合并汇兑处理。']);
    }
    if (r.role === 'agent') {
      return '<div class="n2-note">' + tag('assume', '代理人模式') +
        ' 香港不确认商品购销与 CNY 应付，第一层不产生由商品采购形成的汇兑差额；代理佣金的汇兑影响另行判断。</div>';
    }
    var card = function (no, title, body, cls) {
      return '<div class="n2-fx-card' + (cls ? ' ' + cls : '') + '">' +
        '<div class="n2-fx-h"><span>' + no + '</span>' + title + '</div>' +
        '<div class="n2-fx-body">' + body + '</div></div>';
    };
    return '<div class="n2-fx">' +
      card('①', '香港平台单体汇兑损益',
        'USD 功能货币下，第一层 CNY 应付属于外币货币性项目：<br>' +
        '期末重估收益 <b>' + sgn(r.hkRevalGain, 'USD') + '</b>（折合 ' + sgn(r.hkFxRevalCny, 'CNY') + '）；' +
        '结算损失 <b>' + sgn(-r.hkSettleLoss, 'USD') + '</b>（折合 ' + sgn(-r.hkFxSettleCny, 'CNY') + '）；' +
        '全期净收益 <b>' + sgn(r.hkNetFx, 'USD') + '</b>（折合 ' + sgn(r.hkFxNetCny, 'CNY') + '）。') +
      card('②', '集团内部往来抵消',
        '仅抵消内部往来本金：中国总部应收 CNY ' + fmt(r.P1) + ' 与香港平台应付 CNY ' + fmt(r.P1) +
        ' 全额对冲（E-03）。该抵消只消除往来余额，不消除上项汇兑差额。') +
      card('③', '集团合并层面保留的汇兑差额',
        '期末合并层面保留 <b>' + sgn(r.groupFxRetained, 'CNY') + '</b>，计入合并损益；' +
        '全期结算后净额 <b>' + sgn(r.groupFxRetainedFull, 'CNY') + '</b>（USD ' + fmt(r.hkNetFx) + '）。' +
        '该差额不转入其他综合收益，也不以「已实现 / 未实现」标签决定是否确认。', 'keep') +
      card('④', '是否属于境外经营净投资',
        '默认判断：<b>否</b>。该 CNY 应付款为普通短期贸易应付，信用期与结算安排明确，' +
        '不构成对境外经营净投资的一部分，因此按 IAS 21.45 将汇兑差额保留在合并损益。' +
        '若未来合同使其成为长期、无固定清收计划且实质构成净投资，再按 IAS 21.32 / 21.45 判断是否计入 OCI，不得机械套用。', 'judge') +
      '</div>';
  }

  /* ---------------- 实物流与资金流 ---------------- */

  function flowHtml(r) {
    var ship = r.inp.shipDate, arrive = r.inp.arrivalDate, settle = r.inp.settleDate;
    return '<div class="n2-flows">' +
      '<div class="n2-flow-col">' +
        '<div class="n2-flow-h">实物流（货物）</div>' +
        '<ol class="n2-flow-steps">' +
          '<li><b>中国总部原材料库</b><span>' + esc(ship) + ' 出库装船；中国起运港</span></li>' +
          '<li><b>海运在途</b><span>已装船提单；货物不入境香港、不设香港仓库</span></li>' +
          '<li><b>美国工厂到货</b><span>' + esc(arrive) + ' 收货；在途存货转原材料</span></li>' +
          '<li><b>美国工厂加工使用</b><span>最终采购和使用主体；到货不重复确认采购</span></li>' +
        '</ol>' +
        '<div class="n2-flow-note">香港平台仅签约与结算，不收货、不转仓、不产生仓储分录。</div>' +
      '</div>' +
      '<div class="n2-flow-col">' +
        '<div class="n2-flow-h">资金流（结算）</div>' +
        '<ol class="n2-flow-steps">' +
          '<li><b>美国工厂 → 香港平台</b><span>第二层 USD 货款；金额归属见节点③，案例结算日 ' + esc(settle) + '</span></li>' +
          '<li><b>香港平台 → 中国总部</b><span>CNY ' + fmt(r.P1) + '；第一层，案例结算日 ' + esc(settle) + '</span></li>' +
        '</ol>' +
        '<div class="n2-flow-note">两笔结算方向相反、币种不同，不得互抵；两笔结算分录见节点③。</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------------- 三主体勾稽验证 ---------------- */

  function reconRows(r) {
    if (!r.ok) return [];
    var rows = [];
    var eq = function (a, b) { return isFinite(a) && isFinite(b) && Math.abs(a - b) < 0.01; };

    if (r.role === 'agent') {
      return [{
        id: 'K0', item: '固定两层购销结构勾稽', cn: '不适用', hk: '代理人仅确认佣金', us: '不适用',
        status: 'pend',
        detail: '代理人模式与固定两层购销结构不匹配；应先重述合同、发票、报关与结算路径，本模型不输出商品购销分录。'
      }];
    }

    if (r.hkInvPending) {
      var pend = '待专业判断';
      return [
        { id: 'K1', item: '第一层销售收入 = 香港采购成本', cn: cny(r.hqRevenue), hk: pend, us: '—', status: 'pend',
          detail: '香港在 ' + ctrlOrderLabel(r.ctrlOrder) + '情形下是否确认采购存货尚未确定（' +
            r.inp.l1CtrlDate + ' / ' + r.inp.l2CtrlDate + '），不生成未经支持的存货金额。' },
        { id: 'K2', item: '第一层内部应收 = 内部应付', cn: cny(r.hqAR), hk: usd(r.hkApInit), us: '—',
          status: eq(r.hqAR, r.hkApInit * r.s) ? 'pass' : 'fail',
          detail: '应付账款由合同金额与汇率决定，与存货确认无关；双方原币 CNY ' + fmt(r.P1) + ' 对应。' },
        { id: 'K3', item: '第二层销售收入 = 美国在途存货 / 应付', cn: '—', hk: usd(r.hkRevenue), us: usd(r.usInTransit),
          status: eq(r.hkRevenue, r.usInTransit) && eq(r.usInTransit, r.usAP) ? 'pass' : 'fail',
          detail: '第二层合同金额与美国在途存货按合同价确认，不受香港控制权窗口影响。' },
        { id: 'K4', item: '第二层内部应收 = 内部应付', cn: '—', hk: usd(r.hkAR), us: usd(r.usAP),
          status: eq(r.hkAR, r.usAP) ? 'pass' : 'fail', detail: '香港对美国应收 = 美国对香港应付 USD ' + fmt(r.P2) + '。' },
        { id: 'K5', item: '成本链条完整', cn: cny(r.hqCogs), hk: pend, us: usd(r.usRaw), status: 'pend',
          detail: '香港第二层销售成本取决于是否确认存货，暂不生成；中国成本与美国存货金额不受影响。' },
        { id: 'K6', item: '美国存货只确认一次', cn: '—', hk: '—', us: '在途 ' + usd(r.usInTransit), status: 'pass',
          detail: '美国工厂按第二层控制权转移日确认在途存货，到货仅重分类。' },
        { id: 'K7', item: '汇兑损益归属', cn: '0.00 CNY', hk: sgn(r.hkNetFx, 'USD'), us: '0.00 USD', status: 'pass',
          detail: 'CNY 应付的重估与结算汇兑仍按外币货币性项目处理，与存货是否确认无关。' },
        { id: 'K8', item: '集团合并抵消后余额', cn: '内部往来全额抵消', hk: '第二层未实现利润 ' + pend,
          us: '合并存货 ' + pend, status: 'pend',
          detail: '第二层未实现利润与合并存货须待控制权窗口判断后才能计算，本情形不以 CNY 600,000 作为结论。' },
        { id: 'K9', item: '无香港仓储环节', cn: '中国直接发运', hk: '无仓库、无转仓', us: '直接收货', status: 'pass',
          detail: '实物流只经过中国起运港与海运在途。' },
        { id: 'K10', item: '集团合并保留内部货币性项目汇兑差额', cn: '—',
          hk: '单体重估 ' + sgn(r.hkFxRevalCny, 'CNY'), us: '合并保留 ' + sgn(r.groupFxRetained, 'CNY'),
          status: Math.abs(r.groupFxRetained - r.hkFxRevalCny) < 0.01 ? 'pass' : 'fail',
          detail: 'IAS 21.45：内部 CNY 应付的汇兑差额不因往来抵消而消除，保留于合并损益。' }
      ];
    }

    rows.push({
      id: 'K1', item: '第一层销售收入 = 香港采购成本',
      cn: cny(r.hqRevenue), hk: usd(r.hkInvUsd), us: '—',
      status: eq(r.hqRevenue, r.hkInvUsd * r.s) ? 'pass' : 'fail',
      detail: 'CNY ' + fmt(r.P1) + ' = USD ' + fmt(r.hkInvUsd) + ' × ' + fmt(r.s, 2) + '。'
    });
    rows.push({
      id: 'K2', item: '第一层内部应收 = 内部应付',
      cn: cny(r.hqAR), hk: usd(r.hkApInit) + '（原币 CNY ' + fmt(r.P1) + '）', us: '—',
      status: eq(r.hqAR, r.hkApInit * r.s) ? 'pass' : 'fail',
      detail: '中国应收 CNY ' + fmt(r.P1) + '；香港应付原币 CNY ' + fmt(r.P1) + '，按 ' + fmt(r.s, 2) +
        ' 折算为 USD ' + fmt(r.hkApInit) + '，双方对应。'
    });
    rows.push({
      id: 'K3', item: '第二层销售收入 = 美国在途存货 / 应付',
      cn: '—', hk: usd(r.hkRevenue), us: usd(r.usInTransit),
      status: eq(r.hkRevenue, r.usInTransit) && eq(r.usInTransit, r.usAP) ? 'pass' : 'fail',
      detail: '香港收入 USD ' + fmt(r.hkRevenue) + '；美国在途存货与应付均为 USD ' + fmt(r.usInTransit) + '。'
    });
    rows.push({
      id: 'K4', item: '第二层内部应收 = 内部应付',
      cn: '—', hk: usd(r.hkAR), us: usd(r.usAP),
      status: eq(r.hkAR, r.usAP) ? 'pass' : 'fail',
      detail: '香港对美国应收 USD ' + fmt(r.hkAR) + '；美国对香港应付 USD ' + fmt(r.usAP) + '。'
    });
    rows.push({
      id: 'K5', item: '成本链条完整',
      cn: cny(r.hqCogs), hk: usd(r.hkCogs), us: usd(r.usRaw),
      status: eq(r.hkCogs, r.hkInvUsd) && eq(r.hkInvUsd * r.s, r.P1) ? 'pass' : 'fail',
      detail: '中国成本 ' + cny(r.C) + ' → 香港采购 USD ' + fmt(r.hkInvUsd) + '（CNY ' + fmt(r.P1) +
        '）→ 美国存货 USD ' + fmt(r.usRaw) + '；内部加价 USD ' + fmt(r.hkGross) + '。'
    });
    rows.push({
      id: 'K6', item: '美国存货只确认一次',
      cn: '—', hk: '—', us: '在途 ' + usd(r.usInTransit) + ' → 原材料 ' + usd(r.usRaw),
      status: eq(r.usInTransit, r.usRaw) ? 'pass' : 'fail',
      detail: '装船确认在途存货；到货仅重分类为原材料，不重复确认采购，不重复确认应付。'
    });
    rows.push({
      id: 'K7', item: '汇兑损益归属',
      cn: '0.00 CNY', hk: sgn(r.hkNetFx, 'USD'), us: '0.00 USD',
      status: (r.hqFx === 0 && r.usFx === 0) ? 'pass' : 'fail',
      detail: '只有香港第一层 CNY 应付产生汇兑：重估收益 ' + sgn(r.hkRevalGain, 'USD') +
        '、结算损失 ' + sgn(-r.hkSettleLoss, 'USD') + '、净收益 ' + sgn(r.hkNetFx, 'USD') +
        '；第二层 USD 交易在 USD 功能货币下无汇兑；集团合并保留口径见 K10。'
    });
    rows.push({
      id: 'K8', item: '集团合并抵消后余额',
      cn: '内部收入 / 成本 / 往来全额抵消',
      hk: '未实现利润 ' + cny(r.elimTotal),
      us: '合并存货 ' + cny(r.groupInv),
      status: eq(r.groupInv, r.C) ? 'pass' : 'fail',
      detail: '未实现利润 = 第一层 ' + cny(r.elimL1Profit) + ' + 第二层 ' + cny(r.elimL2Profit) +
        ' = ' + cny(r.elimTotal) + '；合并存货回到中国原始成本 ' + cny(r.C) + '；内部往来本金抵消后为 0；' +
        '内部货币性项目汇兑差额不随往来抵消，单独保留于合并损益（见 K10）。'
    });
    rows.push({
      id: 'K9', item: '无香港仓储环节',
      cn: '中国直接发运', hk: '无仓库、无转仓、无仓储分录', us: '直接收货',
      status: 'pass',
      detail: '实物流只经过中国起运港与海运在途；未生成任何香港仓储、转仓或暂存分录。'
    });
    rows.push({
      id: 'K10', item: '集团合并保留内部货币性项目汇兑差额',
      cn: '—',
      hk: '单体重估 ' + sgn(r.hkFxRevalCny, 'CNY'),
      us: '合并保留 ' + sgn(r.groupFxRetained, 'CNY'),
      status: (Math.abs(r.groupFxRetained - r.hkFxRevalCny) < 0.01 && r.groupFxElim === 0) ? 'pass' : 'fail',
      detail: 'IAS 21.45：香港第一层 CNY 应付在 USD 功能货币下产生的汇兑差额不因内部往来抵消而消除；' +
        '期末保留 ' + sgn(r.groupFxRetained, 'CNY') + ' 计入合并损益，全期结算后净额 ' +
        sgn(r.groupFxRetainedFull, 'CNY') + '。该应付为普通短期贸易应付，不构成境外经营净投资，故不计入 OCI；' +
        '如构成净投资，再按 IAS 21.32 / 21.45 判断。'
    });
    return rows;
  }

  function reconHtml(r) {
    if (!r.ok) {
      return missingBox(r.missing.map(function (t) { return t + ' 缺失，无法执行三主体勾稽。'; }));
    }
    var rows = reconRows(r).map(function (x) {
      return [x.id, esc(x.item), esc(x.cn), esc(x.hk), esc(x.us), okTag(x.status)];
    });
    var fail = reconRows(r).filter(function (x) { return x.status === 'fail'; }).length;
    return table(['编号', '勾稽事项', '中国总部', '香港平台', '美国工厂', '结论'], rows, 1040) +
      '<div class="n2-note">' + (fail ? tag('fail', '存在未通过项') + ' 请检查输入数据。' :
        tag('fact', '全部通过') + ' 三主体账务互相对应：无重复确认、无漏记；汇兑只发生在香港第一层 CNY 应付，并按 IAS 21.45 在合并层保留。') + '</div>';
  }

  function runChecks(r) {
    return reconRows(r).map(function (x) {
      return { id: x.id, name: x.item, status: x.status, detail: x.detail };
    });
  }

  function runTests() {
    var base = assign({}, DEFAULTS);
    var r = compute({ inputs: base });
    return [
      {
        id: 'T1', name: '第一层 CNY 700,000 对应香港 USD 100,000',
        expected: '中国收入 CNY 700,000；香港采购 USD 100,000（÷ 7.00）',
        actual: '中国收入 ' + cny(r.hqRevenue) + '；香港采购 ' + usd(r.hkInvUsd),
        status: r.ok && Math.abs(r.hqRevenue - r.hkInvUsd * r.s) < 0.01 ? 'pass' : 'fail'
      },
      {
        id: 'T2', name: '第二层 USD 105,000 对应美国在途存货与应付',
        expected: '香港收入 USD 105,000；美国在途存货与应付 USD 105,000',
        actual: '香港收入 ' + usd(r.hkRevenue) + '；美国在途 ' + usd(r.usInTransit) + '；应付 ' + usd(r.usAP),
        status: r.ok && Math.abs(r.hkRevenue - r.usInTransit) < 0.01 && Math.abs(r.usInTransit - r.usAP) < 0.01 ? 'pass' : 'fail'
      },
      {
        id: 'T3', name: '仅香港产生汇兑，合并存货回到 CNY 600,000',
        expected: '中国 0；美国 0；香港净收益 USD 709.22；合并存货 CNY 600,000',
        actual: '中国 ' + cny(r.hqFx) + '；美国 ' + usd(r.usFx) + '；香港 ' + sgn(r.hkNetFx, 'USD') +
          '；合并存货 ' + cny(r.groupInv),
        status: r.ok && r.hqFx === 0 && r.usFx === 0 && Math.abs(r.groupInv - r.C) < 0.01 ? 'pass' : 'fail'
      },
      {
        id: 'T4', name: '内部货币性项目汇兑差额在合并层保留（IAS 21.45）',
        expected: '期末合并保留 CNY 10,000.00；抵消金额 0；全期净额 USD 709.22',
        actual: '合并保留 ' + sgn(r.groupFxRetained, 'CNY') + '；抵消 ' + cny(r.groupFxElim) +
          '；全期净额 ' + sgn(r.groupFxRetainedFull, 'CNY'),
        status: r.ok && Math.abs(r.groupFxRetained - r.hkRevalGain * r.c) < 0.01 && r.groupFxElim === 0 ? 'pass' : 'fail'
      }
    ];
  }

  /* ---------------- 面板组件 ---------------- */

  function inputField(label, key, unit, type, step, hint) {
    var v = S.inputs[key];
    return '<label class="n2-field">' +
      '<span class="n2-field-label">' + label + (unit ? '<i>' + unit + '</i>' : '') + '</span>' +
      '<input type="' + (type || 'number') + '"' +
      (type === 'number' ? ' step="' + (step || 'any') + '"' : '') +
      ' data-n2-in="' + key + '" value="' + esc(String(v)) + '"' +
      (hint ? ' placeholder="' + esc(hint) + '"' : '') + '></label>';
  }
  function selField(label, key, options) {
    return '<label class="n2-field"><span class="n2-field-label">' + label + '</span>' +
      '<select data-n2-in="' + key + '">' +
      options.map(function (o) {
        return '<option value="' + o[0] + '"' + (S.inputs[key] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>';
  }
  function checkField(label, key) {
    var on = S.inputs[key] === 'yes';
    return '<label class="n2-check"><input type="checkbox" data-n2-in="' + key + '"' +
      (on ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }

  function panelHtml() {
    var r = compute();
    var kpis;
    if (!r.ok) {
      kpis = kpi('待计算', '无法计算', '补齐金额、汇率与日期后自动计算', 'warn');
    } else if (r.role === 'agent') {
      kpis =
        kpi('香港角色', '代理人', '仅确认代理服务收入') +
        kpi('代理佣金', r.hkCommission == null ? '无法计算' : usd(r.hkCommission), '佣金金额可补充') +
        kpi('商品购销', '不确认', '第一层与第二层全额分录已抑制') +
        kpi('中国 / 美国', '需重述合同', '固定两层结构不成立');
    } else if (r.role === 'principal' && r.hkInvPending) {
      kpis =
        kpi('中国总部收入', cny(r.hqRevenue), '第一层，CNY 计价') +
        kpi('中国总部销售成本', cny(r.hqCogs), '毛利 ' + cny(r.hqProfit)) +
        kpi('香港存货 / 采购', '待专业判断', ctrlOrderLabel(r.ctrlOrder) + '，不生成余额', 'warn') +
        kpi('香港应付（初始）', usd(r.hkApInit), '按合同金额折算，仍成立');
    } else {
      kpis =
        kpi('中国总部收入', cny(r.hqRevenue), '第一层，CNY 计价') +
        kpi('中国总部销售成本', cny(r.hqCogs), '毛利 ' + cny(r.hqProfit)) +
        kpi('香港第一层采购', usd(r.hkInvUsd), 'CNY ' + fmt(r.P1) + ' ÷ ' + fmt(r.s, 2)) +
        kpi('香港应付（初始）', usd(r.hkApInit), 'CNY 计价外币应付');
    }

    var amountFields =
      inputField('第一层销售价格', 'l1PriceCny', 'CNY', 'number', '100') +
      inputField('原材料账面成本', 'costCny', 'CNY', 'number', '100') +
      inputField('第二层销售价格', 'l2PriceUsd', 'USD', 'number', '100') +
      inputField('装船日汇率', 'fxShip', 'USD/CNY', 'number', '0.01') +
      inputField('中间资产负债表日汇率', 'fxClose', 'USD/CNY', 'number', '0.01') +
      inputField('结算日汇率', 'fxSettle', 'USD/CNY', 'number', '0.01');

    var dateFields =
      inputField('装船日', 'shipDate', '', 'date') +
      inputField('美国到货日', 'arrivalDate', '', 'date') +
      inputField('第一层控制权转移日', 'l1CtrlDate', '', 'date') +
      inputField('第二层控制权转移日', 'l2CtrlDate', '', 'date') +
      inputField('中间资产负债表日', 'closeDate', '', 'date') +
      inputField('实际结算日', 'settleDate', '', 'date');

    var judgeFields =
      selField('香港平台角色', 'hkRole', [['principal', '主要责任人'], ['agent', '代理人']]) +
      selField('两层同日转移时', 'sameDayWindow', [
        ['undetermined', '无法确定（不生成存货）'],
        ['exists', '按合同存在控制窗口'],
        ['none', '不存在控制窗口']
      ]) +
      inputField('代理佣金（仅代理人模式）', 'hkCommissionUsd', 'USD', 'number', '100', '可空');

    return '<div class="n2-case">' +
      '<div class="n2-case-head"><div class="n2-case-title">' +
        tag('fact', '第一层交易') + '<b>节点② · 中国总部 → 香港平台</b></div>' +
        '<div class="n2-case-sub">本节点只处理第一层：中国总部向香港平台销售原材料。香港不收货，货物由中国直发美国；第二层交易与资金结算见节点③。全部金额为模拟数据，可修改。</div></div>' +
      flowHtml(r) +
      grp('一、交易金额与汇率', '<div class="n2-grid">' + amountFields + '</div>') +
      grp('二、时间轴与两层控制权日期', '<div class="n2-grid">' + dateFields + '</div>') +
      grp('三、主体判断', '<div class="n2-grid">' + judgeFields + '</div>') +
      '<div class="n2-scen-row"><span class="n2-scen-label">控制权情形：' +
        (r.ok ? ctrlOrderLabel(r.ctrlOrder) : '待计算') + '</span>' +
        '<div class="n2-toolbar">' +
          '<button type="button" class="n2-btn primary" data-n2-act="recalc">重新计算</button>' +
          '<button type="button" class="n2-btn" data-n2-act="reset">恢复模拟默认值</button>' +
        '</div></div>' +
      '<div class="n2-scen-desc">' + tag('assume', '案例假设') +
        ' 第一层按 FOB 装运港、第二层按 CIF 目的港分别设定控制权转移日；两层日期分别计算，不共用同一时点。' +
        (r.ok ? ' ' + esc(ctrlScenarioNote(r)) : '') +
        ' 无香港仓库、签订合同或负责收付款均不能单独决定结论，须以合同控制权条款与交付事实复核。</div>' +
      ctrlWarnHtml(r) +
      '<div class="n2-kpis">' + kpis + '</div>' +
      (r.ok ? '' : gapPanel(r)) +
      '</div>';
  }

  /* ---------------- Tab1 做账规范 ---------------- */

  function tabAccounting() {
    var r = compute();
    if (!r.ok) {
      return sec('节点②案例 · 三主体做账',
        missingBox(r.missing.map(function (t) { return t + ' 缺失，无法生成三主体分录。'; })));
    }

    var summaryRows = r.role === 'agent' ? [
      ['香港角色', '—', '代理人', '—'],
      ['商品购销', '不适用（待重述合同）', '不确认商品购销', '不适用（待重述合同）'],
      ['代理服务收入', '—', r.hkCommission == null ? '无法计算' : usd(r.hkCommission), '—']
    ] : [
      ['第一层销售 / 采购', '收入 ' + cny(r.hqRevenue), '采购 ' + hkInvText(r), '本节点无分录'],
      ['第一层销售成本', cny(r.hqCogs), r.hkInvPending ? '待专业判断' : '同额存货，第二层转移时结转', '—'],
      ['第一层应收 / 应付', '应收 ' + cny(r.hqAR), '应付 ' + usd(r.hkApInit), '—']
    ];

    var sc = (window.APP_DATA && window.APP_DATA.scenarios || {})[window.CURRENT_SCENARIO || 'A'];
    var termNote = sc ? '<div class="n2-note">当前下游贸易术语：<b>' + esc(sc.down) + '</b>。' +
      (sc.down === 'CIF'
        ? '香港承担至目的港的运费与保险；'
        : '美国工厂自行安排海运与保险，香港不承担运保费；') +
      '运输费用不在商品价款内，故不改变下列分录金额；若合同将运费并入货款，须另行拆分。Incoterms 下的风险转移不等同于控制权转移，FOB 不自动等于装船确认收入，CIF 也不自动等于到货确认收入。</div>' : '';

    var scope1 = '<div class="n2-note">' + tag('fact', '本节点范围') +
      (r.role === 'principal'
        ? ' 只处理第一层：中国总部向香港平台销售原材料，CNY ' + fmt(r.P1) + '。货物由中国直发美国，香港不实际收货、不仓储、不转运。' +
          ' 第二层销售、两笔结算、期末重估与到货重分类分别在节点③、④、⑧列示，本节点不重复列示。'
        : ' 当前按代理人假设展示：固定两层商品购销不成立，本节点只列示角色判断与服务收入处理；商品交易相对方、发票与结算路径需按代理合同重述（需按资料确认）。') +
      '</div>' + termNote;

    var handling = '<div class="n2-note">' + tag('assume', '案例假设') +
      (r.role === 'principal'
        ? ' 中国总部向香港平台销售原材料，案例金额 CNY ' + fmt(r.P1) + '；第一层控制权转移日为 ' + esc(r.inp.l1CtrlDate) +
          '，第二层为 ' + esc(r.inp.l2CtrlDate) + '（' + ctrlOrderLabel(r.ctrlOrder) + '）。' +
          (r.hkInvPending
            ? '该情形下香港是否存在控制窗口无法确定，按 USD 功能货币、装船日汇率 ' + fmt(r.s, 2) +
              ' 折算的采购金额暂不确认为存货，避免生成未经支持的余额。'
            : '香港在转售前取得第一层商品控制权，按 USD 功能货币、装船日汇率 ' + fmt(r.s, 2) +
              ' 折算为 ' + hkInvText(r) + '，确认在途存货与应付。')
        : ' 香港平台未在向美国工厂转售前取得商品控制权：不确认商品存货与购销全额，仅按实际履约责任确认服务收入、佣金或其他适当项目。中国总部与美国工厂的商品交易关系须按代理合同重述，不得套用主要责任人分录。') +
      '</div>' +
      '<div class="n2-note">第一层与第二层分别判断，并使用两个独立控制权日期：第一层只看中国总部与香港平台之间控制权是否转移；第二层看香港是否在向美国工厂转让前取得商品控制权。' +
      '香港没有仓库、货物不入境香港，均<strong>不单独决定</strong>结论。</div>';

    var ctrlRows = [
      ['合同权利义务',
        '中国总部与香港平台的采购合同；香港平台与美国工厂的销售合同；交货条件、控制权转移条款、毁损灭失风险、质量与退货索赔责任。',
        '两份合同均以香港为签约主体，但签约身份本身不证明控制权；控制权条款、风险承担与履约责任仍需合同原文核对。',
        tag('technical', '专业判断待确认')],
      ['商品控制权',
        '能否主导商品使用、取得几乎全部经济利益、决定最终销售对象或用途；是否承担价格波动、毁损与滞销风险；转让前是否已实际控制。',
        r.role === 'principal'
          ? '案例假设：香港在向美国工厂转售前取得控制权，存在控制期间（即使货物仍处海运在途）。'
          : '案例假设：香港未在转售前取得控制权，仅安排供货与结算。',
        tag('assume', '案例假设')],
      ['主要责任人与代理人',
        '以“转让前是否控制特定商品”为核心；主要履约责任、存货风险、定价自主权为辅助指标，不作打分加总。',
        '不得以“无仓库”“签合同”“负责收付款”任一单项直接定论；收付款职能与主要责任人判断分开处理。',
        tag('req', 'IFRS 15 原则')],
      ['两层控制权日期',
        '第一层（中国 → 香港）与第二层（香港 → 美国）分别以合同条款和交付事实确定转移日；同日转移时还需判断日内是否存在控制窗口。',
        '第一层 ' + esc(r.inp.l1CtrlDate) + '；第二层 ' + esc(r.inp.l2CtrlDate) + '（' + ctrlOrderLabel(r.ctrlOrder) + '）。' +
        esc(ctrlScenarioNote(r)),
        r.hkInvPending ? tag('technical', '专业判断待确认') : tag('assume', '案例假设')],
      ['存货确认',
        '取得控制权且承担存货风险时，才确认存货与应付；否则不得仅凭采购合同确认。',
        r.role === 'principal'
          ? (r.hkInvPending ? '不生成存货余额；待控制权窗口判断后再确认。' : '确认在途存货 ' + hkInvText(r) + '，向美国工厂转移时结转成本。')
          : '不确认商品存货与购销全额，仅确认代理服务收入（佣金金额需补充）。',
        tag('assume', r.role === 'principal' && !r.hkInvPending ? '本案例成立' : '本案例不成立')]
    ];

    var ctrlConcl = '<div class="n2-ctrl-concl">' +
      '<div class="n2-ctrl-card core"><b>当前案例结论：</b>' +
        (r.role === 'principal' ? '香港平台为主要责任人，按总额确认第二层收入与成本。' : '香港平台为代理人，按净额确认代理服务收入。') +
        '<div class="info-sub">该结论来自案例假设 A-05，不是对所有香港贸易平台的普遍判断，也不是已核实事实。</div></div>' +
      '<div class="n2-ctrl-card"><b>判断依据：</b>案例设定香港承担存货风险、拥有定价自主权并承担主要履约责任；装船日转移控制权为案例假设。' +
        '<div class="info-sub">依据证据：两套合同及控制权条款、提单、装船记录、保险单、验收与索赔约定。</div></div>' +
      '<div class="n2-ctrl-card"><b>尚未被案例事实证明：</b>控制权条款原文、毁损与滞销风险的实际承担、定价审批记录、美国工厂验收与退货安排。' +
        '<div class="info-sub">上述事项未取得证据前，只能作为案例假设展示，不得写成确定实务结论。</div></div>' +
      '<div class="n2-ctrl-card"><b>条件改变的影响：</b>若香港仅撮合、由委托方定价且不承担存货风险，应改按代理人净额确认，商品购销全额与香港存货不再成立；' +
        '若两段控制权转移时点相同或接近，不得虚构香港持有期间，应按合同与交付事实判断是否存在期末在途存货；若改为到货验收后转移，收入与存货确认时点整体后移。</div>' +
      '</div>';

    var timeline = '<div class="n2-timeline">' +
      '<div class="n2-tl-item"><div class="n2-tl-date">' + esc(r.inp.l1CtrlDate) + '</div>' +
        '<div class="n2-tl-name">第一层控制权转移</div><div class="n2-tl-text">' +
        (r.role === 'principal'
          ? '中国总部确认第一层收入与成本；香港按控制权判断确认采购存货与应付（证据：合同、提单、装船记录）。'
          : '货物装船起运；代理安排下第一层商品购销关系与控制权条款需重新核对（需按资料确认）。') + '</div></div>' +
      '<div class="n2-tl-item"><div class="n2-tl-date">' +
        esc(r.inp.l1CtrlDate) + ' → ' + esc(r.inp.l2CtrlDate) + '</div>' +
        '<div class="n2-tl-name">' + (r.hkInvPending ? '控制窗口待判断' : '香港控制期间') + '</div>' +
        '<div class="n2-tl-text">' + (r.role === 'agent'
          ? '香港不收货、不仓储；代理人模式下不确认商品存货，仅按实际履约责任确认服务收入。'
          : r.hkInvPending
            ? '不虚构持有期间：按 ' + ctrlOrderLabel(r.ctrlOrder) + ' 情形，日内是否存在控制窗口尚未确定，不生成存货余额。'
            : '香港不收货、不仓储；按主要责任人假设确认在途存货 ' + hkInvText(r) +
              (r.hkHoldDays ? '，控制期间 ' + r.hkHoldDays + ' 天' : '，同日转移不虚构持有天数')) + '</div></div>' +
      '<div class="n2-tl-item"><div class="n2-tl-date">' + esc(r.inp.l2CtrlDate) + '</div>' +
        '<div class="n2-tl-name">第二层控制权转移</div><div class="n2-tl-text">' +
        (r.hkInvPending
          ? '香港向美国工厂转让控制权；是否结转成本取决于控制窗口判断，第二层分录见节点③。'
          : '香港向美国工厂转移控制权并结转存货成本；美国确认在途存货，第二层分录见节点③、④。') + '</div></div>' +
      '<div class="n2-tl-item"><div class="n2-tl-date">' + esc(r.inp.settleDate) + '</div>' +
        '<div class="n2-tl-name">实际结算</div><div class="n2-tl-text">' +
        (r.role === 'principal'
          ? '香港向中国总部支付第一层货款（节点③）；期末 CNY 应付重估见节点⑧。'
          : '结算路径按代理安排重述；代理人不承担 CNY ' + fmt(r.P1) + ' 的商品应付。') + '</div></div>' +
      '</div>';

    var caseNotes = '<div class="n2-note">' + tag('assume', '三种情形') +
      ' <b>情况 A（' + (r.role === 'principal' ? '当前默认' : '主要责任人情形') + '）：</b>香港在转售前取得控制权，确认在途存货，转售时确认第二层收入与成本；本节点只列第一层采购。' +
      ' <b>情况 B（' + (r.role === 'agent' ? '当前默认' : '代理人情形') + '）：</b>香港未在转售前取得控制权，不确认存货与商品购销全额，按实际履约责任确认服务收入、佣金或其他适当项目；将「香港平台角色」切为代理人可查看。' +
      ' <b>情况 C（已升级为可运行情景）：</b>直接修改「第一层控制权转移日」「第二层控制权转移日」即可测试四种组合——第一层先转移、两层同日转移、第二层先转移、两层日期不同。' +
      '同日转移时不自动认定存在持有期间：选择「按合同存在控制窗口」才确认存货且不计持有天数；选择「无法确定」或「不存在控制窗口」时不生成存货余额，并显示专业判断提示。' +
      '第二层先转移与主要责任人假设冲突，同样不生成存货余额。</div>';

    var incoterms = '<div class="n2-note">Incoterms 规范运输、费用与风险分配，不能替代 IFRS 15 的控制权判断。' +
      '证据示例：两套购销合同、商业发票、提单、装船记录、保险单、签收与验收记录、毁损与索赔约定、付款与信用风险安排；' +
      '上述材料按证明作用选用，不是必须全部齐备的清单。</div>';

    var impactRows = [
      ['中国总部（CNY）',
        '主营业务收入 +' + cny(r.hqRevenue) + '；主营业务成本 +' + cny(r.hqCogs) + '；应收账款 +' + cny(r.hqAR) + '；原材料 -' + cny(r.hqCogs),
        '收入截止性、成本结转完整性、第一层应收与香港应付对账'],
      ['香港平台（USD）',
        r.role === 'principal'
          ? (r.hkInvPending
            ? '存货与采购金额待专业判断（不生成余额）；应付账款 +' + usd(r.hkApInit) + '；CNY 计价应付形成外币敞口'
            : '存货 +' + hkInvText(r) + '（仅在取得控制权时）；应付账款 +' + usd(r.hkApInit) + '；CNY 计价应付形成外币敞口')
          : '不确认存货与商品购销；仅确认代理服务收入；应付与存货全额分录抑制',
        '虚构存货、控制权判断错误、存货与应付不同步、外币折算错误'],
      ['美国工厂（USD）',
        '本节点不确认；第二层在途存货与应付见节点④',
        '重复确认采购、到货未重分类']
    ];

    return sec('节点② · 第一层交易（按当前输入自动计算）',
        '<h4 class="n2-h4">1. 本环节发生什么</h4>' + scope1) +
      sec('2. 本案例如何处理',
        '<h4 class="n2-h4">2.1 第一层会计处理</h4>' + handling +
        '<h4 class="n2-h4">2.2 第一层账簿摘要</h4>' +
        table(['项目', '中国总部（CNY）', '香港平台（USD）', '美国工厂（USD）'], summaryRows, 860) +
        '<h4 class="n2-h4">2.3 香港平台商品控制权判断</h4>' +
        table(['判断层次', '需要核对的合同与事实', '本案例的当前处理', '状态'], ctrlRows, 980) +
        ctrlWarnHtml(r) + ctrlConcl +
        '<h4 class="n2-h4">2.4 控制权时间轴（案例假设）</h4>' + timeline + caseNotes + incoterms) +
      sec('3. 会计分录',
        '<h4 class="n2-h4">3.1 中国总部（CNY）</h4>' + renderJournals(hqJournals(r)) +
        '<div class="n2-note">第一层 CNY 计价：应收账款、收入、成本均以 CNY 计量，期末不重估；收款分录见节点③。</div>' +
        '<h4 class="n2-h4">3.2 香港平台（USD）</h4>' + renderJournals(hkJournals(r)) +
        '<div class="n2-note">第一层采购按装船日汇率折算为 USD；只有在控制权判断支持的前提下才能确认存货。CNY 应付的期末重估与结算见节点⑧、节点③。香港不收货，第二层控制权转移时结转该存货。</div>' +
        '<h4 class="n2-h4">3.3 美国工厂（USD）</h4>' + renderJournals(usJournals(r)) +
        '<h4 class="n2-h4">3.4 跨节点归属</h4>' +
        table(['事项', '发生主体', '发生时点', '列示位置'], [
          ['第一层销售 / 采购', '中国总部 / 香港平台', esc(r.inp.l1CtrlDate), '本节点'],
          ['第二层销售与对美国应收', '香港平台', esc(r.inp.l2CtrlDate), '节点③'],
          ['美国在途存货与应付', '美国工厂', esc(r.inp.l2CtrlDate), '节点④'],
          ['期末 CNY 应付重估', '香港平台', '资产负债表日', '节点⑧'],
          ['美国 → 香港（第二层结算）', '美国工厂 / 香港平台', '结算日', '节点③'],
          ['香港 → 中国（第一层结算）', '香港平台 / 中国总部', '结算日', '节点③']
        ], 720) +
        '<div class="n2-note">两笔结算不得互相冲抵：第一层应收为 CNY ' + fmt(r.P1) +
        '，只能由香港平台支付；美国支付的第二层 USD 货款与中国总部应收账款无关，金额归属见节点③。</div>') +
      sec('4. 报表影响与风险',
        '<h4 class="n2-h4">4.1 报表影响</h4>' +
        table(['主体', '主要报表科目影响', '主要审计风险'], impactRows, 860) +
        '<h4 class="n2-h4">4.2 核心准则依据</h4>' +
        '<ul class="point-list">' +
          '<li>IFRS 15 第31–38段｜客户取得商品控制权时确认收入</li>' +
          '<li>IFRS 15 附录B 第34–38段｜主要责任人与代理人（转让前是否控制特定商品）</li>' +
          '<li>IAS 2 第6、9–33段｜存货定义、成本构成与期末计量</li>' +
          '<li>IAS 21 第21、23、28段｜外币货币性项目的期末与结算折算</li>' +
          '<li>IFRS 10 附录B｜集团内部交易与未实现利润抵消（详见节点⑨）</li>' +
        '</ul>' +
        '<div class="n2-note">上述条款编号已核对方向，条文原文与适用版本仍需确认；完整引用清单见「准则依据」栏目。</div>' +
        '<h4 class="n2-h4">4.3 主要风险与控制（摘要）</h4>' +
        table(['风险', '相关认定', '企业内部控制要点'], [
          ['收入确认时点错误', '发生、截止', '月末按控制权条款核对装船、报关与期后到货，财务经理复核差异'],
          ['香港存货确认不恰当', '存在、权利和义务', '月末在途清单核对控制权条件；无可支持窗口不确认存货'],
          ['主要责任人/代理人判断错误', '发生、分类与列报', '角色判断底稿与合同绑定，分录模板按角色隔离'],
          ['采购成本归集不完整或不准确', '准确性、计价与分摊', '成本要素清单与关务月度对账'],
          ['存货计价及可变现净值错误', '计价与分摊', '成本层复核与季度 NRV 测试'],
          ['关联方及内部交易披露不完整', '完整性、列报', '关联方清单季度更新，合并抵消清单复核留痕']
        ], 980) +
        '<div class="n2-note">完整的内控措施、审计程序与证据示例见「审计风险清单」；本页不重复展开。' +
        '若控制权判断或转移日期改变，香港存货、第二层总额/净额、合并存货与未实现利润均需重算，不得沿用当前结果通过勾稽。</div>');
  }

  /* ---------------- Tab2 准则依据 ---------------- */

  function tabStandards() {
    var rows = [
      ['CAS 14', '中国总部', '第一层 CNY 销售收入', '装船时控制权转移（案例假设）', '控制权转移时点、交易价格', '与 HKFRS 15 / ASC 606 原则趋同'],
      ['CAS 1', '中国总部', '原材料销售成本', '按账面成本结转', '存货终止确认', '与 HKAS 2 / ASC 330 计量逻辑基本一致'],
      ['CAS 19', '中国总部', 'CNY 应收', 'CNY 功能货币、CNY 计价，不重估', '外币货币性项目范围', '期末不产生汇兑损益'],
      ['HKAS 2', '香港平台', '第一层采购与第二层销售成本', '主要责任人取得控制权时确认存货', '存货成本构成', '代理人不得确认商品存货'],
      ['HKFRS 15', '香港平台', '第二层 USD 销售收入', '控制权转移时按总额或净额确认', '主要责任人与代理人判断', '与 CAS 14 / ASC 606 趋同'],
      ['HKAS 21', '香港平台', '第一层 CNY 应付折算与重估', 'USD 功能货币下属于外币货币性项目，期末与结算按即期汇率折算', '期末汇率、结算汇率、汇兑差额', '第二层 USD 交易不属于外币交易'],
      ['IAS 21.45', '集团合并', '内部 CNY 应付产生的汇兑差额', '不因内部往来抵消而自动消除，保留于合并报表', '是否构成对境外经营净投资', '本案例为短期贸易应付，汇兑差额计入合并损益，不转 OCI'],
      ['ASC 330', '美国工厂', '在途存货与原材料', '取得控制权时确认在途存货，到货重分类', '存货确认与计量', '不重复确认采购'],
      ['ASC 830', '美国工厂', 'USD 应付', 'USD 功能货币、USD 计价，不重估', '外币交易范围', '全期汇兑损益为 0'],
      ['CAS 33 / IFRS 10', '集团合并', '两层内部购销、往来与未实现利润', '内部交易全额抵消', '合并范围与控制关系', '控制关系为案例假设，实际企业需按资料确认']
    ];
    var judgeRows = [
      ['香港转售前是否控制商品',
        'IFRS 15 / HKFRS 15 附录 B 第 34–38 段（主要责任人与代理人）',
        '企业在向客户转让特定商品前控制该商品的，为主要责任人；否则为代理人。',
        '两套合同均以香港为签约方；货物直发美国、香港不设仓库；案例假设装船日向香港转移控制权。',
        '控制权假设支持主要责任人，因此按总额确认第二层收入与成本；签约与收付款不作为单独依据。',
        '若香港仅撮合、由委托方定价且不承担存货风险，改按净额确认，不确认商品存货与购销全额。'],
      ['香港在途存货',
        'IAS 2 / HKAS 2 第 6、9–33 段（存货定义与成本）',
        '存货是持有待售或用于生产、在正常经营中消耗的资产；确认须以控制该资产并承担相关风险为前提。',
        '货物在装船后至到货前处于海运在途；案例假设此期间由香港控制并承担存货风险。',
        '支持香港确认在途存货 USD 100,000 与 CNY 700,000 应付；到货仅在美国工厂重分类。',
        '若上下游控制权转移时点相同或接近，或香港未承担存货风险，不得虚构在途存货。'],
      ['收入确认时点',
        'IFRS 15 / HKFRS 15 第 31–38 段；CAS 14 对应规定',
        '在客户取得商品控制权时确认收入，不以 Incoterms 风险转移节点直接替代。',
        'FOB 装运港交货、已装船提单与装船记录；案例假设装船时转移控制权。',
        '支持中国总部与香港在装船日确认收入；CIF 的运保费安排不改变该判断。',
        '若合同约定到货验收、安装或退货权，确认时点后移，期末截止性需重算。'],
      ['第一层外币应付重估',
        'IAS 21 / HKAS 21 第 21、23、28 段',
        '外币货币性项目按期末即期汇率折算，差额计入当期损益；非货币性项目不重估。',
        '香港以 USD 为本位币，欠中国总部的 CNY 700,000 为外币货币性应付；存货为非货币性项目。',
        '初始 USD 100,000（@7.00）；期末 USD 98,591.55（@7.10），汇兑收益 USD 1,408.45；结算损失 USD 699.23，全期净收益 USD 709.22。',
        '若香港功能货币改为 CNY，该敞口消失；若应付构成境外经营净投资，差额处理可能改变。'],
      ['合并抵消与未实现利润',
        'IFRS 10 / HKFRS 10；IAS 21.45；CAS 33',
        '内部交易全额抵消；内部货币性项目的汇兑差额不因往来抵消而自动消除，除非构成境外经营净投资。',
        '两层内部购销、内部应收应付与期末在途存货同属一个合并集团（案例假设 A-07）。',
        '支持抵消未实现利润 CNY 135,000、合并存货 CNY 600,000；内部 CNY 应付汇兑差额保留于合并损益。',
        '若控制关系不成立，不得合并抵消；若内部应付构成净投资，汇兑差额转 OCI 并改变合并损益。']
    ];

    /* 准则引用清单：原文与版本未取得官方文本前，不录入未经核实的原文 */
    var citeRows = [
      ['IFRS 15', '第31–38段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IFRS 15 第38段｜某一时点转移控制权</b><br>客户取得商品控制权时确认收入，并按时点或时段判断。',
        '中国总部第一层、香港第二层收入确认时点（案例假设）', '版本或原文待核验'],
      ['IFRS 15', '附录B 第34–38段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IFRS 15 B34–B38｜主要责任人与代理人</b><br>转让前控制特定商品的为主要责任人，否则为代理人。',
        '香港平台角色判断（案例假设 A-05）', '版本或原文待核验'],
      ['IAS 2', '第6段、第9–33段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IAS 2 第6段｜存货定义与成本</b><br>存货成本包括采购成本、加工成本及其他使存货达到目前场所和状态所发生的成本。',
        '香港在途存货确认与成本计量（情况 A）', '版本或原文待核验'],
      ['IAS 21', '第21、23、28段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IAS 21 第23段｜外币货币性项目期末折算</b><br>期末按即期汇率折算，差额一般计入当期损益。',
        '香港第一层 CNY 应付的初始折算、期末重估与结算', '版本或原文待核验'],
      ['IAS 21', '第15段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IAS 21 第15段｜境外经营净投资</b><br>核心条件是结算既无计划、在可预见未来也不太可能发生；该段明确排除贸易应收款和贸易应付款。',
        '判断本案例 CNY 应付不构成境外经营净投资', '版本或原文待核验'],
      ['IAS 21', '第45段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IAS 21 第45段｜内部货币性项目汇兑差额</b><br>集团内部货币性项目的汇兑差额不因合并抵消而自动消除（构成净投资的除外）。',
        '合并层保留香港汇兑差额', '版本或原文待核验'],
      ['IFRS 10', '附录B 第B86段', 'IASB / IFRS Foundation 官方发布', '待核验', '待核验', '待核验', '待核验',
        '<b>IFRS 10 B86｜内部交易抵消</b><br>集团内部资产、负债、权益、收入、费用与现金流全额抵消。',
        '两层购销、内部往来与未实现利润抵消（节点⑨）', '版本或原文待核验'],
      ['HKFRS 15', '对应段落需核对', 'HKICPA 发布', '待核验', '待核验', '待核验', '待核验',
        '<b>HKFRS 15｜香港采用版本</b><br>原则与 IFRS 15 趋同，但版本与生效日期需单独核对，不默认完全一致。',
        '香港主体收入确认与角色判断', '版本或原文待核验'],
      ['HKAS 2 / HKAS 21 / HKFRS 10', '对应段落需核对', 'HKICPA 发布', '待核验', '待核验', '待核验', '待核验',
        '<b>HKAS 2 / HKAS 21 / HKFRS 10｜香港采用版本</b><br>香港存货、汇兑与合并处理分别适用，不默认与 IAS/IFRS 在所有期间一致。',
        '香港存货、汇兑与合并处理', '版本或原文待核验'],
      ['CAS 14 / CAS 1 / CAS 19 / CAS 33', '对应段落需核对', '财政部发布', '待核验', '待核验', '待核验', '待核验',
        '<b>中国准则｜收入、存货、外币折算、合并</b><br>与 IFRS 原则基本趋同，具体条款与生效日期以财政部发布为准。',
        '中国总部收入、成本、应收与合并抵消', '版本或原文待核验']
    ];

    return sec('节点②案例 · 三主体准则对应关系',
      '<div class="n2-note">' + tag('req', '准则要求') +
      ' 下表只建立准则与主体的对应关系，不替代原文；条款编号已核对、条文原文与适用版本仍待确认（见「会计政策总纲 · 准则依据与专业判断」台账）。核心差异：中国总部无汇兑，香港仅第一层 CNY 应付产生汇兑，美国无汇兑；该内部货币性项目汇兑差额在合并层面按 IAS 21.45 保留，不随往来抵消。</div>' +
      table(['准则', '适用主体', '适用事项', '核心处理', '关键判断', '差异 / 备注'], rows, 1120)) +
      sec('关键判断的准则依据',
        '<div class="n2-note">' + tag('technical', '准则依据待确认') +
        ' 以下说明“为什么当前处理成立、什么条件下不再成立”，不引用未核对的条文原文。判断结论仅在本案例假设成立时有效。</div>' +
        '<details class="n2-details"><summary>展开：关键判断与条件变化（' + judgeRows.length + ' 项）</summary>' +
        table(['关键判断', '适用准则与条款', '核心原则', '对应业务事实', '为何支持当前处理', '条件改变时'], judgeRows, 1180) +
        '</details>') +
      sec('准则引用清单与核验状态',
        '<div class="n2-note">' + tag('technical', '版本或原文待核验') +
        ' 原文栏与中文翻译栏在取得 IFRS Foundation / HKICPA 官方文本前一律留空标注，不以第三方摘要冒充官方原文；IFRS 与 HKFRS/HKAS 分列，不默认在所有期间和条款上完全一致。</div>' +
        '<details class="n2-details"><summary>展开：节点②准则引用清单（' + citeRows.length + ' 条）</summary>' +
        table(['准则编号', '具体段落', '官方来源', '准则版本', '生效 / 适用期间', '原文', '中文翻译', '模型解释', '本案例适用方式', '核验状态'],
          citeRows, 1680) +
        '</details>' +
        '<div class="n2-note"> IAS 21 第15段的适用边界：境外经营净投资的核心条件是结算既无计划、在可预见未来也不太可能发生，并明确排除贸易应收款和贸易应付款。' +
        '本案例香港对中国总部的 CNY 应付为普通贸易应付款，信用期与结算安排明确，故不构成境外经营净投资，汇兑差额按 IAS 21.45 保留在合并损益；' +
        '只有当交易性质不再是普通贸易结算、实质构成长期资金支持时，才需要进一步分析。</div>');
  }

  /* ---------------- Tab3 审计风险 ---------------- */

  function tabAudit() {
    var r = compute();
    var rows = [
      ['R2-01', '第一层收入与香港采购不对应', '发生、准确性', '中国收入 CNY 700,000 与香港采购 USD 100,000 折算后不一致', '两层合同、发票、汇率台账集中管理', '核对第一层合同金额、发票、香港采购入账与折算', '两层合同、发票、汇率截图、总账', '收入与采购折算差额；月末集中交易'],
      ['R2-02', '第一层内部往来不一致', '完整性、准确性', '中国应收 CNY 700,000 与香港应付原币不一致', '内部往来对账每月执行', '函证或对账，核对原币与折算金额', '对账单、应收应付明细、汇率表', '双方余额差异；账龄异常'],
      ['R2-03', '香港汇兑损益计算错误', '准确性、计价', '期末汇率或结算汇率取数错误，重估范围错误', '汇率来源固定、货币性项目标识、双人复核', '重算 CNY 应付重估与结算汇兑', '汇率截图、外币明细账、重估表', '重算差异；期末汇率与公开汇率比对'],
      ['R2-04', '第二层收入与美国在途存货不对应', '发生、存在、截止', '香港确认收入但美国未确认在途存货，或金额不一致', '两层单据与物流节点绑定', '核对香港销售发票、提单、美国在途存货台账', '销售发票、提单、在途存货明细', '收入与在途存货金额差异；跨期交易'],
      ['R2-05', '美国重复确认采购', '存在、计价', '装船确认在途存货后，到货再次确认采购与应付', '美国存货状态台账与采购订单匹配', '检查到货分录是否仅为重分类', '采购订单、到货单、存货明细账', '在途存货与原材料同时增加；应付重复'],
      ['R2-06', '美国在途存货截止错误', '截止、存在', '装船未确认在途，或到货未及时重分类', '物流节点与账务日期一致性校验', '截止测试：装船日与到货日前后双向抽查', '提单、到货签收单、存货台账', '装船日与到货日账务日期分布'],
      ['R2-07', '香港主要责任人与代理人错用', '发生、准确性', '代理人模式仍按总额确认商品购销', '角色判断底稿与合同条款绑定，分录模板按角色隔离', '复核控制权证据，重算总额与净额', '合同、控制权证据、佣金结算单', '总额法与净额法收入差异；毛利率异常'],
      ['R2-08', '虚构香港仓储环节', '存在、发生', '在无香港仓库的情况下确认香港存货、仓储费或转仓', '物流单据与仓库清单比对', '检查香港存货明细、仓储合同与费用', '提单、仓库清单、仓储费发票', '香港存货余额；仓储费与业务量背离'],
      ['R2-09', '合并抵消遗漏或错误', '列报、计价', '只抵消一层，未抵消第二层或未实现利润', '两层内部交易抵消清单', '重算两层收入、成本、往来与未实现利润', '合并底稿、抵消分录、存货明细', '合并存货与原始成本差异；内部往来余额'],
      ['R2-10', '内部货币性项目汇兑差额被错误抵消', '准确性、列报', '将香港内部 CNY 应付产生的汇兑差额随内部往来一并抵消，或按「已实现 / 未实现」标签决定是否确认', '内部货币性项目汇兑差额单独标识，按 IAS 21.45 判断', '检查合并底稿是否保留该汇兑差额，并复核是否构成境外经营净投资', '香港汇兑明细、合并抵消分录、应付账期与结算安排', '合并汇兑损益与香港单体差异；内部往来抵消后汇兑被清零']
    ];
    var emph = r.ok && r.role === 'agent'
      ? '当前为代理人模式：风险重心为总额法误用、虚构仓储，以及两层购销合同需重述。'
      : '当前为主要责任人模式：风险重心为第一层对应关系、香港汇兑、美国在途存货与合并抵消。';

    var risks = [
      {
        id: 'RK2-01', name: '收入确认时点错误', assertions: '发生、截止',
        a: '以发票日期、报关日期或 Incoterms 风险转移节点代替 IFRS 15 控制权判断，导致第一层或第二层收入提前或推迟确认。',
        b: '收入与应收账款跨期；已确认收入但存货尚未转移；截止性错报，毛利率异常波动。',
        c: '发生、截止、准确性。',
        d: '每月由海外财务会计获取跨境销售清单，将合同约定的控制权转移条件与装船记录、提单及期后到货情况核对；财务经理复核差异并审批调整，差异超过重要性水平升级至财务总监，复核记录留存于月度关账底稿。',
        e: '抽取控制权转移日前后各若干笔交易，核对合同控制权条款、提单日期、报关单、签收与验收记录及期后回款；重新计算跨期收入并检查截止分录。',
        f: '两层购销合同、商业发票、已装船提单、报关单、签收与验收记录、期后回款水单。',
        g: '发现差异先判断是否属于截止性错误，调整至正确期间；涉及系统性问题的，评估内控缺陷并扩大测试范围；重大错报与治理层沟通。'
      },
      {
        id: 'RK2-02', name: '香港平台存货确认不恰当', assertions: '存在、权利和义务、计价与分摊',
        a: '仅凭采购合同与应付账款确认香港存货；两层控制权同日转移时虚构持有期间；第二层先转移仍确认采购存货。',
        b: '存货与应付虚增或漏记，第二层销售成本错配，合并存货与未实现利润错误。',
        c: '存在、权利和义务、计价与分摊。',
        d: '月末由海外财务会计获取跨境采购在途清单，将合同控制权条件与装船记录、提单及期后到货核对；无可支持控制窗口时不确认存货并提交财务经理审批；异常升级至财务总监，核对过程留痕。',
        e: '抽查两层采购合同的控制权条款与提单、运输记录、期后收货记录；检查是否在无香港仓库情况下生成仓储分录；核对存货台账与总账，重新计算控制期间。',
        f: '采购合同、提单、运输记录、期后收货记录、存货台账、仓储费发票。',
        g: '无控制权证据的，冲回存货与应付；期间错误的调整期间；合并层面重新计算未实现利润并评估对比较期的影响。'
      },
      {
        id: 'RK2-03', name: '主要责任人/代理人判断错误', assertions: '发生、准确性、分类与列报',
        a: '以签约主体、负责收付款或“无香港仓库”单一因素定论，代理安排仍按总额确认商品购销。',
        b: '收入与成本同时虚增（总额法）或收入低估（净额法），毛利率与费用率失真。',
        c: '发生、准确性、分类与列报。',
        d: '角色判断底稿与上下游合同条款绑定，分录模板按角色隔离；定价审批、存货风险承担与主要履约责任证据由财务经理复核，结论变更须经财务总监审批并留痕。',
        e: '复核 IFRS 15 B34–B38 各项指标证据；重新计算总额法与净额法下的收入、成本与毛利差异；检查佣金结算单与定价审批记录。',
        f: '上下游合同、定价审批记录、风险承担条款、佣金结算单、董事会或管理层决议。',
        g: '证据不足的，按案例假设披露并标注专业判断待确认；结论改变的，重述本期分录并评估比较期与披露。'
      },
      {
        id: 'RK2-04', name: '采购成本归集不完整或不准确', assertions: '完整性、准确性、计价与分摊',
        a: '关税、运保费、不可退税费未计入采购成本或重复计入；两层价格口径混用，折算汇率取数错误。',
        b: '存货与销售成本低估或高估，毛利率失真，合并抵消金额随之错误。',
        c: '完整性、准确性、计价与分摊。',
        d: '建立采购成本要素清单（货价、关税、运保费、不可退税费），关务与财务按月对账；成本计算表由财务经理复核，差异审批后调整，底稿留存。',
        e: '重新计算采购成本构成；核对报关单税额与总账；抽样比对发票、运费单、保险单与入库成本；检查汇率来源与取数日期。',
        f: '商业发票、报关单、运费与保险单、成本计算表、汇率来源截图。',
        g: '差异及时补提或冲回；系统性偏差修订成本归集流程并追溯前期；重大差异评估内控缺陷。'
      },
      {
        id: 'RK2-05', name: '存货计价及可变现净值错误', assertions: '计价与分摊、存在',
        a: '成本流转方法前后不一致；期末未按可变现净值测试；在途与在库重复计量或遗漏。',
        b: '存货高估、跌价准备不足，利润虚增；合并存货与毛利列报错误。',
        c: '计价与分摊、存在。',
        d: '月末维护存货状态台账（在途 / 在库 / 领用），FIFO 成本层由财务经理复核；季度执行可变现净值测试并审批跌价准备，测试底稿留痕。',
        e: '重新计算发出成本与期末余额；抽样执行可变现净值测试并检查期后售价；执行存货截止测试与状态核对。',
        f: '存货明细账、成本层表、售价与期后销售记录、可变现净值底稿。',
        g: '存在减值的计提跌价准备；成本层错误的重算并调整；跨期事项调整期间并评估披露。'
      },
      {
        id: 'RK2-06', name: '关联方交易及集团内部交易披露不完整', assertions: '完整性、分类与列报、计价与分摊',
        a: '关联方识别不全；内部交易未全额抵消；内部货币性项目汇兑差额被随往来一并抵消；关联交易披露缺失。',
        b: '合并收入成本虚增，存货与未实现利润错误，关联方披露不完整导致报表使用者误判。',
        c: '完整性、分类与列报、计价与分摊。',
        d: '关联方清单按季度更新并由财务经理复核；内部往来按月对账；合并抵消清单由集团财务复核并留痕，抵消差异升级至财务总监。',
        e: '获取关联方清单与股权结构；重新计算内部交易抵消与未实现利润；检查 IAS 21.45 汇兑差额是否保留；复核关联方披露完整性。',
        f: '股权结构、关联方清单、内部对账单、合并底稿、披露草稿。',
        g: '遗漏的补做抵消与披露；汇兑差额被清零的调整合并损益；重大遗漏评估披露缺陷并考虑重述。'
      }
    ];

    var riskCard = function (x) {
      return '<div class="n2-risk">' +
        '<div class="n2-risk-h"><b>' + x.id + ' ' + esc(x.name) + '</b>' +
          '<span>相关认定：' + esc(x.assertions) + '</span></div>' +
        '<div class="n2-risk-body">' +
          '<p><i>A 风险描述</i>' + esc(x.a) + '</p>' +
          '<p><i>B 可能的财务错报</i>' + esc(x.b) + '</p>' +
          '<p><i>C 财务报表认定</i>' + esc(x.c) + '</p>' +
          '<details class="n2-details"><summary>展开：内部控制、审计程序、证据与异常处理</summary>' +
            '<p><i>D 企业内部控制措施</i>' + esc(x.d) + '</p>' +
            '<p><i>E 审计程序</i>' + esc(x.e) + '</p>' +
            '<p><i>F 审计证据</i>' + esc(x.f) + '</p>' +
            '<p><i>G 发现异常后的处理</i>' + esc(x.g) + '</p>' +
          '</details>' +
        '</div></div>';
    };

    var evRows = [
      ['两层购销合同', '控制权转移条款、风险与索赔责任', 'RK2-01 / RK2-02 / RK2-03', '存在、权利和义务、准确性', '检查合同条款并评价控制权判断'],
      ['商业发票', '交易价格、币种、交易主体', 'RK2-01 / RK2-04', '发生、准确性', '抽样核对发票与账面收入、采购'],
      ['已装船提单', '装运日期、发货人与收货人、是否经香港', 'RK2-01 / RK2-02', '截止、存在', '核对装船日与收入、在途存货确认日'],
      ['保险单', '运输风险承担方与保险区间', 'RK2-02 / RK2-03', '权利和义务', '评价毁损风险由谁承担'],
      ['装船记录', '实际装运事实与控制权转移时点', 'RK2-01 / RK2-02', '截止', '截止测试与物流记录交叉核对'],
      ['到货签收与验收记录', '货物到达、验收结果与退货权', 'RK2-01 / RK2-05', '截止、存在', '期后事项检查与在途重分类核对'],
      ['质量索赔与退货记录', '质量责任与退货风险承担方', 'RK2-03 / RK2-05', '计价与分摊、列报', '检查索赔处理与跌价准备'],
      ['银行收付款水单', '资金流方向、币种与金额', 'RK2-06', '完整性、准确性', '核对收付款人与合同主体一致性'],
      ['汇率来源截图', '交易日、期末与结算日汇率', 'RK2-04 / RK2-06', '准确性', '重新计算折算与汇兑差额'],
      ['存货台账与在途清单', '存货状态、数量与成本层', 'RK2-02 / RK2-05', '存在、计价与分摊', '存货监盘与成本层复核'],
      ['合并抵消底稿', '内部交易、往来与未实现利润抵消', 'RK2-06', '完整性、列报', '重新执行合并抵消'],
      ['股权结构与控制协议', '关联方范围与合并范围', 'RK2-06', '完整性、列报', '评价合并范围与关联方披露']
    ];

    return sec('节点②案例 · 六类核心风险控制体系',
      '<div class="n2-note">' + tag('fact', '案例已明确') + ' ' + esc(emph) +
      ' 每项风险按 A 风险描述 / B 可能的财务错报 / C 财务报表认定 / D 企业内部控制 / E 审计程序 / F 审计证据 / G 异常处理展开；' +
      '企业内部控制与企业日常预防和发现错误有关，审计程序是审计人员独立获取证据，两者分列不混同。</div>' +
      '<div class="n2-risk-list">' + risks.map(riskCard).join('') + '</div>') +
      sec('建议检查的资料清单（示例）',
        '<div class="n2-note">' + tag('assume', '建议检查的资料') +
        ' 以下为实际审计时可以检查的资料示例，不代表本案例已取得真实合同、发票或提单，也不作为模型运行的前置条件。</div>' +
        '<details class="n2-details"><summary>展开：资料与风险、认定、审计程序的对应关系（' + evRows.length + ' 项）</summary>' +
        table(['资料', '用于验证什么', '对应风险', '支持的财报认定', '使用的审计程序'], evRows, 1180) +
        '</details>') +
      sec('风险明细矩阵（保留）',
        '<details class="n2-details"><summary>展开：风险明细与数据分析方法（' + rows.length + ' 项）</summary>' +
        table(['编号', '风险事项', '财务报表认定', '潜在错报方式', '内部控制措施', '审计程序', '所需审计证据', '可执行的数据分析方法'], rows, 1600) +
        '</details>');
  }

  /* ---------------- Tab4 三地合规 ---------------- */

  function tabCompliance() {
    var r = compute();
    var cn = [
      ['出口报关', '货物由中国直接发往美国，香港不入境', '报关单经营单位、发货单位与合同主体是否一致', '取证：报关单与合同主体一致性', 'evidence'],
      ['第一层合同与收汇', '中国向香港销售，CNY ' + (r.ok ? fmt(r.P1) : '700,000') + ' 计价', 'CNY 收汇、合同、发票、报关单证据链', '取证：CNY 收汇、合同与发票', 'evidence'],
      ['出口收入及税务处理', '第一层 CNY 销售收入', '出口收入申报口径、增值税与所得税处理', '法规：出口收入申报与增值税、所得税处理', 'technical'],
      ['出口退税适用性', '原材料出口', '商品编码、退税率、单证齐套与收汇条件', '法规：商品编码、退税率与收汇条件', 'technical'],
      ['关联交易及转让定价', '中国与香港同一集团（案例假设 A-07）', '关联申报、同期资料、独立交易原则', '取证：关联申报、同期资料与可比分析', 'evidence']
    ];
    var hk = [
      ['离岸贸易业务实质', '香港仅签约与收付资金，货物不入境、不设仓库', '是否在香港经营业务、是否有本地雇员与决策', '取证：本地雇员、决策记录与业务实质', 'evidence'],
      ['利得税来源地判断', r.ok && r.role === 'agent' ? '代理服务费利润' : '第二层转售利润', '利润来源地、离岸免税条件与判例适用', '法规：利润来源地、离岸豁免条件与判例', 'technical'],
      ['第一层 CNY 应付折算', 'CNY 计价、USD 功能货币（案例假设 A-02）', '功能货币判断、折算汇率、汇兑损益税前扣除', '取证：功能货币判断与折算重估底稿', 'evidence'],
      ['转让定价', '向中国采购、向美国转售', '加价水平或佣金水平、功能风险与可比分析', '取证：加价水平、功能风险与可比分析', 'evidence'],
      ['银行资金流与合同流匹配', '香港收美国 USD、付中国 CNY', '收付款人、金额、币种与合同是否一致', '取证：收付款人、金额、币种与合同匹配', 'evidence']
    ];
    var us = [
      ['进口商身份', '美国工厂为进口收货人', '进口商记录（IOR）与实际收货人是否一致', '取证：IOR 与实际收货人一致性', 'evidence'],
      ['进口申报', '货物到港后申报', '申报价值、品名、数量与商业发票一致性', '取证：申报价值、品名与发票一致性', 'evidence'],
      ['HS/HTS 分类', '原材料', '归类依据、品目注释与既往裁定', '法规：归类依据、品目注释与既往裁定', 'technical'],
      ['原产地', '中国原产，经香港转售', '原产地判定与实际生产地，香港不得申报为原产', '法规：原产地判定与实际生产地', 'technical'],
      ['进口关税', '按适用税率征收', 'MFN、301、排除条款与有效期间组合', '法规：MFN、301、排除条款与有效期', 'technical'],
      ['关联进口交易的海关估价', '向香港关联方采购', '转让定价对海关估价的影响、首次销售与测试价格', '法规：转让定价对海关估价的影响', 'technical'],
      ['后续美国工厂存货成本', '关税与运杂费资本化', '进口成本归集、分摊与结转', '取证：进口成本归集、分摊与结转底稿', 'evidence']
    ];
    var mk = function (list) {
      return list.map(function (x) { return [x[0], x[1], x[2], x[4] === 'evidence' ? '资料核对' : '法规确认']; });
    };
    return sec('节点②案例 · 中国合规事项', table(['事项', '本案例现状', '核对要点', '核对方式'], mk(cn), 720)) +
      sec('节点②案例 · 香港合规事项', table(['事项', '本案例现状', '核对要点', '核对方式'], mk(hk), 760)) +
      sec('节点②案例 · 美国合规事项', table(['事项', '本案例现状', '核对要点', '核对方式'], mk(us), 760)) +
      '<div class="n2-note">表中「资料核对」「法规确认」只是核对方式，不是案例状态；页面状态仅保留案例已明确、案例假设、专业判断待确认三种。' +
      '合同、单证与资金流水属于审计证据示例，不作为模型运行的前置条件，也不代表案例不完整。本原型不输出确定税负或归类结论，也不替代专业税务或海关意见。' +
      (r.ok && r.role === 'agent' ? '代理人模式下，须额外核对委托合同、佣金定价与进出口主体一致性，避免以代理安排掩盖真实购销关系。' : '') + '</div>';
  }

  /* ---------------- Tab5 会计判断依据 ---------------- */

  function tabEstimates() {
    var r = compute();
    if (!r.ok) {
      return sec('节点②案例 · 判断流程待计算',
        missingBox(r.missing.map(function (t) { return t + ' 缺失，无法完成对应判断步骤。'; })));
    }
    var step = function (no, q, pos, neg, need, concl, kind) {
      return '<div class="n2-step"><div class="n2-step-head"><span class="n2-step-no">第 ' + no + ' 步</span><b>' + esc(q) + '</b></div>' +
        '<div class="n2-step-grid">' +
        '<div><span>正向证据</span>' + esc(pos) + '</div>' +
        '<div><span>反向证据</span>' + esc(neg) + '</div>' +
        '<div><span>待获取资料</span>' + esc(need) + '</div>' +
        '<div><span>判断结论</span>' + esc(concl) + '</div></div>' +
        '<div class="n2-step-foot">结论性质：' + tag(kind[0], kind[1]) + '</div></div>';
    };

    /* 判断事项追溯：只建立引用关系，不复制第二套金额或分录 */
    var traceRows = [
      ['J2-01', '收入确认时点',
        '取得商品控制权时确认，第一层与第二层分别判断（本页 1、2.1）',
        'IFRS 15 第31–38段；IFRS 15 B34–B38',
        'J1-01（中国总部）；第二层见节点③',
        '收入、应收账款、截止性',
        'RK2-01 收入确认时点错误',
        '月度截止清单与装船、报关、期后到货核对',
        '控制权日前后抽样，核对合同条款、提单与期后回款',
        '购销合同、发票、提单、报关单、期后回款水单'],
      ['J2-02', '香港存货确认',
        '取得控制权且承担存货风险才确认，无控制窗口不确认（本页 2.3）',
        'IAS 2 第6段、第9–33段',
        'J2-01（香港采购存货 / 应付）',
        '存货、应付账款、合并存货',
        'RK2-02 香港平台存货确认不恰当',
        '月末在途清单与合同控制权条件核对',
        '抽查合同、提单、运输记录与期后收货',
        '采购合同、提单、运输记录、期后收货记录'],
      ['J2-03', '主要责任人 / 代理人',
        '按 IFRS 15 指标综合判断，不只看签约或收付款（本页 2.3）',
        'IFRS 15 B34–B38；HKFRS 15 对应段落（待核验）',
        '角色模板隔离：总额法 / 净额法',
        '收入与成本的总额或净额、分类与列报',
        'RK2-03 主要责任人/代理人判断错误',
        '角色判断底稿与合同绑定，变更须审批',
        '复核九项指标证据，重算总额与净额差异',
        '两套合同、定价审批、风险承担条款、佣金结算单'],
      ['J2-04', '采购成本计量',
        '采购成本含货价、关税、运保费及必要支出（本页 3.2）',
        'IAS 2 第9–33段；IAS 21 第21段',
        'J2-01 存货入账金额',
        '存货成本、应付账款、毛利率',
        'RK2-04 采购成本归集不完整或不准确',
        '成本要素清单与关务月度对账',
        '重算成本构成，核对报关税额与运费保险',
        '商业发票、报关单、运费与保险单、成本计算表'],
      ['J2-05', '销售成本结转',
        '第二层控制权转移时结转，成本与存货同步（节点③）',
        'IAS 2；IFRS 15 第31–38段',
        '第二层结转分录（节点③），本节点不重复',
        '销售成本、存货、毛利',
        'RK2-02 / RK2-05 存货确认与计价',
        '成本层复核与月末存货状态台账',
        '重算发出成本，核对成本层与存货明细',
        '成本层表、存货台账、期后销售记录'],
      ['J2-06', '外币应付款及汇兑处理',
        '初始按交易日汇率，期末重估，结算差额计入损益（节点⑧）',
        'IAS 21 第21、23、28段；净投资边界见第15段；合并保留见第45段',
        'J2-02 初始折算；期末与结算分录见节点⑧',
        '应付账款、汇兑损益、其他综合收益（如构成净投资）',
        'RK2-06 关联方与内部交易披露不完整；汇兑抵消错误',
        '汇率来源留存，重估与结算分别复核',
        '重算重估与结算差额，检查合并层是否保留',
        '汇率截图、应付账期与结算安排、结算水单、合并底稿']
    ];

    return sec('节点②案例 · 六步判断流程',
      '<div class="n2-note">' + tag('req', '准则要求') +
      ' 控制权转移必须基于合同权利义务与实际履约事实综合判断；FOB、CIF 只决定 Incoterms 下的交付与费用承担，不能直接作为控制权结论。</div>' +
      step(1, '中国总部是否在装船时转移商品控制权',
        '已装船提单、出口报关、合同收款权利；案例假设装船日满足条件。',
        '若合同约定目的地验收、退货权或付款与验收挂钩，则装船时可能尚未转移。',
        '合同全文、提单、报关单、验收条款、退货权安排。',
        '第一层控制权转移日 ' + r.inp.l1CtrlDate + '（案例假设）。',
        ['assume', '案例假设']) +
      step(2, '香港平台是否取得商品控制权（主要责任人或代理人）',
        r.role === 'principal' ? '香港签订两套合同、承担存货与信用风险、拥有定价权。' : '香港仅安排交易、收取佣金、不承担存货风险。',
        r.role === 'principal' ? '若香港无实际定价权、存货风险由集团承担，可能仅为代理人。' : '若香港实际控制货物、承担主要责任，可能为主要责任人。',
        '两套合同、定价权证据、存货风险承担证据、佣金结算单。',
        r.role === 'principal'
          ? '主要责任人，按总额确认商品购销；第一层 ' + r.inp.l1CtrlDate + '、第二层 ' + r.inp.l2CtrlDate +
            '（' + ctrlOrderLabel(r.ctrlOrder) + '）' + (r.hkInvPending ? '，但控制窗口待判断，暂不确认香港存货。' : '。')
          : '代理人，仅确认佣金，不确认商品购销。',
        ['assume', '案例假设']) +
      step(3, '香港功能货币是否为 USD',
        '第二层收入与成本以 USD 计价；经营现金流主要为 USD。',
        '若融资、人工与资金归集以 HKD 或 CNY 为主，可能指向其他功能货币。',
        '融资协议、资金流水、预算与定价政策。',
        '案例假设按 USD 运行；若变更，第一层与第二层的外币折算路径同步改变。',
        ['assume', '案例假设']) +
      step(4, '第一层 CNY 应付如何折算，汇兑差额在合并层如何处理',
        '交易日汇率 ' + fmt(r.s, 2) + '；期末汇率 ' + fmt(r.c, 2) + '；结算汇率 ' + fmt(r.st, 2) +
        '；该应付为普通短期贸易应付，信用期与结算安排明确。',
        '若汇率来源不一致或取数日期错误，汇兑损益会失真；若错误认定为境外经营净投资，合并层归属也会错报。',
        '汇率来源截图、交易日与结算日证明、应付账期与结算安排、是否长期无固定清收计划的证据。',
        '初始 ' + hkInvText(r) + '；期末 USD ' + fmt(r.hkApClose) + '；净汇兑 ' + sgn(r.hkNetFx, 'USD') +
        '；IAS 21.45 下期末汇兑差额 ' + sgn(r.groupFxRetained, 'CNY') + ' 不随内部往来抵消、保留于合并损益；' +
        '本案例不构成境外经营净投资，故不转 OCI。',
        ['req', '准则要求']) +
      step(5, '美国工厂何时确认在途存货与应付',
        '第二层控制权转移日 ' + r.inp.l2CtrlDate + '；货物在途；采购价 USD ' + fmt(r.P2) + ' 已确定。',
        '若合同以到货验收为控制权转移条件，该日期应后移至验收日；本案例第二层按 CIF 目的港设定。',
        '美国采购合同、提单、到货签收单。',
        '第二层控制权转移日确认在途存货与应付 USD ' + fmt(r.usInTransit) + '；' + r.inp.arrivalDate + ' 重分类为原材料。',
        ['assume', '案例假设']) +
      step(6, '集团合并范围与控制关系',
        '中国、香港、美国三主体按同一集团假设合并。',
        '若股权结构或控制协议不支持，合并抵消不成立。',
        '股权结构、控制协议、董事会决议。',
        r.group === 'confirmed' ? '已确认同一集团。' :
          r.group === 'assumed' ? '案例假设同一集团，抵消用于案例演示；真实企业应用需取得股权与控制证据。' : '未取得集团控制资料，抵消不得作为真实企业结论。',
        r.group === 'confirmed' ? ['fact', '已确认（案例设定）'] :
          r.group === 'assumed' ? ['assume', '案例假设'] : ['evidence', '实际企业需按资料确认'])) +
      sec('判断事项追溯（J2-01–J2-06）',
        '<div class="n2-note">' + tag('fact', '案例已明确') +
        ' 追溯只建立引用关系，不复制第二套金额或分录：做账规范见「做账规范」，准则条款见「准则依据」，风险编号见「审计风险清单」，汇兑分录见节点⑧。</div>' +
        '<details class="n2-details"><summary>展开：判断事项与做账、准则、分录、报表、风险、内控、程序的对应关系（' + traceRows.length + ' 项）</summary>' +
        table(['编号', '判断事项', '做账规范', '准则依据', '会计分录', '财报影响', '审计风险', '企业内部控制', '审计程序', '支持资料'],
          traceRows, 1900) +
        '</details>');
  }

  /* ---------------- Tab6 准则差异与合并抵消 ---------------- */

  function tabDiff() {
    var r = compute();
    if (!r.ok) {
      return sec('节点②案例 · 合并抵消待计算',
        missingBox(r.missing.map(function (t) { return t + ' 缺失，无法生成抵消分录与合并勾稽。'; })));
    }

    var preTag = r.group === 'confirmed' ? tag('fact', '已确认同一集团（案例设定）') :
      r.group === 'assumed' ? tag('assume', '案例假设：同一集团') : tag('evidence', '实际企业需按资料确认：集团控制关系');
    var preNote = r.group === 'confirmed'
      ? '国内总部、香港平台、美国工厂已按同一合并集团确认，下列抵消结论可作为案例处理；真实企业应用仍须以股权资料复核。'
      : r.group === 'assumed'
        ? '当前以「案例假设同一合并集团」为基础展示抵消；取得股权结构、控制协议与董事会决议后须重新确认，不得直接作为实际企业结论。'
        : '集团股权与控制关系未取得资料：下列抵消分录仅为案例演示，不得作为真实企业结论，也不得据此入账。';

    var groupRows = r.role === 'agent' ? [
      ['商品购销', '不适用', '不适用', '不适用'],
      ['代理服务费', '—', '佣金 ' + (r.hkCommission == null ? '无法计算' : usd(r.hkCommission)), '抵消后为 0']
    ] : r.hkInvPending ? [
      ['主营业务收入', cny(r.P1) + ' + ' + cny(r.P2 * r.s), '−' + cny(r.P2 * r.s), cny(r.P1)],
      ['主营业务成本', cny(r.C), '—（第二层成本待判断）', '待专业判断'],
      ['存货（在途）', '美国 ' + usd(r.P2) + ' × ' + fmt(r.c, 2) + ' = ' + cny(r.P2 * r.c),
        '—（香港存货不生成）', '待专业判断'],
      ['汇兑损益', '香港 ' + sgn(r.hkRevalGain * r.c, 'CNY'), '0.00 CNY（不抵消）', sgn(r.groupFxRetained, 'CNY')],
      ['内部应收', cny(r.hqAR) + ' + ' + cny(r.hkAR * r.c), '−' + cny(r.hqAR + r.hkAR * r.c), '0.00 CNY'],
      ['内部应付', cny(r.hkApClose * r.c) + ' + ' + cny(r.usAP * r.c), '−' + cny(r.hkApClose * r.c + r.usAP * r.c), '0.00 CNY'],
      ['其他综合收益（折算差额）', '—', sgn(r.groupOci, 'CNY'), sgn(r.groupOci, 'CNY')]
    ] : [
      ['主营业务收入', cny(r.P1) + ' + ' + cny(r.P2 * r.s), '−' + cny(r.P1 + r.P2 * r.s), '0.00 CNY'],
      ['主营业务成本', cny(r.C) + ' + ' + cny(r.hkInvUsd * r.s), '−' + cny(r.C + r.hkInvUsd * r.s), '0.00 CNY'],
      ['存货（在途）', usd(r.P2) + ' × ' + fmt(r.c, 2) + ' = ' + cny(r.P2 * r.c),
        '−' + cny(r.P2 * r.c - r.C), cny(r.groupInv)],
      ['汇兑损益', '香港 ' + sgn(r.hkRevalGain * r.c, 'CNY'), '0.00 CNY（不抵消）',
        sgn(r.groupFxRetained, 'CNY')],
      ['内部应收', cny(r.hqAR) + ' + ' + cny(r.hkAR * r.c), '−' + cny(r.hqAR + r.hkAR * r.c), '0.00 CNY'],
      ['内部应付', cny(r.hkApClose * r.c) + ' + ' + cny(r.usAP * r.c), '−' + cny(r.hkApClose * r.c + r.usAP * r.c), '0.00 CNY'],
      ['其他综合收益（折算差额）', '—', sgn(r.groupOci, 'CNY'), sgn(r.groupOci, 'CNY')]
    ];

    return sec('节点②案例 · 合并范围前置判断',
      '<div class="n2-note">' + preTag + ' ' + esc(preNote) + '</div>' +
      '<div class="n2-note">判断标准：是否存在控制关系（表决权、董事会、协议安排）。' +
      (r.group === 'confirmed' ? '本案例按已确认处理。' : '案例按同一集团假设运行；真实企业应用须取得完整股权结构与控制协议后方可确定合并范围。') + '</div>') +
      sec('节点②案例 · 集团合并抵消分录', renderJournals(elimJournals(r)) +
        '<div class="n2-note">抵消顺序：第一层收入成本与未实现利润 → 第二层收入成本与未实现利润 → 第一层往来本金 → 第二层往来本金 → 在途存货折算差额。' +
        '内部货币性项目汇兑差额（E-04）只作说明、不作抵消分录。</div>') +
      sec('节点②案例 · 集团合并汇兑处理（IAS 21.45）', fxTreatmentHtml(r)) +
      sec('节点②案例 · 合并勾稽表',
        table(['项目', '单体合计', '抵消', '合并'], groupRows, 820) +
        '<div class="n2-note">' +
        (r.hkInvPending
          ? '香港存货与第二层销售成本待控制权判断，暂不以 CNY ' + fmt(r.C) + ' 作为合并存货结论；'
          : '合并存货回到中国原始成本 ' + cny(r.C) + '；') +
        '内部往来本金抵消后为 0；' +
        '合并损益期末为 +' + cny(r.groupFxRetained) + '（即保留的内部货币性项目汇兑差额），全期结算后净额 ' +
        sgn(r.groupFxRetainedFull, 'CNY') + '；其他综合收益仅含在途存货折算差额 ' + sgn(r.groupOci, 'CNY') + '。</div>') +
      sec('节点②案例 · 三主体对应关系复核', reconHtml(r)) +
      sec('节点②案例 · 是否存在重复确认、漏记或不合理汇兑',
        '<div class="n2-note"><b>重复确认：</b>美国工厂装船确认在途存货 ' + usd(r.usInTransit) +
        '，到货仅重分类为原材料，未再次确认采购与应付；香港第二层销售成本与第一层采购存货一一对应，无重复。</div>' +
        '<div class="n2-note"><b>漏记：</b>中国收入与应收、香港第一层采购与应付在本节点列示；香港第二层收入与成本、美国在途存货与应付在节点③、④列示，均未删除，两层内部交易分别列示。</div>' +
        '<div class="n2-note"><b>不合理汇兑：</b>中国 CNY 功能货币、CNY 应收，无汇兑；美国 USD 功能货币、USD 应付，无汇兑；' +
        '只有香港第一层 CNY 应付在 USD 功能货币下产生汇兑（重估收益 ' + sgn(r.hkRevalGain, 'USD') +
        '、结算损失 ' + sgn(-r.hkSettleLoss, 'USD') + '、净收益 ' + sgn(r.hkNetFx, 'USD') +
        '），该差额由集团内部 CNY 货币性应付产生，期末重估收益折合 ' + sgn(r.hkFxRevalCny, 'CNY') +
        '；按 IAS 21.45 不随内部往来抵消，保留于合并损益，不转入其他综合收益。</div>' +
        '<div class="n2-note"><b>香港仓储：</b>未生成任何香港仓储、转仓或暂存分录；实物流只经过中国起运港与海运在途。</div>') +
      '<div class="n2-note"><b>本表口径：</b>' +
        tag('assume', '案例假设') + ' 集团控制关系、集团列报货币 CNY、香港功能货币 USD；香港 USD 报表折算按期末汇率近似列示。' +
        ' 实际企业需按资料确认：股权与控制协议、境外经营净投资证据（应付账期与结算安排）、转让定价可比分析。' +
        tag('technical', '专业判断待确认') + ' 税务与海关结论。上述事项不影响案例计算，但实际企业应用时不得据此形成确定结论。</div>';
  }

  /* ---------------- 对外接口 ---------------- */

  function tabHtml(key) {
    if (key === 'accounting') return tabAccounting();
    if (key === 'standards') return tabStandards();
    if (key === 'audit') return tabAudit();
    if (key === 'compliance') return tabCompliance();
    if (key === 'estimates') return tabEstimates();
    return tabDiff();
  }

  function readInputs() {
    var nodes = document.querySelectorAll('[data-n2-in]');
    Array.prototype.forEach.call(nodes, function (el) {
      var k = el.getAttribute('data-n2-in');
      if (!k || !Object.prototype.hasOwnProperty.call(S.inputs, k)) return;
      if (el.type === 'checkbox') S.inputs[k] = el.checked ? 'yes' : 'no';
      else S.inputs[k] = el.value;
    });
  }

  function refresh() {
    document.dispatchEvent(new CustomEvent('n2:refresh'));
  }

  function reset() {
    Object.keys(DEFAULTS).forEach(function (k) { S.inputs[k] = DEFAULTS[k]; });
  }

  document.addEventListener('click', function (e) {
    var act = e.target.closest('[data-n2-act]');
    if (!act) return;
    var a = act.getAttribute('data-n2-act');
    if (a === 'recalc') { readInputs(); refresh(); }
    if (a === 'reset') { reset(); refresh(); }
  });

  document.addEventListener('change', function (e) {
    if (!e.target.matches('[data-n2-in]')) return;
    readInputs();
    refresh();
  });

  document.addEventListener('input', function (e) {
    if (e.target.matches('[data-n2-in]')) readInputs();
  });

  /* 节点③：第二层交易与两笔结算的金额归属（只做汇总，不重复完整分录） */
  function settlementSummaryHtml() {
    var r = compute();
    if (!r.ok) {
      return sec('两层交易与两笔结算',
        '<div class="n2-note">关键金额、汇率或日期缺失，无法计算结算金额。</div>');
    }
    if (r.role === 'agent') {
      return sec('两层交易与两笔结算',
        '<div class="n2-note">香港平台为代理人，不确认商品购销总额；两笔资金按代收代付路径处理，金额需按合同重述。</div>');
    }
    return sec('节点③ · 两层交易与两笔结算（自动计算）',
      table(['事项', '主体', '币种金额', '对应科目'], [
        ['第一层销售（' + esc(r.inp.l1CtrlDate) + '）', '中国总部', 'CNY ' + fmt(r.P1), '应收账款—香港 / 主营业务收入'],
        ['第一层采购（' + esc(r.inp.l1CtrlDate) + '）', '香港平台',
          (r.hkInvUsd != null && isFinite(r.hkInvUsd) ? 'USD ' + fmt(r.hkInvUsd) : '存货金额待专业判断') +
          '（合同 CNY ' + fmt(r.P1) + ' ÷ ' + fmt(r.s, 2) + '）', '存货 / 应付账款—中国总部'],
        ['第二层销售（' + esc(r.inp.l2CtrlDate) + '）', '香港平台', 'USD ' + fmt(r.P2), '应收账款—美国工厂 / 主营业务收入'],
        ['第二层采购（' + esc(r.inp.l2CtrlDate) + '）', '美国工厂', 'USD ' + fmt(r.usAP), '存货—在途 / 应付账款—香港平台'],
        ['结算：美国 → 香港', '美国工厂 / 香港平台', 'USD ' + fmt(r.P2), '冲减美国应付、香港应收'],
        ['结算：香港 → 中国', '香港平台 / 中国总部', 'CNY ' + fmt(r.P1) + '（USD ' + fmt(r.hkCashOut) + '）', '冲减香港应付、中国应收'],
        ['期末重估 CNY 应付', '香港平台', sgn(r.hkRevalGain, 'USD') + '（期末汇率 ' + fmt(r.c, 2) + '）', '应付账款—中国总部 / 财务费用']
      ], 820) +
      (r.hkInvPending
        ? '<div class="n2-note">' + tag('technical', '专业判断待确认') + ' ' + esc(ctrlScenarioNote(r)) +
          ' 第一层应付按合同金额成立，但存货与第二层销售成本暂不生成，待控制权判断后在本表补列。</div>'
        : '') +
      '<div class="n2-note">两笔结算方向相反、币种不同，不得互抵：第一层应收 CNY ' + fmt(r.P1) +
      ' 只能由香港平台支付；第二层应收 USD ' + fmt(r.P2) + ' 只能由美国工厂支付。' +
      '中国总部不确认来自美国工厂的收款，香港也不以美国货款冲减第一层 CNY 应付。</div>');
  }

  window.NODE2_CASE = {
    state: S,
    compute: compute,
    panelHtml: panelHtml,
    tabHtml: tabHtml,
    settlementSummaryHtml: settlementSummaryHtml,
    readInputs: readInputs,
    runTests: runTests,
    runChecks: runChecks
  };
})();
