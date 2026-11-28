/* ============================================================
   成长日志 Growth Journal（v0.3.14）
   ------------------------------------------------------------
   独立一级模块，挂载在 #/journal 路由下，不影响原有四个模块。
   数据持久化：Supabase（Postgres + Storage）。
   访客：浏览公开日志、按标签/关键词/时间筛选、匿名评论。
   作者：邮箱密码登录后可新增/编辑/删除、管理标签与评论。
   未配置 Supabase 时显示配置引导，不生成虚假数据。
   ============================================================ */
(function () {
  'use strict';

  var cfg = window.JOURNAL_CONFIG || {};
  var PAGE_SIZE = 10;
  var RATE_LIMIT_MS = 20000;          // 评论频率限制
  var COMMENT_MAX = 1000;
  var DRAFT_PREFIX = 'gj_draft_';

  var state = {
    owner: false,
    search: '', selTags: [], timeRange: 'all', dateFrom: '', dateTo: '',
    page: 1, posts: [], total: null, catalog: [],
    loading: false, renderSeq: 0, noPin: false
  };

  var sbClient = null;
  function sb() {
    if (!configured()) return null;
    if (!sbClient && window.supabase) {
      sbClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
    }
    return sbClient;
  }
  function configured() {
    return !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  }

  /* ---------------- 工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function fmtDate(ts, withTime) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    var s = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    if (withTime) s += ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    return s;
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    if (t) { t.textContent = msg; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2600); }
  }
  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);
    return { root: parts[0] || '', sub: parts[1] || '', id: parts[2] || '' };
  }
  function go(hash) { location.hash = hash; }
  function mdToHtml(md) {
    if (window.marked && window.DOMPurify) {
      try { return window.DOMPurify.sanitize(window.marked.parse(md || '')); } catch (e) {}
    }
    return '<p>' + esc(md || '').replace(/\n/g, '<br>') + '</p>';
  }
  function extractImages(md) {
    var re = /!\[([^\]]*)\]\(([^)]+)\)/g, m, out = [];
    while ((m = re.exec(md || ''))) out.push({ alt: m[1], url: m[2] });
    return out;
  }
  function stripMd(md) {
    var s = String(md || '');
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');        // 去掉图片
    s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');       // 链接只保留文字
    s = s.replace(/https?:\/\/\S+/g, ' ');               // 去掉裸链接
    s = s.replace(/[#>*_`~|]/g, '').replace(/\s+/g, ' ').trim();
    return s;
  }
  function summary(md, n) {
    var t = stripMd(md);
    return t.length > n ? t.slice(0, n) + '…' : t;
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------------- 作者身份 ---------------- */
  function ensureOwner() {
    var c = sb(); if (!c) return Promise.resolve(false);
    return c.auth.getSession().then(function (res) {
      state.owner = !!(res.data && res.data.session);
      return state.owner;
    }).catch(function () { state.owner = false; return false; });
  }
  function ownerId() {
    var c = sb(); if (!c) return null;
    return c.auth.getSession().then(function (res) {
      return (res.data && res.data.session && res.data.session.user) ? res.data.session.user.id : null;
    });
  }

  /* ---------------- 挂载入口 ---------------- */
  // 路由切换由 app.js 统一驱动（setRoute → mount），此处不再监听 hashchange，
  // 否则一次跳转会触发两次 render，导致列表记录重复显示。
  function mount() {
    render();
  }

  function render() {
    var c = document.getElementById('pageJournal');
    if (!c) return;
    if (!configured()) { c.innerHTML = renderSetup(); return; }
    var h = parseHash();
    state.renderSeq++;
    var seq = state.renderSeq;
    ensureOwner().finally(function () {
      if (seq !== state.renderSeq) return;
      if (h.sub === 'post' && h.id) renderPost(h.id);
      else if (h.sub === 'new') renderEditor(null);
      else if (h.sub === 'edit' && h.id) renderEditor(h.id);
      else if (h.sub === 'admin') renderAdmin();
      else renderHome();
    });
  }

  /* ---------------- 未配置引导 ---------------- */
  function renderSetup() {
    return '' +
      '<div class="gj-hero">' +
        '<h2>专业成长日志 Growth Journal</h2>' +
        '<p class="gj-sub">记录专业学习、实务思考、问题探索与系统迭代，让专业成长持续沉淀。</p>' +
      '</div>' +
      '<div class="gj-setup">' +
        '<h3>成长日志尚未连接数据库</h3>' +
        '<p style="color:#78350f;font-size:14px;line-height:1.8">本模块需要一个 Supabase 免费项目来保存日志、图片和评论。配置完成前不会展示任何模拟数据。请按以下步骤操作：</p>' +
        '<ol>' +
          '<li>注册 <a href="https://supabase.com" target="_blank" rel="noopener">supabase.com</a> 并新建一个 Project。</li>' +
          '<li>打开 SQL Editor，粘贴并运行项目根目录的 <code>supabase-setup.sql</code>。</li>' +
          '<li>进入 Project Settings → API，复制 <code>Project URL</code> 和 <code>anon public</code> key。</li>' +
          '<li>打开 <code>assets/js/journal-config.js</code>，把 URL 和 key 填入对应字段。</li>' +
          '<li>进入 Authentication → Providers → Email，创建作者登录账号，然后关闭 <code>Enable signups</code>（确保只有作者能登录管理）。</li>' +
          '<li>重新部署站点即可开始记录。访客无需登录，可匿名评论。</li>' +
        '</ol>' +
      '</div>';
  }

  /* ---------------- 首页 ---------------- */
  function renderHome() {
    var c = document.getElementById('pageJournal');
    c.innerHTML = '' +
      '<div class="gj-hero">' +
        '<div class="gj-hero-top">' +
          '<div class="gj-hero-main">' +
            '<h2>专业成长日志 <span style="font-size:14px;color:#94a3b8;font-weight:400">Growth Journal</span></h2>' +
            '<p class="gj-sub">记录专业学习、实务思考、问题探索与系统迭代，让专业成长持续沉淀。</p>' +
            '<div class="gj-hero-meta">已发布 <b id="gjStatPosts">—</b> 篇公开记录</div>' +
          '</div>' +
          '<div class="gj-hero-actions">' +
            (state.owner
              ? '<button type="button" class="btn" id="gjNew">＋ 写一篇新日志</button>' +
                '<button type="button" class="btn btn-sm" id="gjAdmin">管理</button>'
              : '<button type="button" class="btn btn-sm" id="gjLogin">作者登录</button>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="gj-toolbar">' +
        '<div class="gj-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>' +
          '<input id="gjSearch" type="text" placeholder="搜索标题或正文关键词…" value="' + esc(state.search) + '"></div>' +
        '<div class="gj-time"><select id="gjTime"><option value="all"' + (state.timeRange === 'all' ? ' selected' : '') + '>全部时间</option>' +
          '<option value="7d"' + (state.timeRange === '7d' ? ' selected' : '') + '>最近 7 天</option>' +
          '<option value="30d"' + (state.timeRange === '30d' ? ' selected' : '') + '>最近 30 天</option></select></div>' +
        '<div class="gj-dates"><input type="date" id="gjFrom" value="' + esc(state.dateFrom) + '" title="开始日期"><span>至</span>' +
          '<input type="date" id="gjTo" value="' + esc(state.dateTo) + '" title="结束日期"></div>' +
      '</div>' +
      '<div id="gjTagNav"></div>' +
      '<div id="gjList"><div class="gj-empty">加载中…</div></div>' +
      '<div class="gj-more" id="gjMore"></div>';
    bindHome();
    loadCatalog();
    loadStats();
    state.page = 1; state.posts = [];
    fetchPosts(false);
  }

  function bindHome() {
    var s = document.getElementById('gjSearch');
    if (s) {
      var t;
      s.addEventListener('input', function () {
        clearTimeout(t);
        var v = s.value;
        t = setTimeout(function () { state.search = v; state.page = 1; state.posts = []; fetchPosts(false); }, 350);
      });
    }
    var sel = document.getElementById('gjTime');
    if (sel) sel.addEventListener('change', function () { state.timeRange = sel.value; state.page = 1; state.posts = []; fetchPosts(false); });
    var df = document.getElementById('gjFrom');
    if (df) df.addEventListener('change', function () { state.dateFrom = df.value; state.page = 1; state.posts = []; fetchPosts(false); });
    var dt = document.getElementById('gjTo');
    if (dt) dt.addEventListener('change', function () { state.dateTo = dt.value; state.page = 1; state.posts = []; fetchPosts(false); });
    var nw = document.getElementById('gjNew');
    if (nw) nw.addEventListener('click', function () { go('#/journal/new'); });
    var ad = document.getElementById('gjAdmin');
    if (ad) ad.addEventListener('click', function () { go('#/journal/admin'); });
    var lg = document.getElementById('gjLogin');
    if (lg) lg.addEventListener('click', showLogin);
  }

  function loadStats() {
    var c = sb(); if (!c) return;
    c.from('journal_posts').select('id', { count: 'exact', head: true })
      .eq('visibility', 'public').eq('status', 'published')
      .then(function (res) {
        var el = document.getElementById('gjStatPosts');
        if (el) el.textContent = res.count == null ? '—' : res.count;
      });
  }

  function loadCatalog() {
    var c = sb(); if (!c) return Promise.resolve();
    return c.from('journal_tag_catalog').select('name,category').order('category').order('name')
      .then(function (res) {
        state.catalog = res.data || [];
        var el = document.getElementById('gjStatTags');
        if (el) el.textContent = state.catalog.length;
        renderTagNav();
      });
  }

  function renderTagNav() {
    var el = document.getElementById('gjTagNav'); if (!el) return;
    if (!state.catalog.length) { el.innerHTML = '<div class="gj-empty">暂无标签</div>'; return; }
    var cats = {};
    state.catalog.forEach(function (t) { (cats[t.category] = cats[t.category] || []).push(t.name); });
    var html = '<div class="gj-tag-nav">';
    Object.keys(cats).forEach(function (cat) {
      html += '<div class="gj-tag-group"><span class="gj-tag-cat">' + esc(cat) + '</span>';
      cats[cat].forEach(function (name) {
        var on = state.selTags.indexOf(name) !== -1;
        html += '<span class="gj-tag' + (on ? ' on' : '') + '" data-tag="' + esc(name) + '">' + esc(name) + '</span>';
      });
      html += '</div>';
    });
    html += '</div>';
    if (state.selTags.length) html += '<span class="gj-tag-clear" id="gjClearTags">清除筛选（' + state.selTags.length + '）</span>';
    el.innerHTML = html;
    el.querySelectorAll('.gj-tag').forEach(function (sp) {
      sp.addEventListener('click', function () {
        var name = sp.getAttribute('data-tag');
        var i = state.selTags.indexOf(name);
        if (i === -1) state.selTags.push(name); else state.selTags.splice(i, 1);
        state.page = 1; state.posts = [];
        renderTagNav(); fetchPosts(false);
      });
    });
    var clr = document.getElementById('gjClearTags');
    if (clr) clr.addEventListener('click', function () {
      state.selTags = []; state.search = ''; state.timeRange = 'all'; state.dateFrom = ''; state.dateTo = ''; state.page = 1; state.posts = [];
      var si = document.getElementById('gjSearch'); if (si) si.value = '';
      var ti = document.getElementById('gjTime'); if (ti) ti.value = 'all';
      var dfi = document.getElementById('gjFrom'); if (dfi) dfi.value = '';
      var dti = document.getElementById('gjTo'); if (dti) dti.value = '';
      renderTagNav(); fetchPosts(false);
    });
  }

  function fetchPosts(append) {
    var c = sb(); if (!c) return;
    var box = document.getElementById('gjList');
    var seq = state.renderSeq;
    if (!append) { state.posts = []; if (box) box.innerHTML = '<div class="gj-empty">加载中…</div>'; }
    state.loading = true;

    function run(withPin) {
      var cols = 'id,title,content,tags,visibility,status,comments_closed,created_at,updated_at' + (withPin ? ',pinned' : '');
      var q = c.from('journal_posts').select(cols, { count: 'exact' });
      if (!state.owner) q = q.eq('visibility', 'public').eq('status', 'published');
      if (state.search) q = q.or('title.ilike.' + pct(state.search) + ',content.ilike.' + pct(state.search));
      if (state.selTags.length) q = q.contains('tags', state.selTags);
      if (state.timeRange !== 'all') {
        var d = new Date(); d.setDate(d.getDate() - (state.timeRange === '7d' ? 7 : 30));
        q = q.gte('created_at', d.toISOString());
      }
      if (state.dateFrom) q = q.gte('created_at', new Date(state.dateFrom + 'T00:00:00').toISOString());
      if (state.dateTo) q = q.lte('created_at', new Date(state.dateTo + 'T23:59:59').toISOString());
      var from = (state.page - 1) * PAGE_SIZE;
      if (withPin) q = q.order('pinned', { ascending: false });
      q.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1)
        .then(function (res) {
          if (seq !== state.renderSeq) return;   // 已切换页面/重复渲染，丢弃过期结果
          state.loading = false;
          if (res.error) {
            // 旧库尚无 pinned 字段时自动降级，不影响其他功能
            if (withPin && (res.error.code === '42703' || /pinned/.test(res.error.message || ''))) {
              state.noPin = true; run(false); return;
            }
            toast('加载失败：' + res.error.message);
            if (box) box.innerHTML = '<div class="gj-empty">加载失败</div>';
            return;
          }
          state.total = res.count;
          var seen = {};
          state.posts.forEach(function (p) { seen[p.id] = 1; });
          (res.data || []).forEach(function (p) { if (!seen[p.id]) { seen[p.id] = 1; state.posts.push(p); } });
          renderPostList();
        });
    }
    run(!state.noPin);
  }
  function pct(s) { return '%' + String(s).replace(/[%]/g, '') + '%'; }

  function renderPostList() {
    var box = document.getElementById('gjList'); if (!box) return;
    if (!state.posts.length) {
      box.innerHTML = '<div class="gj-empty">暂无记录' + (state.owner ? '' : '，或没有符合筛选条件的公开日志') + '</div>';
      document.getElementById('gjMore').innerHTML = '';
      return;
    }
    box.innerHTML = '<div class="gj-list">' + state.posts.map(postCard).join('') + '</div>';
    var more = document.getElementById('gjMore');
    var hasMore = state.total != null && state.posts.length < state.total;
    more.innerHTML = hasMore ? '<button type="button" class="btn" id="gjLoadMore">加载更多</button>' : '';
    var lm = document.getElementById('gjLoadMore');
    if (lm) lm.addEventListener('click', function () { state.page++; fetchPosts(true); });
  }

  function postCard(p) {
    var imgs = extractImages(p.content);
    var tags = (p.tags || []).map(function (t) { return '<span class="gj-tag-chip">' + esc(t) + '</span>'; }).join('');
    var flags = (p.visibility === 'private' ? '<span class="gj-flag">私密</span>' : '') +
                (p.status === 'draft' ? '<span class="gj-flag">草稿</span>' : '');
    return '' +
      '<article class="gj-card' + (p.pinned ? ' is-pinned' : '') + '">' +
        '<div class="gj-card-head">' +
          '<h3>' + (p.pinned ? '<span class="gj-pin-badge">置顶</span>' : '') +
            '<a href="#/journal/post/' + p.id + '">' + esc(p.title || '(无标题)') + '</a></h3>' +
          '<span class="gj-card-date">' + fmtDate(p.created_at, true) + '</span>' +
        '</div>' +
        '<div class="gj-excerpt">' + esc(summary(p.content, 180)) + '</div>' +
        (imgs.length ? '<div class="gj-thumbs">' + imgs.slice(0, 4).map(function (im) {
          return '<img class="gj-thumb" src="' + esc(im.url) + '" alt="' + esc(im.alt) + '" loading="lazy">';
        }).join('') + '</div>' : '') +
        '<div class="gj-card-foot">' +
          '<div class="gj-card-tags">' + flags + tags + '</div>' +
          '<a class="gj-read" href="#/journal/post/' + p.id + '">阅读全文 →</a>' +
        '</div>' +
      '</article>';
  }

  /* ---------------- 详情 ---------------- */
  function renderPost(id) {
    var c = sb(); if (!c) return;
    var box = document.getElementById('pageJournal');
    box.innerHTML = '<div class="gj-empty">加载中…</div>';
    var q = c.from('journal_posts').select('*').eq('id', id);
    if (!state.owner) q = q.eq('visibility', 'public').eq('status', 'published');
    q.single().then(function (res) {
      if (res.error || !res.data) { box.innerHTML = '<div class="gj-empty">该日志不存在或未公开。<br><br><a href="#/journal">← 返回成长日志</a></div>'; return; }
      var p = res.data;
      c.from('journal_posts').select('id,title').order('created_at', { ascending: false })
        .then(function (nr) {
          var list = (nr.data || []).filter(function (x) { return x.id !== id; });
          box.innerHTML = renderPostHtml(p, list);
          bindPostImages(box);
          loadComments(p);
        });
    });
  }

  function renderPostHtml(p, list) {
    // 上一篇/下一篇：以创建时间相邻的公开记录（list 已排除自身）
    var all = [p].concat(list || []);
    all.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    var i = all.findIndex(function (x) { return x.id === p.id; });
    var prev = all[i - 1] || null;   // 更早一篇
    var next = all[i + 1] || null;   // 更新一篇
    var tags = (p.tags || []).map(function (t) {
      return '<a class="gj-tag-chip" href="#/journal" data-taglink="' + esc(t) + '">' + esc(t) + '</a>';
    }).join('');
    return '' +
      '<div style="margin:6px 0 14px"><a href="#/journal">← 返回成长日志</a>' +
      (state.owner ? ' ｜ <a href="#/journal/edit/' + p.id + '">编辑</a>' : '') +
      (state.owner ? ' ｜ <span class="gj-mod" data-pinpost="' + p.id + '">' + (p.pinned ? '取消置顶' : '设为置顶') + '</span>' : '') + '</div>' +
      '<h1 class="gj-post-title">' + (p.pinned ? '<span class="gj-pin-badge">置顶</span>' : '') + esc(p.title || '(无标题)') + '</h1>' +
      '<div class="gj-post-meta">发布 ' + fmtDate(p.created_at, true) +
        (p.updated_at && fmtDate(p.updated_at) !== fmtDate(p.created_at) ? ' ｜ 更新 ' + fmtDate(p.updated_at, true) : '') +
        (p.visibility === 'private' ? ' ｜ <span style="color:#b45309">私密</span>' : '') +
        (p.status === 'draft' ? ' ｜ <span style="color:#b45309">草稿</span>' : '') + '</div>' +
      '<div style="margin:8px 0 18px">' + tags + '</div>' +
      '<div class="gj-body">' + mdToHtml(p.content) + '</div>' +
      '<div class="gj-nav-links">' +
        (next ? '<a href="#/journal/post/' + next.id + '"><span class="lbl">更新一篇</span>' + esc(next.title || '(无标题)') + '</a>' : '<span></span>') +
        (prev ? '<a href="#/journal/post/' + prev.id + '" style="text-align:right"><span class="lbl">更早一篇</span>' + esc(prev.title || '(无标题)') + '</a>' : '<span></span>') +
      '</div>' +
      '<div id="gjComments" class="gj-comments"><div class="gj-empty">加载评论中…</div></div>';
  }

  function bindPostImages(box) {
    box.querySelectorAll('.gj-body img').forEach(function (img) {
      img.addEventListener('click', function () { openLightbox(img.src); });
    });
    box.querySelectorAll('[data-taglink]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        state.selTags = [a.getAttribute('data-taglink')]; state.page = 1; state.posts = [];
        go('#/journal');
      });
    });
    box.querySelectorAll('[data-pinpost]').forEach(function (sp) {
      sp.addEventListener('click', function () {
        var pid = sp.getAttribute('data-pinpost');
        togglePinned(pid, sp.textContent.indexOf('取消') === -1);
      });
    });
  }

  function togglePinned(postId, pin) {
    var c = sb(); if (!c) return;
    c.from('journal_posts').update({ pinned: !!pin }).eq('id', postId).then(function (res) {
      if (res.error) { toast('操作失败：' + res.error.message); return; }
      toast(pin ? '已置顶' : '已取消置顶');
      renderPost(postId);
    });
  }

  function openLightbox(src) {
    var lb = document.createElement('div');
    lb.className = 'gj-lightbox';
    lb.innerHTML = '<button type="button" class="cls">×</button><img src="' + esc(src) + '">';
    lb.addEventListener('click', function () { lb.remove(); });
    document.body.appendChild(lb);
  }

  /* ---------------- 评论 ---------------- */
  function loadComments(p) {
    var c = sb(); if (!c) return;
    var box = document.getElementById('gjComments'); if (!box) return;
    c.from('journal_comments').select('*').eq('post_id', p.id).order('pinned', { ascending: false }).order('created_at')
      .then(function (res) {
        var rows = res.data || [];
        var html = '<h3 style="font-size:16px;font-weight:600;color:#0f172a;margin-bottom:12px">评论 ' + (state.owner ? '（含待审/隐藏）' : '') + '（' + rows.length + '）</h3>';
        if (!p.comments_closed) {
          html += commentFormHtml(p.id, null);
        } else {
          html += '<div class="note">作者已关闭本条日志的评论。</div>';
        }
        if (state.owner) {
          html += '<div style="margin:10px 0"><button type="button" class="btn btn-sm" id="gjToggleComments">' + (p.comments_closed ? '开启评论' : '关闭评论') + '</button></div>';
        }
        html += '<div id="gjCommentList">' + renderCommentsTree(rows) + '</div>';
        box.innerHTML = html;
        bindCommentForm(p);
        if (state.owner) {
          var tc = document.getElementById('gjToggleComments');
          if (tc) tc.addEventListener('click', function () { toggleCommentsClosed(p.id, !p.comments_closed); });
          bindCommentMod(rows, p);
        }
      });
  }

  function renderCommentsTree(rows) {
    if (!rows.length) return '<div class="gj-empty" style="padding:20px">暂无评论，欢迎留言交流。</div>';
    var top = rows.filter(function (r) { return !r.parent_id; });
    return top.map(function (r) { return renderComment(r, rows, 0); }).join('');
  }

  function renderComment(r, rows, depth) {
    var replies = rows.filter(function (x) { return x.parent_id === r.id; });
    var hidden = r.status !== 'approved';
    return '' +
      '<div class="gj-comment' + (depth ? ' gj-reply' : '') + '" data-cid="' + r.id + '" style="' + (hidden ? 'opacity:.55' : '') + '">' +
        '<div class="who">' + (r.pinned ? '<span class="gj-pinned">置顶</span>' : '') + esc(r.nickname || '匿名访客') +
          (r.is_author_reply ? '<span class="author-badge">作者</span>' : '') +
          (hidden ? '<span class="when" style="color:#dc2626">[' + (r.status === 'hidden' ? '已隐藏' : '举报待处理') + ']</span>' : '') +
          '<span class="when">' + fmtDate(r.created_at, true) + '</span></div>' +
        '<div class="body">' + esc(r.content) + '</div>' +
        (r.status === 'approved' ? '<span class="reply-link" data-reply="' + r.id + '">回复</span>' : '') +
        (state.owner ? '<span class="gj-mod" data-mod="hide">' + (r.status === 'hidden' ? '显示' : '隐藏') + '</span><span class="gj-mod" data-mod="pin">' + (r.pinned ? '取消置顶' : '置顶') + '</span><span class="gj-mod" data-mod="del">删除</span>' : '') +
        (replies.length ? '<div class="gj-reply">' + replies.map(function (x) { return renderComment(x, rows, 1); }).join('') + '</div>' : '') +
      '</div>';
  }

  function commentFormHtml(postId, parentId) {
    var pid = parentId || 'root';
    return '' +
      '<div class="gj-comment-form" data-form="' + pid + '">' +
        '<input type="text" data-field="nickname" placeholder="昵称（可不填，默认匿名访客）" maxlength="30">' +
        '<textarea data-field="content" placeholder="写下你的专业建议、纠错或实务经验…" maxlength="' + COMMENT_MAX + '"></textarea>' +
        '<input type="text" name="website" class="gj-hp" tabindex="-1" autocomplete="off">' +
        '<div style="display:flex;gap:8px;align-items:center"><button type="button" class="btn" data-submit="' + pid + '">发表评论</button>' +
        '<span class="gj-hint">访客无需登录；限 ' + COMMENT_MAX + ' 字，同一浏览器 ' + (RATE_LIMIT_MS / 1000) + ' 秒内只能发一条</span></div>' +
      '</div>';
  }

  function bindCommentForm(p) {
    var box = document.getElementById('gjComments'); if (!box) return;
    box.querySelectorAll('[data-submit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-submit');
        var form = box.querySelector('[data-form="' + pid + '"]');
        var nickname = form.querySelector('[data-field=nickname]').value.trim() || '匿名访客';
        var content = form.querySelector('[data-field=content]').value.trim();
        var hp = form.querySelector('input[name=website]').value;
        var parentId = pid === 'root' ? null : pid;
        if (!content) { toast('请填写评论内容'); return; }
        if (content.length > COMMENT_MAX) { toast('评论过长'); return; }
        if (hp) { toast('评论已收到'); return; } // 蜜罐：静默通过
        var last = parseInt(localStorage.getItem('gj_last_comment') || '0', 10);
        if (Date.now() - last < RATE_LIMIT_MS) { toast('评论过于频繁，请稍后再试'); return; }
        var c = sb();
        c.from('journal_comments').insert({
          post_id: p.id, parent_id: parentId, nickname: nickname, content: content
        }).then(function (res) {
          if (res.error) { toast('发表失败：' + res.error.message); return; }
          localStorage.setItem('gj_last_comment', String(Date.now()));
          toast('评论已发表');
          loadComments(p);
        });
      });
    });
    box.querySelectorAll('[data-reply]').forEach(function (sp) {
      sp.addEventListener('click', function () {
        var cid = sp.getAttribute('data-reply');
        var existing = document.getElementById('replyForm_' + cid);
        if (existing) { existing.remove(); return; }
        var wrap = document.createElement('div');
        wrap.id = 'replyForm_' + cid;
        wrap.style.marginLeft = '24px';
        wrap.innerHTML = commentFormHtml(p.id, cid);
        sp.parentElement.appendChild(wrap);
        bindCommentForm(p);
      });
    });
  }

  function bindCommentMod(rows, p) {
    var box = document.getElementById('gjComments'); if (!box) return;
    box.querySelectorAll('[data-mod]').forEach(function (sp) {
      sp.addEventListener('click', function () {
        var cid = sp.closest('.gj-comment').getAttribute('data-cid');
        var action = sp.getAttribute('data-mod');
        var c = sb();
        if (action === 'del') {
          if (!confirm('确定删除这条评论？')) return;
          c.from('journal_comments').delete().eq('id', cid).then(function () { toast('已删除'); loadComments(p); });
        } else if (action === 'hide') {
          var r = rows.find(function (x) { return x.id === cid; });
          c.from('journal_comments').update({ status: r.status === 'hidden' ? 'approved' : 'hidden' }).eq('id', cid)
            .then(function () { toast('已更新'); loadComments(p); });
        } else if (action === 'pin') {
          var r2 = rows.find(function (x) { return x.id === cid; });
          c.from('journal_comments').update({ pinned: !r2.pinned }).eq('id', cid)
            .then(function () { toast('已更新'); loadComments(p); });
        }
      });
    });
  }

  function toggleCommentsClosed(postId, closed) {
    var c = sb();
    c.from('journal_posts').update({ comments_closed: closed }).eq('id', postId).then(function (res) {
      if (res.error) { toast('操作失败：' + res.error.message); return; }
      toast(closed ? '已关闭评论' : '已开启评论');
      renderPost(postId);
    });
  }

  /* ---------------- 编辑器 ---------------- */
  function renderEditor(id) {
    if (!state.owner) { toast('请先以作者身份登录'); showLogin(); return; }
    var box = document.getElementById('pageJournal');
    box.innerHTML = '' +
      '<div style="margin:6px 0 14px"><a href="' + (id ? '#/journal/post/' + id : '#/journal') + '">← 返回</a></div>' +
      '<div class="gj-editor" id="gjEditor">' +
        '<div class="gj-ed-head">' +
          '<h2 style="font-size:19px;font-weight:700;color:#0f172a;margin:0">' + (id ? '编辑日志' : '写一篇新日志') + '</h2>' +
          '<button type="button" class="btn btn-sm" id="gjEdFull">全屏写作</button>' +
        '</div>' +
        '<label>标题（选填，留空将自动取正文开头）</label>' +
        '<input type="text" id="gjEdTitle" placeholder="今天学了什么？">' +
        '<label>正文（支持 Markdown；图片可直接复制粘贴或拖入，也可点工具栏「图片」）</label>' +
        '<div class="gj-mdtools" id="gjMdTools">' +
          '<select id="gjMdSize" class="gj-md-select" title="字号">' +
            '<option value="">字号</option><option value="15">小</option><option value="16">正文</option>' +
            '<option value="18">较大</option><option value="20">大</option><option value="24">特大</option></select>' +
          '<select id="gjMdLine" class="gj-md-select" title="行距">' +
            '<option value="">行距</option><option value="1.5">1.5 倍</option>' +
            '<option value="1.8">1.8 倍</option><option value="2">2.0 倍</option></select>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="h1" title="一级标题">H1</button>' +
          '<button type="button" class="gj-md-btn" data-md="h2" title="二级标题">H2</button>' +
          '<button type="button" class="gj-md-btn" data-md="h3" title="三级标题">H3</button>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="b" title="加粗"><b>B</b></button>' +
          '<button type="button" class="gj-md-btn" data-md="i" title="斜体"><i>I</i></button>' +
          '<button type="button" class="gj-md-btn" data-md="s" title="删除线"><s>S</s></button>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="ul" title="无序列表">• 列表</button>' +
          '<button type="button" class="gj-md-btn" data-md="ol" title="有序列表">1. 列表</button>' +
          '<button type="button" class="gj-md-btn" data-md="quote" title="引用">❝</button>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="align-left" title="左对齐">左</button>' +
          '<button type="button" class="gj-md-btn" data-md="align-center" title="居中">中</button>' +
          '<button type="button" class="gj-md-btn" data-md="align-right" title="右对齐">右</button>' +
          '<button type="button" class="gj-md-btn" data-md="align-justify" title="两端对齐">两端</button>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="code" title="行内代码">&lt;/&gt;</button>' +
          '<button type="button" class="gj-md-btn" data-md="codeblock" title="代码块">代码块</button>' +
          '<button type="button" class="gj-md-btn" data-md="link" title="链接">链接</button>' +
          '<button type="button" class="gj-md-btn" data-md="table" title="插入表格">表格</button>' +
          '<button type="button" class="gj-md-btn" data-md="hr" title="分隔线">分隔线</button>' +
          '<button type="button" class="gj-md-btn" data-md="img" title="插入图片">图片</button>' +
          '<span class="gj-md-sep"></span>' +
          '<button type="button" class="gj-md-btn" data-md="clear" title="清除选中文本的格式">清除格式</button>' +
          '<button type="button" class="gj-md-btn gj-md-primary" data-md="beautify" title="自动整理空行、标题与列表间距">一键排版</button>' +
        '</div>' +
        '<textarea id="gjEdContent" placeholder="记录要点、思考、问题…图片可直接 Ctrl+V 粘贴或拖入"></textarea>' +
        '<div class="gj-img-grid" id="gjEdImgs"></div>' +
        '<input type="file" id="gjEdPick" accept="image/*" multiple hidden>' +
        '<label>标签（点击选择，可多选；输入新标签回车创建）</label>' +
        '<div class="gj-tag-picker" id="gjEdTags"></div>' +
        '<input type="text" id="gjEdNewTag" placeholder="输入新标签名，回车创建" style="margin-top:6px;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font-size:13px">' +
        '<div class="gj-row" style="margin-top:14px">' +
          '<label style="flex:0 0 auto">可见范围' +
            '<select id="gjEdVis" class="field-select" style="margin-left:8px"><option value="public">公开</option><option value="private">私密</option></select>' +
          '</label>' +
          '<label style="flex:0 0 auto;display:flex;align-items:center;gap:6px;margin-top:22px"><input type="checkbox" id="gjEdPinned"> 置顶这条日志</label>' +
        '</div>' +
        '<div class="gj-actions">' +
          '<button type="button" class="btn" id="gjEdPublish">发布</button>' +
          '<button type="button" class="btn btn-sm" id="gjEdDraft">存为草稿</button>' +
          '<button type="button" class="btn btn-sm" id="gjEdCancel">取消</button>' +
          '<span id="gjEdDraftNote"></span>' +
        '</div>' +
      '</div>';
    loadEditorCatalog();
    if (id) loadExisting(id); else restoreDraft('new');
    bindEditor(id);
  }

  var editorTags = [];
  function loadEditorCatalog() {
    var c = sb(); if (!c) return;
    c.from('journal_tag_catalog').select('name,category').order('category').order('name').then(function (res) {
      state.catalog = res.data || [];
      renderEditorTags();
    });
  }
  function renderEditorTags() {
    var el = document.getElementById('gjEdTags'); if (!el) return;
    var cats = {};
    state.catalog.forEach(function (t) { (cats[t.category] = cats[t.category] || []).push(t.name); });
    var html = '';
    Object.keys(cats).forEach(function (cat) {
      html += '<div style="margin-bottom:4px"><span class="gj-tag-cat">' + esc(cat) + '</span>';
      cats[cat].forEach(function (name) {
        var on = editorTags.indexOf(name) !== -1;
        html += '<span class="gj-tag' + (on ? ' on' : '') + '" data-etag="' + esc(name) + '">' + esc(name) + '</span>';
      });
      html += '</div>';
    });
    el.innerHTML = html;
    el.querySelectorAll('[data-etag]').forEach(function (sp) {
      sp.addEventListener('click', function () {
        var n = sp.getAttribute('data-etag');
        var i = editorTags.indexOf(n);
        if (i === -1) editorTags.push(n); else editorTags.splice(i, 1);
        renderEditorTags(); scheduleDraft();
      });
    });
  }

  function loadExisting(id) {
    var c = sb(); if (!c) return;
    c.from('journal_posts').select('*').eq('id', id).single().then(function (res) {
      if (!res.data) { toast('日志不存在'); go('#/journal'); return; }
      document.getElementById('gjEdTitle').value = res.data.title || '';
      document.getElementById('gjEdContent').value = res.data.content || '';
      document.getElementById('gjEdVis').value = res.data.visibility || 'public';
      var pin = document.getElementById('gjEdPinned');
      if (pin) pin.checked = !!res.data.pinned;
      editorTags = res.data.tags ? res.data.tags.slice() : [];
      renderEditorTags();
      renderEditorImages();
    });
  }

  function bindEditor(id) {
    var ta = document.getElementById('gjEdContent');
    var ti = document.getElementById('gjEdTitle');
    ta.addEventListener('input', function () { renderEditorImages(); scheduleDraft(); });
    ti.addEventListener('input', scheduleDraft);
    // 粘贴图片
    ta.addEventListener('paste', function (e) {
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      var pos = ta.selectionStart;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image') === 0) {
          var f = items[i].getAsFile();
          if (f) { e.preventDefault(); uploadImageAndInsert(f, pos); }
        }
      }
    });
    // 直接拖入图片
    ta.addEventListener('dragover', function (e) { e.preventDefault(); });
    ta.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      var pos = ta.selectionStart;
      Array.prototype.forEach.call(e.dataTransfer.files, function (f) {
        if (f.type && f.type.indexOf('image') === 0) uploadImageAndInsert(f, pos);
      });
    });
    // 格式工具栏
    var tools = document.getElementById('gjMdTools');
    if (tools) tools.addEventListener('click', function (e) {
      var b = e.target.closest('[data-md]'); if (!b) return;
      mdAction(b.getAttribute('data-md'));
    });
    var szSel = document.getElementById('gjMdSize');
    if (szSel) szSel.addEventListener('change', function () {
      if (szSel.value) { mdAction('size', szSel.value); szSel.value = ''; }
    });
    var lnSel = document.getElementById('gjMdLine');
    if (lnSel) lnSel.addEventListener('change', function () {
      if (lnSel.value) { mdAction('line', lnSel.value); lnSel.value = ''; }
    });
    var pick = document.getElementById('gjEdPick');
    if (pick) pick.addEventListener('change', function () {
      var pos = ta.selectionStart;
      Array.prototype.forEach.call(pick.files, function (f) { uploadImageAndInsert(f, pos); });
      pick.value = '';
    });
    var full = document.getElementById('gjEdFull');
    if (full) full.addEventListener('click', toggleEditorFull);
    var nt = document.getElementById('gjEdNewTag');
    nt.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var name = nt.value.trim();
        if (!name) return;
        var c = sb();
        c.from('journal_tag_catalog').insert({ name: name, category: '其他' }).then(function (res) {
          if (res.error && res.error.code !== '23505') { toast('创建失败：' + res.error.message); return; }
          if (editorTags.indexOf(name) === -1) editorTags.push(name);
          nt.value = '';
          loadEditorCatalog();
        });
      }
    });
    document.getElementById('gjEdPublish').addEventListener('click', function () { savePost(id, 'published'); });
    document.getElementById('gjEdDraft').addEventListener('click', function () { savePost(id, 'draft'); });
    document.getElementById('gjEdCancel').addEventListener('click', function () { go('#/journal'); });
  }

  /* Markdown 快捷格式 */
  function mdAction(kind, arg) {
    var ta = document.getElementById('gjEdContent'); if (!ta) return;
    if (kind === 'img') { var p = document.getElementById('gjEdPick'); if (p) p.click(); return; }
    var v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    var sel = v.slice(s, e);
    function put(text, off, len) {
      ta.value = v.slice(0, s) + text + v.slice(e);
      ta.focus();
      ta.selectionStart = s + (off || 0);
      ta.selectionEnd = s + (off || 0) + (len || 0);
      renderEditorImages(); scheduleDraft();
    }
    function prefixLines(pfx) {
      var ls = v.lastIndexOf('\n', s - 1) + 1;
      var le = v.indexOf('\n', e); if (le === -1) le = v.length;
      var block = v.slice(ls, le) || '列表项';
      var out = block.split('\n').map(function (l) { return pfx + l; }).join('\n');
      ta.value = v.slice(0, ls) + out + v.slice(le);
      ta.focus();
      ta.selectionStart = ls;
      ta.selectionEnd = ls + out.length;
      renderEditorImages(); scheduleDraft();
    }
    if (kind === 'beautify') {
      ta.value = beautifyMd(v);
      ta.focus(); renderEditorImages(); scheduleDraft();
      toast('已自动整理排版');
      return;
    }
    function alignP(pos) {
      var open = '<p style="text-align:' + pos + '">', txt = sel || '段落内容';
      put(open + txt + '</p>', open.length, txt.length);
    }
    switch (kind) {
      case 'h1': put('# ' + (sel || '标题'), 2, (sel || '标题').length); break;
      case 'h2': put('## ' + (sel || '标题'), 3, (sel || '标题').length); break;
      case 'h3': put('### ' + (sel || '标题'), 4, (sel || '标题').length); break;
      case 'b': put('**' + (sel || '粗体') + '**', 2, (sel || '粗体').length); break;
      case 'i': put('*' + (sel || '斜体') + '*', 1, (sel || '斜体').length); break;
      case 's': put('~~' + (sel || '文本') + '~~', 2, (sel || '文本').length); break;
      case 'ul': prefixLines('- '); break;
      case 'ol': prefixLines('1. '); break;
      case 'quote': prefixLines('> '); break;
      case 'size': var fs = '<span style="font-size:' + arg + 'px">'; put(fs + (sel || '文字') + '</span>', fs.length, (sel || '文字').length); break;
      case 'line': var lh = '<p style="line-height:' + arg + '">'; put(lh + (sel || '段落内容') + '</p>', lh.length, (sel || '段落内容').length); break;
      case 'align-left': alignP('left'); break;
      case 'align-center': alignP('center'); break;
      case 'align-right': alignP('right'); break;
      case 'align-justify': alignP('justify'); break;
      case 'code': put('`' + (sel || 'code') + '`', 1, (sel || 'code').length); break;
      case 'codeblock': put('\n```\n' + (sel || '') + '\n```\n', 5, (sel || '').length); break;
      case 'link': put('[' + (sel || '链接文字') + '](https://)', 1, (sel || '链接文字').length); break;
      case 'table': var t = '\n| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n'; put(t, t.length, 0); break;
      case 'hr': put('\n---\n', 5, 0); break;
      case 'clear': put(sel.replace(/<[^>]+>/g, '').replace(/[*_~`#>|]/g, ''), 0, 0); break;
    }
  }

  /* 一键排版：规范空行、标题与列表间距 */
  function beautifyMd(md) {
    var lines = String(md).replace(/\r\n?/g, '\n').split('\n')
      .map(function (l) { return l.replace(/[ \t]+$/, ''); });
    var out = [];
    function isBlock(l) { return /^\s*(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\|)/.test(l); }
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (!l.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
      var prev = out[out.length - 1];
      if (isBlock(l) && prev && prev !== '' && !isBlock(prev)) out.push('');
      out.push(l);
      var next = lines[i + 1];
      var nextNonEmpty = next !== undefined && next.trim() !== '';
      if (/^\s*#{1,6}\s/.test(l) && nextNonEmpty) out.push('');
      if (/^\s*([-*+]|\d+\.)\s/.test(l) && nextNonEmpty && !/^\s*([-*+]|\d+\.)\s/.test(next)) out.push('');
    }
    var res = [];
    out.forEach(function (l) { if (l === '' && res[res.length - 1] === '') return; res.push(l); });
    return res.join('\n').replace(/^\n+|\n+$/g, '');
  }

  var escBound = false;
  function toggleEditorFull() {
    var ed = document.getElementById('gjEditor'); if (!ed) return;
    var on = ed.classList.toggle('gj-full');
    document.body.classList.toggle('gj-fullscreen', on);
    var btn = document.getElementById('gjEdFull');
    if (btn) btn.textContent = on ? '退出全屏' : '全屏写作';
    if (on) { var ta = document.getElementById('gjEdContent'); if (ta) ta.focus(); }
    if (!escBound) {
      escBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && document.body.classList.contains('gj-fullscreen')) toggleEditorFull();
      });
    }
  }

  function uploadImageAndInsert(file, pos) {
    var c = sb(); if (!c) return;
    if (file.size > 5 * 1024 * 1024) { toast('图片过大（>5MB），已跳过：' + (file.name || '图片')); return; }
    toast('上传中：' + (file.name || '图片'));
    var path = Date.now() + '-' + uid() + '-' + (file.name || 'image.png').replace(/[^a-zA-Z0-9.\-]/g, '_');
    c.storage.from('journal-images').upload(path, file, { upsert: true }).then(function (res) {
      if (res.error) { toast('上传失败：' + res.error.message); return; }
      var url = c.storage.from('journal-images').getPublicUrl(path).data.publicUrl;
      var ta = document.getElementById('gjEdContent');
      var at = (typeof pos === 'number') ? pos : (ta.selectionStart || ta.value.length);
      var token = '\n\n![](' + url + ')\n\n';
      ta.value = ta.value.slice(0, at) + token + ta.value.slice(at);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = at + token.length;
      renderEditorImages(); scheduleDraft();
      toast('已插入图片');
    });
  }

  function renderEditorImages() {
    var grid = document.getElementById('gjEdImgs'); if (!grid) return;
    var content = document.getElementById('gjEdContent').value;
    var imgs = extractImages(content);
    if (!imgs.length) { grid.innerHTML = ''; return; }
    grid.innerHTML = imgs.map(function (im, i) {
      return '<div class="gj-img-item"><img src="' + esc(im.url) + '" alt="">' +
        '<button type="button" class="rm" data-rmimg="' + i + '">×</button></div>';
    }).join('');
    grid.querySelectorAll('[data-rmimg]').forEach(function (b) {
      b.addEventListener('click', function () { removeEditorImage(parseInt(b.getAttribute('data-rmimg'), 10)); });
    });
  }
  function removeEditorImage(idx) {
    var ta = document.getElementById('gjEdContent');
    var content = ta.value;
    var imgs = [];
    var re = /!\[([^\]]*)\]\(([^)]+)\)/g, m, last = 0, parts = [];
    while ((m = re.exec(content))) { parts.push(content.slice(last, m.index)); parts.push({ img: true, raw: m[0] }); last = re.lastIndex; }
    parts.push(content.slice(last));
    var imgIdx = -1;
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].img) { imgIdx++; if (imgIdx === idx) { parts[i] = ''; break; } }
    }
    ta.value = parts.map(function (p) { return p.img ? p.raw : p; }).join('');
    renderEditorImages(); scheduleDraft();
  }

  var draftTimer = null;
  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      var id = (location.hash.match(/\/edit\/([^\/]+)/) || [])[1] || 'new';
      localStorage.setItem(DRAFT_PREFIX + id, JSON.stringify({
        title: document.getElementById('gjEdTitle').value,
        content: document.getElementById('gjEdContent').value,
        tags: editorTags,
        visibility: document.getElementById('gjEdVis').value,
        pinned: !!(document.getElementById('gjEdPinned') && document.getElementById('gjEdPinned').checked),
        ts: Date.now()
      }));
      var note = document.getElementById('gjEdDraftNote');
      if (note) note.innerHTML = '<span class="gj-draft-note">草稿已自动保存到本机 ' + fmtDate(new Date(), true) + '</span>';
    }, 800);
  }
  function restoreDraft(id) {
    var raw = localStorage.getItem(DRAFT_PREFIX + id);
    if (!raw) return;
    try {
      var d = JSON.parse(raw);
      document.getElementById('gjEdTitle').value = d.title || '';
      document.getElementById('gjEdContent').value = d.content || '';
      document.getElementById('gjEdVis').value = d.visibility || 'public';
      var pinEl = document.getElementById('gjEdPinned');
      if (pinEl) pinEl.checked = !!d.pinned;
      editorTags = d.tags || [];
      renderEditorTags(); renderEditorImages();
      var note = document.getElementById('gjEdDraftNote');
      if (note) note.innerHTML = '<span class="gj-draft-note">已恢复上次未发布的本机草稿（' + fmtDate(new Date(d.ts), true) + '）</span>';
    } catch (e) {}
  }

  function savePost(id, status) {
    var c = sb(); if (!c) return;
    var title = document.getElementById('gjEdTitle').value.trim();
    var content = document.getElementById('gjEdContent').value;
    var visibility = document.getElementById('gjEdVis').value;
    if (!content.trim()) { toast('正文不能为空'); return; }
    if (!title) title = stripMd(content).slice(0, 24) || '(无标题)';
    ownerId().then(function (uid) {
      if (!uid) { toast('请先登录'); return; }
      var payload = {
        title: title, content: content, tags: editorTags,
        visibility: visibility, status: status, author_id: uid
      };
      var pinEl = document.getElementById('gjEdPinned');
      if (!state.noPin) payload.pinned = !!(pinEl && pinEl.checked);
      function send(body) {
        return id
          ? c.from('journal_posts').update(body).eq('id', id).eq('author_id', uid).select()
          : c.from('journal_posts').insert(body).select();
      }
      send(payload).then(function (res) {
        // 旧库尚无 pinned 字段：自动降级后重试一次
        if (res.error && (res.error.code === '42703' || /pinned/.test(res.error.message || ''))) {
          state.noPin = true;
          delete payload.pinned;
          return send(payload).then(function (r2) { handleSave(r2); });
        }
        handleSave(res);
      });
      function handleSave(res) {
        if (res.error) { toast('保存失败：' + res.error.message); return; }
        var savedId = id || (res.data && res.data[0] && res.data[0].id);
        localStorage.removeItem(DRAFT_PREFIX + (id || 'new'));
        toast(status === 'draft' ? '草稿已保存' : '已发布');
        go('#/journal/post/' + savedId);
      }
    });
  }

  /* ---------------- 作者管理 ---------------- */
  function renderAdmin() {
    if (!state.owner) { toast('请先登录'); showLogin(); return; }
    var c = sb(); if (!c) return;
    var box = document.getElementById('pageJournal');
    box.innerHTML = '<div class="gj-empty">加载中…</div>';
    var cols = 'id,title,visibility,status,created_at,updated_at' + (state.noPin ? '' : ',pinned');
    c.from('journal_posts').select(cols).order('created_at', { ascending: false })
      .then(function (res) {
        if (res.error && !state.noPin && (res.error.code === '42703' || /pinned/.test(res.error.message || ''))) {
          state.noPin = true; renderAdmin(); return;
        }
        var rows = res.data || [];
        var html = '<div style="margin:6px 0 14px"><a href="#/journal">← 返回成长日志</a> ｜ <a href="#/journal/new">＋ 写新日志</a> ｜ <span class="gj-mod" id="gjLogout" style="color:#2563eb">退出登录</span></div>' +
          '<h2 style="font-size:19px;font-weight:700;color:#0f172a;margin:4px 0 12px">管理后台</h2>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr>' +
          '<th>标题</th><th>状态</th><th>可见</th><th>置顶</th><th>发布时间</th><th>更新时间</th><th>操作</th>' +
          '</tr></thead><tbody>';
        if (!rows.length) html += '<tr><td colspan="7">暂无记录</td></tr>';
        rows.forEach(function (p) {
          html += '<tr><td><a href="#/journal/post/' + p.id + '">' + (p.pinned ? '<span class="gj-pin-badge">置顶</span>' : '') + esc(p.title || '(无标题)') + '</a></td>' +
            '<td>' + (p.status === 'draft' ? '<span style="color:#b45309">草稿</span>' : '已发布') + '</td>' +
            '<td>' + (p.visibility === 'private' ? '私密' : '公开') + '</td>' +
            '<td>' + (state.noPin ? '—' : '<span class="gj-mod" data-pin="' + p.id + '" data-pinned="' + (p.pinned ? '1' : '0') + '">' + (p.pinned ? '取消置顶' : '置顶') + '</span>') + '</td>' +
            '<td>' + fmtDate(p.created_at, true) + '</td>' +
            '<td>' + fmtDate(p.updated_at, true) + '</td>' +
            '<td><a href="#/journal/edit/' + p.id + '">编辑</a> ｜ <span class="gj-mod" data-delpost="' + p.id + '">删除</span></td></tr>';
        });
        html += '</tbody></table></div>';
        html += '<h3 style="font-size:16px;font-weight:600;margin:24px 0 10px">标签管理</h3>' +
          '<div class="gj-row" style="margin-bottom:12px;gap:8px">' +
            '<input id="gjNewTagName" type="text" placeholder="新标签名称" style="flex:1 1 160px;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font-size:13px">' +
            '<input id="gjNewTagCat" type="text" list="gjCatList" placeholder="分类（默认：其他）" style="flex:1 1 160px;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;font-size:13px">' +
            '<datalist id="gjCatList"></datalist>' +
            '<button type="button" class="btn btn-sm" id="gjAddTagBtn">新增标签</button>' +
          '</div>' +
          '<div id="gjAdminTags" class="gj-tag-picker"></div>';
        box.innerHTML = html;
        box.querySelectorAll('[data-delpost]').forEach(function (sp) {
          sp.addEventListener('click', function () {
            var pid = sp.getAttribute('data-delpost');
            if (!confirm('确定删除这条日志及其评论？此操作不可撤销。')) return;
            c.from('journal_posts').delete().eq('id', pid).then(function (r) {
              if (r.error) { toast('删除失败：' + r.error.message); return; }
              toast('已删除'); renderAdmin();
            });
          });
        });
        box.querySelectorAll('[data-pin]').forEach(function (sp) {
          sp.addEventListener('click', function () {
            var pid = sp.getAttribute('data-pin');
            var next = sp.getAttribute('data-pinned') !== '1';
            c.from('journal_posts').update({ pinned: next }).eq('id', pid).then(function (r) {
              if (r.error) { toast('操作失败：' + r.error.message); return; }
              toast(next ? '已置顶' : '已取消置顶'); renderAdmin();
            });
          });
        });
        var addBtn = document.getElementById('gjAddTagBtn');
        if (addBtn) addBtn.addEventListener('click', addCatalogTag);
        loadEditorCatalogAdmin();
      });
  }

  function addCatalogTag() {
    var nameEl = document.getElementById('gjNewTagName');
    var catEl = document.getElementById('gjNewTagCat');
    var name = (nameEl.value || '').trim();
    if (!name) { toast('请填写标签名称'); return; }
    var category = (catEl.value || '').trim() || '其他';
    var c = sb();
    c.from('journal_tag_catalog').insert({ name: name, category: category }).then(function (res) {
      if (res.error) {
        if (res.error.code === '23505') { toast('该标签已存在'); return; }
        toast('新增失败：' + res.error.message); return;
      }
      toast('已新增标签「' + name + '」');
      nameEl.value = ''; catEl.value = '';
      loadEditorCatalogAdmin();
    });
  }

  function renderAdminTags() {
    var el = document.getElementById('gjAdminTags'); if (!el) return;
    var cats = {};
    state.catalog.forEach(function (t) { (cats[t.category] = cats[t.category] || []).push(t.name); });
    var html = '';
    Object.keys(cats).forEach(function (cat) {
      html += '<div style="margin-bottom:6px"><span class="gj-tag-cat">' + esc(cat) + '</span>';
      cats[cat].forEach(function (name) {
        html += '<span class="gj-tag">' + esc(name) + ' <span data-deltag="' + esc(name) + '" style="color:#dc2626;cursor:pointer">×</span></span>';
      });
      html += '</div>';
    });
    el.innerHTML = html || '<div class="gj-hint">暂无标签</div>';
    var dl = document.getElementById('gjCatList');
    if (dl) dl.innerHTML = Object.keys(cats).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    el.querySelectorAll('[data-deltag]').forEach(function (s) {
      s.addEventListener('click', function () {
        var name = s.getAttribute('data-deltag');
        if (!confirm('删除标签「' + name + '」？已有日志中的该标签不会被自动移除。')) return;
        var c = sb();
        c.from('journal_tag_catalog').delete().eq('name', name).then(function () { loadEditorCatalogAdmin(); });
      });
    });
  }
  function loadEditorCatalogAdmin() { loadCatalog().then(function () { renderAdminTags(); }); }

  /* ---------------- 登录 ---------------- */
  function showLogin() {
    var bg = document.createElement('div');
    bg.className = 'gj-modal-bg';
    bg.innerHTML = '<div class="gj-modal"><h3>作者登录</h3>' +
      '<input type="email" id="gjLoginEmail" placeholder="邮箱" value="' + esc(cfg.ownerEmailHint || '') + '">' +
      '<input type="password" id="gjLoginPwd" placeholder="密码">' +
      '<div style="display:flex;gap:10px"><button type="button" class="btn" id="gjLoginDo">登录</button>' +
      '<button type="button" class="btn btn-sm" id="gjLoginCancel">取消</button></div>' +
      '<p class="gj-hint" style="margin-top:10px">仅作者可登录管理；访客无需登录即可浏览与评论。</p></div>';
    document.body.appendChild(bg);
    bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
    document.getElementById('gjLoginCancel').addEventListener('click', function () { bg.remove(); });
    document.getElementById('gjLoginDo').addEventListener('click', function () {
      var email = document.getElementById('gjLoginEmail').value.trim();
      var pwd = document.getElementById('gjLoginPwd').value;
      if (!email || !pwd) { toast('请输入邮箱和密码'); return; }
      var c = sb();
      c.auth.signInWithPassword({ email: email, password: pwd }).then(function (res) {
        if (res.error) { toast('登录失败：' + res.error.message); return; }
        toast('登录成功');
        bg.remove();
        state.owner = true;
        render();
      });
    });
  }
  function logout() {
    var c = sb(); if (!c) return;
    c.auth.signOut().then(function () { state.owner = false; toast('已退出'); render(); });
  }
  // 在管理页顶栏提供退出（简单暴露：通过 mount 时若 owner 在 admin/home 显示退出入口在 admin bar）
  // 这里在 home 的管理按钮旁增加退出：通过渲染后检查
  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'gjLogout') logout();
  });

  /* ---------------- 对外暴露 ---------------- */
  window.JOURNAL = { mount: mount, render: render };
})();
