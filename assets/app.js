/* =========================================================================
   셀러메이트(SellerMate) · app.js
   화면 조립과 상호작용만 담당합니다. 계산 로직은 core.js.
   ========================================================================= */
(function () {
  'use strict';

  var Core = window.SellerCore;
  if (!Core) { console.error('core.js를 먼저 불러와야 합니다.'); return; }

  var CONFIG = {
    // 래피드 결제 링크를 넣으면 Pro 버튼이 이 주소로 이동합니다.
    proUrl: '',
    // 결제 후 발급할 이용 코드 (결제 연동 전 임시 코드)
    proCodes: ['SM-PRO-2026'],
    proPriceLabel: '9,900원 / 월',
    feeBasisDate: '2026-12-13',
    storageKey: 'sellermate.v1'
  };

  /* ------------------------------ helpers ------------------------------ */
  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(v) { return Core.num(v); }
  function won(n) { return Core.fmt(n) + '원'; }
  function signed(n) {
    var v = Math.round(n);
    if (v === 0) return '0원';
    return (v < 0 ? '−' : (v > 0 ? '+' : '')) + Core.fmt(Math.abs(v)) + '원';
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    $('toast-msg').textContent = msg;
    el.setAttribute('data-show', '1');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.removeAttribute('data-show'); }, 2200);
  }

  /* --------------------------- analytics (GA4) --------------------------- */
  // gtag.js가 없거나(차단·오프라인) 오류가 나도 화면 동작은 그대로 유지합니다.
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 분석 스크립트 오류는 무시 */ }
  }
  // 같은 화면(방문)에서 한 기능을 여러 번 써도 이벤트는 한 번만 보냅니다.
  var trackedOnce = {};
  function trackOnce(name, params) {
    if (trackedOnce[name]) return;
    trackedOnce[name] = true;
    track(name, params);
  }

  function copyText(text) {
    if (!text) return;
    var done = function () { toast('복사했습니다. 붙여넣기 하세요.'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }
  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사에 실패했습니다. 직접 선택해 주세요.'); }
    document.body.removeChild(ta);
  }

  var copyStore = {};
  function registerCopy(key, text) { copyStore[key] = text; return 'data-copy-key="' + key + '"'; }

  function download(filename, text) {
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ------------------------------ state ------------------------------ */
  var STATE = {
    margin: Core.defaults(),
    name: { main: '무선 핸디 청소기', subs: '차량용, 원룸, 미니', brand: '클린업', model: 'CU-200', type: '핸디청소기', specs: '12000Pa, 1.2kg, 화이트', target: '1인 가구' },
    copy: { product: '클린업 무선 핸디 청소기 CU-200', target: '혼자 사는 20대 직장인', b1: '1.2kg 초경량', b2: '15분 충전으로 40분 사용', b3: '헤파필터 탑재', situations: '출근 전 5분, 주말 대청소, 캠핑', priceBand: 'b2', tone: 'trust' },
    pro: false,
    tab: 'margin'
  };

  var NAME_BLANK = { main: '', subs: '', brand: '', model: '', type: '', specs: '', target: '' };
  var COPY_BLANK = { product: '', target: '', b1: '', b2: '', b3: '', situations: '', priceBand: 'b2', tone: 'friendly' };

  function save() {
    try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(STATE)); } catch (e) { /* 사생활 보호 모드 등 */ }
  }
  var saveTimer = null;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(CONFIG.storageKey); } catch (e) { raw = null; }
    if (raw) {
      try {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          if (s.margin) STATE.margin = Core.normalize(Object.assign({}, Core.defaults(), s.margin));
          if (s.name) STATE.name = Object.assign({}, NAME_BLANK, s.name);
          if (s.copy) STATE.copy = Object.assign({}, COPY_BLANK, s.copy);
          STATE.pro = !!s.pro;
        }
      } catch (e) { /* 손상된 저장값은 무시 */ }
    }
    // URL ?pro=CODE 로 바로 열기
    try {
      var m = /[?&]pro=([^&]+)/.exec(location.search);
      if (m) {
        var code = decodeURIComponent(m[1]);
        if (CONFIG.proCodes.indexOf(code) >= 0) { STATE.pro = true; save(); }
      }
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------ number inputs ------------------------------ */
  function attachNumber(el, allowDecimal) {
    if (!el) return;
    el.addEventListener('input', function () {
      var before = el.value;
      var caret = el.selectionStart || 0;
      var digitsBefore = before.slice(0, caret).replace(/[^0-9]/g, '').length;
      var raw = before.replace(/[^0-9.]/g, '');
      if (allowDecimal) {
        var parts = raw.split('.');
        raw = parts.shift() + (parts.length ? '.' + parts.join('').slice(0, 2) : '');
      } else {
        raw = raw.replace(/\./g, '');
      }
      var formatted = allowDecimal ? raw : raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (formatted !== before) {
        el.value = formatted;
        var idx = 0, count = 0;
        while (idx < formatted.length && count < digitsBefore) {
          if (/[0-9]/.test(formatted.charAt(idx))) count++;
          idx++;
        }
        try { el.setSelectionRange(idx, idx); } catch (e) { /* ignore */ }
      }
    });
  }

  /* ------------------------------ tabs ------------------------------ */
  function selectTab(id, silent) {
    STATE.tab = id;
    $$('[data-tab]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === id));
    });
    $$('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== id; });
    if (!silent) {
      try { history.replaceState(null, '', '#' + id); } catch (e) { /* ignore */ }
      var tools = document.querySelector('.tools');
      if (tools && window.scrollY > tools.offsetTop) {
        window.scrollTo({ top: tools.offsetTop - 60, behavior: 'smooth' });
      }
    }
    save();
  }

  /* =============================== MARGIN =============================== */

  function fillSelects() {
    var npay = $('m-npay');
    npay.innerHTML = Core.NPAY_TIERS.map(function (t) {
      return '<option value="' + t.id + '">' + esc(t.label) + ' · ' + t.rate + '%</option>';
    }).join('');

    var cat = $('m-cat');
    cat.innerHTML = Core.COUPANG_CATEGORIES.map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.label) + ' · ' + c.rate + '%</option>';
    }).join('');

    var sr = $('m-simplerate');
    sr.innerHTML = Core.SIMPLE_RATES.map(function (s) {
      return '<option value="' + s.rate + '">' + esc(s.label) + ' · 부가율 ' + s.rate + '%</option>';
    }).join('');

    var band = $('c-band');
    band.innerHTML = Core.PRICE_BANDS.map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.label) + '</option>';
    }).join('');
  }

  var MARGIN_TEXT = [
    ['m-price', 'price'], ['m-cost', 'cost'], ['m-pack', 'packCost'],
    ['m-courier', 'courierCost'], ['m-ad', 'adPerUnit'],
    ['m-admonthly', 'adMonthly'], ['m-adorders', 'adOrders'],
    ['m-threshold', 'shipThreshold'], ['m-extra', 'extraFee'],
    ['m-rate1', 'customRateProduct'], ['m-rate2', 'customRatePaid'],
    ['m-target', 'targetMargin']
  ];

  var DEC_KEYS = ['extraFee', 'customRateProduct', 'customRatePaid', 'targetMargin'];

  function writeMarginInputs() {
    var s = STATE.margin;
    MARGIN_TEXT.forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) return;
      var v = s[pair[1]];
      if (!v) { el.value = ''; return; }
      el.value = DEC_KEYS.indexOf(pair[1]) >= 0 ? String(v) : Core.fmt(v);
    });
    $('m-shipcust').value = s.shipToCustomer ? Core.fmt(s.shipToCustomer) : '';
    $('m-shipcust2').value = s.shipToCustomer ? Core.fmt(s.shipToCustomer) : '';

    setRadio('shipmode', s.shipMode);
    setRadio('channel', s.channel);
    setRadio('salepath', s.salePath);
    setRadio('vattype', s.vatType);
    setRadio('admode', s.adMode);

    $('m-npay').value = s.npayTier;
    $('m-cat').value = s.coupangCategory;
    $('m-simplerate').value = String(s.simpleRate);
    $('m-payfee').checked = !!s.coupangPayFee;

    syncConditionalBlocks();
  }

  function setRadio(name, value) {
    var list = document.getElementsByName(name);
    for (var i = 0; i < list.length; i++) {
      if (list[i].value === value) list[i].checked = true;
    }
  }

  function syncConditionalBlocks() {
    var s = STATE.margin;
    $('blk-ship-paid').hidden = s.shipMode !== 'paid';
    $('blk-ship-cond').hidden = s.shipMode !== 'conditional';
    $('blk-ss').hidden = !(s.channel === 'smartstore' || s.channel === 'brandstore');
    $('blk-cp').hidden = s.channel !== 'coupang';
    $('blk-custom').hidden = s.channel !== 'custom';
    $('blk-simple').hidden = s.vatType !== 'simple';
    $('blk-ad-unit').hidden = s.adMode !== 'unit';
    $('blk-ad-monthly').hidden = s.adMode !== 'monthly';
    // 브랜드스토어는 판매수수료 4%/2%
    var labels = ['sp-naver', 'sp-mkt'];
    var sale = Core.SALE_FEE[s.channel] || Core.SALE_FEE.smartstore;
    if (labels[0]) $('sp-naver').nextElementSibling.textContent = '네이버 유입 ' + sale.naver + '%';
    if (labels[1]) $('sp-mkt').nextElementSibling.textContent = '마케팅·광고 ' + sale.marketing + '%';
    $('ch-bs').nextElementSibling.querySelector('.mini').textContent = sale.naver + '%';
  }

  var BAR_COLORS = {
    cost: '#c7c2ff', ship: '#a9d8f7', fee: '#f7c9a9',
    vat: '#f5d08a', ad: '#c9d3e8', net: '#7c6bff'
  };

  function renderMargin() {
    var s = STATE.margin;
    var r = Core.compute(s);

    var empty = !num(s.price) && !num(s.cost);
    $('r-net').textContent = Core.fmt(r.net);
    $('r-net').classList.toggle('neg', r.net < 0);

    var badge = $('r-badge');
    if (empty) {
      badge.setAttribute('data-t', 'warn');
      badge.textContent = '대기';
      $('r-sub').textContent = '판매가와 원가를 입력하면 바로 계산됩니다.';
    } else if (r.net < 0) {
      badge.setAttribute('data-t', 'danger');
      badge.textContent = '적자';
      $('r-sub').textContent = '결제금액 ' + won(r.paid) + ' · 마진율 ' + Core.fmtRate(r.margin) + '% · 수수료 ' + won(r.feeTotal) + ' (' + Core.fmtRate(r.feeRate) + '%)';
    } else {
      badge.setAttribute('data-t', r.margin < 10 ? 'warn' : 'good');
      badge.textContent = r.margin < 10 ? '마진 주의' : '흑자';
      $('r-sub').textContent = '결제금액 ' + won(r.paid) + ' · 마진율 ' + Core.fmtRate(r.margin) + '% · 수수료 ' + won(r.feeTotal) + ' (' + Core.fmtRate(r.feeRate) + '%)';
    }

    // 구성 바
    var segs = [
      { k: '원가', v: r.cost + r.pack, c: BAR_COLORS.cost },
      { k: '택배비', v: r.courier, c: BAR_COLORS.ship },
      { k: '수수료', v: r.feeTotal, c: BAR_COLORS.fee },
      { k: '부가세', v: Math.max(0, r.vatPay), c: BAR_COLORS.vat },
      { k: '광고비', v: r.ad, c: BAR_COLORS.ad },
      { k: '순이익', v: Math.max(0, r.net), c: BAR_COLORS.net }
    ].filter(function (x) { return x.v > 0; });
    var total = segs.reduce(function (a, b) { return a + b.v; }, 0) || 1;
    $('r-bar').innerHTML = segs.map(function (x) {
      return '<span style="width:' + (x.v / total * 100).toFixed(2) + '%;background:' + x.c + '" title="' + esc(x.k) + ' ' + won(x.v) + '"></span>';
    }).join('');
    $('r-legend').innerHTML = segs.map(function (x) {
      return '<span><i style="background:' + x.c + '"></i>' + esc(x.k) + ' ' + Core.fmt(x.v) + '원</span>';
    }).join('');

    // KPI
    $('r-bep-ad').textContent = Core.fmt(Math.max(0, r.bepAd));
    $('r-bep-roas').textContent = r.bepRoas ? Math.round(r.bepRoas) : '—';
    $('r-target-roas').textContent = r.targetRoas ? Math.round(r.targetRoas) : '—';
    $('r-max-cpa').textContent = Core.fmt(Math.max(0, r.maxCpa));
    $('r-target-label').textContent = Core.fmt(num(s.targetMargin)) + '%';

    // 알림
    var alertHtml = '';
    if (!empty) {
      if (r.net < 0) {
        alertHtml = '<div class="alert" data-t="danger"><span>⚠️</span><div><b>지금 조건이면 건당 ' + Core.fmt(Math.abs(r.net)) + '원 손해입니다.</b><br>' +
          (r.bepPrice ? '판매가를 <b>' + won(r.bepPrice) + '</b> 이상으로 올리거나, 원가·광고비를 ' + Core.fmt(Math.abs(r.net)) + '원 줄여야 본전이 됩니다.' : '원가나 광고비를 줄여야 본전이 됩니다.') +
          '</div></div>';
      } else if (r.ad > 0 && r.bepAd > 0 && r.ad / r.bepAd > 0.7) {
        alertHtml = '<div class="alert" data-t="warn"><span>⚠️</span><div>광고비가 손익분기 광고비(' + won(r.bepAd) + ')의 <b>' + Math.round(r.ad / r.bepAd * 100) + '%</b>입니다. 여기서 조금만 더 쓰면 적자로 돌아섭니다.</div></div>';
      } else if (r.margin < 10) {
        alertHtml = '<div class="alert" data-t="warn"><span>⚠️</span><div>마진율이 <b>' + Core.fmtRate(r.margin) + '%</b>입니다. 손익분기 ROAS가 ' + Math.round(r.bepRoas) + '%로 높은 편이니 광고를 늘리기 전에 가격을 먼저 점검하세요.</div></div>';
      }
    }
    $('r-alert').innerHTML = alertHtml;

    // 비용 구조
    var rows = [];
    rows.push(rowHtml('결제금액', r.customerShip ? '판매가 + 고객 배송비' : '무료배송', won(r.paid), 'total'));
    rows.push(rowHtml('원가', '매입가·제작비', '−' + won(r.cost), 'cost'));
    if (r.pack > 0) rows.push(rowHtml('포장·기타', '변동비', '−' + won(r.pack), 'cost'));
    rows.push(rowHtml('택배비', '판매자 부담', '−' + won(r.courier), 'ship'));
    r.feeParts.forEach(function (f) {
      rows.push(rowHtml(f.label, Core.fmtRate(f.rate) + '% · ' + won(f.base) + ' 기준', '−' + won(f.amount), 'fee'));
    });
    if (!r.feeParts.length) rows.push(rowHtml('수수료', '입력값 없음', '0원', 'fee'));
    rows.push(rowHtml('부가세', r.vatNote, r.vatPay < 0 ? '+' + won(Math.abs(r.vatPay)) + ' (환급)' : '−' + won(r.vatPay), 'vat'));
    if (r.ad > 0) rows.push(rowHtml('광고비', s.adMode === 'monthly' ? '월 광고비 ÷ 주문 수' : '건당', '−' + won(r.ad), 'ad'));
    rows.push(rowHtml('건당 순이익', '마진율 ' + Core.fmtRate(r.margin) + '%', (r.net < 0 ? '−' : '') + won(Math.abs(r.net)), 'net', r.net < 0));
    $('r-costs').innerHTML = rows.join('');

    // 손익분기 판매가 / 목표 마진 가격
    var strip = [];
    strip.push(stripHtml('손익분기 판매가', r.bepPrice ? won(r.bepPrice) : '계산 불가', '여기서부터 흑자', r.bepPrice));
    strip.push(stripHtml('목표 마진 ' + Core.fmt(num(s.targetMargin)) + '% 판매가', r.priceForTarget ? won(r.priceForTarget) : '계산 불가', '누르면 적용', r.priceForTarget));
    $('r-bep-strip').innerHTML = strip.join('');

    // 시뮬레이션
    $('r-rows').innerHTML = r.rows.map(function (row) {
      var cls = row.net < 0 ? 't-loss' : '';
      var beCls = (r.bepPrice && row.price >= r.bepPrice) ? 't-be' : cls;
      return '<tr data-price="' + row.price + '"' + (row.isCurrent ? ' data-current="1"' : '') + '>' +
        '<td>' + won(row.price) + '</td>' +
        '<td class="' + cls + '">' + signed(row.net) + '</td>' +
        '<td class="' + beCls + '">' + Core.fmtRate(row.margin) + '%</td>' +
        '<td>' + (row.bepRoas ? Math.round(row.bepRoas) + '%' : '—') + '</td>' +
        '</tr>';
    }).join('');

    $('r-sim-note').textContent = r.bepPrice
      ? '손익분기 판매가는 ' + won(r.bepPrice) + '입니다. 이보다 낮으면 광고비 0원에서도 손해입니다.'
      : '광고비·원가·배송 조건은 그대로 두고 판매가만 바꾼 결과입니다.';

    $('m-fee-note').textContent = '실효 ' + Core.fmtRate(r.feeRate) + '%';
    $('m-fee-note').style.color = r.feeRate > 12 ? 'var(--danger)' : '';
    $('m-vat-note').textContent = r.vatPay > 0
      ? '−' + Core.fmt(r.vatPay) + '원'
      : (r.vatPay < 0 ? '+' + Core.fmt(Math.abs(r.vatPay)) + '원' : '해당 없음');
    $('m-vat-hint').textContent = s.vatType === 'general'
      ? '일반과세는 매출세액에서 매입세액을 뺀 금액을 냅니다. 원가·배송비·광고비가 부가세 포함(세금계산서 발급)이라고 가정합니다.'
      : (s.vatType === 'simple'
        ? '간이과세는 매출 × 업종 부가율 × 10%를 냅니다. 매입세액 공제가 없어 마진이 낮은 상품은 일반과세보다 손해일 수 있습니다.'
        : '면세 사업자는 부가세를 내지 않습니다.');
  }

  function rowHtml(name, sub, amt, key, red) {
    var color = key === 'fee' ? BAR_COLORS.fee : key === 'vat' ? BAR_COLORS.vat : key === 'ship' ? BAR_COLORS.ship : key === 'ad' ? BAR_COLORS.ad : key === 'cost' ? BAR_COLORS.cost : BAR_COLORS.net;
    var cls = key === 'net' ? 'cost-row total' : 'cost-row';
    return '<div class="' + cls + '">' +
      '<span class="c-name">' + (key === 'net' ? '' : '<i style="background:' + color + '"></i>') +
      esc(name) + (sub ? ' <span class="dim">' + esc(sub) + '</span>' : '') + '</span>' +
      '<span class="c-amt' + (red ? ' neg' : '') + '">' + esc(amt) + '</span></div>';
  }

  function stripHtml(label, value, sub, price) {
    var attr = price ? ' role="button" tabindex="0" data-apply-price="' + price + '" style="cursor:pointer"' : '';
    return '<div class="kpi" ' + attr + '><div class="k-label">' + esc(label) + '</div>' +
      '<div class="k-value" style="font-size:16px">' + esc(value) + '</div>' +
      '<div class="k-note">' + esc(sub) + '</div></div>';
  }

  function bindMargin() {
    MARGIN_TEXT.forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) return;
      var dec = DEC_KEYS.indexOf(pair[1]) >= 0;
      attachNumber(el, dec);
      el.addEventListener('input', function () {
        STATE.margin[pair[1]] = num(el.value);
        renderMargin();
        saveSoon();
        trackOnce('margin_calculate', { channel: STATE.margin.channel });
      });
    });

    ['m-shipcust', 'm-shipcust2'].forEach(function (id) {
      var el = $(id);
      attachNumber(el, false);
      el.addEventListener('input', function () {
        STATE.margin.shipToCustomer = num(el.value);
        renderMargin();
        saveSoon();
        trackOnce('margin_calculate', { channel: STATE.margin.channel });
      });
    });

    $('m-payfee').addEventListener('change', function () {
      STATE.margin.coupangPayFee = this.checked;
      renderMargin(); saveSoon();
    });

    ['shipmode', 'channel', 'salepath', 'vattype', 'admode'].forEach(function (name) {
      $$('input[name="' + name + '"]').forEach(function (input) {
        input.addEventListener('change', function () {
          STATE.margin[name === 'shipmode' ? 'shipMode' : name === 'channel' ? 'channel' : name === 'salepath' ? 'salePath' : name === 'vattype' ? 'vatType' : 'adMode'] = input.value;
          // 배송비 입력칸 동기화
          if (name === 'shipmode' && input.value === 'conditional') {
            $('m-shipcust2').value = Core.fmt(STATE.margin.shipToCustomer);
          }
          if (name === 'shipmode' && input.value === 'paid') {
            $('m-shipcust').value = Core.fmt(STATE.margin.shipToCustomer);
          }
          syncConditionalBlocks();
          renderMargin(); saveSoon();
        });
      });
    });

    $('m-npay').addEventListener('change', function () { STATE.margin.npayTier = this.value; renderMargin(); saveSoon(); });
    $('m-cat').addEventListener('change', function () { STATE.margin.coupangCategory = this.value; renderMargin(); saveSoon(); });
    $('m-simplerate').addEventListener('change', function () { STATE.margin.simpleRate = num(this.value); renderMargin(); saveSoon(); });

    $('m-demo').addEventListener('click', function () {
      STATE.margin = Core.defaults();
      writeMarginInputs();
      renderMargin();
      save();
      toast('예시 값을 넣었습니다.');
      trackOnce('margin_calculate', { channel: STATE.margin.channel });
    });

    $('m-reset').addEventListener('click', function () {
      STATE.margin = Core.normalize({ price: 0, cost: 0, packCost: 0, courierCost: 0, shipToCustomer: 0, adPerUnit: 0, adMonthly: 0 });
      writeMarginInputs();
      renderMargin();
      save();
      toast('입력값을 지웠습니다.');
    });

    $('r-rows').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-price]');
      if (!tr) return;
      applyPrice(num(tr.getAttribute('data-price')));
    });

    $('r-bep-strip').addEventListener('click', function (e) {
      var el = e.target.closest('[data-apply-price]');
      if (el) applyPrice(num(el.getAttribute('data-apply-price')));
    });
    $('r-bep-strip').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var el = e.target.closest('[data-apply-price]');
      if (el) { e.preventDefault(); applyPrice(num(el.getAttribute('data-apply-price'))); }
    });
  }

  function applyPrice(price) {
    if (!price) return;
    STATE.margin.price = price;
    $('m-price').value = Core.fmt(price);
    renderMargin();
    save();
    toast(won(price) + '으로 계산했습니다.');
  }

  /* =============================== NAMES =============================== */

  var NAME_FIELDS = [
    ['n-main', 'main'], ['n-subs', 'subs'], ['n-brand', 'brand'],
    ['n-model', 'model'], ['n-type', 'type'], ['n-specs', 'specs'], ['n-target', 'target']
  ];

  function writeNameInputs() {
    NAME_FIELDS.forEach(function (p) { var el = $(p[0]); if (el) el.value = STATE.name[p[1]] || ''; });
  }

  function renderNames() {
    var data = STATE.name;
    var res = Core.buildNames(data);
    var issues = (res.issues || []).map(issueHtml).join('');

    if (!res.ok) {
      $('n-issues').innerHTML = issues;
      $('n-results').innerHTML = '<div class="result-empty" style="padding:34px 12px"><div style="font-size:24px">🏷️</div><div>' + esc(res.message) + '</div></div>';
      $('n-summary').textContent = '—';
      $('n-kw').innerHTML = '<span class="hint">메인 키워드를 입력해 주세요.</span>';
      return;
    }

    $('n-issues').innerHTML = issues ? '<div class="card" style="margin-bottom:16px"><div class="alert" data-t="warn" style="margin:0 0 10px"><span>⚠️</span><div>입력값에서 고쳐야 할 것이 있습니다. 아래 조합에는 자동으로 반영했습니다.</div></div><div class="issue-list" style="margin-bottom:0">' + issues + '</div></div>' : '';

    var best = res.variants[0];
    $('n-summary').textContent = res.variants.length + '개 조합 · 권장 ' + (best ? best.length + '자' : '—');

    $('n-results').innerHTML = '<div class="name-list">' + res.variants.map(function (v, i) {
      var level = v.checks.some(function (c) { return c.level === 'danger'; }) ? 'danger'
        : v.checks.some(function (c) { return c.level === 'warn'; }) ? 'warn'
          : (v.length <= 50 ? 'good' : 'warn');
      var shown = v.checks.filter(function (c) {
        return c.level !== 'info' && !(c.level === 'good' && v.rank !== 1);
      }).slice(0, 3);
      var key = 'name' + i;
      registerCopy(key, v.text);
      return '<div class="name-item" data-best="' + (v.rank === 1 ? '1' : '0') + '">' +
        '<div class="name-top">' +
        '<span class="name-rank">' + v.rank + '</span>' +
        '<span class="name-label">' + esc(v.label) + '<span class="desc">' + esc(v.desc) + '</span></span>' +
        '<span class="name-actions"><button class="btn btn-ghost btn-sm" data-copy-key="' + key + '" type="button">복사</button></span>' +
        '</div>' +
        '<div class="name-text">' + esc(v.text) + '</div>' +
        '<div class="name-meta"><span class="cnt" data-t="' + level + '">' + v.length + '자</span>' +
        (v.rank === 1 ? '<span class="cnt" data-t="good">추천</span>' : '') +
        (v.dropped.length ? '<span class="cnt" data-t="warn">50자 맞춤 ' + v.dropped.length + '개 제외</span>' : '') +
        '</div>' +
        '<div class="name-checks">' + shown.map(function (c) {
          return '<span class="chk" data-l="' + c.level + '"><span class="m">' + mark(c.level) + '</span>' + esc(c.text) + '</span>';
        }).join('') + '</div>' +
        '</div>';
    }).join('') + '</div>';

    var k = res.keywords;
    var kw = [];
    function add(label, val) { if (val) kw.push('<span class="kw"><span>' + label + '</span>' + esc(val) + '</span>'); }
    add('메인', k.main);
    k.subs.forEach(function (s) { add('서브', s); });
    add('브랜드', k.brand);
    add('모델', k.model);
    add('유형', k.type);
    k.specs.forEach(function (s) { add('스펙', s); });
    add('타깃', k.target);
    $('n-kw').innerHTML = kw.length ? kw.join('') : '<span class="hint">입력하면 사용할 단어만 정리해 보여 줍니다.</span>';

    var kwText = [k.main].concat(k.subs, [k.brand, k.model, k.type], k.specs, [k.target]).filter(Boolean).join(', ');
    registerCopy('namekw', kwText);
  }

  function mark(level) {
    if (level === 'danger') return '✕';
    if (level === 'warn') return '!';
    if (level === 'good') return '✓';
    return '·';
  }
  function issueHtml(x) {
    return '<div class="issue" data-l="' + x.level + '"><span class="m">' + mark(x.level) + '</span><span>' + esc(x.text) + '</span></div>';
  }

  function bindNames() {
    NAME_FIELDS.forEach(function (p) {
      var el = $(p[0]);
      if (!el) return;
      el.addEventListener('input', function () {
        STATE.name[p[1]] = el.value;
        renderNames();
        saveSoon();
        if (String(STATE.name.main || '').trim()) trackOnce('seo_check', {});
      });
    });
    $('n-demo').addEventListener('click', function () {
      STATE.name = { main: '무선 핸디 청소기', subs: '차량용, 원룸, 미니', brand: '클린업', model: 'CU-200', type: '핸디청소기', specs: '12000Pa, 1.2kg, 화이트', target: '1인 가구' };
      writeNameInputs(); renderNames(); save(); toast('예시 키워드를 넣었습니다.');
      trackOnce('seo_check', {});
    });
    $('n-reset').addEventListener('click', function () {
      STATE.name = Object.assign({}, NAME_BLANK);
      writeNameInputs(); renderNames(); save(); toast('입력값을 지웠습니다.');
    });
    $('n-copy-kw').addEventListener('click', function () {
      copyText(copyStore['namekw'] || '');
    });
  }

  /* =============================== COPY =============================== */

  var COPY_FIELDS = [
    ['c-product', 'product'], ['c-target', 'target'], ['c-b1', 'b1'],
    ['c-b2', 'b2'], ['c-b3', 'b3'], ['c-situations', 'situations']
  ];

  function writeCopyInputs() {
    COPY_FIELDS.forEach(function (p) { var el = $(p[0]); if (el) el.value = STATE.copy[p[1]] || ''; });
    $('c-band').value = STATE.copy.priceBand || 'b2';
    setRadio('tone', STATE.copy.tone || 'friendly');
  }

  function block(key, no, title, body, copyValue) {
    registerCopy(key, copyValue || stripTags(body));
    return '<div class="copy-block">' +
      '<div class="cb-head"><span class="cb-no">' + no + '</span><span class="cb-title">' + esc(title) + '</span>' +
      '<button class="btn btn-quiet btn-sm cb-copy" data-copy-key="' + key + '" type="button">복사</button></div>' +
      '<div class="cb-body">' + body + '</div></div>';
  }
  function stripTags(html) {
    return String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  }

  var lastCopyResult = null;

  function renderCopy() {
    var r = Core.buildCopy(STATE.copy);
    if (!r.ok) {
      lastCopyResult = null;
      $('c-output').innerHTML = '<div class="card"><div class="result-empty"><div style="font-size:26px">✍️</div><div>' + esc(r.message) + '</div></div></div>';
      return;
    }
    lastCopyResult = r;

    var headlineBody = r.headlineOptions.map(function (h, i) {
      return '<span class="line"><span class="muted">' + (i + 1) + '.</span> <span class="hl">' + esc(h) + '</span></span>';
    }).join('');
    var problemBody = '<span class="line" style="font-weight:800;color:var(--ink)">' + esc(r.problem.title) + '</span>' +
      '<span class="line muted">' + esc(r.problem.intro) + '</span>' +
      '<ul>' + r.problem.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
      '<span class="line" style="margin-top:6px">' + esc(r.problem.close) + '</span>';
    var solutionBody = '<span class="line" style="font-weight:800;color:var(--ink)">' + esc(r.solution.title) + '</span>' +
      r.solution.paragraphs.map(function (p) { return '<span class="line">' + esc(p) + '</span>'; }).join('');
    var benefitBody = '<div class="benefit-cards">' + r.benefits.map(function (b) {
      return '<div class="benefit-card"><span class="bn">' + b.no + '</span><div><div class="bt">' + esc(b.title) + '</div><div class="bd">' + esc(b.body) + '</div></div></div>';
    }).join('') + '</div>';
    var sceneBody = '<ul>' + r.scenes.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>';
    var specBody = '<div style="display:grid;gap:5px">' + r.specs.map(function (row) {
      return '<div style="display:flex;gap:10px;font-size:13px"><span style="min-width:82px;color:var(--ink-4);font-weight:650">' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('') + '</div>';
    var faqBody = r.faq.map(function (f) {
      return '<div style="margin-bottom:8px"><span class="line" style="font-weight:750;color:var(--ink)">Q. ' + esc(f.q) + '</span><span class="line muted">A. ' + esc(f.a) + '</span></div>';
    }).join('');
    var ctaBody = '<span class="line hl">' + esc(r.cta.headline) + '</span><span class="line">' + esc(r.cta.sub) + '</span>' +
      '<span class="line" style="margin-top:8px"><span style="display:inline-block;background:var(--ink);color:#fff;font-weight:750;font-size:13px;padding:7px 14px;border-radius:9px">' + esc(r.cta.button) + '</span></span>';

    var html = '<div class="card">' +
      '<div class="card-head"><span class="card-title">상세페이지 기획안</span><span class="card-sub">' +
      esc((Core.TONES.filter(function (t) { return t.id === r.tone; })[0] || {}).label || '') + ' · ' + esc(r.band.label) + '</span></div>' +
      block('c-head', '1', '후킹 헤드라인 3안', headlineBody, r.headlineOptions.map(function (h, i) { return (i + 1) + '. ' + h; }).join('\n')) +
      block('c-sub', '2', '서브카피', '<span class="line">' + esc(r.subcopy) + '</span>', r.subcopy) +
      block('c-problem', '3', '문제 공감', problemBody, r.problem.title + '\n' + r.problem.intro + '\n' + r.problem.bullets.map(function (b) { return '· ' + b; }).join('\n') + '\n' + r.problem.close) +
      block('c-solution', '4', '해결책', solutionBody, r.solution.title + '\n' + r.solution.paragraphs.join('\n')) +
      block('c-benefit', '5', '핵심 장점', benefitBody, r.benefits.map(function (b) { return '[' + b.no + '] ' + b.title + '\n' + b.body; }).join('\n\n')) +
      block('c-scene', '6', '사용 시나리오', sceneBody, r.scenes.map(function (s) { return '· ' + s; }).join('\n')) +
      block('c-spec', '7', '상품 정보', specBody, r.specs.map(function (row) { return row[0] + ': ' + row[1]; }).join('\n')) +
      block('c-faq', '8', 'FAQ', faqBody, r.faq.map(function (f) { return 'Q. ' + f.q + '\nA. ' + f.a; }).join('\n\n')) +
      block('c-cta', '9', '구매 유도', ctaBody, r.cta.headline + '\n' + r.cta.sub + '\n[버튼] ' + r.cta.button) +
      proSection(r) +
      '</div>';

    $('c-output').innerHTML = html;
  }

  function proSection(r) {
    var locked = !STATE.pro;
    var head = '<div class="card-head" style="margin-bottom:10px"><span class="card-title">Pro 확장 세트</span>' +
      (locked ? '<span class="cnt" data-t="warn">Pro 전용</span>' : '<span class="cnt" data-t="good">열림</span>') + '</div>';
    var lim = locked ? 4 : 99;
    var grid = '<div class="copy-grid two">' +
      '<div class="copy-block"><div class="cb-head"><span class="cb-no">10</span><span class="cb-title">헤드라인 10안</span></div>' +
      '<div class="cb-body"><ul>' + r.pro.headlines10.slice(0, lim).map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></div></div>' +
      '<div class="copy-block"><div class="cb-head"><span class="cb-no">11</span><span class="cb-title">광고 카피 5세트</span></div>' +
      '<div class="cb-body"><ul>' + r.pro.adCopy.slice(0, locked ? 3 : 99).map(function (a) {
        return '<li><span class="qty">' + esc(a.title) + '</span> <span class="opt">(' + a.title.length + '자)</span><br><span class="muted">' + esc(a.desc) + ' (' + a.desc.length + '자)</span></li>';
      }).join('') + '</ul></div></div>' +
      '<div class="copy-block"><div class="cb-head"><span class="cb-no">12</span><span class="cb-title">이미지 컷 12장 구성</span></div>' +
      '<div class="cb-body"><ul>' + r.pro.imageCuts.slice(0, lim).map(function (c) { return '<li><span class="qty">' + c.no + '. ' + esc(c.title) + '</span> — <span class="muted">' + esc(c.guide) + '</span></li>'; }).join('') + '</ul></div></div>' +
      '<div class="copy-block"><div class="cb-head"><span class="cb-no">13</span><span class="cb-title">문자 템플릿</span></div>' +
      '<div class="cb-body"><ul>' + r.pro.sms.map(function (s) { return '<li><span class="qty">' + esc(s.title) + '</span><br><span class="muted">' + esc(s.body) + '</span></li>'; }).join('') + '</ul></div></div>' +
      '</div>';

    if (!locked) {
      return '<div style="margin-top:16px">' + head + grid + '</div>';
    }
    return '<div class="locked" style="margin-top:16px">' +
      '<div class="locked-body" aria-hidden="true">' + grid + '</div>' +
      '<div class="lock-overlay"><div>' +
      '<span class="lk-badge">PRO</span>' +
      '<div class="lk-t">헤드라인 10안 · 광고 카피 · 이미지 컷 12장 · 문자 템플릿</div>' +
      '<div class="lk-s">지금 기획안과 같은 상품 정보로 자동 생성됩니다.</div>' +
      '<button class="btn btn-primary btn-sm" data-open-pro type="button">Pro로 열기</button>' +
      '</div></div></div>';
  }

  function bindCopy() {
    COPY_FIELDS.forEach(function (p) {
      var el = $(p[0]);
      if (!el) return;
      el.addEventListener('input', function () {
        STATE.copy[p[1]] = el.value;
        renderCopy();
        saveSoon();
        if (String(STATE.copy.product || '').trim()) trackOnce('copy_generate', { tone: STATE.copy.tone || 'friendly' });
      });
    });
    $('c-band').addEventListener('change', function () { STATE.copy.priceBand = this.value; renderCopy(); saveSoon(); });
    $$('input[name="tone"]').forEach(function (input) {
      input.addEventListener('change', function () {
        STATE.copy.tone = input.value;
        renderCopy();
        saveSoon();
        if (String(STATE.copy.product || '').trim()) trackOnce('copy_generate', { tone: STATE.copy.tone });
      });
    });

    $('c-demo').addEventListener('click', function () {
      STATE.copy = { product: '클린업 무선 핸디 청소기 CU-200', target: '혼자 사는 20대 직장인', b1: '1.2kg 초경량', b2: '15분 충전으로 40분 사용', b3: '헤파필터 탑재', situations: '출근 전 5분, 주말 대청소, 캠핑', priceBand: 'b2', tone: 'trust' };
      writeCopyInputs(); renderCopy(); save(); toast('예시 상품으로 채웠습니다.');
      trackOnce('copy_generate', { tone: STATE.copy.tone });
    });
    $('c-reset').addEventListener('click', function () {
      STATE.copy = Object.assign({}, COPY_BLANK);
      writeCopyInputs(); renderCopy(); save(); toast('입력값을 지웠습니다.');
    });

    $('c-copy-all').addEventListener('click', function () {
      if (!lastCopyResult) { toast('먼저 상품명을 입력해 주세요.'); return; }
      copyText(Core.copyToText(lastCopyResult));
    });
    $('c-download').addEventListener('click', function () {
      if (!lastCopyResult) { toast('먼저 상품명을 입력해 주세요.'); return; }
      var name = (lastCopyResult.product || '상품').replace(/[\\\/:*?"<>|]/g, '').slice(0, 40);
      download(name + ' 상세페이지 기획안.txt', Core.copyToText(lastCopyResult));
      toast('파일로 저장했습니다.');
    });
  }

  /* =============================== modal / global =============================== */

  function openPro(source) {
    // 어느 위치의 Pro 버튼을 눌렀는지 GA4로 보냅니다(결제 링크 유무 포함).
    track('pro_cta_click', { cta_source: source || 'other', checkout_link: !!CONFIG.proUrl });
    if (CONFIG.proUrl) {
      window.open(CONFIG.proUrl, '_blank', 'noopener');
      return;
    }
    $('pro-modal').hidden = false;
    setTimeout(function () { $('pro-code').focus(); }, 30);
  }

  // Pro 버튼이 어느 영역에 있는지 구분합니다.
  function proSource(el) {
    if (el.closest('.lock-overlay')) return 'locked_overlay';
    if (el.closest('.pro-band')) return 'pro_band';
    if (el.closest('.site-header')) return 'header';
    return 'other';
  }

  var INFO = {
    terms: '이용약관은 결제 연동과 함께 게시할 예정입니다. 현재는 무료 기능만 제공하며, 계산 결과는 참고용 추정치입니다.',
    privacy: '입력값(판매가·원가·상품명 등)은 사용자의 브라우저(localStorage)에만 저장되고 서버로 전송되지 않습니다. 브라우저 저장소를 지우면 입력값도 함께 삭제됩니다. 방문 통계는 Google Analytics로 수집하며, 이때 쿠키가 사용됩니다. Google의 데이터 처리 방식은 policies.google.com/technologies/partner-sites 에서 확인할 수 있습니다.',
    contact: '문의 채널은 결제 연동과 함께 열 예정입니다. 그동안은 사용 중 불편한 점을 메모해 두시면 반영하겠습니다.'
  };

  function bindGlobal() {
    $$('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { selectTab(b.getAttribute('data-tab')); });
    });

    document.addEventListener('click', function (e) {
      var copyEl = e.target.closest('[data-copy-key]');
      if (copyEl) {
        var key = copyEl.getAttribute('data-copy-key');
        if (copyStore[key]) copyText(copyStore[key]);
        return;
      }
      if (e.target.closest('[data-open-pro]')) { openPro(proSource(e.target.closest('[data-open-pro]'))); return; }
      if (e.target.closest('[data-close-modal]')) { closeModals(); return; }
      var infoBtn = e.target.closest('[data-open-info]');
      if (infoBtn) {
        var k = infoBtn.getAttribute('data-open-info');
        $('info-title').textContent = k === 'terms' ? '이용약관' : k === 'privacy' ? '개인정보처리방침' : '문의';
        $('info-body').textContent = INFO[k] || '';
        $('info-modal').hidden = false;
      }
    });

    $$('.modal-backdrop').forEach(function (bd) {
      bd.addEventListener('click', function (e) { if (e.target === bd) closeModals(); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeModals();
    });

    $('pro-code-btn').addEventListener('click', function () {
      var code = ($('pro-code').value || '').trim().toUpperCase();
      if (CONFIG.proCodes.indexOf(code) >= 0) {
        // 코드 값 자체는 전송하지 않고 성공 여부만 보냅니다.
        track('pro_code_submit', { result: 'success' });
        STATE.pro = true;
        save();
        closeModals();
        renderCopy();
        toast('Pro가 열렸습니다. 확장 세트를 확인하세요.');
      } else {
        track('pro_code_submit', { result: 'fail', code_provided: !!code });
        $('pro-code-msg').textContent = '코드가 맞지 않습니다. 결제 후 받은 코드를 다시 확인해 주세요.';
        $('pro-code-msg').style.color = 'var(--danger)';
      }
    });

    $('pro-code').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') $('pro-code-btn').click();
    });
  }

  function closeModals() {
    $$('.modal-backdrop').forEach(function (bd) { bd.hidden = true; });
  }

  /* =============================== init =============================== */

  function init() {
    fillSelects();
    load();

    writeMarginInputs();
    writeNameInputs();
    writeCopyInputs();
    bindMargin();
    bindNames();
    bindCopy();
    bindGlobal();

    renderMargin();
    renderNames();
    renderCopy();

    var tab = (location.hash || '').replace('#', '');
    if (['margin', 'name', 'copy'].indexOf(tab) >= 0) selectTab(tab, true);
    else selectTab('margin', true);

    $('footer-note').textContent = '수수료 기준 ' + CONFIG.feeBasisDate + ' 확인 · 정확한 금액은 판매자센터에서 확인하세요.';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
