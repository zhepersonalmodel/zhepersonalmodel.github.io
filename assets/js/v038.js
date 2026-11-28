/* ============================================================
   v0.3.8 案例解释、假设对比与结果汇总
   ------------------------------------------------------------
   本文件只负责展示层：
     1. 九节点「会计判断解释链」
     2. 准则引用参考（编号已核对，条款原文待确认）
     3. 关键假设变化分析（情形 A–D）
     4. 案例分析结果汇总视图
   不新增业务节点，不改变九节点六 Tab 架构，不改变任何既有计算。
   ============================================================ */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  function fmt(v, d) {
    var x = isFinite(v) ? Number(v) : 0;
    var digits = d == null ? 2 : d;
    return x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function cny(v) { return isFinite(v) ? fmt(v) + ' CNY' : '—'; }
  function usd(v) { return isFinite(v) ? fmt(v) + ' USD' : '—'; }
  function infoTag(kind, text) {
    return window.INFO_STATUS ? window.INFO_STATUS.tag(kind, text) : '<span>' + esc(text) + '</span>';
  }
  function sec(title, body, cls) {
    return '<section class="v38-sec' + (cls ? ' ' + cls : '') + '">' +
      '<h4 class="v38-h4">' + title + '</h4>' + body + '</section>';
  }
  function table(headers, rows, minWidth) {
    return '<div class="tbl-wrap"><table class="tbl v38-tbl"' +
      (minWidth ? ' style="min-width:' + minWidth + 'px"' : '') + '>' +
      '<thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead>' +
      '<tbody>' + rows.map(function (row) {
        return '<tr>' + row.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function list(items) {
    return '<ul class="v38-list">' + items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
  }

  /* ============================================================
     一、九节点会计判断解释链
     业务事实 → 案例假设 → 会计判断 → 适用准则 → 会计分录 → 报表影响 → 审计风险及控制措施
     ============================================================ */
  var CHAIN = {
    node1: {
      fact: '中国总部与香港平台、香港平台与美国工厂分别签署购销合同；货物尚未发运，未发生实物交付。',
      assume: '香港平台为主要责任人；三个主体属于同一集团；第一层 CNY、第二层 USD 计价。',
      judgment: '仅签署合同未转移商品控制权，本节点不确认收入与成本；合同须锁定 FOB 装运港交货、定价与结算条款，作为下游节点判断依据。',
      standards: 'CAS 14 / HKFRS 15 / ASC 606（收入确认条件）；IFRS 10 / CAS 33（合并范围）；关联交易独立交易原则。',
      entries: '本节点无商品控制权转移，不编制收入、成本分录；仅登记合同台账、审批记录与转让定价文档索引。',
      report: '单体与合并报表均不因签约确认收入或存货；仅需披露关联交易安排与定价政策。',
      audit: '合同条款错配、转让定价缺少同期资料、审批留痕缺失；控制措施为双合同评审、法务与定价分级审批、合同台账归档。'
    },
    node2: {
      fact: '货物由中国总部直发美国工厂，香港不收货；第一层 CNY 700,000，第二层 USD 105,000；装船取得已装船提单。',
      assume: '装船时控制权转移（非贸易术语自动结论）；香港主要责任人；功能货币 CNY / USD / USD；同一集团 100% 持股、无少数股东权益。',
      judgment: '中国总部确认第一层销售；香港确认第一层采购与第二层销售，其 CNY 应付在 USD 功能货币下为外币货币性项目；美国在装船时确认在途存货与应付。',
      standards: 'IFRS 15 / HKFRS 15 / CAS 14（控制权转移）；IAS 21 / HKAS 21（外币交易与汇兑）；IAS 2 / HKAS 2（存货）；IFRS 10（合并）。',
      entries: '三主体完整分录见节点②「做账规范」Tab（按当前输入自动计算）：中国确认第一层收入与成本；香港确认第一层采购、第二层销售及 CNY 应付重估与结算；美国在装船时确认在途存货与应付，到货仅重分类。',
      report: '单体收入 CNY 700,000 与 USD 105,000；合并抵消内部收入成本与未实现利润 CNY 135,000；合并存货 CNY 600,000。',
      audit: '控制权转移证据、关联交易定价、外币折算与存货截止性；控制措施为提单/报关单核对、汇率台账、期末截止测试、关联往来对账。'
    },
    node3: {
      fact: '美国工厂向香港支付 USD 105,000；香港向中国总部支付 CNY 700,000；两段付汇、单证流转。',
      assume: '香港 USD 功能货币；CNY 应付为外币货币性项目；该应付为短期贸易应付，不构成境外经营净投资。',
      judgment: '美国 USD 付款无汇兑；香港收取 USD 无汇兑，支付 CNY 按结算日汇率折算并确认结算汇兑差额；中国收取 CNY 无汇兑。',
      standards: 'IAS 21 第23、28段（后续计量与汇兑差额）；CAS 19；ASC 830；IAS 21 第45段（净投资判断）。',
      entries: '香港：借应付（CNY 700,000 折 USD）/ 贷银行存款 USD，差额计入财务费用—汇兑损益；美国：借应付 USD / 贷银行存款；中国：借银行存款 CNY / 贷应收。',
      report: '香港单体确认结算汇兑损失 USD 699.23；合并层内部往来本金抵消，汇兑差额保留在合并损益。',
      audit: '付汇路径与贸易背景真实性、汇率使用、内部往来一致性；控制措施为合同/发票/提单三流一致、汇率复核、月度往来对账。'
    },
    node4: {
      fact: '货物美国到港，办理进口清关并缴纳关税，原材料入库；香港不中转、不仓储。',
      assume: '装船时已确认在途存货；美国采用 FIFO；关税与进口运费计入存货成本。',
      judgment: '到货仅将在途存货重分类为原材料，不重复确认采购；关税、运费等使存货达到当前地点和状态所发生的支出资本化。',
      standards: 'IAS 2 第10–15段（成本构成）；ASC 330；美国海关估价与 HS 归类规则（待确认）。',
      entries: '借原材料 / 贷在途存货（金额不变）；借原材料（关税）/ 贷银行存款或应付关税。',
      report: '存货项目内部结构变化；关税提高原材料成本，并影响后续加工成本与毛利。',
      audit: '存货截止性、关税估价与 HS 归类、在途与在库重复确认；控制措施为到货报告与提单匹配、报关单核对、存货截止测试。'
    },
    node5: {
      fact: '领用原材料投入生产，发生直接人工与制造费用，并产生正常损耗与异常损耗。',
      assume: 'FIFO 成本流转；正常损耗计入产品成本，异常损耗不计入存货成本；统一报告政策。',
      judgment: '直接材料按实际领用成本转入生产成本；人工与制造费用按合理基础分配；异常损耗计入当期损益。',
      standards: 'IAS 2 第12–16段（加工成本与异常损耗）；ASC 330；CAS 1。',
      entries: '借生产成本 / 贷原材料；借生产成本 / 贷应付职工薪酬、制造费用；异常损耗借管理费用或营业外支出。',
      report: '原材料转为在产品；异常损耗降低当期利润，不增加存货价值。',
      audit: '领用与产量匹配、损耗性质判断、成本分配合理性；控制措施为领料单审批、生产日报、损耗专项分析。'
    },
    node6: {
      fact: '在制品流转为半成品、产成品入库，归集人工与制造费用，形成完工产品成本。',
      assume: 'FIFO；正常产能下固定制造费用按正常产能分配；集团统一报告政策。',
      judgment: '完工产品成本按直接材料、直接人工与制造费用归集；非正常闲置产能费用不计入存货成本。',
      standards: 'IAS 2 第12–13段（加工成本与固定制造费用分配）；ASC 330；CAS 1。',
      entries: '借库存商品 / 贷生产成本；非正常闲置产能费用借管理费用。',
      report: '产成品存货增加；单位成本影响后续销售成本与毛利。',
      audit: '完工进度与成本归集、闲置产能、存货跌价；控制措施为工单闭环、成本复核、期末盘点。'
    },
    node7: {
      fact: '产成品对外销售给外部终端客户，商品控制权转移并确认收入。',
      assume: '美国 USD 功能货币；按合同交付条款转移控制权；FIFO；无回购或特殊退货安排。',
      judgment: '按 ASC 606 五步法确认收入；同时结转产成品成本；对退货、折扣与保修作出估计。',
      standards: 'ASC 606（收入）；IFRS 15 / CAS 14（对比口径）；ASC 330（成本结转）。',
      entries: '借应收账款 USD / 贷主营业务收入；借主营业务成本 / 贷库存商品。',
      report: '美国单体确认收入与毛利；集团合并层面释放此前抵消的未实现利润。',
      audit: '收入截止、退货与折扣、关联方识别；控制措施为发货与验收单匹配、收入截止测试、退货台账。'
    },
    node8: {
      fact: '期末存在 CNY 应付与 USD 应收等外币货币性项目，需按期末汇率重估并核算汇兑损益。',
      assume: '香港 USD 功能货币；CNY 应付为外币货币性项目；短期贸易应付不构成境外经营净投资。',
      judgment: '期末按资产负债表日即期汇率重估货币性项目，差额计入当期损益；结算日再确认结算差额；CNY 与 USD 功能货币主体的本币项目不重估。',
      standards: 'IAS 21 第23、28、32、45段；CAS 19；ASC 830。',
      entries: '香港：借/贷应付账款与财务费用—汇兑损益；中国 CNY 项目不重估；美国 USD 项目不重估。',
      report: '单体确认汇兑损益；合并层保留内部货币性项目汇兑差额；OCI 仅列报境外经营净投资相关差额，本例不适用。',
      audit: '汇率来源、货币性项目完整性、净投资判断；控制措施为期末汇率复核、外币科目清单、汇兑损益分析。'
    },
    node9: {
      fact: '期末汇总三主体报表，抵消内部交易、内部往来与未实现利润，并按集团列报货币列示。',
      assume: '同一集团 100% 持股、无少数股东权益；集团列报货币 CNY；统一报告政策；FIFO。',
      judgment: '内部收入与成本全额抵消；期末存货中的未实现利润按留存比例抵消；内部往来本金抵消，但内部货币性项目汇兑差额保留在合并损益。',
      standards: 'IFRS 10 / CAS 33（合并）；IAS 21 第45段；IAS 2；IAS 12（递延所得税，待确认）。',
      entries: '借主营业务收入 / 贷主营业务成本；借应付账款 / 贷应收账款；借主营业务成本 / 贷存货（未实现利润 CNY 135,000）。',
      report: '合并存货 CNY 600,000；内部往来抵消为 0；合并保留汇兑收益；合并利润与单体合计差异可逐项勾稽。',
      audit: '抵消完整性、未实现利润计算、内部往来一致性、折算汇率；控制措施为合并底稿、对账清单、K1–K10 勾稽验证。'
    }
  };

  var CHAIN_STEPS = [
    ['fact', '业务事实'],
    ['assume', '案例假设'],
    ['judgment', '会计判断'],
    ['standards', '适用准则'],
    ['entries', '会计分录'],
    ['report', '报表影响'],
    ['audit', '审计风险及控制措施']
  ];

  function chainHtml(nodeId) {
    var c = CHAIN[nodeId];
    if (!c) return '';
    var blocks = CHAIN_STEPS.map(function (s) {
      return '<div class="v38-chain-item ' + s[0] + '">' +
        '<div class="v38-chain-h"><span class="v38-chain-no">' + (CHAIN_STEPS.indexOf(s) + 1) + '</span>' + s[1] + '</div>' +
        '<p>' + esc(c[s[0]]) + '</p></div>';
    }).join('');
    var active = '';
    if (window.INFO_STATUS && window.INFO_STATUS.isChanged) {
      var changed = window.INFO_STATUS.ASSUMPTIONS.filter(function (a) {
        return window.INFO_STATUS.isChanged(a.key);
      });
      if (changed.length) {
        active = '<div class="v38-chain-assume">' + infoTag('assumption', '已修改假设') + ' ' +
          esc(changed.map(function (a) { return a.label + '：' + window.INFO_STATUS.get(a.key); }).join('｜')) +
          '</div>';
      }
    }
    return '<section class="v38-chain">' +
      '<div class="v38-chain-head"><b>会计判断解释链</b>' +
        '<span>业务事实 → 案例假设 → 会计判断 → 适用准则 → 会计分录 → 报表影响 → 审计风险及控制措施</span></div>' +
      active + '<div class="v38-chain-grid">' + blocks + '</div>' +
      '</section>';
  }

  /* ============================================================
     二、准则引用参考（编号已核对，条款原文待确认）
     ============================================================ */
  var STANDARDS = [
    {
      std: 'IFRS 15 / HKFRS 15', topic: '收入确认、控制权转移、主要责任人与代理人',
      para: '第31–38段（控制权转移）；附录B 第34–38段（主要责任人与代理人）',
      req: '在客户取得商品控制权时确认收入；按是否在转让前控制商品判断主要责任人（总额）或代理人（净额）。',
      apply: '节点①②⑦：装船时转移控制权、香港按主要责任人总额确认。',
      simplify: '案例假设装船时转移且香港为主要责任人，未逐份合同测试替代用途与现时收款权。'
    },
    {
      std: 'IAS 21 / HKAS 21', topic: '功能货币、外币交易、汇兑差额与境外经营净投资',
      para: '第9–14段（功能货币）；第21、23、28段（外币交易与汇兑差额）；第32、45段（净投资）',
      req: '按功能货币记录交易；期末按即期汇率重估货币性项目，差额计入损益；构成境外经营净投资时计入 OCI。',
      apply: '节点②③⑧⑨：香港 CNY 应付重估与结算；合并层保留内部汇兑差额。',
      simplify: '案例按短期贸易应付处理，不构成境外经营净投资；未考虑套期会计。'
    },
    {
      std: 'IAS 2 / HKAS 2', topic: '存货成本构成、成本流转与可变现净值',
      para: '第9–33段（成本）；第28段（可变现净值）',
      req: '存货按成本与可变现净值孰低计量；成本包括采购成本、加工成本及使存货达到当前状态的其他成本。',
      apply: '节点②④⑤⑥⑨：采购成本、关税资本化、加工成本与合并存货。',
      simplify: '案例采用 FIFO，仅示意 LCNRV，未逐项计提存货跌价准备。'
    },
    {
      std: 'IFRS 10 / CAS 33', topic: '集团控制与合并财务报表',
      para: 'IFRS 10 第4–18段及附录B（控制三要素）',
      req: '投资方拥有权力、享有可变回报并能运用权力影响回报时构成控制，应纳入合并范围。',
      apply: '节点①⑨：确定合并范围并抵消内部交易与未实现利润。',
      simplify: '案例假设 100% 直接/间接持股、无少数股东权益，未做复杂控制判断。'
    },
    {
      std: 'IAS 12', topic: '所得税（当期与递延）',
      para: '第15段起（当期所得税）；第15–45段（递延所得税）',
      req: '按暂时性差异确认递延所得税资产与负债，并以很可能取得的应纳税所得额为限确认递延所得税资产。',
      apply: '节点⑨：合并抵消形成的暂时性差异可能影响递延所得税。',
      simplify: '案例仅提示递延所得税影响，不计算具体金额；税率与亏损弥补待确认。'
    },
    {
      std: 'IFRS 9', topic: '金融资产与金融负债的分类、计量与减值',
      para: '第4.1.1段起（分类）；第5.1.1段起（初始计量）；第5.2.1段起（后续计量）',
      req: '按业务模式与合同现金流特征分类金融资产；以摊余成本计量的金融资产需确认预期信用损失。',
      apply: '内部应收应付款项的分类与后续计量；合并抵消前的往来余额。',
      simplify: '案例按摊余成本处理应收应付，未建立预期信用损失模型。'
    }
  ];

  function standardsHtml() {
    var rows = STANDARDS.map(function (s) {
      return [ '<b>' + esc(s.std) + '</b>',
        esc(s.topic),
        esc(s.para) + '<div class="v38-sub">' + infoTag('technical', '编号已核对，原文待确认') + '</div>',
        esc(s.req),
        esc(s.apply),
        esc(s.simplify) ];
    });
    return '<div id="standardsRef" class="v38-block">' +
      '<div class="v38-block-head"><b>准则引用参考</b><span>优先覆盖节点②及核心节点；只列示已核对编号的准则，条款原文与生效版本待逐条核验。</span></div>' +
      table(['准则', '主题', '对应条款 / 段落', '条款核心要求', '本案例适用理由', '本案例简化假设'], rows, 980) +
      '<div class="v38-note">以上段落编号为公开文本中的常用段落，编号已核对；<b>原文、修订版本与适用范围尚未逐条核验</b>，不得据此编造条文或输出确定结论。</div>' +
      '</div>';
  }

  /* ============================================================
     三、关键假设变化分析（情形 A–D）
     ============================================================ */
  var COMPARES = [
    {
      key: 'A', title: '情形 A：香港平台为主要责任人（当前口径）',
      change: '保持默认：香港取得商品控制权、承担存货与信用风险，按总额确认购销。',
      judgments: ['香港同时确认第一层采购与第二层销售', '第一层 CNY 应付在 USD 功能货币下产生汇兑', '美国取得在途存货并按 USD 确认应付'],
      entries: ['香港：借存货 USD 100,000 / 贷应付；借应收 USD 105,000 / 贷收入；借成本 USD 100,000 / 贷存货', '中国：收入 CNY 700,000、成本 CNY 600,000', '美国：在途存货与应付 USD 105,000'],
      reports: ['香港收入 USD 105,000、毛利 USD 5,000', '合并收入抵消两层内部交易', '合并存货 CNY 600,000，未实现利润抵消 CNY 135,000'],
      risks: ['控制权与主要责任人证据不足导致总额/净额错报', '内部交易定价与未实现利润计算错误']
    },
    {
      key: 'B', title: '情形 B：香港平台为代理人',
      change: '香港不取得商品控制权，仅提供签约、结算等代理服务，按净额确认代理服务收入。',
      judgments: ['商品购销总额确认被抑制，仅确认佣金', '两层总额购销结构不再成立，须重新判断合同关系与交易链路', '美国可能直接向中国总部采购，香港仅收取服务费'],
      entries: ['香港：不确认商品存货与购销成本，仅借应收佣金 / 贷代理服务收入', '原第一层采购、第二层销售与结转成本分录不再适用', '中国与美国需按重述后的合同确认购销'],
      reports: ['香港收入由 USD 105,000 降为佣金金额', '合并层面不再抵消两层商品购销，改为抵消代理服务费', '合并存货与未实现利润的计算基础改变'],
      risks: ['名义购销合同与实际代理关系不一致', '佣金定价缺乏可比分析', '合同重述不完整导致三主体账务断裂']
    },
    {
      key: 'C', title: '情形 C：控制权由装船时改为美国到货验收后转移',
      change: '控制权转移时点后移至美国到货验收，装船不再确认收入与在途存货。',
      judgments: ['中国总部在到货验收后才确认第一层销售', '香港在到货验收后确认第二层销售与采购', '美国在到货验收后才确认存货与应付'],
      entries: ['装船日：中国仅发出商品，借记发出商品 / 贷记库存商品，不确认收入', '到货验收日：三主体再确认收入、成本、存货与应收应付', '期末在途商品列报为发出商品而非美国在途存货'],
      reports: ['收入、应收、应付与存货确认整体后移', '期末截止性与在途存货列报改变', '若跨越资产负债表日，当期收入与利润可能减少'],
      risks: ['收入截止性错报', '在途存货与发出商品重复或漏记', '验收单据与收入确认时点不匹配']
    },
    {
      key: 'D', title: '情形 D：香港功能货币由 USD 改为 CNY',
      change: '香港平台功能货币改为 CNY，第一层 CNY 应付不再是外币货币性项目，第二层 USD 销售转为外币交易。',
      judgments: ['第一层 CNY 应付不产生汇兑重估与结算差额', '第二层 USD 收入与应收需按汇率折算并期末重估', '香港报表由 USD 改为 CNY，集团合并折算路径改变'],
      entries: ['香港：第一层采购与应付直接以 CNY 记录，无汇兑分录', '香港：第二层 USD 收入按交易日汇率折算为 CNY，期末重估 USD 应收', '结算 USD 应收时确认结算汇兑差额'],
      reports: ['以默认参数示意：第二层收入 CNY 735,000（105,000×7.00）', 'USD 应收期末重估 +CNY 10,500（7.10）；结算损失 CNY 5,250（7.05），净汇兑收益 CNY 5,250', '原 USD 功能货币下净汇兑收益为 USD 709.22，方向与列报币种均改变'],
      risks: ['功能货币判断证据不足', '第一层与第二层汇兑归属错配', '集团折算与内部往来抵消口径不一致']
    }
  ];

  function compareHtml() {
    var changed = '';
    if (window.INFO_STATUS) {
      var changedItems = window.INFO_STATUS.ASSUMPTIONS.filter(function (a) {
        return window.INFO_STATUS.isChanged(a.key);
      }).map(function (a) {
        return a.label + ' → ' + window.INFO_STATUS.get(a.key);
      });
      if (changedItems.length) {
        changed = '<div class="v38-alert">' + infoTag('assumption', '当前已修改假设') + ' ' + esc(changedItems.join('；')) +
          '。下列情形 A–D 为对比基准，实际结果以当前假设重述后的节点内容为准。</div>';
      }
    }
    var cards = COMPARES.map(function (c) {
      var col = function (title, arr) {
        return '<div class="v38-cmp-col"><div class="v38-cmp-h">' + title + '</div>' + list(arr) + '</div>';
      };
      return '<details class="v38-cmp" open><summary><span class="v38-cmp-badge">' + c.key + '</span>' +
        '<b>' + esc(c.title) + '</b><span class="v38-cmp-change">' + esc(c.change) + '</span></summary>' +
        '<div class="v38-cmp-grid">' +
          col('改变的会计判断', c.judgments) +
          col('改变的分录', c.entries) +
          col('改变的报表项目', c.reports) +
          col('改变的审计风险', c.risks) +
        '</div></details>';
    }).join('');
    return '<div id="scenarioCompare" class="v38-block">' +
      '<div class="v38-block-head"><b>关键假设变化分析</b><span>只对现有模型最重要的假设做对比，不新增业务模式；每项仅比较判断、分录、报表项目与审计风险的变化。</span></div>' +
      changed + cards +
      '<div class="v38-note">情形 D 的金额为基于默认参数（USD 105,000、汇率 7.00 / 7.10 / 7.05）的示意计算，用于说明汇兑路径变化，不替代节点②计算引擎的默认结果。</div>' +
      '</div>';
  }

  /* ============================================================
     四、案例分析结果汇总
     ============================================================ */
  function node2Result() {
    if (!window.NODE2_CASE || !window.NODE2_CASE.compute) return null;
    try { return window.NODE2_CASE.compute(); } catch (e) { return null; }
  }

  function resultsHtml() {
    var r = node2Result();
    var info = window.INFO_STATUS;
    var changed = info ? info.ASSUMPTIONS.filter(function (a) { return info.isChanged(a.key); }) : [];
    var groupNo = info && info.get('groupStatus') === 'no';
    var recalcNotes = [];
    if (info) {
      if (info.get('hkFc') === 'CNY') recalcNotes.push('香港功能货币已改为 CNY：第一层 CNY 应付不再重估，汇兑差异见「情形 D」；节点②金额仍按默认 USD 口径展示。');
      if (info.get('hqFc') === 'USD') recalcNotes.push('国内总部功能货币已改为 USD：CNY 应收将转为外币货币性项目，节点②金额未按该口径重算。');
      if (info.get('usFc') === 'CNY') recalcNotes.push('美国工厂功能货币已改为 CNY：USD 采购与存货将转为外币项目，节点②金额未按该口径重算。');
      if (info.get('groupFc') === 'USD') recalcNotes.push('集团列报货币已改为 USD：本页金额仍按 CNY 列示，合并折算路径需整体重述。');
      if (info.get('ctrlTiming') === 'arrival') recalcNotes.push('控制权已改为美国到货验收后转移：收入、在途存货与应收应付的确认时点后移，金额不变，时点差异见「情形 C」。');
      if (info.get('invMethod') === 'WA') recalcNotes.push('美国存货计价已改为加权平均：发出成本与期末存货将改变，节点②仍按 FIFO 示意。');
      if (groupNo) recalcNotes.push('当前假设为非同一集团：不得编制合并报表，合并抵消与合并存货结论不适用。');
    }

    var kpis = '<div class="v38-kpis">' +
      '<div class="v38-kpi"><span>中国总部第一层收入</span><b>' + (r && r.ok ? cny(r.hqRevenue) : '—') + '</b><em>CNY 计价，无汇兑</em></div>' +
      '<div class="v38-kpi"><span>香港第二层销售收入</span><b>' + (r && r.ok && r.role === 'principal' ? usd(r.hkRevenue) : '—') + '</b><em>USD 计价</em></div>' +
      '<div class="v38-kpi"><span>香港净汇兑</span><b>' + (r && r.ok ? (r.hkNetFx > 0 ? '+' : '') + fmt(r.hkNetFx) + ' USD' : '—') + '</b><em>重估与结算合计</em></div>' +
      '<div class="v38-kpi"><span>集团合并存货</span><b>' + (groupNo ? '不适用' : (r && r.ok && r.groupInv != null ? cny(r.groupInv) : '—')) + '</b><em>' + (groupNo ? '非同一集团' : '已抵消未实现利润') + '</em></div>' +
      '</div>';

    var entityRows = [
      ['中国总部（CNY）', '第一层销售与成本；对香港 CNY 应收；CNY 功能货币下无汇兑', 'CAS 14 / CAS 1 / CAS 19', '借应收 / 贷收入；借成本 / 贷存货'],
      ['香港平台（USD）', '第一层采购与第二层销售；CNY 应付重估与结算汇兑；主要责任人总额法', 'HKFRS 15 / HKAS 21 / HKAS 2', '借存货 / 贷应付；借应收 / 贷收入；汇兑差额入损益'],
      ['美国工厂（USD）', '装船取得控制权时确认在途存货与应付；到货仅重分类；加工与外销', 'ASC 606 / ASC 330 / ASC 830', '借在途存货 / 贷应付；借原材料 / 贷在途存货；借成本 / 贷库存商品'],
      ['集团合并（CNY）', '抵消内部购销、内部往来与未实现利润；保留内部货币性项目汇兑差额', 'IFRS 10 / CAS 33 / IAS 21.45', '借收入 / 贷成本；借应付 / 贷应收；借成本 / 贷存货']
    ];

    var standardsRows = STANDARDS.map(function (s) {
      return ['<b>' + esc(s.std) + '</b>', esc(s.topic), esc(s.apply)];
    });

    var judgments = [
      '香港平台是否为主要责任人决定总额法或净额法；案例默认主要责任人。',
      '控制权在装船时转移，中国与美国同步确认销售与在途存货；该结论属于案例假设。',
      '香港 CNY 应付在 USD 功能货币下为外币货币性项目，期末重估与结算均产生汇兑差额。',
      '美国到货仅做在途存货至原材料的重分类，不重复确认采购。',
      '集团内部交易、内部往来与未实现利润全额抵消，合并存货为 CNY 600,000。',
      '内部货币性项目汇兑差额不因往来抵消而消除，保留在合并损益；本例不构成境外经营净投资。'
    ];

    var risks = [
      ['控制权转移时点', '收入与在途存货可能提前或推迟确认', '核对合同、提单、报关单与验收单；执行截止测试'],
      ['香港主要责任人身份', '总额与净额确认错误，收入与成本同时虚增或虚减', '取得控制权、存货风险与定价权证据；复核合同条款'],
      ['外币折算与汇兑', '汇率使用错误或货币性项目遗漏', '建立汇率台账与外币科目清单；复核重估与结算差额'],
      ['关联交易定价', '转让定价不合理引发税务调整', '准备同期资料与可比分析；执行关联往来对账'],
      ['未实现利润抵消', '合并存货与利润错报', '编制合并抵消底稿；执行 K1–K10 勾稽验证'],
      ['税务与海关', '关税、原产地与 HS 归类错误导致补税或处罚', '核对报关单、完税凭证与归类依据；不输出确定税负']
    ];

    var controls = [
      '双合同评审与分级审批：立项、法务、定价、财务联合评审并留痕。',
      '三流一致核对：合同、发票、提单/报关单与资金流水逐笔匹配。',
      '汇率台账与期末重估复核：统一汇率来源，重估与结算差额双人复核。',
      '存货截止与盘点：装船、到货、领用、完工、销售各节点执行截止测试与盘点。',
      '合并抵消底稿与勾稽：内部交易、往来、未实现利润逐项抵消并执行 K1–K10 验证。',
      '关联交易与转让定价文档：定价政策、可比分析与同期资料归档备查。'
    ];

    var fxRows = [
      ['中国总部 CNY 应收', 'CNY 功能货币、CNY 计价', '不属于外币货币性项目', '无汇兑'],
      ['香港第一层 CNY 应付', 'USD 功能货币、CNY 计价', '外币货币性项目，期末重估', r && r.ok ? '重估 ' + (r.hkRevalGain >= 0 ? '+' : '') + fmt(r.hkRevalGain) + ' USD；结算 ' + (r.hkSettleLoss >= 0 ? '-' : '+') + fmt(Math.abs(r.hkSettleLoss)) + ' USD；净 ' + (r.hkNetFx >= 0 ? '+' : '') + fmt(r.hkNetFx) + ' USD' : '—'],
      ['香港第二层 USD 购销', 'USD 功能货币、USD 计价', '不属于外币交易', '无机械汇兑'],
      ['美国 USD 应付与存货', 'USD 功能货币、USD 计价', '不属于外币交易', '无汇兑'],
      ['集团合并层', 'CNY 列报', '内部往来本金抵消，汇兑差额保留', r && r.ok ? '保留期末汇兑收益 ' + cny(r.groupFxRetained) : '—']
    ];

    var invRows = [
      ['采购与在途', '美国装船时确认在途存货 USD 105,000，到货重分类为原材料', '不重复确认采购'],
      ['关税与运费', '使存货达到当前地点和状态的支出计入原材料成本', '提高单位成本，影响后续毛利'],
      ['加工成本', '直接材料 + 直接人工 + 制造费用；异常损耗不计入存货', '正常损耗资本化，异常损耗计入损益'],
      ['计价方法', '案例采用 FIFO，期末按成本与可变现净值孰低示意', '改变计价方法将改变发出成本与期末存货'],
      ['合并存货', groupNo ? '不适用（非同一集团）' : (r && r.ok && r.groupInv != null ? cny(r.groupInv) : '—'), groupNo ? '不得编制合并报表' : '已抵消未实现利润 ' + (r && r.ok ? cny(r.elimTotal) : '—')]
    ];

    var elimRows = [
      ['第一层内部销售', '中国总部收入与香港采购全额抵消', groupNo ? '不适用' : (r && r.ok ? cny(r.elimL1Profit) : '—')],
      ['第二层内部销售', '香港收入与美国采购全额抵消', groupNo ? '不适用' : (r && r.ok ? cny(r.elimL2Profit) : '—')],
      ['未实现利润', '期末存货中保留的内部毛利', groupNo ? '不适用' : (r && r.ok ? cny(r.elimTotal) : '—')],
      ['内部往来', '中国应收与香港应付本金抵消', groupNo ? '不适用' : '0'],
      ['内部汇兑差额', '不随内部往来抵消，保留在合并损益', groupNo ? '不适用' : (r && r.ok ? cny(r.groupFxRetained) : '—')],
      ['合并存货', '抵消未实现利润后的集团存货', groupNo ? '不适用' : (r && r.ok && r.groupInv != null ? cny(r.groupInv) : '—')]
    ];

    return '<div class="v38-results">' +
      '<div class="v38-results-head"><b>案例分析结果</b>' +
        '<span>按当前业务条件汇总三主体处理、关键判断、汇兑、存货与合并结果；数值随假设与输入变化。</span>' +
        '<button type="button" class="btn btn-sm" id="btnGotoNode2">查看节点②完整分录</button></div>' +
      (changed.length ? '<div class="v38-alert">' + infoTag('assumption', '已修改假设') + ' ' +
        esc(changed.map(function (a) { return a.label + ' → ' + info.get(a.key); }).join('；')) +
        '。以下汇总已按当前假设重述。</div>' : '') +
      (recalcNotes.length ? '<div class="v38-alert warn"><b>假设变更对计算结果的影响：</b>' +
        recalcNotes.map(function (n) { return esc(n); }).join(' ') + '</div>' : '') +
      kpis +
      sec('一、三主体主要会计处理', table(['主体', '主要处理', '适用准则', '核心分录'], entityRows, 880)) +
      sec('二、主要准则适用情况', table(['准则', '主题', '本案例适用'], standardsRows, 760)) +
      sec('三、关键会计判断', list(judgments)) +
      sec('四、主要审计风险与内控措施', table(['风险事项', '潜在错报', '控制措施'], risks, 760) +
        '<div class="v38-sub-h">核心内控措施</div>' + list(controls)) +
      sec('五、外币交易及汇兑影响', table(['项目', '计量口径', '判断', '本案例影响'], fxRows, 820)) +
      sec('六、存货及制造成本影响', table(['环节', '处理', '影响'], invRows, 720)) +
      sec('七、集团合并抵消影响', table(['抵消项目', '处理', '金额'], elimRows, 720)) +
      '<div class="v38-note">本页汇总节点②计算结果；完整分录、准则对照与勾稽验证见节点②对应 Tab。</div>' +
      '</div>';
  }

  function renderResults() {
    var el = document.getElementById('resultsContent');
    if (el) el.innerHTML = resultsHtml();
  }

  /* ============================================================
     五、初始化与事件
     ============================================================ */
  function renderPolicySections() {
    var cmp = document.getElementById('scenarioCompare');
    if (cmp) cmp.outerHTML = compareHtml();
    var std = document.getElementById('standardsRef');
    if (std) std.outerHTML = standardsHtml();
  }

  function onAssumption() {
    renderPolicySections();
    renderResults();
    /* 同步节点②面板中的角色与合并范围输入显示 */
    var nodesPage = document.getElementById('page-nodes');
    if (nodesPage && !nodesPage.classList.contains('hidden')) {
      document.dispatchEvent(new CustomEvent('case:assumption:render'));
    }
  }

  function init() {
    renderPolicySections();
    renderResults();
    document.addEventListener('case:assumption', onAssumption);
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#btnGotoNode2')) {
        document.dispatchEvent(new CustomEvent('app:goto-node2'));
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.V038 = {
    CHAIN: CHAIN,
    STANDARDS: STANDARDS,
    COMPARES: COMPARES,
    chainHtml: chainHtml,
    renderResults: renderResults,
    renderPolicySections: renderPolicySections,
    onAssumption: onAssumption
  };
})();
