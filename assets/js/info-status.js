/* ============================================================
   案例假设与信息状态（v0.3.8）
   ------------------------------------------------------------
   案例说明：以中国总部、香港贸易平台与美国工厂的跨境原材料交易为背景。
   本模型以明确的业务条件和案例假设为前提，在假设成立的前提下
   完成会计判断、核算、汇兑、内控、审计与集团合并分析。
   ------------------------------------------------------------
   三种信息状态：
     CASE        案例已明确      —— 本案例采用的业务条件或处理结果
     ASSUMPTION  案例假设        —— 为让案例完整运行而设定的参数
     TECHNICAL   专业判断待确认  —— 真正影响会计结论、仍需核实的判断
   ------------------------------------------------------------
   展示口径：
     CASE / ASSUMPTION 放在主界面；
     审计资料核对与专业判断集中收纳到「专业判断待确认事项与适用边界」；
     不逐节点、逐分录重复显示资料核对标签。
   ------------------------------------------------------------
   本文件只负责假设台账、状态汇总、假设变更与标签渲染，
   不改变任何既有会计计算结果。
   ============================================================ */
(function () {
  'use strict';

  var META = {
    fact: { label: '案例已明确', code: 'CASE DEFINED', cls: 'fact' },
    assumption: { label: '案例假设', code: 'ASSUMPTION', cls: 'assume' },
    technical: { label: '专业判断待确认', code: 'TO CONFIRM', cls: 'technical' }
  };

  /* ---------------- 一、已知业务事实（用户明确提供） ---------------- */
  var FACTS = [
    { id: 'F-01', text: '货物由中国总部直接运往美国工厂。', source: '用户明确提供' },
    { id: 'F-02', text: '香港平台不接收实物，不进行仓储或转仓。', source: '用户明确提供' },
    { id: 'F-03', text: '中国总部与香港平台的第一层交易采用 CNY 计价。', source: '用户明确提供' },
    { id: 'F-04', text: '香港平台与美国工厂的第二层交易采用 USD 计价。', source: '用户明确提供' },
    { id: 'F-05', text: '美国工厂取得商品控制权后确认在途存货。', source: '用户明确提供' },
    { id: 'F-06', text: '到货后只进行在途存货至原材料的重分类，不重复确认采购。', source: '用户明确提供' }
  ];

  /* ---------------- 二、九项案例假设（可修改，修改后驱动结果） ----------------
     key        ：程序识别键
     value      ：默认取值
     options    ：可选取值
     why        ：为什么本案例采用这一假设
     impact     ：假设改变会影响哪些会计处理
     driver     ：recalc 直接驱动节点②计算｜scope 影响合并范围｜analysis 影响口径与分析
  */
  var ASSUMPTIONS = [
    {
      id: 'A-01', key: 'hqFc', label: '国内总部功能货币', value: 'CNY',
      options: [{ v: 'CNY', t: 'CNY 人民币' }, { v: 'USD', t: 'USD 美元' }],
      why: '国内总部采购、人工、制造费用与销售定价均以人民币结算，经营所处主要经济环境为人民币。',
      impact: '若改为其他货币，CNY 计价的应收、应付将转为外币货币性项目，需期末重估并确认汇兑损益；第一层收入也需折算。',
      nodes: '节点②③⑧、合并结果',
      driver: 'analysis'
    },
    {
      id: 'A-02', key: 'hkFc', label: '香港平台功能货币', value: 'USD',
      options: [{ v: 'USD', t: 'USD 美元' }, { v: 'CNY', t: 'CNY 人民币' }],
      why: '香港平台上下游合同均以美元计价，销售回款与采购付款主要使用美元。',
      impact: '改为 CNY 后，第一层 CNY 应付不再产生汇兑；第二层 USD 销售转为外币交易，收入与应收需按汇率折算并重估，汇兑方向与金额改变（见情形 D）。',
      nodes: '节点②③⑧、结果页',
      driver: 'analysis'
    },
    {
      id: 'A-03', key: 'usFc', label: '美国工厂功能货币', value: 'USD',
      options: [{ v: 'USD', t: 'USD 美元' }, { v: 'CNY', t: 'CNY 人民币' }],
      why: '美国工厂采购、人工、制造费用与对外销售均以美元结算。',
      impact: '若改为其他货币，USD 采购、在途存货与应付将转为外币项目，需重估并可能改变存货成本与毛利。',
      nodes: '节点④⑧、合并结果',
      driver: 'analysis'
    },
    {
      id: 'A-04', key: 'groupFc', label: '集团列报货币', value: 'CNY',
      options: [{ v: 'CNY', t: 'CNY 人民币' }, { v: 'USD', t: 'USD 美元' }],
      why: '集团最终母公司位于中国，主要报表使用者与融资安排以人民币为基础。',
      impact: '改为 USD 后，合并报表全部项目改按美元列示；国内 CNY 报表转为外币折算，香港与美国报表不再折算，折算差额与其他综合收益结构改变。',
      nodes: '合并抵消、结果页',
      driver: 'analysis'
    },
    {
      id: 'A-05', key: 'hkRole', label: '香港平台角色', value: 'principal',
      options: [{ v: 'principal', t: '主要责任人（总额法）' }, { v: 'agent', t: '代理人（净额法）' }],
      why: '案例设定香港平台承担存货风险、拥有定价权并承担主要履约责任，符合主要责任人特征。',
      impact: '改为代理人后，商品购销总额确认被抑制，仅确认代理服务收入；两层总额购销结构不再成立，必须重新判断合同关系与交易链路（见情形 B）。',
      nodes: '节点②③④⑧⑨、结果页',
      driver: 'recalc'
    },
    {
      id: 'A-06', key: 'ctrlTiming', label: '控制权转移时点（第一层与第二层）', value: 'ship',
      options: [{ v: 'ship', t: '装船时转移' }, { v: 'arrival', t: '美国到货验收后转移' }],
      why: '案例合同约定：第一层 FOB 装运港，第二层 CIF 目的港，两层分别以装船日（2026-01-10）与到货日（2026-02-05）作为控制权转移日，不共用同一时点；第二层沿用案例主要责任人假设。',
      impact: '改为到货验收后转移，中国、香港、美国三主体的收入、在途存货、应收应付确认时点整体后移，期末截止性与在途存货列报随之改变（见情形 C）。若两层日期相同或接近，不得自动认定香港持有期间，需结合合同与交付事实判断是否存在日内控制窗口；第二层先于第一层转移则与主要责任人假设冲突，不生成香港存货余额。',
      nodes: '节点②③④⑧、结果页',
      driver: 'analysis'
    },
    {
      id: 'A-07', key: 'groupStatus', label: '三个主体属于同一合并集团', value: 'yes',
      options: [{ v: 'yes', t: '是：100% 直接/间接持股，无少数股东权益' }, { v: 'no', t: '否：控制关系不成立' }],
      why: '案例设定国内总部持有香港 100%、香港持有美国 100%，用于完整演示内部交易与未实现利润抵消。',
      impact: '若不属于同一集团，不得编制合并报表，内部交易、内部往来与未实现利润抵消不再适用，美国工厂改为外部采购处理。',
      nodes: '合并抵消、节点⑨、结果页',
      driver: 'scope'
    },
    {
      id: 'A-08', key: 'invMethod', label: '美国工厂存货计价方法', value: 'FIFO',
      options: [{ v: 'FIFO', t: '先进先出（FIFO）' }, { v: 'WA', t: '加权平均' }],
      why: '案例设定美国工厂按先进先出流转，便于演示成本层、期末存货与可变现净值判断。',
      impact: '改为加权平均后，发出成本与期末存货金额改变，未实现利润与合并存货随之变化，成本流转底稿需重做。',
      nodes: '节点④⑧、合并结果',
      driver: 'analysis'
    },
    {
      id: 'A-09', key: 'policy', label: '集团统一报告政策', value: 'yes',
      options: [{ v: 'yes', t: '是：统一会计政策后合并' }, { v: 'no', t: '否：各主体政策不一致' }],
      why: '案例设定集团在合并层面统一会计政策后再抵消，避免三套准则口径混用。',
      impact: '若政策不统一，合并前须先做政策转换调整并单独列示差额，抵消分录与合并数可能改变。',
      nodes: '合并抵消、结果页',
      driver: 'analysis'
    }
  ];

  var DEFAULTS = {};
  ASSUMPTIONS.forEach(function (a) { DEFAULTS[a.key] = a.value; });

  var current = {};
  ASSUMPTIONS.forEach(function (a) { current[a.key] = a.value; });

  /* ---------------- 三、审计资料核对清单（不构成案例状态） ---------------- */
  var EVIDENCE = [
    { id: 'E-01', title: '香港平台主要责任人身份', docs: '两套购销合同、控制权条款、存货风险与定价权证据、董事会决议。', impact: '决定香港按总额还是净额确认收入；案例默认按主要责任人计算。' },
    { id: 'E-02', title: '三主体功能货币', docs: '销售与成本定价货币、融资协议、资金流水、预算与资金归集政策。', impact: '决定外币折算与汇兑损益路径；案例默认 CNY / USD / USD。' },
    { id: 'E-03', title: '集团股权结构与控制关系', docs: '股东名册、投资协议、公司章程、董事会决议、控制协议。', impact: '决定合并范围与抵消层级；案例假设同一集团直接/间接 100% 持股。' },
    { id: 'E-04', title: '关联交易转让定价', docs: '关联合同、定价政策、可比性分析、同期资料。', impact: '决定第一层与第二层价格合理性；案例金额仅为模拟参数。' },
    { id: 'E-05', title: '内部货币性项目是否构成境外经营净投资', docs: '应付账期、结算安排、是否长期无固定清收计划。', impact: '决定 IAS 21.45 汇兑差额计入损益还是 OCI；案例按短期贸易应付处理。' },
    { id: 'E-06', title: '美国工厂存货计价方法', docs: '存货成本核算制度、FIFO 实际执行记录、成本流转底稿。', impact: '决定适用 LCNRV 还是 LCM；案例假设 FIFO。' },
    { id: 'E-07', title: '控制权转移时点', docs: '合同验收条款、已装船提单、报关单、退货权与付款安排。', impact: '决定收入与在途存货确认时点；案例假设装船时转移。' },
    { id: 'E-08', title: '税务与海关事实', docs: '进口报关单、完税凭证、HS 归类依据、原产地证明、出口退税单证。', impact: '决定税负与存货成本；案例不输出确定税负结论。' }
  ];

  /* ---------------- 四、准则与法规核验（细分状态） ----------------
     number / text / effective / scope / clauses / local
     取值：ok 已核对｜partial 部分核对｜pending 待确认｜na 不适用 */
  var TECHNICAL = [
    {
      id: 'T-01', title: 'IFRS 15 / HKFRS 15', scope: '收入确认、控制权转移、主要责任人与代理人',
      number: 'ok', text: 'pending', effective: 'partial', scopeState: 'pending', local: 'pending',
      clauses: '控制权转移（第31–38段）与主要责任人判断（附录B 第34–38段）的段落编号已核对，原文与适用条件待确认；本页不引用未核对的条文。',
      localText: '香港利得税来源地判断另行核验'
    },
    {
      id: 'T-02', title: 'IAS 21 / HKAS 21', scope: '功能货币、外币交易折算、内部货币性项目汇兑差额',
      number: 'ok', text: 'pending', effective: 'partial', scopeState: 'pending', local: 'pending',
      clauses: '外币交易初次确认（第21段）、后续计量（第23段）、汇兑差额（第28段）与境外经营净投资（第32、45段）的段落编号已核对，原文待确认。',
      localText: '香港税务对汇兑损益的处理另行核验'
    },
    {
      id: 'T-03', title: 'IAS 2 / HKAS 2', scope: '存货成本构成、成本流转与可变现净值',
      number: 'ok', text: 'pending', effective: 'partial', scopeState: 'pending', local: 'pending',
      clauses: '存货成本（第9–33段）与可变现净值（第28段）的段落编号已核对，原文与适用范围待确认。',
      localText: '香港存货税务扣除口径另行核验'
    },
    {
      id: 'T-04', title: 'IFRS 10 / IAS 12 / IFRS 9', scope: '合并控制、所得税、金融资产与金融负债',
      number: 'ok', text: 'pending', effective: 'partial', scopeState: 'pending', local: 'pending',
      clauses: 'IFRS 10 控制三要素（第4–18段）、IAS 12 当期与递延所得税（第15段起）、IFRS 9 金融资产分类（第4.1.1段起）的编号已核对，原文待确认。',
      localText: '三地税务与金融工具监管口径另行核验'
    },
    {
      id: 'T-05', title: 'ASC 606 / ASC 330 / ASC 830', scope: '美国收入、存货与外币事项',
      number: 'ok', text: 'pending', effective: 'pending', scopeState: 'pending', local: 'pending',
      clauses: '美国会计准则现行文本、修订与过渡规定待确认；不套用 IAS 编号。',
      localText: '美国海关估价、301 关税与排除条款另行核验'
    },
    {
      id: 'T-06', title: 'CAS 14 / CAS 1 / CAS 19 / CAS 33', scope: '中国总部收入、存货、外币折算与合并',
      number: 'ok', text: 'pending', effective: 'partial', scopeState: 'pending', local: 'pending',
      clauses: '各准则修订版本、适用范围与具体条款原文待确认。',
      localText: '中国出口退税与收汇管理规定另行核验'
    },
    {
      id: 'T-07', title: '香港利得税来源地与离岸豁免', scope: '香港平台业务实质、利润来源地',
      number: 'na', text: 'pending', effective: 'pending', scopeState: 'pending', local: 'pending',
      clauses: '需核对《税务条例》相关条文、官方解释与适用判例；本页不输出税务结论。',
      localText: '香港税务局指引与判例待确认'
    },
    {
      id: 'T-08', title: '美国进口关税与海关估价', scope: 'HS/HTS 归类、原产地、MFN/301、关联进口估价',
      number: 'na', text: 'pending', effective: 'pending', scopeState: 'pending', local: 'pending',
      clauses: '需核对现行关税表、301 清单、排除条款与海关估价规则；本页不输出确定税率。',
      localText: '美国 CBP 规则与裁定待确认'
    },
    {
      id: 'T-09', title: '中国出口退税与收汇管理', scope: '出口收入申报、退税率、单证齐套与收汇',
      number: 'na', text: 'pending', effective: 'pending', scopeState: 'pending', local: 'pending',
      clauses: '需核对现行出口退税目录、退税率与外汇管理要求。',
      localText: '中国税务与外汇管理规定待确认'
    }
  ];

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  function counts() {
    return {
      fact: FACTS.length,
      assumption: ASSUMPTIONS.length,
      evidence: EVIDENCE.length,
      technical: TECHNICAL.length
    };
  }
  function tag(kind, text, title) {
    var m = META[kind] || META.assumption;
    var label = text || m.label;
    return '<span class="info-tag ' + m.cls + '"' +
      (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</span>';
  }
  function chk(state, title) {
    var map = {
      ok: ['ok', '已确认'],
      partial: ['partial', '部分确认'],
      pending: ['pending', '待确认'],
      na: ['na', '不适用']
    };
    var v = map[state] || map.pending;
    return '<span class="info-chk ' + v[0] + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + v[1] + '</span>';
  }
  function optionLabel(item, val) {
    for (var i = 0; i < item.options.length; i++) {
      if (item.options[i].v === val) return item.options[i].t;
    }
    return val;
  }
  function changedList() {
    return ASSUMPTIONS.filter(function (a) { return current[a.key] !== a.value; });
  }

  /* ---------------- 汇总卡 ---------------- */
  function summaryHtml() {
    var c = counts();
    var card = function (kind, n, target, hint) {
      return '<button type="button" class="info-stat ' + META[kind].cls + '" data-info-target="' + target + '" title="点击定位到具体事项">' +
        '<span class="info-stat-code">' + META[kind].code + '</span>' +
        '<b class="info-stat-num">' + n + '</b>' +
        '<span class="info-stat-label">' + META[kind].label + '</span>' +
        '<span class="info-stat-hint">' + esc(hint) + '</span>' +
        '</button>';
    };
    return '<div class="info-summary-head">' +
        '<b>案例假设与信息状态</b>' +
        '<span class="info-summary-sub">页面只使用三种状态：案例已明确、案例假设、专业判断待确认。假设成立时完成核算与分析；审计所需资料在各节点的审计风险与证据栏目查看，不作为案例完整性的前置条件。</span>' +
      '</div>' +
      '<div class="info-stats">' +
        card('fact', c.fact, 'caseFacts', '本案例已明确的业务条件') +
        card('assumption', c.assumption, 'caseAssumptions', '可修改，修改后同步重算或重述') +
        card('technical', c.technical, 'caseBoundary', '影响会计结论、仍需核实的判断') +
      '</div>';
  }

  /* ---------------- 案例已明确 ---------------- */
  function factsHtml() {
    return '<details id="caseFacts" class="info-block" open>' +
      '<summary><span class="info-block-title">案例已明确的业务条件</span><span class="info-block-sub">' + FACTS.length + ' 项 · 本案例采用，不属于待核实事项</span></summary>' +
      '<div class="tbl-wrap"><table class="tbl info-tbl"><thead><tr><th class="w-[70px]">编号</th><th>业务条件</th><th class="w-[130px]">信息状态</th></tr></thead><tbody>' +
      FACTS.map(function (f) {
        return '<tr><td class="font-semibold">' + f.id + '</td><td>' + esc(f.text) + '</td><td>' + tag('fact', '案例已明确') + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="info-note">以上为业务结构事实，不再重复标注「待核实」；但这些事实不自动证明香港平台的主要责任人身份、功能货币或集团控制关系，相关判断仍以案例假设为前提。</div>' +
      '</details>';
  }

  /* ---------------- 九项案例假设（集中查看与修改） ---------------- */
  function assumptionsHtml() {
    var changed = changedList();
    var rows = ASSUMPTIONS.map(function (a) {
      var cur = current[a.key];
      var isChanged = cur !== a.value;
      return '<tr class="' + (isChanged ? 'assume-row-changed' : '') + '">' +
        '<td class="font-semibold">' + a.id + '</td>' +
        '<td><b>' + esc(a.label) + '</b><div class="info-sub">' + esc(optionLabel(a, a.value)) + '（默认）</div></td>' +
        '<td><select class="assume-select" data-assume-key="' + a.key + '">' +
          a.options.map(function (o) {
            return '<option value="' + esc(o.v) + '"' + (o.v === cur ? ' selected' : '') + '>' + esc(o.t) + '</option>';
          }).join('') +
        '</select>' + (isChanged ? '<span class="assume-changed">已修改</span>' : '') + '</td>' +
        '<td>' + esc(a.why) + '</td>' +
        '<td>' + esc(a.impact) + '</td>' +
        '<td class="assume-nodes">' + esc(a.nodes || '—') + '</td>' +
        '<td class="assume-driver">' + (a.driver === 'recalc' ? tag('fact', '计算结果') :
          a.driver === 'scope' ? tag('fact', '合并报表影响') : tag('assumption', '计算依据与分析')) + '</td>' +
        '</tr>';
    }).join('');

    return '<details id="caseAssumptions" class="info-block" open>' +
      '<summary><span class="info-block-title">九项案例假设（ASSUMPTION）</span><span class="info-block-sub">' + ASSUMPTIONS.length + ' 项 · 可修改，修改后同步更新相关计算、分录与分析</span></summary>' +
      '<div class="assume-toolbar">' +
        '<span class="info-sub">修改任一假设后，相关节点、解释链与对比分析会按新口径重算或重述；恢复默认不影响既有计算逻辑。</span>' +
        '<button type="button" class="btn btn-sm" id="btnResetAssumptions">恢复默认假设</button>' +
      '</div>' +
      '<div class="tbl-wrap"><table class="tbl info-tbl assume-tbl"><thead><tr>' +
        '<th class="w-[60px]">编号</th><th class="w-[160px]">假设内容</th><th class="w-[170px]">当前取值（可修改）</th>' +
        '<th class="w-[230px]">为什么采用这一假设</th><th>假设改变会影响哪些会计处理</th><th class="w-[130px]">影响节点</th><th class="w-[100px]">作用方式</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (changed.length ? '<div class="assume-impact">' + tag('assumption', '已修改') + ' 当前非默认假设：' +
        changed.map(function (a) { return esc(a.label) + ' → <b>' + esc(optionLabel(a, current[a.key])) + '</b>'; }).join('；') +
        '。相关计算与分析已按新口径重述。</div>' : '') +
      '<div class="info-note">以上参数是为让模拟案例完整运行而明确设定的，<b>不是实际企业已确认的事实</b>。修改假设只改变本案例的推算口径，不改变既有计算引擎的默认结果；恢复默认即回到 v0.3.7 已验证的数值。</div>' +
      '</details>';
  }

  /* ---------------- 模型适用边界与参考资料 ---------------- */
  function boundaryHtml() {
    var evRows = EVIDENCE.map(function (e) {
      return '<tr><td class="font-semibold">' + e.id + '</td><td>' + esc(e.title) + '</td><td>' + esc(e.docs) + '</td><td>' + esc(e.impact) + '</td></tr>';
    }).join('');
    var techRows = TECHNICAL.map(function (t) {
      return '<tr>' +
        '<td class="font-semibold">' + t.id + '</td>' +
        '<td><b>' + esc(t.title) + '</b><div class="info-sub">' + esc(t.scope) + '</div></td>' +
        '<td>' + chk(t.number) + '</td>' +
        '<td>' + chk(t.text) + '</td>' +
        '<td>' + chk(t.effective) + '</td>' +
        '<td>' + chk(t.scopeState) + '</td>' +
        '<td>' + esc(t.clauses) + '</td>' +
        '<td>' + chk(t.local, t.localText) + '<div class="info-sub">' + esc(t.localText) + '</div></td>' +
      '</tr>';
    }).join('');

    return '<div id="caseBoundary" class="boundary-wrap">' +
      '<div class="boundary-head">' +
        '<b>专业判断待确认事项与适用边界</b>' +
        '<span>本模型的结论仅在下列案例条件成立时有效；实际企业应用前应按合同、交易事实与适用准则确认。减少状态标签不等于删除不确定性。</span>' +
      '</div>' +
      '<div class="boundary-cards">' +
        '<div class="boundary-card">' +
          '<div class="boundary-card-h">适用边界</div>' +
          '<ul>' +
            '<li>本模型是案例推演，不构成实际企业的会计、税务或审计结论。</li>' +
            '<li>九项案例假设成立时，会计判断、核算、汇兑与合并抵消按模型口径运行。</li>' +
            '<li>假设改变时，相关判断与结果随之重述；不属于同一集团时不得编制合并报表。</li>' +
            '<li>税务、海关与转让定价事项不输出确定结论，须以主管机关规则与专业意见为准。</li>' +
          '</ul>' +
        '</div>' +
        '<div class="boundary-card">' +
          '<div class="boundary-card-h">审计资料核对（在各节点审计栏目查看）</div>' +
          '<p class="info-sub">合同、提单、股权与控制协议、功能货币支持资料、转让定价可比分析、报关与完税单证。上述资料用于审计核对，不作为模型运行的前置条件，也不代表案例不完整。</p>' +
          '<p class="info-sub">仅当缺少数学计算的关键输入时，节点才显示「无法计算」并列出缺失变量。</p>' +
        '</div>' +
      '</div>' +
      '<details class="info-block">' +
        '<summary><span class="info-block-title">审计资料核对清单（参考）</span><span class="info-block-sub">' + EVIDENCE.length + ' 项 · 按业务环节归入各节点审计证据，不作为案例状态</span></summary>' +
        '<div class="tbl-wrap"><table class="tbl info-tbl"><thead><tr><th class="w-[70px]">编号</th><th class="w-[210px]">核对事项</th><th>可核对资料示例</th><th>对会计结论的影响</th></tr></thead><tbody>' + evRows + '</tbody></table></div>' +
      '</details>' +
      '<details class="info-block">' +
        '<summary><span class="info-block-title">准则依据与专业判断（待确认）</span><span class="info-block-sub">' + TECHNICAL.length + ' 项 · 编号已核对，条文原文与适用版本需确认</span></summary>' +
        '<div class="tbl-wrap"><table class="tbl info-tbl info-tbl-tech"><thead><tr>' +
          '<th class="w-[65px]">编号</th><th class="w-[180px]">准则 / 法规</th>' +
          '<th class="w-[78px]">准则编号</th><th class="w-[78px]">准则原文</th>' +
          '<th class="w-[78px]">生效日期</th><th class="w-[78px]">适用范围</th>' +
          '<th>需确认的具体条款</th><th class="w-[170px]">需确认的当地法规</th>' +
        '</tr></thead><tbody>' + techRows + '</tbody></table></div>' +
        '<div class="info-note">本页只引用已核对编号的准则，不编造条文或段落原文；段落编号与原文确认状态分开列示，未确认部分不得作为确定结论。</div>' +
      '</details>' +
      '</div>';
  }

  /* ---------------- 案例口径提示（节点复用） ---------------- */
  function caseBannerHtml() {
    return '<div class="info-mode-note case">' + tag('assumption', '案例采用的条件') +
      ' 当前结果基于「会计政策总纲 · 九项案例假设」运行，<b>不是实际企业已确认的会计结论</b>。' +
      '假设可在政策总纲集中查看与修改；缺少数学计算的关键输入时，节点会显示「无法计算」并列出缺失变量。</div>';
  }

  /* ---------------- 渲染 ---------------- */
  function renderSummary() {
    var s = document.getElementById('infoStatusSummary');
    if (s) s.innerHTML = summaryHtml();
    var f = document.getElementById('caseFacts');
    if (f) f.outerHTML = factsHtml();
    var a = document.getElementById('caseAssumptions');
    if (a) a.outerHTML = assumptionsHtml();
    var b = document.getElementById('caseBoundary');
    if (b) b.outerHTML = boundaryHtml();
  }

  function render() {
    renderSummary();
  }

  /* ---------------- 假设变更 ---------------- */
  function setAssumption(key, value) {
    var item = null;
    for (var i = 0; i < ASSUMPTIONS.length; i++) {
      if (ASSUMPTIONS[i].key === key) { item = ASSUMPTIONS[i]; break; }
    }
    if (!item) return;
    var valid = item.options.some(function (o) { return o.v === value; });
    if (!valid) return;
    current[key] = value;

    /* 同步节点②可直接驱动的参数 */
    if (window.NODE2_CASE && window.NODE2_CASE.state && window.NODE2_CASE.state.inputs) {
      var inp = window.NODE2_CASE.state.inputs;
      if (key === 'hkRole') inp.hkRole = value;
      if (key === 'groupStatus') inp.groupStatus = (value === 'yes' ? 'assumed' : 'unknown');
      if (key === 'ctrlTiming') inp.ctrlTiming = value;
    }

    render();
    if (window.V038 && window.V038.onAssumption) window.V038.onAssumption(key, value, item);
    document.dispatchEvent(new CustomEvent('case:assumption', {
      detail: { key: key, value: value, item: item, changed: current[key] !== item.value }
    }));
    if (window.NODE2_CASE) document.dispatchEvent(new CustomEvent('n2:refresh'));
  }

  function resetAssumptions() {
    ASSUMPTIONS.forEach(function (a) { current[a.key] = a.value; });
    if (window.NODE2_CASE && window.NODE2_CASE.state && window.NODE2_CASE.state.inputs) {
      window.NODE2_CASE.state.inputs.hkRole = DEFAULTS.hkRole;
      window.NODE2_CASE.state.inputs.groupStatus = 'assumed';
    }
    render();
    if (window.V038 && window.V038.onAssumption) window.V038.onAssumption(null, null, null);
    document.dispatchEvent(new CustomEvent('case:assumption', {
      detail: { key: null, value: null, item: null, reset: true, changed: false }
    }));
    if (window.NODE2_CASE) document.dispatchEvent(new CustomEvent('n2:refresh'));
  }

  function get(key) { return current[key]; }
  function isChanged(key) {
    for (var i = 0; i < ASSUMPTIONS.length; i++) {
      if (ASSUMPTIONS[i].key === key) return current[key] !== ASSUMPTIONS[i].value;
    }
    return false;
  }

  /* ---------------- 事件 ---------------- */
  var bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('click', function (e) {
      if (e.target.closest('#btnResetAssumptions')) {
        resetAssumptions();
        return;
      }
      var card = e.target.closest('[data-info-target]');
      if (card) {
        var target = document.getElementById(card.getAttribute('data-info-target'));
        if (target) {
          if (target.tagName === 'DETAILS') target.open = true;
          if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
    document.addEventListener('change', function (e) {
      var sel = e.target.closest('[data-assume-key]');
      if (!sel) return;
      setAssumption(sel.getAttribute('data-assume-key'), sel.value);
    });
  }

  function init() {
    bind();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.INFO_STATUS = {
    META: META,
    FACTS: FACTS,
    ASSUMPTIONS: ASSUMPTIONS,
    DEFAULTS: DEFAULTS,
    EVIDENCE: EVIDENCE,
    TECHNICAL: TECHNICAL,
    tag: tag,
    counts: counts,
    get: get,
    isChanged: isChanged,
    setAssumption: setAssumption,
    resetAssumptions: resetAssumptions,
    render: render,
    caseBannerHtml: caseBannerHtml,
    practiceBannerHtml: caseBannerHtml
  };
})();
