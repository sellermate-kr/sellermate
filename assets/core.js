/* =========================================================================
   셀러메이트(SellerMate) · core.js
   UI와 무관한 순수 로직만 담습니다. (계산 / 상품명 조합 / 카피 생성)
   브라우저에서는 window.SellerCore 로, 테스트에서는 module.exports 로 노출됩니다.
   기준일: 2026-12 수수료 고시 확인값
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SellerCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------
     1. 수수료 데이터
     ------------------------------------------------------------------ */

  // 네이버페이(Npay) 주문관리 수수료 · 2025-10-01 결제분부터, 부가세 포함
  var NPAY_TIERS = [
    { id: 'micro', label: '영세 (연매출 3억 이하)', short: '영세', rate: 1.947 },
    { id: 'small1', label: '중소1 (3억 ~ 5억)', short: '중소1', rate: 2.563 },
    { id: 'small2', label: '중소2 (5억 ~ 10억)', short: '중소2', rate: 2.728 },
    { id: 'small3', label: '중소3 (10억 ~ 30억)', short: '중소3', rate: 3.003 },
    { id: 'normal', label: '일반 · 신규 사업자 (30억 초과 / 이력 없음)', short: '일반', rate: 3.63 }
  ];

  // 판매수수료 · 정산 시 실제 차감되는 부가세 포함 요율 (공지 표기는 2.73% / 0.91%)
  var SALE_FEE = {
    smartstore: { naver: 3, marketing: 1, label: '스마트스토어' },
    brandstore: { naver: 4, marketing: 2, label: '브랜드스토어' }
  };

  // 쿠팡 마켓플레이스 카테고리 대표 판매수수료 (부가세 별도 · 공식 요율표 기준)
  // 공식 요율표는 "결제수수료를 이중 부과하지 않는다"고 안내합니다. 정산 명세서에 결제수수료가 따로 찍히면 화면에서 켜세요.
  var COUPANG_CATEGORIES = [
    { id: 'digital', label: '가전 · 디지털 (기본)', rate: 7.8 },
    { id: 'bigappliance', label: '대형가전 (냉장고 · 세탁기 · TV)', rate: 5.8 },
    { id: 'computer', label: '컴퓨터 · 주변기기', rate: 5 },
    { id: 'av', label: '음향 · 카메라', rate: 7.8 },
    { id: 'living', label: '생활용품', rate: 7.8 },
    { id: 'health', label: '헬스 · 건강식품', rate: 7.8 },
    { id: 'beauty', label: '뷰티', rate: 9.6 },
    { id: 'baby', label: '출산 · 유아동', rate: 10 },
    { id: 'car', label: '자동차용품', rate: 10 },
    { id: 'fashion', label: '패션의류 · 잡화', rate: 10.5 },
    { id: 'food', label: '식품', rate: 10.6 },
    { id: 'book', label: '도서 · 음반', rate: 10.8 },
    { id: 'hobby', label: '문구 · 완구 · 취미', rate: 10.8 },
    { id: 'sports', label: '스포츠 · 레저', rate: 10.8 },
    { id: 'kitchen', label: '주방용품', rate: 10.8 },
    { id: 'interior', label: '가구 · 홈인테리어', rate: 10.8 },
    { id: 'pet', label: '반려동물용품', rate: 10.8 }
  ];

  var COUPANG_PAY_RATE = 2.9; // 정산 명세서에 결제수수료가 따로 표기되는 경우 (부가세 별도)

  // 간이과세자 업종별 부가율 (부가세 = 매출 × 부가율 × 10%)
  var SIMPLE_RATES = [
    { id: 'retail', label: '소매업 · 재생용 재료 수집 및 판매업', rate: 15 },
    { id: 'manufacture', label: '제조업 · 농림어업 · 광업', rate: 20 },
    { id: 'restaurant', label: '음식점업 · 숙박업', rate: 25 },
    { id: 'service', label: '서비스업 · 부동산매매업', rate: 30 },
    { id: 'rental', label: '부동산임대업 · 과세유흥장소', rate: 40 }
  ];

  // 네이버 쇼핑 상품명 가이드 · 홍보성 수식어 및 입력 금지 표현
  var BANNED_WORDS = [
    { word: '무료배송', level: 'danger', why: '배송·혜택 문구는 상품명에서 감점 요소입니다. 「이벤트」 항목으로 옮기세요.' },
    { word: '배송비', level: 'danger', why: '배송 조건은 상품명이 아니라 배송 설정에서 입력합니다.' },
    { word: '당일발송', level: 'danger', why: '배송 문구는 상품명 감점 요소입니다.' },
    { word: '즉시할인', level: 'danger', why: '할인 문구는 상품명에 넣지 않습니다.' },
    { word: '할인', level: 'warn', why: '할인·가격 문구는 상품명 대신 혜택 항목에 넣으세요.' },
    { word: '세일', level: 'warn', why: '판매 조건 문구는 상품명에 쓰지 않습니다.' },
    { word: '특가', level: 'danger', why: '가격 홍보 문구는 상품명 감점 요소입니다.' },
    { word: '최저가', level: 'danger', why: '근거 없는 최상급 표현은 표시광고법 위반 위험이 있습니다.' },
    { word: '쿠폰', level: 'danger', why: '쿠폰·혜택 문구는 상품명이 아닌 쿠폰 설정으로 넣으세요.' },
    { word: '적립', level: 'warn', why: '적립 문구는 상품명에 넣지 않습니다.' },
    { word: '사은품', level: 'warn', why: '증정·사은품 문구는 상품명 대신 상세페이지로 안내하세요.' },
    { word: '증정', level: 'warn', why: '증정 문구는 상품명 대신 상세페이지로 안내하세요.' },
    { word: '1+1', level: 'danger', why: '수량 혜택 문구는 상품명에 넣지 않습니다.' },
    { word: '이벤트', level: 'danger', why: '이벤트 문구는 상품명이 아니라 「이벤트」 항목에 입력합니다.' },
    { word: '한정', level: 'warn', why: '한정 판매 문구는 홍보성 수식어로 감점될 수 있습니다.' },
    { word: '선착순', level: 'danger', why: '홍보성 문구는 상품명에서 감점 요소입니다.' },
    { word: '품절', level: 'danger', why: '재고 상태는 상품명에 쓰지 않습니다.' },
    { word: '재입고', level: 'danger', why: '재고·판매 상태 문구는 상품명에 쓰지 않습니다.' },
    { word: '주문폭주', level: 'danger', why: '홍보성 수식어는 감점 요소입니다.' },
    { word: '긴급모객', level: 'danger', why: '홍보성 수식어는 감점 요소입니다.' },
    { word: '공짜', level: 'danger', why: '혜택 문구·비속어는 상품명에 쓰지 않습니다.' },
    { word: '떡처리', level: 'danger', why: '판매 조건 문구는 상품명에 쓰지 않습니다.' },
    { word: '1위', level: 'danger', why: '근거 없는 순위 표현은 표시광고법 위반 위험이 있습니다.' },
    { word: 'MD추천', level: 'warn', why: '홍보성 수식어는 감점될 수 있습니다.' },
    { word: '추천', level: 'warn', why: '홍보성 수식어는 감점될 수 있습니다.' },
    { word: '인기', level: 'warn', why: '홍보성 수식어는 감점될 수 있습니다.' },
    { word: '가성비', level: 'warn', why: '홍보성 수식어는 감점될 수 있습니다.' },
    { word: '최고', level: 'warn', why: '최상급 표현은 근거가 없으면 문제가 됩니다.' },
    { word: '베스트', level: 'warn', why: '최상급 표현은 근거가 없으면 문제가 됩니다.' },
    { word: '신상품', level: 'warn', why: '상품 상태 문구는 상품명에서 감점될 수 있습니다.' },
    { word: '공식', level: 'warn', why: '공식 판매처 표기는 상품명보다 판매자 정보로 안내하세요.' },
    { word: '정품', level: 'warn', why: '정품 표시는 상품명보다 상세페이지에서 안내하는 편이 좋습니다.' },
    { word: '명품', level: 'warn', why: '명품 표현은 상품 모델을 지칭할 때만 허용됩니다.' },
    { word: '저렴', level: 'warn', why: '가격 홍보 문구는 상품명에 쓰지 않습니다.' },
    { word: '상담', level: 'warn', why: '상담·문의 문구는 상품명에 쓰지 않습니다.' },
    { word: '문의', level: 'warn', why: '상담·문의 문구는 상품명에 쓰지 않습니다.' },
    { word: '구매불가', level: 'danger', why: '판매 상태 문구는 상품명에 쓰지 않습니다.' }
  ];

  var ALLOWED_SPECIAL = ['(', ')', '-', '·', '[', ']', '/', '&', '+', ',', '~', '.', '%'];

  /* ------------------------------------------------------------------
     2. 유틸
     ------------------------------------------------------------------ */

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function roundTo(n, unit) {
    unit = unit || 1;
    return Math.round(n / unit) * unit;
  }

  function ceilTo(n, unit) {
    unit = unit || 1;
    return Math.ceil(n / unit) * unit;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function fmt(n) {
    var x = Math.round(num(n));
    return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fmtRate(n) {
    var x = Math.round(num(n) * 100) / 100;
    return String(x);
  }

  function won(n) {
    return fmt(n) + '원';
  }

  // 받침 유무로 조사 선택: josa('청소기', ['을', '를'])
  var DIGIT_READING = ['영', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];

  function hasBatchim(word) {
    var s = String(word || '').trim();
    if (!s) return false;
    var ch = s.charAt(s.length - 1);
    var code = ch.charCodeAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 !== 0;
    if (/[0-9]/.test(ch)) {
      var r = DIGIT_READING[parseInt(ch, 10)];
      return ((r.charCodeAt(0) - 0xAC00) % 28) !== 0;
    }
    if (ch === '%') return true; // 퍼센트 → 트
    if (/[a-zA-Z]/.test(ch)) return !/[aeiouAEIOU]$/.test(ch);
    return false;
  }

  function josa(word, pair) {
    var withB = pair[0];
    var withoutB = pair[1];
    return String(word || '') + (hasBatchim(word) ? withB : withoutB);
  }

  // '으로/로' 는 ㄹ 받침이면 '로'
  function josaRo(word) {
    var s = String(word || '').trim();
    if (!s) return '';
    var ch = s.charAt(s.length - 1);
    var code = ch.charCodeAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) {
      var jong = (code - 0xAC00) % 28;
      if (jong === 0 || jong === 8) return s + '로';
      return s + '으로';
    }
    return s + '로';
  }

  /* ------------------------------------------------------------------
     3. 실마진 계산
     ------------------------------------------------------------------ */

  function defaults() {
    return {
      // 판매
      price: 29900,
      cost: 12000,
      packCost: 400,
      shipMode: 'free', // free | paid | conditional
      courierCost: 3000,
      shipToCustomer: 3000,
      shipThreshold: 30000,
      // 채널
      channel: 'smartstore', // smartstore | brandstore | coupang | custom
      npayTier: 'normal',
      salePath: 'naver', // naver | marketing
      extraFee: 0,
      coupangCategory: 'living',
      coupangPayFee: false,
      customRateProduct: 5,
      customRatePaid: 0,
      // 부가세
      vatType: 'general', // general | simple | exempt
      simpleRate: 15,
      // 광고
      adMode: 'unit', // unit | monthly
      adPerUnit: 2500,
      adMonthly: 300000,
      adOrders: 100,
      targetMargin: 15
    };
  }

  function normalize(input) {
    var d = defaults();
    var o = {};
    for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) o[k] = d[k];
    if (input) for (var j in input) if (Object.prototype.hasOwnProperty.call(input, j)) o[j] = input[j];
    // 숫자 필드 강제
    ['price', 'cost', 'packCost', 'courierCost', 'shipToCustomer', 'shipThreshold',
      'extraFee', 'customRateProduct', 'customRatePaid', 'simpleRate',
      'adPerUnit', 'adMonthly', 'adOrders', 'targetMargin'].forEach(function (k) {
      o[k] = Math.max(0, num(o[k]));
    });
    return o;
  }

  function adCostOf(input) {
    if (input.adMode === 'monthly') {
      var orders = num(input.adOrders);
      if (orders <= 0) return 0;
      return num(input.adMonthly) / orders;
    }
    return num(input.adPerUnit);
  }

  // 특정 판매가에서의 손익 상세
  function computeAt(input, price) {
    var i = normalize(input);
    var p = Math.max(0, num(price));
    var cost = i.cost;
    var pack = i.packCost;
    var courier = i.courierCost;
    var ad = adCostOf(i);

    var customerShip = 0;
    if (i.shipMode === 'paid') customerShip = i.shipToCustomer;
    else if (i.shipMode === 'conditional') customerShip = (p >= i.shipThreshold) ? 0 : i.shipToCustomer;

    var paid = p + customerShip; // 고객 결제금액

    // ---- 수수료 ----
    var parts = [];
    if (i.channel === 'smartstore' || i.channel === 'brandstore') {
      var tier = NPAY_TIERS.filter(function (t) { return t.id === i.npayTier; })[0] || NPAY_TIERS[4];
      var sale = SALE_FEE[i.channel] || SALE_FEE.smartstore;
      var saleRate = (i.salePath === 'marketing') ? sale.marketing : sale.naver;
      parts.push({ key: 'npay', label: 'Npay 수수료 (' + tier.short + ')', rate: tier.rate, base: paid, amount: paid * tier.rate / 100 });
      parts.push({ key: 'sale', label: '판매수수료 (' + (i.salePath === 'marketing' ? '마케팅·광고 유입' : '네이버 유입') + ')', rate: saleRate, base: p, amount: p * saleRate / 100 });
      if (i.extraFee > 0) parts.push({ key: 'extra', label: '추가 수수료 (가격비교·라이브 등)', rate: i.extraFee, base: p, amount: p * i.extraFee / 100 });
    } else if (i.channel === 'coupang') {
      var cat = COUPANG_CATEGORIES.filter(function (c) { return c.id === i.coupangCategory; })[0] || COUPANG_CATEGORIES[4];
      parts.push({ key: 'sale', label: '판매수수료 (' + cat.label + ')', rate: cat.rate * 1.1, base: paid, amount: paid * cat.rate / 100 * 1.1 });
      if (i.coupangPayFee) parts.push({ key: 'pay', label: '결제수수료', rate: COUPANG_PAY_RATE * 1.1, base: paid, amount: paid * COUPANG_PAY_RATE / 100 * 1.1 });
    } else {
      if (i.customRateProduct > 0) parts.push({ key: 'custom1', label: '수수료 (상품금액 기준)', rate: i.customRateProduct, base: p, amount: p * i.customRateProduct / 100 });
      if (i.customRatePaid > 0) parts.push({ key: 'custom2', label: '수수료 (배송비 포함 기준)', rate: i.customRatePaid, base: paid, amount: paid * i.customRatePaid / 100 });
    }

    var feeTotal = 0;
    parts.forEach(function (x) { feeTotal += x.amount; });
    var feeNetSupply = feeTotal / 1.1; // 부가세 제외 공급가액 (매입세액 계산용)

    // ---- 부가세 ----
    var vatPay = 0;
    var vatNote = '';
    if (i.vatType === 'general') {
      // (매출세액 - 매입세액). 원가·배송비·광고비·수수료가 모두 부가세 포함(세금계산서 발급) 가정
      var purchase = cost + pack + courier + ad + feeNetSupply;
      vatPay = (paid - purchase) / 11;
      vatNote = '매출세액 − 매입세액 상계';
    } else if (i.vatType === 'simple') {
      vatPay = paid * (i.simpleRate / 100) * 0.1;
      vatNote = '업종 부가율 ' + i.simpleRate + '% 기준';
    } else {
      vatPay = 0;
      vatNote = '면세 사업자';
    }

    var contribution = paid - cost - pack - courier - feeTotal - vatPay; // 광고 전 남는 돈
    var net = contribution - ad;

    var marginProfit = net / paid * 100; // 결제금액 대비
    var marginContribution = contribution / paid * 100;

    var bepAd = contribution;
    var bepRoas = contribution > 0 ? paid / contribution * 100 : null;
    var targetDenom = marginContribution - i.targetMargin;
    var targetRoas = targetDenom > 0 ? 100 / targetDenom * 100 : null;
    var maxCpa = contribution - paid * (i.targetMargin / 100);

    return {
      price: p,
      customerShip: customerShip,
      paid: paid,
      cost: cost,
      pack: pack,
      courier: courier,
      ad: ad,
      feeParts: parts,
      feeTotal: feeTotal,
      feeRate: paid > 0 ? feeTotal / paid * 100 : 0,
      vatPay: vatPay,
      vatNote: vatNote,
      contribution: contribution,
      net: net,
      margin: marginProfit,
      contributionMargin: marginContribution,
      bepAd: bepAd,
      bepRoas: bepRoas,
      targetRoas: targetRoas,
      maxCpa: maxCpa,
      isLoss: net < 0,
      bepPrice: null,
      priceForTarget: null
    };
  }

  function bisect(fn, lo, hi) {
    var flo = fn(lo);
    var fhi = fn(hi);
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if (flo > 0 && fhi > 0) return lo;
    if (flo < 0 && fhi < 0) return null;
    for (var k = 0; k < 90; k++) {
      var mid = (lo + hi) / 2;
      var fm = fn(mid);
      if (fm === 0) return mid;
      if ((flo < 0 && fm > 0) || (flo > 0 && fm < 0)) { hi = mid; fhi = fm; }
      else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }

  // 손익분기 판매가 (순이익 0이 되는 최소 판매가)
  function breakEvenPrice(input) {
    var i = normalize(input);
    var f = function (p) { return computeAt(i, p).net; };
    if (f(10) >= 0) return 10;
    var hi = null;
    var probe = 1000;
    while (probe <= 20000000) {
      if (f(probe) >= 0) { hi = probe; break; }
      probe *= 2;
    }
    if (hi === null) return null;
    var root = bisect(f, 0, hi);
    if (root === null) return null;
    return ceilTo(root, root < 20000 ? 100 : 500);
  }

  // 목표 마진율(%)을 남기는 최소 판매가
  function priceForMargin(input, targetMargin) {
    var i = normalize(input);
    var m = Math.max(0, num(targetMargin));
    var g = function (p) {
      var r = computeAt(i, p);
      return r.net - r.paid * (m / 100);
    };
    if (g(10) >= 0) return 10;
    var hi = null;
    var probe = 1000;
    while (probe <= 50000000) {
      if (g(probe) >= 0) { hi = probe; break; }
      probe *= 2;
    }
    if (hi === null) return null;
    var root = bisect(g, 0, hi);
    if (root === null) return null;
    var unit = root < 20000 ? 100 : 500;
    var p = ceilTo(root, unit);
    var guard = 0;
    while (g(p) < 0 && guard < 20) { p += unit; guard++; }
    return p;
  }

  // 가격대별 시뮬레이션
  function simulate(input) {
    var i = normalize(input);
    var base = Math.max(100, i.price);
    var mults = [-0.25, -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.3];
    var rows = [];
    var seen = {};
    mults.forEach(function (m) {
      var raw = base * (1 + m);
      var unit = raw < 20000 ? 100 : (raw < 100000 ? 500 : 1000);
      var price = (m === 0) ? base : Math.max(100, roundTo(raw, unit));
      if (seen[price]) return;
      seen[price] = true;
      var r = computeAt(i, price);
      rows.push({
        price: price,
        net: r.net,
        margin: r.margin,
        bepRoas: r.bepRoas,
        isCurrent: price === base,
        isLoss: r.net < 0
      });
    });
    rows.sort(function (a, b) { return a.price - b.price; });
    return rows;
  }

  function compute(input) {
    var i = normalize(input);
    var r = computeAt(i, i.price);
    r.input = i;
    r.bepPrice = breakEvenPrice(i);
    r.priceForTarget = priceForMargin(i, i.targetMargin);
    r.rows = simulate(i);
    r.badge = r.net < 0 ? 'danger' : (r.margin < 10 ? 'warn' : 'good');
    return r;
  }

  /* ------------------------------------------------------------------
     4. 상품명 빌더
     ------------------------------------------------------------------ */

  function cleanSpaces(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function stripBadChars(s) {
    var out = '';
    var str = String(s || '');
    for (var k = 0; k < str.length; k++) {
      var ch = str.charAt(k);
      if (/[\uAC00-\uD7A3\u3131-\u318Ea-zA-Z0-9\s]/.test(ch)) out += ch;
      else if (ALLOWED_SPECIAL.indexOf(ch) >= 0) out += ch;
      else out += ' ';
    }
    return cleanSpaces(out);
  }

  // 홍보성·금지 표현 제거 (상품명 어뷰징 방지)
  function stripBanned(s) {
    var out = String(s || '');
    BANNED_WORDS.forEach(function (b) {
      out = out.split(b.word).join(' ');
    });
    return cleanSpaces(out);
  }

  function parseTokens(str) {
    return String(str || '')
      .split(/[,、\/|·]+|\s{2,}/)
      .map(function (s) { return cleanSpaces(s); })
      .filter(function (s) { return s.length > 0; });
  }

  function findBanned(text) {
    var hits = [];
    BANNED_WORDS.forEach(function (b) {
      if (String(text || '').indexOf(b.word) >= 0) hits.push(b);
    });
    return hits;
  }

  function disallowedChars(text) {
    var bad = [];
    var str = String(text || '');
    for (var k = 0; k < str.length; k++) {
      var ch = str.charAt(k);
      if (/[\uAC00-\uD7A3\u3131-\u318Ea-zA-Z0-9\s]/.test(ch)) continue;
      if (ALLOWED_SPECIAL.indexOf(ch) >= 0) continue;
      if (bad.indexOf(ch) < 0) bad.push(ch);
    }
    return bad;
  }

  function tokenKey(t) {
    return cleanSpaces(t).toLowerCase().replace(/\s/g, '');
  }

  function dedupeTokens(list) {
    var out = [];
    var seen = {};
    list.forEach(function (t) {
      var v = cleanSpaces(t);
      if (!v) return;
      var k = tokenKey(v);
      if (seen[k]) return;
      seen[k] = true;
      out.push(v);
    });
    return out;
  }

  function nameLength(s) {
    return String(s || '').length;
  }

  function assemble(tokens) {
    var list = dedupeTokens(tokens);
    var text = list.join(' ');
    var dropped = [];
    // 50자 초과 시 뒤쪽(우선순위 낮은) 토큰부터 제거. 핵심 키워드는 유지.
    while (nameLength(text) > 50 && list.length > 1) {
      var removed = list.pop();
      dropped.push(removed);
      text = list.join(' ');
    }
    return { text: text, tokens: list, dropped: dropped };
  }

  function checkName(text, context) {
    var checks = [];
    var len = nameLength(text);
    if (len > 100) {
      checks.push({ level: 'danger', text: '100자 초과 — 입력 자체가 제한됩니다.' });
    } else if (len > 50) {
      checks.push({ level: 'warn', text: '50자 초과 — 네이버 권장(50자 내외)을 넘어 뒷부분이 잘려 보일 수 있습니다.' });
    }
    var tokens = String(text).split(' ').filter(Boolean);
    var seen = {};
    var dup = [];
    tokens.forEach(function (t) {
      var k = tokenKey(t);
      if (seen[k]) { if (dup.indexOf(t) < 0) dup.push(t); }
      seen[k] = true;
    });
    if (dup.length) checks.push({ level: 'danger', text: '중복 단어: ' + dup.join(', ') + ' — 어뷰징 판정 요소입니다.' });

    var banned = findBanned(text);
    banned.forEach(function (b) {
      checks.push({ level: b.level, text: '금지 표현 「' + b.word + '」 — ' + b.why });
    });

    // 유사 단어 반복 (예: 핸디 / 핸디청소기)
    for (var a = 0; a < tokens.length; a++) {
      for (var c2 = a + 1; c2 < tokens.length; c2++) {
        var ta = tokenKey(tokens[a]);
        var tb = tokenKey(tokens[c2]);
        if (ta.length >= 2 && tb.length >= 2 && (ta.indexOf(tb) >= 0 || tb.indexOf(ta) >= 0)) {
          checks.push({ level: 'warn', text: '유사 단어 반복: ' + tokens[a] + ' / ' + tokens[c2] + ' — 같은 뜻은 한 번만 쓰세요.' });
        }
      }
    }

    var bad = disallowedChars(text);
    if (bad.length) checks.push({ level: 'warn', text: '허용되지 않는 특수문자: ' + bad.join(' ') + ' — ( ) - · [ ] / & + , ~ . 만 사용하세요.' });

    var open = (text.match(/\(/g) || []).length;
    var close = (text.match(/\)/g) || []).length;
    if (open !== close) checks.push({ level: 'warn', text: '괄호 짝이 맞지 않습니다.' });
    if (open > 2) checks.push({ level: 'warn', text: '괄호를 3번 이상 사용했습니다. 특수문자는 최소한으로 쓰세요.' });

    if (/\s{2,}/.test(text)) checks.push({ level: 'warn', text: '공백이 연속으로 들어갔습니다.' });
    if (/^[0-9]/.test(text)) checks.push({ level: 'info', text: '숫자로 시작합니다. 브랜드나 핵심 키워드로 시작하면 읽기 쉽습니다.' });

    var hasNum = /[0-9]/.test(text);
    var numNoUnit = /(^|\s)\d{1,4}(\s|$)/.test(text) && !/[0-9]\s?(ml|ML|L|g|kg|KG|cm|mm|m|호|개|매|입|팩|세트|W|w|V|v|mAh|인치)/.test(text);
    if (hasNum && numNoUnit) checks.push({ level: 'info', text: '단위 없는 숫자가 있습니다. 500ml · 2kg · 10개처럼 단위를 붙이면 검색 적합도가 올라갑니다.' });

    if (context && context.main) {
      var idx = text.indexOf(context.main);
      if (idx < 0) checks.push({ level: 'danger', text: '메인 키워드가 상품명에 없습니다.' });
      else if (idx >= 20) checks.push({ level: 'info', text: '메인 키워드가 20자 뒤에 있습니다. 앞쪽으로 옮기면 가독성이 좋아집니다.' });
    }

    if (!checks.length) checks.push({ level: 'good', text: '가이드 위반 항목이 없습니다. 등록 전 판매자센터의 「검색 최적화 제안」까지 확인하세요.' });
    return checks;
  }

  function buildNames(input) {
    var c = {
      main: cleanSpaces(input.main || ''),
      subs: parseTokens(input.subs || '').slice(0, 4),
      brand: cleanSpaces(input.brand || ''),
      model: cleanSpaces(input.model || ''),
      type: cleanSpaces(input.type || ''),
      specs: parseTokens(input.specs || '').slice(0, 4),
      target: cleanSpaces(input.target || '')
    };
    // 금지 표현·특수문자는 미리 제거 (경고는 따로 표시)
    ['main', 'brand', 'model', 'type', 'target'].forEach(function (k) {
      c[k] = stripBanned(stripBadChars(c[k]));
    });
    c.subs = c.subs.map(function (t) { return stripBanned(stripBadChars(t)); }).filter(Boolean);
    c.specs = c.specs.map(function (t) { return stripBanned(stripBadChars(t)); }).filter(Boolean);

    var rawField = [input.main, input.subs, input.brand, input.model, input.type, input.specs, input.target].join(' ');
    var preIssues = [];
    var bannedRaw = findBanned(rawField);
    bannedRaw.forEach(function (b) {
      preIssues.push({ level: b.level, text: '입력값에 「' + b.word + '」가 있습니다. 상품명에서 자동 제외했습니다. ' + b.why });
    });
    var badRaw = disallowedChars(rawField);
    if (badRaw.length) preIssues.push({ level: 'warn', text: '입력값의 특수문자 ' + badRaw.join(' ') + ' 는 자동으로 제거했습니다.' });

    if (!c.main) {
      var msg = cleanSpaces(input.main)
        ? '메인 키워드에 홍보성 표현만 있습니다. 상품을 설명하는 키워드를 넣어 주세요.'
        : '메인 키워드를 입력해 주세요.';
      return { ok: false, message: msg, variants: [], keywords: c, issues: preIssues, main: c };
    }

    var brandPart = c.brand || '';
    var modelPart = c.model || '';
    var typePart = c.type || c.main;
    // 상품 유형이 메인 키워드에 이미 들어 있으면 중복 기재를 피한다
    if (typePart && tokenKey(c.main).indexOf(tokenKey(typePart)) >= 0) typePart = '';
    var sub1 = c.subs[0] || '';
    var sub2 = c.subs[1] || '';
    var spec1 = c.specs[0] || '';
    var spec2 = c.specs[1] || '';
    var hasBrand = !!brandPart;

    var plans = [
      {
        label: '브랜드 우선',
        desc: '브랜드 검색이 있는 상품에 유리한 기본형',
        tokens: [brandPart, modelPart, typePart, c.main, sub1, spec1]
      },
      {
        label: '키워드 우선',
        desc: '브랜드 인지도가 낮을 때 검색 적합도를 높이는 순서',
        tokens: [c.main, sub1, typePart, spec1, brandPart, modelPart]
      },
      {
        label: '스펙 우선',
        desc: '숫자·용량으로 비교하는 카테고리에 맞는 구성',
        tokens: [c.main, spec1, spec2, typePart, sub1, brandPart]
      },
      {
        label: '카테고리 우선',
        desc: '상품 유형을 먼저 밝혀 필터 노출을 노리는 구성',
        tokens: [typePart, c.main, sub1, sub2, spec1, brandPart]
      },
      {
        label: '타깃 롱테일',
        desc: '타깃 고객이 쓰는 말을 붙인 세부 검색 공략',
        tokens: [c.main, c.target, sub1, sub2, typePart, spec1]
      }
    ];

    var variants = [];
    var seenText = {};
    plans.forEach(function (plan) {
      var a = assemble(plan.tokens);
      if (!a.text) return;
      if (seenText[a.text]) return;
      seenText[a.text] = true;
      variants.push({
        label: plan.label,
        desc: plan.desc,
        text: a.text,
        length: nameLength(a.text),
        dropped: a.dropped,
        checks: checkName(a.text, c)
      });
    });

    // 추천 순위: 길이가 50자 이내이면서 문제(중복/금지) 없는 것 우선, 30~50자 구간 가점
    variants.forEach(function (v) {
      var score = 0;
      v.checks.forEach(function (ck) {
        if (ck.level === 'danger') score -= 60;
        else if (ck.level === 'warn') score -= 12;
      });
      if (v.length <= 50) score += 20;
      if (v.length >= 24 && v.length <= 50) score += 10;
      if (hasBrand && /브랜드/.test(v.label)) score += 6;
      if (!hasBrand && /브랜드/.test(v.label)) score -= 4;
      v.score = score;
    });
    var ranked = variants.slice().sort(function (a, b) { return b.score - a.score; });
    ranked.forEach(function (v, idx) { v.rank = idx + 1; v.best = idx === 0; });
    variants = ranked;

    return {
      ok: true,
      variants: variants,
      keywords: c,
      issues: preIssues,
      main: c,
      recommended: ranked[0] || null
    };
  }

  /* ------------------------------------------------------------------
     5. 상세페이지 카피 생성
     ------------------------------------------------------------------ */

  var TONES = [
    { id: 'friendly', label: '친근하게' },
    { id: 'trust', label: '전문적으로' },
    { id: 'premium', label: '프리미엄' }
  ];

  var PRICE_BANDS = [
    { id: 'b1', label: '1만 원 이하', short: '1만 원 이하' },
    { id: 'b2', label: '1만 ~ 3만 원', short: '1~3만 원대' },
    { id: 'b3', label: '3만 ~ 5만 원', short: '3~5만 원대' },
    { id: 'b4', label: '5만 ~ 10만 원', short: '5~10만 원대' },
    { id: 'b5', label: '10만 원 이상', short: '10만 원 이상' }
  ];

  function benefitList(benefits) {
    var list = benefits.filter(Boolean);
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    return list.slice(0, -1).join(', ') + ', ' + list[list.length - 1];
  }

  function truncate(s, max) {
    var str = cleanSpaces(s);
    if (str.length <= max) return str;
    return str.slice(0, Math.max(1, max - 1)).trim() + '…';
  }

  function buildCopy(input) {
    var tone = input.tone || 'friendly';
    var product = cleanSpaces(input.product || '');
    if (!product) {
      return { ok: false, message: '상품명을 입력해 주세요.' };
    }
    var target = cleanSpaces(input.target || '');
    var benefits = [
      cleanSpaces(input.b1 || ''),
      cleanSpaces(input.b2 || ''),
      cleanSpaces(input.b3 || '')
    ].filter(Boolean);
    var b1 = benefits[0] || '';
    var b2 = benefits[1] || '';
    var b3 = benefits[2] || '';
    var band = PRICE_BANDS.filter(function (p) { return p.id === (input.priceBand || 'b2'); })[0] || PRICE_BANDS[1];
    var situations = parseTokens(input.situations || '').slice(0, 3);
    var targetPhrase = target ? josa(target, ['을', '를']) + ' 위한' : '';

    var headlineSets = {
      friendly: [
        b1 ? product + ', ' + b1 + '부터 확인하세요' : product + ', 한 번만 써 보면 알게 됩니다',
        target ? josa(target, ['을', '를']) + ' 위한 ' + product : '매일 손이 가는 ' + product,
        '고민은 여기까지, ' + product
      ],
      trust: [
        '기준이 분명한 선택 — ' + product,
        product + ' 선택 전 확인해야 할 3가지',
        '숫자로 확인하는 ' + product
      ],
      premium: [
        '조용히 만족하는 선택, ' + product,
        b1 ? product + ' — ' + b1 + '의 차이' : product + ' — 매일의 차이',
        '매일의 기준을 바꾸는 ' + product
      ]
    };

    var headlines = headlineSets[tone] || headlineSets.friendly;

    var subcopy = (target ? josa(target, ['을', '를']) + ' 위해 고른 ' : '') + product + '.' +
      (benefits.length ? ' ' + benefitList(benefits) + '까지 한 번에 정리했습니다.' : '');

    var problemMap = {
      friendly: {
        title: '혹시, 이런 적 있으세요?',
        intro: target ? josa(target, ['이라면', '라면']) + ' 한 번쯤 겪었을 장면입니다.' : '한 번쯤 겪었을 장면입니다.',
        bullets: [
          '비슷한 상품이 너무 많아서, 뭘 골라야 할지 매번 멈칫하게 되고',
          b1 ? '싸게 샀다가 ' + b1 + josa(b1, ['이', '가']) + ' 아쉬워서 결국 한 번 더 사게 되고' : '싸게 샀다가 결국 한 번 더 사게 되고',
          '상세페이지에는 좋다는 말만 가득해서, 실제로 써 봤을 때 어떤지 알 수 없죠'
        ],
        close: '그래서 ' + josa(product, ['은', '는']) + ' "쓸 때 편한 것"부터 다시 봤습니다.'
      },
      trust: {
        title: '구매 전에 확인해야 할 것',
        intro: '가격과 스펙은 비슷해도, 매일 쓰는 물건은 차이가 오래 갑니다.',
        bullets: [
          '같은 가격대에서 ' + (b1 || '핵심 성능') + ' 기준을 비교하기 어렵고',
          '옵션과 실제 사용 환경이 맞지 않아 반품으로 이어지는 경우가 많고',
          '배송·교환·A/S 조건이 상세페이지에 명확히 적혀 있지 않죠'
        ],
        close: josa(product, ['은', '는']) + ' 이 세 가지를 먼저 정리했습니다.'
      },
      premium: {
        title: '좋은 물건은 설명이 짧습니다',
        intro: '매일 손이 가는 물건일수록 과장보다 기준이 중요합니다.',
        bullets: [
          '값이 아니라 오래 쓰는 시간으로 판단하게 되고',
          (b1 ? b1 + josa(b1, ['이', '가']) : '기본기') + ' 빠지면 결국 다시 사게 되고',
          '설명이 길수록 실제로는 확인할 게 없다는 뜻이기도 하죠'
        ],
        close: josa(product, ['은', '는']) + ' 필요한 것만 남겼습니다.'
      }
    };

    var benefitTails = {
      friendly: '매일 꺼내 쓰는 물건이니까요.',
      trust: '구매 전에 확인할 항목은 이 세 가지면 충분합니다.',
      premium: '그 이상의 설명은 필요하지 않습니다.'
    };

    var bodyFrames = [
      function () { return '가장 먼저 봐야 할 부분입니다. 같은 가격대에서 이 조건이 함께 갖춰지는 경우는 많지 않습니다.'; },
      function () { return '스펙표 한 줄로는 알 수 없는 차이가 여기서 갈립니다. 실제로 써 보면 "신경 쓸 일이 줄어든다"는 점이 가장 크게 남습니다.'; },
      function () { return '앞의 두 가지와 함께 맞아야 매일 쓰는 물건이 완성됩니다. ' + benefitTails[tone]; }
    ];

    var benefitBlocks = benefits.map(function (b, idx) {
      var frame = bodyFrames[Math.min(idx, bodyFrames.length - 1)];
      return {
        no: idx + 1,
        title: truncate(b, 34),
        body: frame(),
        keyword: b
      };
    });

    var defaultScenes = [
      '처음 써 보는 날 — ' + (b1 || '기본기') + josa(b1 || '기본기', ['이', '가']) + ' 바로 느껴지는지 확인해 보세요.',
      '일주일쯤 지났을 때 — 손이 먼저 가는 물건이 되어 있을 겁니다.',
      '한 달 뒤 — ' + (b2 || '이 구성') + ' 덕분에 다시 살 이유가 없어집니다.'
    ];

    var scenes = situations.length
      ? situations.map(function (s, idx) {
        if (idx === 1) return s + '에도, ' + josa(product, ['이', '가']) + ' 먼저 손에 잡힙니다';
        if (idx === 2) return s + ' — ' + product + '만 있으면 준비 끝';
        return s + ' — ' + product + ' 하나로 정리';
      })
      : defaultScenes;

    var sizeSpec = benefits.filter(function (b) { return /(cm|mm|ml|ML|L|리터|호|인치|평|사이즈)/.test(b); })[0];

    var specRows = [
      ['상품명', product],
      ['구성', '[본품 + 구성품 수량]'],
      ['크기 · 용량', sizeSpec || '[가로 × 세로 × 높이 / 용량]'],
      ['색상', '[색상]'],
      ['배송', '평일 오후 [2시] 이전 결제 시 당일 출고'],
      ['교환 · 환불', '수령 후 7일 이내 신청 가능'],
      ['A/S', '[판매자 연락처 · A/S 기준]']
    ];

    var faqMap = {
      friendly: [
        {
          q: '배송은 얼마나 걸리나요?',
          a: '평일 오후 [2시] 이전에 결제하시면 당일 출고됩니다. 도서·산간 지역은 1~2일 더 걸릴 수 있어요.'
        },
        {
          q: '교환·환불은 어떻게 하나요?',
          a: '수령 후 7일 이내에 신청하실 수 있습니다. 단순 변심은 왕복 배송비가 발생하고, 상품에 하자가 있을 때는 판매자가 부담합니다.'
        },
        {
          q: '사용 중 문제가 생기면 어떻게 하나요?',
          a: '구매 내역의 문의하기로 남겨 주시면 확인 후 안내드립니다. 자세한 A/S 기준은 상품 정보의 A/S 항목을 봐 주세요.'
        }
      ],
      trust: [
        {
          q: '배송 기간과 출고 기준은 어떻게 되나요?',
          a: '영업일 기준 [1~3일] 내 출고되며, 출고 후 송장이 등록되면 배송 조회가 가능합니다. 주말·공휴일은 출고일에서 제외됩니다.'
        },
        {
          q: '교환·환불 조건을 알려 주세요.',
          a: '수령 후 7일 이내 청약철회가 가능합니다. 단순 변심의 경우 왕복 배송비가 발생하며, 상품 하자·오배송은 판매자가 비용을 부담합니다.'
        },
        {
          q: (b1 ? josa(b1, ['은', '는']) : '핵심 성능은') + ' 어떤 기준인가요?',
          a: '상세 스펙란에 적힌 측정 조건을 기준으로 합니다. 사용 환경에 따라 차이가 있을 수 있어, 구매 전 문의를 남겨 주시면 확인해 드립니다.'
        }
      ],
      premium: [
        {
          q: '배송은 어떻게 진행되나요?',
          a: '결제 확인 후 [1~3영업일] 내 출고되며, 모든 상품은 파손 방지를 위해 개별 포장합니다.'
        },
        {
          q: '교환·환불 규정이 궁금합니다.',
          a: '수령 후 7일 이내 신청 가능합니다. 단순 변심은 왕복 배송비가 발생하며, 하자 상품은 즉시 교환해 드립니다.'
        },
        {
          q: '오래 쓸 수 있나요?',
          a: '[보증 기간] 동안 제조상 하자를 보증합니다. 사용 중 궁금한 점은 언제든 문의해 주세요.'
        }
      ]
    };

    var ctaMap = {
      friendly: {
        headline: '오늘 쓰고 싶다면, 지금 담아두세요',
        sub: band.short + '이면 부담 없이 시작할 수 있습니다.',
        button: '장바구니 담기'
      },
      trust: {
        headline: '구매 전 확인은 여기까지',
        sub: '스펙 · 배송 · 교환 조건을 모두 확인하셨다면, 아래에서 바로 구매하실 수 있습니다.',
        button: '구매하기'
      },
      premium: {
        headline: '매일의 기준을 바꿔 보세요',
        sub: '한 번의 선택으로 오래 쓰는 물건. ' + band.short + '에 만나보실 수 있습니다.',
        button: '자세히 보기'
      }
    };

    var adCopy = [
      { title: truncate(b1 || product, 15), desc: truncate(subcopy, 45) },
      { title: truncate(product, 15), desc: truncate(benefitList(benefits) + ' ' + band.short, 45) },
      { title: truncate((b1 ? b1 + ' ' : '') + product, 15), desc: truncate('배송·교환 조건까지 확인하고 고르세요. ' + product, 45) },
      { title: truncate(target ? target + ' 추천' : product, 15), desc: truncate((b1 ? b1 + ', ' : '') + (b2 ? b2 + ' ' : '') + '지금 확인하세요', 45) },
      { title: truncate(product, 15), desc: truncate('매일 쓰는 물건, ' + band.short + '로 부담 없이. ' + (b1 || ''), 45) }
    ];

    var imageCuts = [
      { no: 1, title: '대표 이미지', guide: '상품 전체가 선명하게 보이는 정면 컷. 텍스트·워터마크는 최소화.' },
      { no: 2, title: '한 줄 가치 제안', guide: '카피: ' + headlines[0] + ' — 큰 글씨 한 줄로, 배경은 단색.' },
      { no: 3, title: '문제 상황', guide: target ? target + '이 겪는 불편을 장면으로. 인물은 1명만.' : '이 상품이 없을 때의 불편을 장면으로.' },
      { no: 4, title: '해결 선언', guide: josa(product, ['을', '를']) + ' 화면 가운데에 크게. 카피는 8자 이내.' },
      { no: 5, title: '핵심 장점 1', guide: (b1 || '장점 1') + ' — 수치를 크게, 설명은 두 줄 이내.' },
      { no: 6, title: '핵심 장점 2', guide: (b2 || '장점 2') + ' — 사용 장면 컷과 함께.' },
      { no: 7, title: '핵심 장점 3', guide: (b3 || '장점 3') + ' — 비교 컷 또는 확대 컷.' },
      { no: 8, title: '사용 장면', guide: '실제로 쓰는 모습 3~4컷을 격자로. 배경은 밝게.' },
      { no: 9, title: '스펙 표', guide: '크기·용량·무게·재질을 표로. 단위를 반드시 표기.' },
      { no: 10, title: '구성품', guide: '본품과 구성품을 한 컷에 나열. 수량을 숫자로 표기.' },
      { no: 11, title: '배송·교환 안내', guide: '출고 기준, 교환·환불 기간, A/S 연락처 3줄.' },
      { no: 12, title: '마무리 CTA', guide: '한 줄 요약 + 구매 버튼을 유도하는 문구.' }
    ];

    var smsTemplates = [
      { title: '리뷰 요청 (배송 완료 후)', body: '[셀러메이트] ' + product + ' 잘 받으셨나요? 사용 후기가 다음 구매자에게 큰 도움이 됩니다. 짧은 리뷰 하나 부탁드려요.' },
      { title: '재구매 유도 (30일 후)', body: '[셀러메이트] ' + product + ' 잘 쓰고 계신가요? 재구매 고객께 [혜택]을 드리고 있습니다. 필요하실 때 편하게 문의 주세요.' },
      { title: '배송 지연 안내', body: '[셀러메이트] 주문하신 ' + product + '의 출고가 [1일] 지연되었습니다. 최대한 빠르게 발송하겠습니다. 불편을 드려 죄송합니다.' }
    ];

    return {
      ok: true,
      tone: tone,
      product: product,
      target: target,
      targetPhrase: targetPhrase,
      band: band,
      benefits: benefits,
      headlineOptions: headlines,
      subcopy: subcopy,
      problem: problemMap[tone] || problemMap.friendly,
      solution: {
        title: tone === 'premium' ? '그래서, 이렇게 골랐습니다' : '그래서 이렇게 만들었습니다',
        paragraphs: [
          josa(product, ['은', '는']) + ' 화려한 기능을 더하는 대신, 매일 쓰는 순간에 걸리는 것들을 먼저 없앴습니다.',
          benefits.length
            ? benefitList(benefits) + ' — 이 조건들이 함께 맞을 때 비로소 "매일 쓰는 물건"이 됩니다.'
            : '가격과 성능의 균형을 기준으로 골랐습니다.'
        ]
      },
      benefits: benefitBlocks,
      scenes: scenes,
      specs: specRows,
      faq: faqMap[tone] || faqMap.friendly,
      cta: ctaMap[tone] || ctaMap.friendly,
      pro: {
        headlines10: [
          headlines[0], headlines[1], headlines[2],
          (b1 ? b1 + ', ' + product : product + ', 매일의 기준'),
          josa(product, ['을', '를']) + ' 고르기 전에 이 3가지만 보세요',
          (target ? target + '이 다시 찾는 이유, ' : '다시 찾는 이유, ') + product,
          (b2 ? b2 + '까지 갖춘 ' : '') + product,
          (b1 ? b1 + ' 하나로 정리 끝 — ' : '한 번에 정리 끝 — ') + product,
          product + ', 한 달 써 보고 남은 결론',
          (band.short ? band.short + ', 이 구성이면 충분합니다' : '이 구성이면 충분합니다')
        ],
        adCopy: adCopy,
        imageCuts: imageCuts,
        sms: smsTemplates
      }
    };
  }

  // 생성 결과 전체를 텍스트로 (복사 / 다운로드용)
  function copyToText(r) {
    if (!r || !r.ok) return '';
    var L = [];
    L.push('# ' + r.product + ' 상세페이지 기획안');
    if (r.target) L.push('타깃: ' + r.target);
    L.push('가격대: ' + r.band.label);
    L.push('');
    L.push('## 1. 후킹 헤드라인 (3안)');
    r.headlineOptions.forEach(function (h, i) { L.push((i + 1) + '. ' + h); });
    L.push('');
    L.push('## 2. 서브카피');
    L.push(r.subcopy);
    L.push('');
    L.push('## 3. 문제 공감');
    L.push(r.problem.title);
    L.push(r.problem.intro);
    r.problem.bullets.forEach(function (b) { L.push('· ' + b); });
    L.push(r.problem.close);
    L.push('');
    L.push('## 4. 해결책');
    L.push(r.solution.title);
    r.solution.paragraphs.forEach(function (p) { L.push(p); });
    L.push('');
    L.push('## 5. 핵심 장점');
    r.benefits.forEach(function (b) {
      L.push('[' + b.no + '] ' + b.title);
      L.push(b.body);
    });
    L.push('');
    L.push('## 6. 사용 시나리오');
    r.scenes.forEach(function (s) { L.push('· ' + s); });
    L.push('');
    L.push('## 7. 상품 정보');
    r.specs.forEach(function (row) { L.push('- ' + row[0] + ': ' + row[1]); });
    L.push('');
    L.push('## 8. FAQ');
    r.faq.forEach(function (f) { L.push('Q. ' + f.q); L.push('A. ' + f.a); });
    L.push('');
    L.push('## 9. 구매 유도');
    L.push(r.cta.headline);
    L.push(r.cta.sub);
    L.push('[버튼] ' + r.cta.button);
    L.push('');
    L.push('---');
    L.push('셀러메이트(SellerMate)로 만든 기획안입니다. [ ] 안의 값은 실제 정보로 채워 주세요.');
    return L.join('\n');
  }

  /* ------------------------------------------------------------------ */

  return {
    // 데이터
    NPAY_TIERS: NPAY_TIERS,
    SALE_FEE: SALE_FEE,
    COUPANG_CATEGORIES: COUPANG_CATEGORIES,
    COUPANG_PAY_RATE: COUPANG_PAY_RATE,
    SIMPLE_RATES: SIMPLE_RATES,
    BANNED_WORDS: BANNED_WORDS,
    TONES: TONES,
    PRICE_BANDS: PRICE_BANDS,
    // 유틸
    num: num,
    fmt: fmt,
    fmtRate: fmtRate,
    won: won,
    roundTo: roundTo,
    ceilTo: ceilTo,
    clamp: clamp,
    josa: josa,
    josaRo: josaRo,
    hasBatchim: hasBatchim,
    // 계산
    defaults: defaults,
    normalize: normalize,
    adCostOf: adCostOf,
    computeAt: computeAt,
    compute: compute,
    simulate: simulate,
    breakEvenPrice: breakEvenPrice,
    priceForMargin: priceForMargin,
    // 상품명
    buildNames: buildNames,
    checkName: checkName,
    parseTokens: parseTokens,
    // 카피
    buildCopy: buildCopy,
    copyToText: copyToText
  };
});
