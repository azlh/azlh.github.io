/* =========================================================================
   AZLH · Shop —— 纯原生 JS，无依赖。
   数据：data/shop.json（商品）· data/orders.json（订单状态，后台维护）
   买家侧：购物车、账户、下单、订单查询、留言 —— 全部在本机 localStorage + 邮件通知
   对外暴露 window.ShopKit
   ========================================================================= */
(function () {
	'use strict';

	/* ---------------- 常量 ---------------- */
	var DATA_URL = 'data/shop.json';
	var ORDERS_URL = 'data/orders.json';
	var LS_CART = 'azlh_shop_cart';
	var LS_USER = 'azlh_shop_user';
	var LS_USERS = 'azlh_shop_users';
	var LS_ORDERS = 'azlh_shop_orders';
	var MAIL_KEY = '1669b056-3a7f-4afe-906b-5ce7c2c205dc';   /* web3forms，和随写留言共用一个收件箱 */
	var MAIL_API = 'https://api.web3forms.com/submit';
	var FREE_SHIP = 199;

	/* 收款码：微信 / 支付宝（静态个人收款码，不含金额，需买家备注订单号） */
	var PAY_QR = { wx: 'images/shop/wq.png', ali: 'images/shop/zq.png' };

	var STATUS = {
		pending: { txt: '待确认', cls: 'pending', step: 0 },
		paid: { txt: '已付款', cls: 'paid', step: 1 },
		making: { txt: '制作中', cls: 'making', step: 2 },
		shipped: { txt: '已发货', cls: 'shipped', step: 3 },
		done: { txt: '已完成', cls: 'done', step: 4 },
		cancelled: { txt: '已取消', cls: 'cancelled', step: -1 }
	};
	var STEPS = ['下单', '付款', '制作', '发货', '完成'];

	/* ---------------- 状态 ---------------- */
	var data = { products: [], categories: [], notice: '' };
	var cart = [];
	var user = null;
	var localOrders = [];
	var state = {
		cat: 'all',
		type: 'all',
		price: 'all',
		sort: 'rec',
		q: '',
		view: '',
		lastOrder: null
	};

	/* ---------------- 小工具 ---------------- */
	var $ = function (s, r) { return (r || document).querySelector(s); };
	var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

	function esc(s) {
		return String(s == null ? '' : s)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	}

	function money(n) {
		var v = Math.round(Number(n) || 0);
		return '¥' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	}

	function pad(n) { return (n < 10 ? '0' : '') + n; }

	function today() {
		var d = new Date();
		return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
	}

	function shortDate(s) {
		var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
		return m ? (m[2] + ' / ' + m[3] + ' ' + m[1]) : String(s || '');
	}

	function readJSON(key, fallback) {
		try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; }
		catch (e) { return fallback; }
	}

	function writeJSON(key, v) {
		try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
	}

	function toast(msg) {
		var box = $('#toast');
		if (!box) { return; }
		box.innerHTML = '<i class="fa-solid fa-circle-check"></i>' + esc(msg);
		box.classList.add('is-on');
		clearTimeout(toast._t);
		toast._t = setTimeout(function () { box.classList.remove('is-on'); }, 2600);
	}

	function catName(id) {
		for (var i = 0; i < data.categories.length; i++) {
			if (data.categories[i].id === id) { return data.categories[i].name; }
		}
		return id || '未分类';
	}

	function product(id) {
		for (var i = 0; i < data.products.length; i++) {
			if (data.products[i].id === id) { return data.products[i]; }
		}
		return null;
	}

	function onSale(p) { return p && p.status !== 'off'; }

	function go(hash) {
		if (location.hash === hash) { router(); }
		else { location.hash = hash; }
	}

	/* ---------------- 数据 ---------------- */
	function load() {
		return fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' })
			.then(function (r) {
				if (!r.ok) { throw new Error('HTTP ' + r.status); }
				return r.json();
			})
			.then(function (d) {
				data.products = (d && d.products) || [];
				data.categories = (d && d.categories) || [];
				data.notice = (d && d.notice) || '';
				data.products.forEach(function (p) {
					p.gallery = (p.gallery && p.gallery.length) ? p.gallery : (p.cover ? [p.cover] : []);
					p.tags = p.tags || [];
					p.specs = p.specs || [];
					p.sales = p.sales || 0;
					p.price = Number(p.price) || 0;
					p.priceOld = Number(p.priceOld) || 0;
				});
				return d;
			});
	}

	function loadOrders() {
		return fetch(ORDERS_URL + '?v=' + Date.now(), { cache: 'no-store' })
			.then(function (r) { return r.ok ? r.json() : { orders: [] }; })
			.then(function (d) { return (d && d.orders) || []; })
			.catch(function () { return []; });
	}

	/* ---------------- 购物车 ---------------- */
	function loadCart() { cart = readJSON(LS_CART, []); }
	function saveCart() {
		writeJSON(LS_CART, cart);
		paintCartBadge();
	}

	function cartCount() {
		return cart.reduce(function (n, it) { return n + it.qty; }, 0);
	}

	function cartLines() {
		return cart.map(function (it) {
			var p = product(it.id);
			return p ? { p: p, qty: it.qty, sum: p.price * it.qty } : null;
		}).filter(Boolean);
	}

	function cartTotal() {
		return cartLines().reduce(function (n, l) { return n + l.sum; }, 0);
	}

	function hasPhysical() {
		return cartLines().some(function (l) { return l.p.type === 'physical'; });
	}

	function addToCart(id, qty) {
		var p = product(id);
		if (!p || p.status === 'off') { toast('这件暂时下架了'); return; }
		qty = Math.max(1, parseInt(qty, 10) || 1);
		var found = null;
		for (var i = 0; i < cart.length; i++) {
			if (cart[i].id === id) { found = cart[i]; break; }
		}
		var max = p.type === 'physical' && p.stock != null ? p.stock : 99;
		if (found) {
			found.qty = Math.min(max, found.qty + qty);
		} else {
			cart.push({ id: id, qty: Math.min(max, qty) });
		}
		saveCart();
		paintDrawer();
		openDrawer();
		toast('已加入购物车');
	}

	function setQty(id, qty) {
		qty = parseInt(qty, 10) || 0;
		for (var i = 0; i < cart.length; i++) {
			if (cart[i].id === id) {
				if (qty <= 0) { cart.splice(i, 1); }
				else { cart[i].qty = qty; }
				break;
			}
		}
		saveCart();
		paintDrawer();
	}

	function removeFromCart(id) {
		cart = cart.filter(function (it) { return it.id !== id; });
		saveCart();
		paintDrawer();
		toast('已移出购物车');
	}

	function paintCartBadge() {
		var n = cartCount();
		$$('.js-cart-count').forEach(function (el) {
			el.textContent = n > 99 ? '99+' : n;
			el.classList.toggle('is-on', n > 0);
		});
	}

	/* ---------------- 抽屉 ---------------- */
	function openDrawer() {
		paintDrawer();
		$('#cartDrawer').classList.add('is-on');
		$('#cartMask').classList.add('is-on');
		document.documentElement.style.overflow = 'hidden';
		document.body.classList.add('drawer-open');
	}

	function closeDrawer() {
		$('#cartDrawer').classList.remove('is-on');
		$('#cartMask').classList.remove('is-on');
		document.documentElement.style.overflow = '';
		document.body.classList.remove('drawer-open');
	}

	function paintDrawer() {
		var body = $('#cartBody');
		var foot = $('#cartFoot');
		if (!body) { return; }
		var lines = cartLines();
		$('#cartCountTxt').textContent = lines.length ? (cartCount() + ' 件') : '空';

		if (!lines.length) {
			body.innerHTML = '<div class="drawer-empty"><i class="fa-solid fa-bag-shopping"></i>' +
				'<span>购物车还是空的</span>' +
				'<button type="button" class="btn btn--ghost btn--sm" data-go="#/shop">去逛逛</button></div>';
			foot.style.display = 'none';
			return;
		}

		foot.style.display = '';
		body.innerHTML = lines.map(function (l) {
			var p = l.p;
			return '<div class="citem">' +
				'<a href="#/p/' + encodeURIComponent(p.id) + '"><img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" loading="lazy"></a>' +
				'<div class="citem-main">' +
					'<b>' + esc(p.title) + '</b>' +
					'<small>' + esc(catName(p.cat)) + ' · ' + (p.type === 'physical' ? '实物' : '数字') + '</small>' +
					'<div class="qty" data-qty="' + esc(p.id) + '">' +
						'<button type="button" data-dec="' + esc(p.id) + '" aria-label="减一"><i class="fa-solid fa-minus"></i></button>' +
						'<input type="number" value="' + l.qty + '" min="1" max="99" data-num="' + esc(p.id) + '" aria-label="数量">' +
						'<button type="button" data-inc="' + esc(p.id) + '" aria-label="加一"><i class="fa-solid fa-plus"></i></button>' +
					'</div>' +
				'</div>' +
				'<div class="citem-right">' +
					'<b>' + money(l.sum) + '</b>' +
					'<button type="button" class="citem-del" data-del="' + esc(p.id) + '" aria-label="移除"><i class="fa-solid fa-xmark"></i></button>' +
				'</div>' +
			'</div>';
		}).join('');

		$('#cartSum').innerHTML = '<i>¥</i>' + money(cartTotal()).replace('¥', '');
		$('#cartShip').textContent = hasPhysical()
			? (cartTotal() >= FREE_SHIP ? '已满 ' + money(FREE_SHIP) + '，顺丰包邮' : '再买 ' + money(FREE_SHIP - cartTotal()) + ' 包邮')
			: '数字商品 · 无运费，付款后邮件交付';
	}

	/* ---------------- 账户 ---------------- */
	function loadUsers() { return readJSON(LS_USERS, []); }
	function saveUsers(list) { writeJSON(LS_USERS, list); }

	/* 密码只存摘要，避免明文躺在 localStorage 里（这不是真正的安全，只是别太难看） */
	function hashPwd(pwd) {
		var txt = 'azlh::' + pwd;
		if (window.crypto && crypto.subtle && crypto.subtle.digest) {
			return crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)).then(function (buf) {
				return Array.prototype.map.call(new Uint8Array(buf), function (b) {
					return ('0' + b.toString(16)).slice(-2);
				}).join('');
			});
		}
		var h = 5381, i;
		for (i = 0; i < txt.length; i++) { h = ((h << 5) + h + txt.charCodeAt(i)) | 0; }
		return Promise.resolve('djb2-' + (h >>> 0).toString(16));
	}

	function login(email, pwd) {
		var e = String(email || '').trim().toLowerCase();
		return hashPwd(pwd).then(function (h) {
			var u = loadUsers().filter(function (x) { return x.email === e; })[0];
			if (!u || u.pwd !== h) { throw new Error('邮箱或密码不对'); }
			user = { email: u.email, name: u.name, since: u.since };
			writeJSON(LS_USER, user);
			return user;
		});
	}

	function register(name, email, pwd) {
		var e = String(email || '').trim().toLowerCase();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { return Promise.reject(new Error('邮箱格式不对')); }
		if (String(pwd || '').length < 6) { return Promise.reject(new Error('密码至少 6 位')); }
		var list = loadUsers();
		if (list.some(function (x) { return x.email === e; })) {
			return Promise.reject(new Error('这个邮箱已经注册过了，直接登录吧'));
		}
		return hashPwd(pwd).then(function (h) {
			list.push({ name: String(name || '').trim() || e.split('@')[0], email: e, pwd: h, since: today() });
			saveUsers(list);
			user = { email: e, name: String(name || '').trim() || e.split('@')[0], since: today() };
			writeJSON(LS_USER, user);
			return user;
		});
	}

	function logout() {
		user = null;
		try { localStorage.removeItem(LS_USER); } catch (e) {}
		go('#/account');
	}

	/* ---------------- 订单 ---------------- */
	function loadLocalOrders() { localOrders = readJSON(LS_ORDERS, []); }
	function saveLocalOrders() { writeJSON(LS_ORDERS, localOrders); }

	function newOrderNo() {
		var d = new Date();
		var tail = Math.random().toString(36).slice(2, 6).toUpperCase();
		return 'A' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + tail;
	}

	function mailOrder(o) {
		var lines = o.items.map(function (it) { return it.title + ' × ' + it.qty + ' = ' + money(it.price * it.qty); }).join('\n');
		var body = {
			access_key: MAIL_KEY,
			subject: '【新订单】' + o.no + ' · ' + money(o.amount),
			from_name: 'AZLH Shop',
			name: o.name,
			email: o.email,
			message: [
				'订单号：' + o.no,
				'下单时间：' + o.date,
				'称呼：' + o.name,
				'邮箱：' + o.email,
				'电话：' + (o.phone || '—'),
				'地址：' + (o.address || '—'),
				'',
				'商品：',
				lines,
				'',
				'合计：' + money(o.amount),
				'备注：' + (o.note || '—')
			].join('\n'),
			botcheck: ''
		};
		return fetch(MAIL_API, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify(body)
		}).then(function (r) { return r.json(); }).catch(function () { return null; });
	}

	function placeOrder(form) {
		var lines = cartLines();
		if (!lines.length) { throw new Error('购物车是空的'); }
		var amount = lines.reduce(function (n, l) { return n + l.sum; }, 0);
		var o = {
			no: newOrderNo(),
			date: today(),
			created: new Date().toISOString(),
			name: form.name,
			email: form.email,
			phone: form.phone || '',
			address: form.address || '',
			note: form.note || '',
			items: lines.map(function (l) {
				return { id: l.p.id, title: l.p.title, price: l.p.price, qty: l.qty, type: l.p.type, cover: l.p.cover };
			}),
			amount: amount,
			status: 'pending',
			pay: null
		};
		localOrders.unshift(o);
		saveLocalOrders();
		cart = [];
		saveCart();
		state.lastOrder = o;
		mailOrder(o);
		return o;
	}

	function findOrder(no, remote) {
		var key = String(no || '').trim().toUpperCase();
		var hit = (remote || []).filter(function (x) { return String(x.no).toUpperCase() === key; })[0];
		var own = localOrders.filter(function (x) { return String(x.no).toUpperCase() === key; })[0];
		return { remote: hit || null, own: own || null };
	}

	/* ---------------- 过滤 ---------------- */
	function filtered() {
		var list = data.products.filter(onSale);
		if (state.cat !== 'all') { list = list.filter(function (p) { return p.cat === state.cat; }); }
		if (state.type !== 'all') { list = list.filter(function (p) { return p.type === state.type; }); }
		if (state.price !== 'all') {
			list = list.filter(function (p) {
				if (state.price === '0-100') { return p.price < 100; }
				if (state.price === '100-300') { return p.price >= 100 && p.price < 300; }
				if (state.price === '300-600') { return p.price >= 300 && p.price < 600; }
				if (state.price === '600-') { return p.price >= 600; }
				return true;
			});
		}
		if (state.q) {
			var q = state.q.toLowerCase();
			list = list.filter(function (p) {
				return (p.title + ' ' + p.summary + ' ' + (p.tags || []).join(' ')).toLowerCase().indexOf(q) > -1;
			});
		}
		if (state.sort === 'price-asc') { list.sort(function (a, b) { return a.price - b.price; }); }
		else if (state.sort === 'price-desc') { list.sort(function (a, b) { return b.price - a.price; }); }
		else if (state.sort === 'sales') { list.sort(function (a, b) { return (b.sales || 0) - (a.sales || 0); }); }
		else if (state.sort === 'new') { list.reverse(); }
		else {
			list.sort(function (a, b) {
				var fa = a.featured ? 1 : 0, fb = b.featured ? 1 : 0;
				if (fa !== fb) { return fb - fa; }
				return (b.sales || 0) - (a.sales || 0);
			});
		}
		return list;
	}

	/* ---------------- 卡片 ---------------- */
	function card(p) {
		var badges = '';
		if (p.featured) { badges += '<span class="badge badge--hot"><i class="fa-solid fa-fire"></i>热卖</span>'; }
		badges += '<span class="badge badge--digital"><i class="fa-solid ' +
			(p.type === 'physical' ? 'fa-box' : 'fa-download') + '"></i>' +
			(p.type === 'physical' ? '实物' : '数字') + '</span>';

		return '<a class="pcard" href="#/p/' + encodeURIComponent(p.id) + '">' +
			'<div class="pcard-media">' +
				'<img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" loading="lazy">' +
				'<div class="pcard-badges">' + badges + '</div>' +
				'<span class="pcard-go"><i class="fa-solid fa-arrow-right"></i></span>' +
			'</div>' +
			'<div class="pcard-body">' +
				'<div class="pcard-cat">' + esc(catName(p.cat)) + '</div>' +
				'<h3 class="pcard-title">' + esc(p.title) + '</h3>' +
				'<p class="pcard-sum">' + esc(p.summary) + '</p>' +
				'<div class="pcard-foot">' +
					'<div class="price"><b><i>¥</i>' + money(p.price).replace('¥', '') + '</b>' +
						(p.priceOld > p.price ? '<s>' + money(p.priceOld) + '</s>' : '') + '</div>' +
					'<div class="pcard-sales">' + (p.sales || 0) + ' 人买过</div>' +
				'</div>' +
			'</div>' +
		'</a>';
	}

	function grid(list) {
		if (!list.length) {
			return '<div class="empty"><i class="fa-solid fa-magnifying-glass"></i>' +
				'<h3>没有符合条件的商品</h3><p>换个分类或放宽价格区间试试。</p>' +
				'<button type="button" class="btn btn--ghost btn--sm" data-reset-filter>清空筛选</button></div>';
		}
		return '<div class="pgrid">' + list.map(card).join('') + '</div>';
	}

	/* ---------------- 视图：首页 ---------------- */
	function viewHome() {
		var feat = data.products.filter(function (p) { return onSale(p) && p.featured; }).slice(0, 3);
		if (feat.length < 3) {
			data.products.filter(onSale).forEach(function (p) {
				if (feat.length < 3 && feat.indexOf(p) < 0) { feat.push(p); }
			});
		}
		var fresh = data.products.filter(onSale).slice().reverse().slice(0, 4);
		var hero = data.products.filter(onSale)[0];

		return '' +
		'<section class="hero"><div class="container"><div class="hero-grid">' +
			'<div class="hero-copy">' +
				'<div class="hero-tag"><b>2026</b>独立设计与工具小店</div>' +
				'<h1>把品牌做成<br>能被<em>看见并被购买</em>的东西</h1>' +
				'<p class="hero-lead">这里卖的不是灵感，是<strong>能直接落地的半成品</strong>：一本改改就能交的 VI 手册、一套能发厂的包装刀版、一组换图就能上架的主图详情。'
					+ '买回去，省下的是和你一样贵的那些时间。</p>' +
				'<div class="hero-act">' +
					'<button type="button" class="btn btn--violet" data-go="#/shop"><i class="fa-solid fa-bag-shopping"></i>开始逛逛</button>' +
					'<a class="btn btn--ghost" href="#/support"><i class="fa-solid fa-comment-dots"></i>先聊聊需求</a>' +
				'</div>' +
				'<div class="hero-meta">' +
					'<span><strong>交付</strong><b>数字 24h / 实物 48h</b></span>' +
					'<span><strong>授权</strong><b>单项目商用</b></span>' +
					'<span><strong>售后</strong><b>30 天答疑</b></span>' +
				'</div>' +
			'</div>' +
			'<div class="hero-art">' +
				(hero ? '<a class="art-main" href="#/p/' + encodeURIComponent(hero.id) + '"><img src="' + esc(hero.cover) + '" alt="' + esc(hero.title) + '"></a>' : '') +
				'<div class="art-chip"><i class="fa-solid fa-layer-group"></i>' +
					'<div><b>' + data.products.length + ' 件在售</b><small>数字 / 实物 · 持续更新</small></div>' +
				'</div>' +
			'</div>' +
		'</div></div></section>' +

		(data.notice ? '<div class="container"><div class="notice-bar">' +
			'<i class="fa-solid fa-circle-info"></i><span>' + esc(data.notice) + '</span>' +
			'</div></div>' : '') +

		'<section class="shop-sec"><div class="container">' +
			'<div class="sec-line"><div><div class="eyebrow">Categories</div><h2>按<em>需要</em>找</h2></div>' +
				'<a class="sec-more" href="#/shop">全部商品 <i class="fa-solid fa-arrow-right"></i></a></div>' +
			'<div class="cat-strip">' + data.categories.map(function (c) {
				var n = data.products.filter(function (p) { return onSale(p) && p.cat === c.id; }).length;
				var ico = { brand: 'fa-layer-group', product: 'fa-box-open', digital: 'fa-download', object: 'fa-gift' }[c.id] || 'fa-tag';
				return '<a class="cat-card" href="#/shop?cat=' + encodeURIComponent(c.id) + '">' +
					'<span class="cat-num">' + pad(n) + '</span>' +
					'<span class="cat-ico"><i class="fa-solid ' + ico + '"></i></span>' +
					'<h3>' + esc(c.name) + '</h3><p>' + esc(c.desc) + '</p></a>';
			}).join('') + '</div>' +
		'</div></section>' +

		'<section class="shop-sec"><div class="container">' +
			'<div class="sec-line"><div><div class="eyebrow">Featured</div><h2>店长<em>推荐</em></h2></div>' +
				'<a class="sec-more" href="#/shop?sort=sales">按销量看 <i class="fa-solid fa-arrow-right"></i></a></div>' +
			grid(feat) +
		'</div></section>' +

		'<section class="shop-sec"><div class="container">' +
			'<div class="sec-line"><div><div class="eyebrow">New in</div><h2>最新<em>上架</em></h2></div>' +
				'<a class="sec-more" href="#/shop?sort=new">全部新品 <i class="fa-solid fa-arrow-right"></i></a></div>' +
			grid(fresh) +
		'</div></section>' +

		'<section class="shop-sec"><div class="container">' +
			'<div class="sec-line"><div><div class="eyebrow">How it works</div><h2>怎么<em>交付</em></h2></div></div>' +
			'<div class="cat-strip">' +
				'<div class="cat-card"><span class="cat-num">01</span><span class="cat-ico"><i class="fa-solid fa-bag-shopping"></i></span>' +
					'<h3>下单</h3><p>选好加购，填邮箱与收货信息；数字商品只需邮箱。</p></div>' +
				'<div class="cat-card"><span class="cat-num">02</span><span class="cat-ico"><i class="fa-solid fa-key"></i></span>' +
					'<h3>确认与付款</h3><p>24 小时内邮件回你收款方式与订单确认，不会自动扣款。</p></div>' +
				'<div class="cat-card"><span class="cat-num">03</span><span class="cat-ico"><i class="fa-solid fa-download"></i></span>' +
					'<h3>拿到东西</h3><p>数字商品发下载链接或激活码，实物顺丰发出。</p></div>' +
				'<div class="cat-card"><span class="cat-num">04</span><span class="cat-ico"><i class="fa-solid fa-comment-dots"></i></span>' +
					'<h3>随手问</h3><p>订单查询看状态；用不明白直接在留言里问，30 天内答疑。</p></div>' +
			'</div>' +
		'</div></section>';
	}

	function filterNoteHTML() {
		return '当前：' +
			'<b>' + esc(state.cat === 'all' ? '全部分类' : catName(state.cat)) + '</b> · ' +
			(state.type === 'all' ? '全部形态' : state.type === 'digital' ? '数字商品' : '实物商品') + ' · ' +
			(state.price === 'all' ? '全部价格' : state.price.replace('-', ' – ') + ' 元') +
			(state.q ? ' · 关键词「' + esc(state.q) + '」' : '');
	}

	/* ---------------- 视图：列表 ---------------- */
	function viewList() {
		var list = filtered();
		var cats = [{ id: 'all', name: '全部', n: data.products.filter(onSale).length }].concat(
			data.categories.map(function (c) {
				return { id: c.id, name: c.name, n: data.products.filter(function (p) { return onSale(p) && p.cat === c.id; }).length };
			})
		);

		return '<section class="shop-sec" style="padding-top:clamp(20px,3vw,32px)"><div class="container">' +
			'<div class="sec-line"><div><div class="eyebrow">All products</div><h2>全部<em>商品</em></h2></div>' +
				'<span class="sec-more" style="cursor:default"><b id="shopCount" style="font-weight:500">共 ' + list.length + ' 件</b></span></div>' +

			'<div class="toolbar">' +
				'<div class="chips">' + cats.map(function (c) {
					return '<button type="button" class="chip-btn' + (state.cat === c.id ? ' is-on' : '') + '" data-cat="' + esc(c.id) + '">' +
						esc(c.name) + '<b>' + c.n + '</b></button>';
				}).join('') + '</div>' +
				'<div class="tool-right">' +
					'<div class="search-box"><i class="fa-solid fa-magnifying-glass"></i>' +
						'<input type="search" id="shopSearch" placeholder="搜商品 / 标签" value="' + esc(state.q) + '"></div>' +
					'<span class="select-wrap"><select class="sel" id="fType">' +
						['all:全部形态', 'digital:数字商品', 'physical:实物商品'].map(function (o) {
							var v = o.split(':');
							return '<option value="' + v[0] + '"' + (state.type === v[0] ? ' selected' : '') + '>' + v[1] + '</option>';
						}).join('') + '</select><i class="fa-solid fa-chevron-down"></i></span>' +
					'<span class="select-wrap"><select class="sel" id="fPrice">' +
						[['all', '全部价格'], ['0-100', '¥100 以下'], ['100-300', '¥100 – 300'], ['300-600', '¥300 – 600'], ['600-', '¥600 以上']].map(function (o) {
							return '<option value="' + o[0] + '"' + (state.price === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
						}).join('') + '</select><i class="fa-solid fa-chevron-down"></i></span>' +
					'<span class="select-wrap"><select class="sel" id="fSort">' +
						[['rec', '推荐排序'], ['sales', '销量优先'], ['new', '最新上架'], ['price-asc', '价格从低到高'], ['price-desc', '价格从高到低']].map(function (o) {
							return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
						}).join('') + '</select><i class="fa-solid fa-chevron-down"></i></span>' +
				'</div>' +
				'<div class="filter-note" id="filterNote">' + filterNoteHTML() + '</div>' +
			'</div>' +

			'<div id="shopGrid">' + grid(list) + '</div>' +
		'</div></section>';
	}

	/* ---------------- 视图：详情 ---------------- */
	function viewProduct(id) {
		var p = product(id);
		if (!p) {
			return '<div class="container"><div class="empty" style="margin-top:40px">' +
				'<i class="fa-solid fa-box-open"></i><h3>没有这件商品</h3>' +
				'<p>链接可能失效，或者它已经下架了。</p>' +
				'<a class="btn btn--ghost btn--sm" href="#/shop">回商品列表</a></div></div>';
		}

		var gallery = p.gallery && p.gallery.length ? p.gallery : [p.cover];
		var related = data.products.filter(function (x) {
			return onSale(x) && x.cat === p.cat && x.id !== p.id;
		}).slice(0, 3);
		if (!related.length) {
			related = data.products.filter(function (x) { return onSale(x) && x.id !== p.id; }).slice(0, 3);
		}

		var stock = p.type === 'physical'
			? (p.stock == null ? '<span class="stock">现货</span>'
				: '<span class="stock' + (p.stock <= 5 ? ' is-low' : '') + '">' + (p.stock > 0 ? '仅剩 ' + p.stock + ' 件' : '暂时缺货') + '</span>')
			: '<span class="stock">数字商品 · 即时交付</span>';

		var specs = p.specs.length
			? '<div class="pview-spec">' + p.specs.map(function (s) {
				return '<div><span>' + esc(s.k) + '</span><b style="font-weight:400">' + esc(s.v) + '</b></div>';
			}).join('') + '</div>'
			: '';

		var tags = p.tags.length
			? '<div class="pview-tags">' + p.tags.map(function (t) { return '<span class="tag-pill">' + esc(t) + '</span>'; }).join('') + '</div>'
			: '';

		var soldOut = p.type === 'physical' && p.stock != null && p.stock <= 0;

		return '<div class="container">' +
			'<div class="crumb"><a href="#/">首页</a><i class="fa-solid fa-chevron-right"></i>' +
				'<a href="#/shop?cat=' + encodeURIComponent(p.cat) + '">' + esc(catName(p.cat)) + '</a>' +
				'<i class="fa-solid fa-chevron-right"></i><span>' + esc(p.title) + '</span></div>' +

			'<div class="pview">' +
				'<div class="pview-gallery">' +
					'<div class="g-main"><img id="gMain" src="' + esc(gallery[0]) + '" alt="' + esc(p.title) + '"></div>' +
					(gallery.length > 1
						? '<div class="g-thumbs">' + gallery.map(function (g, i) {
							return '<button type="button" class="g-thumb' + (i === 0 ? ' is-on' : '') + '" data-thumb="' + esc(g) + '">' +
								'<img src="' + esc(g) + '" alt="预览 ' + (i + 1) + '" loading="lazy"></button>';
						}).join('') + '</div>'
						: '') +
				'</div>' +

				'<div class="pview-info">' +
					'<span class="pview-cat">' + esc(catName(p.cat)) + '</span>' +
					'<h1>' + esc(p.title) + '</h1>' +
					'<p class="pview-sum">' + esc(p.summary) + '</p>' +
					'<div class="pview-price">' +
						'<div class="price"><b><i>¥</i>' + money(p.price).replace('¥', '') + '</b>' +
							(p.priceOld > p.price ? '<s>' + money(p.priceOld) + '</s>' : '') + '</div>' +
						stock +
					'</div>' +
					specs + tags +

					'<div class="qty-row">' +
						'<div class="qty"><button type="button" data-q-dec aria-label="减一"><i class="fa-solid fa-minus"></i></button>' +
							'<input type="number" id="buyQty" value="1" min="1" max="99" aria-label="数量">' +
							'<button type="button" data-q-inc aria-label="加一"><i class="fa-solid fa-plus"></i></button></div>' +
						'<span style="font-size:11.5px;color:var(--faint)">' + (p.type === 'physical' ? '同一订单合并顺丰发货' : '下单后 24 小时内邮件交付') + '</span>' +
					'</div>' +

					'<div class="pview-buy">' +
						'<button type="button" class="btn btn--violet" data-add="' + esc(p.id) + '"' + (soldOut ? ' disabled' : '') + '>' +
							'<i class="fa-solid fa-bag-shopping"></i>' + (soldOut ? '暂时缺货' : '加入购物车') + '</button>' +
						'<button type="button" class="btn btn--ghost" data-buynow="' + esc(p.id) + '"' + (soldOut ? ' disabled' : '') + '>' +
							'立即购买</button>' +
					'</div>' +

					'<div class="pview-note"><i class="fa-solid fa-circle-info"></i>' +
						'<span>' + esc(p.deliveryNote || data.notice || '下单后会有邮件确认。') + '</span></div>' +

					(related.length
						? '<div class="pview-rel">' + related.map(function (r) {
							return '<a class="rel-item" href="#/p/' + encodeURIComponent(r.id) + '">' +
								'<img src="' + esc(r.cover) + '" alt="' + esc(r.title) + '" loading="lazy">' +
								'<span>' + esc(r.title) + '</span></a>';
						}).join('') + '</div>'
						: '') +
				'</div>' +
			'</div>' +

			'<div class="pdetail">' +
				'<div class="pdetail-body" id="pdetailBody">' + (p.body || '<p>' + esc(p.summary) + '</p>') + '</div>' +
				'<aside class="side-card">' +
					'<h4>交付与售后</h4>' +
					'<ul>' +
						'<li><i class="fa-solid fa-download"></i><span><b>数字商品</b><br>付款后 24 小时内把下载链接 / 激活码发到你填写的邮箱，链接有效期 7 天，可续。</span></li>' +
						'<li><i class="fa-solid fa-truck-fast"></i><span><b>实物商品</b><br>默认顺丰，48 小时内发出；满 ' + money(FREE_SHIP) + ' 包邮。</span></li>' +
						'<li><i class="fa-solid fa-comment-dots"></i><span><b>30 天答疑</b><br>用不明白的地方，凭订单号在「服务与留言」里问，我本人回。</span></li>' +
						'<li><i class="fa-solid fa-key"></i><span><b>订单查询</b><br>凭订单号随时查看状态、物流与交付内容，<a href="#/track" style="color:var(--violet)">去查询</a>。</span></li>' +
					'</ul>' +
				'</aside>' +
			'</div>' +
		'</div>';
	}

	/* ---------------- 视图：结算 ---------------- */
	function viewCheckout() {
		var lines = cartLines();
		if (!lines.length) {
			return '<div class="container"><div class="empty" style="margin-top:40px">' +
				'<i class="fa-solid fa-bag-shopping"></i><h3>购物车是空的</h3>' +
				'<p>先去挑几件，再回来结算。</p><a class="btn btn--ghost btn--sm" href="#/shop">去逛商品</a></div></div>';
		}

		var needAddr = hasPhysical();
		var preName = user ? (user.name || '') : '';
		var preMail = user ? user.email : '';

		return '<div class="container">' +
			'<div class="crumb"><a href="#/">首页</a><i class="fa-solid fa-chevron-right"></i><span>结算</span></div>' +
			'<div class="sec-line" style="margin-bottom:0"><div><div class="eyebrow">Checkout</div><h2>确认<em>订单</em></h2></div>' +
				'<a class="sec-more" href="#/shop"><i class="fa-solid fa-arrow-left"></i> 继续购物</a></div>' +

			'<div class="checkout">' +
				'<div>' +
					'<div class="co-panel">' +
						'<h3>联系信息</h3>' +
						'<p class="co-sub">数字商品会发到这个邮箱，请填常用邮箱。</p>' +
						'<div class="form-grid two">' +
							'<div class="field"><label for="coName">称呼</label><input type="text" id="coName" value="' + esc(preName) + '" placeholder="怎么称呼你"></div>' +
							'<div class="field"><label for="coMail">邮箱</label><input type="email" id="coMail" value="' + esc(preMail) + '" placeholder="用于接收交付内容"></div>' +
						'</div>' +
						'<div class="field" style="margin-top:14px"><label for="coPhone">手机 / 微信 <span class="hint">可选，方便联系</span></label>' +
							'<input type="tel" id="coPhone" placeholder="只在需要时联系你"></div>' +
					'</div>' +

					(needAddr
						? '<div class="co-panel"><h3>收货信息</h3><p class="co-sub">订单里有实物商品，需要地址才能发货。</p>' +
							'<div class="field"><label for="coAddr">收货地址</label>' +
								'<textarea id="coAddr" rows="3" placeholder="省 / 市 / 区 + 详细地址"></textarea></div></div>'
						: '') +

					'<div class="co-panel"><h3>备注</h3><p class="co-sub">有特殊要求写在这里，比如「不要写价格在包裹上」。</p>' +
						'<div class="field"><textarea id="coNote" rows="3" placeholder="选填"></textarea></div></div>' +

					'<div class="pay-hint"><i class="fa-solid fa-shield-halved"></i>' +
						'<span>提交后会直接进入<strong>付款页</strong>：扫微信或支付宝收款码付，备注填订单号，再点「我已完成付款」。我收到回执、核对到账后即改为已付款并发货 / 发码。订单号立刻生成，可随时查询。</span></div>' +
					'<div class="form-msg" id="coMsg"></div>' +
				'</div>' +

				'<aside class="co-summary">' +
					'<h3 style="margin:0 0 12px;font-family:var(--font-display);font-size:14px">订单摘要</h3>' +
					'<div id="coLines">' + lines.map(function (l) {
						return '<div class="co-line"><span>' + esc(l.p.title) + '<em>' + (l.p.type === 'physical' ? '实物' : '数字') + ' · × ' + l.qty + '</em></span>' +
							'<span>' + money(l.sum) + '</span></div>';
					}).join('') + '</div>' +
					'<div class="co-line"><span>运费<em>' + (needAddr ? (cartTotal() >= FREE_SHIP ? '满额包邮' : '顺丰到付 / ' + money(12)) : '数字商品无运费') + '</em></span>' +
						'<span>' + (needAddr && cartTotal() < FREE_SHIP ? money(12) : '¥0') + '</span></div>' +
					'<div class="co-total"><span>合计</span><b><i>¥</i>' + money(needAddr ? cartTotal() + (cartTotal() < FREE_SHIP ? 12 : 0) : cartTotal()).replace('¥', '') + '</b></div>' +
					'<button type="button" class="btn btn--violet btn--block" id="coSubmit">提交订单</button>' +
					'<p style="margin:12px 0 0;font-size:11px;line-height:1.7;color:var(--faint)">提交即表示同意：数字商品一经发出不支持退款；实物商品 7 天无理由（不影响二次销售）。</p>' +
				'</aside>' +
			'</div>' +
		'</div>';
	}

	/* ---------------- 视图：付款（扫码） ---------------- */
	function payOrder(no) {
		var key = String(no || '').toUpperCase();
		var hit = localOrders.filter(function (x) { return String(x.no).toUpperCase() === key; })[0];
		if (!hit && state.lastOrder && String(state.lastOrder.no).toUpperCase() === key) { hit = state.lastOrder; }
		return hit || null;
	}

	function viewPay(no) {
		var o = payOrder(no);
		if (!o) {
			return '<div class="container"><div class="empty" style="margin-top:40px">' +
				'<i class="fa-solid fa-receipt"></i><h3>没找到这个订单</h3>' +
				'<p>订单只保存在下单的那台设备上。凭订单号随时可以查询状态。</p>' +
				'<a class="btn btn--ghost btn--sm" href="#/track">按订单号查询</a></div></div>';
		}

		var reported = !!(o.pay && o.pay.reported);
		var num = String(Math.round(Number(o.amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
		var lines = (o.items || []).map(function (it) {
			return '<div class="co-line"><span>' + esc(it.title) + '<em>' + (it.type === 'physical' ? '实物' : '数字') + ' · × ' + it.qty + '</em></span>' +
				'<span>' + money(it.price * it.qty) + '</span></div>';
		}).join('');

		return '<div class="container">' +
			'<div class="crumb"><a href="#/">首页</a><i class="fa-solid fa-chevron-right"></i><a href="#/shop">全部商品</a><i class="fa-solid fa-chevron-right"></i><span>付款</span></div>' +
			'<div class="pay-wrap">' +
				'<div class="pay-main">' +
					'<div class="pay-head">' +
						'<div class="eyebrow">Payment</div>' +
						'<h2>扫一扫<em>付款</em></h2>' +
						'<p>订单已登记。请在 <b>30 分钟</b>内扫码付款，付款时<strong>务必在备注 / 转账说明里填订单号</strong>，我才能对上账。</p>' +
					'</div>' +

					'<div class="pay-amount">' +
						'<div>' +
							'<span class="pay-amount-k">应付金额</span>' +
							'<div class="pay-amount-v"><i>¥</i>' + num + '</div>' +
						'</div>' +
						'<button type="button" class="pay-copy" data-copy="' + esc(String(o.amount)) + '"><i class="fa-regular fa-copy"></i> 复制金额</button>' +
					'</div>' +

					'<div class="pay-card">' +
						'<div class="pay-tabs">' +
							'<button type="button" class="is-on" data-pay="wx"><i class="fa-brands fa-weixin"></i> 微信支付</button>' +
							'<button type="button" data-pay="ali"><i class="fa-solid fa-wallet"></i> 支付宝</button>' +
						'</div>' +
						'<div class="pay-qr" data-qr-zoom>' +
							'<img id="payQr" src="' + PAY_QR.wx + '" alt="微信收款码">' +
							'<span class="pay-qr-tip" id="payQrTip">微信扫一扫 · 或长按图片保存后从相册识别</span>' +
						'</div>' +
						'<div class="pay-note-row">' +
							'<span>付款备注</span>' +
							'<b id="payNote">AZLH ' + esc(o.no) + '</b>' +
							'<button type="button" class="pay-copy pay-copy--sm" data-copy="AZLH ' + esc(o.no) + '"><i class="fa-regular fa-copy"></i> 复制备注</button>' +
						'</div>' +
					'</div>' +

					'<ol class="pay-flow">' +
						'<li><em>1</em>扫码，输入金额 <b>' + money(o.amount) + '</b> 并付款</li>' +
						'<li><em>2</em>转账备注填 <b>AZLH ' + esc(o.no) + '</b></li>' +
						'<li><em>3</em>回来点下面的「我已完成付款」</li>' +
					'</ol>' +

					'<div class="pay-report">' +
						'<h3>付完了？回来点一下</h3>' +
						'<p>填一下付款账号后四位，或微信 / 支付宝的交易单号（选填，但强烈建议）。点提交后我会立刻收到一封<strong>付款回执邮件</strong>，核对到账就把订单改成「已付款」，数字商品发链接、实物发顺丰。</p>' +
						'<div class="field"><label for="payRef">付款账号后四位 / 交易单号</label>' +
							'<input type="text" id="payRef" placeholder="例如 8821 或 4200002xxxx" value="' + esc((o.pay && o.pay.ref) || '') + '"' + (reported ? ' disabled' : '') + '></div>' +
						'<button type="button" class="btn btn--violet btn--block" id="payDone" data-pay-no="' + esc(o.no) + '"' + (reported ? ' disabled' : '') + '>' +
							(reported ? '已提交付款回执 · 等我核对' : '我已完成付款') + '</button>' +
						'<div class="form-msg" id="payMsg"></div>' +
					'</div>' +
				'</div>' +

				'<aside class="pay-side">' +
					'<div class="co-summary">' +
						'<h3 style="margin:0 0 12px;font-family:var(--font-display);font-size:14px">订单 <em style="font-style:normal;color:var(--violet)">' + esc(o.no) + '</em></h3>' +
						'<div class="co-line"><span>下单时间</span><span>' + esc(shortDate(o.date)) + '</span></div>' +
						lines +
						'<div class="co-total"><span>合计</span><b><i>¥</i>' + num + '</b></div>' +
						'<a class="btn btn--ghost btn--block" href="#/track?no=' + encodeURIComponent(o.no) + '" style="margin-top:12px"><i class="fa-solid fa-magnifying-glass"></i> 查看订单状态</a>' +
						'<p style="margin:12px 0 0;font-size:11px;line-height:1.75;color:var(--faint)">这是<strong>个人收款码</strong>，二维码本身不带金额，所以需要你手动输入金额并备注订单号——这样我才能确认这笔钱是哪一单。</p>' +
					'</div>' +
				'</aside>' +
			'</div>' +
		'</div>';
	}

	function viewOrderDone() {
		var o = state.lastOrder;
		if (!o) {
			var no = parseHash().query.no;
			if (no) { o = localOrders.filter(function (x) { return x.no === no; })[0]; }
		}
		if (!o) { return viewCheckout(); }
		var paid = !!(o.pay && o.pay.reported);
		return '<div class="container"><div class="auth-wrap">' +
			'<div class="auth-card" style="text-align:center">' +
				'<div class="avatar" style="margin:0 auto 16px;background:linear-gradient(135deg,#51dbc3,#9147ff)"><i class="fa-solid fa-check"></i></div>' +
				'<h1>' + (paid ? '已收到你的付款回执' : '订单已提交') + '</h1>' +
				'<p class="sub">订单号 <b style="color:var(--ink);letter-spacing:.08em">' + esc(o.no) + '</b><br>' +
					(paid
						? '我已经收到回执，核对到账后会立刻把订单改成「已付款」，并行发货 / 发码。'
						: '把这串号码记下来。还没付款的话，回到付款页扫码，备注里填订单号即可。') + '</p>' +
				(paid && o.pay.ref ? '<p class="sub" style="margin-top:-6px">你填写的付款凭证：<b style="color:var(--ink)">' + esc(o.pay.ref) + '</b></p>' : '') +
				'<div class="deliver-box" style="text-align:left">' +
					'<b><i class="fa-solid fa-clock"></i> 接下来会发生</b>' +
					'① 你扫码付款并在备注填订单号 → ② 点「我已完成付款」，我收到回执邮件 → ③ 我核对到账（通常当天）→ ④ 改「已付款」，数字商品 24h 内发链接与激活码、实物 48h 内顺丰发出。' +
				'</div>' +
				'<div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap;justify-content:center">' +
					'<a class="btn btn--violet" href="#/track?no=' + encodeURIComponent(o.no) + '"><i class="fa-solid fa-magnifying-glass"></i>查看订单状态</a>' +
					(paid ? '' : '<a class="btn btn--ghost" href="#/pay?no=' + encodeURIComponent(o.no) + '"><i class="fa-solid fa-qrcode"></i>回到付款页</a>') +
					'<a class="btn btn--ghost" href="#/shop">继续逛</a>' +
				'</div>' +
			'</div>' +
		'</div></div>';
	}

	/* ---------------- 视图：账户 ---------------- */
	function viewAccount() {
		if (!user) {
			return '<div class="container"><div class="auth-wrap"><div class="auth-card">' +
				'<div class="auth-tabs"><button type="button" class="is-on" data-auth="login">登录</button>' +
					'<button type="button" data-auth="reg">注册</button></div>' +
				'<div id="authPane"></div>' +
				'<p style="margin:18px 0 0;font-size:11px;line-height:1.8;color:var(--faint)">' +
					'账户只保存在<strong>你这台设备</strong>的浏览器里（静态站没有服务器）。换设备或清缓存需要重新注册；订单本身不受影响，凭订单号随时可查。</p>' +
			'</div></div></div>';
		}

		var mine = localOrders;
		return '<div class="container"><div class="sec-line" style="padding-top:26px"><div><div class="eyebrow">My account</div><h2>我的<em>账户</em></h2></div>' +
				'<a class="sec-more" href="#/track"><i class="fa-solid fa-magnifying-glass"></i> 查别人的订单号？</a></div>' +
			'<div class="account-head">' +
				'<span class="avatar">' + esc((user.name || 'A').slice(0, 1).toUpperCase()) + '</span>' +
				'<div class="who"><b>' + esc(user.name || user.email) + '</b><small>' + esc(user.email) + ' · 注册于 ' + esc(user.since || '—') + '</small></div>' +
				'<div class="acts"><a class="btn btn--ghost btn--sm" href="#/shop">去逛逛</a>' +
					'<button type="button" class="btn btn--ghost btn--sm" data-logout>退出登录</button></div>' +
			'</div>' +
			'<div class="sec-line" style="margin-top:32px"><div><div class="eyebrow">Orders</div><h2>我的<em>订单</em></h2></div></div>' +
			'<div id="myOrders"><div class="loading-line">正在核对订单状态</div></div>' +
		'</div>';
	}

	function orderCard(o, remote) {
		var st = STATUS[(remote && remote.status) || o.status] || STATUS.pending;
		var items = (o.items || []).map(function (it) {
			return '<div class="order-item">' +
				'<img src="' + esc(it.cover || 'images/favicon.png') + '" alt="">' +
				'<b>' + esc(it.title) + '</b><span class="qty-n">× ' + it.qty + ' · ' + money(it.price * it.qty) + '</span></div>';
		}).join('');

		var extra = '';
		if (remote && remote.ship && remote.ship.no) {
			extra += '<span>物流 <b>' + esc(remote.ship.carrier || '快递') + ' ' + esc(remote.ship.no) + '</b></span>';
		}
		if (remote && remote.note) { extra += '<span>备注 <b>' + esc(remote.note) + '</b></span>'; }
		if (o.pay && o.pay.reported && !(remote && remote.status !== 'pending')) {
			extra += '<span>付款回执 <b>已提交' + (o.pay.ref ? ' · ' + esc(o.pay.ref) : '') + '</b>，等店主核对</span>';
		}
		if (!remote) { extra += '<span>官方状态库还没有这条记录，等店主确认</span>'; }

		var deliver = '';
		if (remote && remote.deliver && (remote.deliver.url || remote.deliver.code)) {
			deliver = '<div class="deliver-box"><b><i class="fa-solid fa-key"></i> 交付内容</b>';
			if (remote.deliver.code) { deliver += '激活码 / 提取码：<code>' + esc(remote.deliver.code) + '</code><br>'; }
			if (remote.deliver.url) { deliver += '下载链接：<a href="' + esc(remote.deliver.url) + '" target="_blank" rel="noopener">' + esc(remote.deliver.url) + '</a>'; }
			deliver += '</div>';
		}

		var steps = '';
		if (st.step >= 0) {
			steps = '<div class="steps">' + STEPS.map(function (s, i) {
				return '<span class="step' + (i <= st.step ? ' is-done' : '') + '"><em></em>' + s + '</span>';
			}).join('') + '</div>';
		}

		var mine = localOrders.some(function (x) { return x.no === o.no; });
		var acts = (mine && o.status === 'pending')
			? '<div class="order-acts"><a class="btn btn--violet btn--sm" href="#/pay?no=' + encodeURIComponent(o.no) + '">' +
				'<i class="fa-solid fa-qrcode"></i> 去付款 / 看收款码</a></div>'
			: '';

		return '<div class="order-card">' +
			'<div class="order-top">' +
				'<span class="order-no">' + esc(o.no) + '</span>' +
				'<span class="order-date">' + shortDate(o.date) + '</span>' +
				'<span class="status status--' + st.cls + '"><i class="fa-solid fa-circle"></i>' + st.txt + '</span>' +
				'<span class="order-amount">' + money(o.amount) + '</span>' +
			'</div>' +
			'<div class="order-items">' + items + '</div>' +
			(steps || '') +
			(extra ? '<div class="order-extra">' + extra + '</div>' : '') +
			deliver +
			acts +
		'</div>';
	}

	/* ---------------- 视图：订单查询 ---------------- */
	function viewTrack(no) {
		return '<div class="container"><div class="auth-wrap">' +
			'<div class="auth-card">' +
				'<h1>订单查询</h1>' +
				'<p class="sub">输入下单时拿到的订单号（形如 A261229-8F3K），查看状态、物流与交付内容。</p>' +
				'<div class="field"><label for="trackNo">订单号</label>' +
					'<input type="text" id="trackNo" value="' + esc(no || '') + '" placeholder="A261229-8F3K" style="letter-spacing:.08em;text-transform:uppercase"></div>' +
				'<button type="button" class="btn btn--violet btn--block" id="trackGo" style="margin-top:14px">查询</button>' +
				'<div class="form-msg" id="trackMsg"></div>' +
			'</div>' +
			'<div id="trackResult" style="margin-top:16px"></div>' +
		'</div></div>';
	}

	/* ---------------- 视图：留言 ---------------- */
	function viewSupport() {
		return '<div class="container">' +
			'<div class="sec-line" style="padding-top:26px"><div><div class="eyebrow">Support</div><h2>服务与<em>留言</em></h2></div></div>' +
			'<div class="support">' +
				'<div class="support-info">' +
					'<h1>买前问一句，<br>能省你一次返工。</h1>' +
					'<p>不确定哪一档适合自己、想要定制、或者买了之后卡在某一步，都可以直接写在这里。附上订单号会快很多。工作日当天回，周末可能慢一点。</p>' +
					'<ul class="support-list">' +
						'<li><i class="fa-solid fa-envelope"></i><span>邮箱 <b>lhcarl@live.com</b></span></li>' +
						'<li><i class="fa-brands fa-weixin"></i><span>微信 <b>azlhwe</b></span></li>' +
						'<li><i class="fa-solid fa-location-dot"></i><span>现居 <b>厦门 · 湖里</b></span></li>' +
						'<li><i class="fa-solid fa-clock"></i><span>响应 <b>工作日 24 小时内</b></span></li>' +
					'</ul>' +
				'</div>' +
				'<div class="support-form">' +
					'<h2>写点什么</h2>' +
					'<div class="form-grid two">' +
						'<div class="field"><label for="spName">称呼</label><input type="text" id="spName" placeholder="怎么称呼你"></div>' +
						'<div class="field"><label for="spMail">邮箱</label><input type="email" id="spMail" placeholder="方便回你"></div>' +
					'</div>' +
					'<div class="field" style="margin-top:14px"><label for="spOrder">订单号 <span class="hint">可选</span></label>' +
						'<input type="text" id="spOrder" placeholder="有订单的话填上"></div>' +
					'<div class="field" style="margin-top:14px"><label for="spMsg">想说的话</label>' +
						'<textarea id="spMsg" rows="5" placeholder="越具体越好：你在做什么、卡在哪、想要什么结果"></textarea></div>' +
					'<button type="button" class="btn btn--violet btn--block" id="spSend" style="margin-top:16px">发送</button>' +
					'<div class="form-msg" id="spMsgBox"></div>' +
				'</div>' +
			'</div>' +
		'</div>';
	}

	/* ---------------- 路由 ---------------- */
	function parseHash() {
		var raw = String(location.hash || '').replace(/^#/, '');
		if (!raw) { return { path: '/', query: {} }; }
		var qs = '';
		var qi = raw.indexOf('?');
		if (qi > -1) { qs = raw.slice(qi + 1); raw = raw.slice(0, qi); }
		var query = {};
		qs.split('&').forEach(function (kv) {
			if (!kv) { return; }
			var i = kv.indexOf('=');
			var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
			var v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
			query[k] = v;
		});
		return { path: raw || '/', query: query };
	}

	function router() {
		var r = parseHash();
		var root = $('#viewRoot');
		var path = r.path;

		/* 列表页筛选参数 */
		state.cat = r.query.cat || 'all';
		state.type = r.query.type || 'all';
		state.price = r.query.price || 'all';
		state.sort = r.query.sort || 'rec';
		state.q = r.query.q || '';

		var html = '';
		if (path === '/' || path === '') {
			state.view = 'home'; html = viewHome();
		} else if (path === '/shop') {
			state.view = 'shop'; html = viewList();
		} else if (path.indexOf('/p/') === 0) {
			state.view = 'product'; html = viewProduct(decodeURIComponent(path.slice(3)));
		} else if (path === '/checkout') {
			if (r.query.done === '1') {
				state.view = 'done'; html = viewOrderDone();
			} else {
				state.view = 'checkout'; html = viewCheckout();
			}
		} else if (path === '/pay') {
			state.view = 'pay'; html = viewPay(r.query.no);
		} else if (path === '/account') {
			state.view = 'account'; html = viewAccount();
		} else if (path === '/track') {
			state.view = 'track'; html = viewTrack(r.query.no);
		} else if (path === '/support') {
			state.view = 'support'; html = viewSupport();
		} else {
			state.view = '404';
			html = '<div class="container"><div class="empty" style="margin-top:50px">' +
				'<i class="fa-solid fa-compass"></i><h3>这一页不存在</h3>' +
				'<p>地址可能写错了。</p><a class="btn btn--ghost btn--sm" href="#/">回首页</a></div></div>';
		}

		root.innerHTML = '<div class="shop-view">' + html + '</div>';
		paintNav();

		if (state.view === 'account' && user) { paintMyOrders(); }
		if (state.view === 'account' && !user) { paintAuth('login'); }
		if (state.view === 'track' && r.query.no) { setTimeout(function () { doTrack(r.query.no); }, 60); }

		window.scrollTo({ top: 0, behavior: 'auto' });
	}

	function paintNav() {
		var map = { '/': 'home', '/shop': 'shop', '/account': 'account', '/support': 'support', '/track': 'track' };
		var cur = map[parseHash().path] || '';
		$$('.shop-nav a').forEach(function (a) {
			a.classList.toggle('is-on', a.getAttribute('data-nav') === cur);
		});
	}

	/* ---------------- 账户：面板 ---------------- */
	function paintAuth(mode) {
		var pane = $('#authPane');
		if (!pane) { return; }
		$$('[data-auth]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-auth') === mode); });

		if (mode === 'login') {
			pane.innerHTML =
				'<h1>登录</h1><p class="sub">登录后订单会自动归档，不用每次记订单号。</p>' +
				'<div class="form-grid">' +
					'<div class="field"><label for="aMail">邮箱</label><input type="email" id="aMail" placeholder="you@example.com"></div>' +
					'<div class="field"><label for="aPwd">密码</label><input type="password" id="aPwd" placeholder="至少 6 位"></div>' +
				'</div>' +
				'<button type="button" class="btn btn--violet btn--block" id="aDo" style="margin-top:16px">登录</button>' +
				'<div class="form-msg" id="aMsg"></div>';
			$('#aDo').addEventListener('click', function () {
				var box = $('#aMsg');
				box.className = 'form-msg';
				login($('#aMail').value, $('#aPwd').value)
					.then(function () { toast('欢迎回来'); router(); })
					.catch(function (e) { box.className = 'form-msg is-on err'; box.textContent = e.message; });
			});
			$('#aPwd').addEventListener('keydown', function (e) { if (e.key === 'Enter') { $('#aDo').click(); } });
		} else {
			pane.innerHTML =
				'<h1>注册</h1><p class="sub">只用来归档订单和方便联系，不发广告。</p>' +
				'<div class="form-grid">' +
					'<div class="field"><label for="aName">称呼</label><input type="text" id="aName" placeholder="怎么称呼你"></div>' +
					'<div class="field"><label for="aMail">邮箱</label><input type="email" id="aMail" placeholder="you@example.com"></div>' +
					'<div class="field"><label for="aPwd">密码</label><input type="password" id="aPwd" placeholder="至少 6 位"></div>' +
				'</div>' +
				'<button type="button" class="btn btn--violet btn--block" id="aDo" style="margin-top:16px">注册并登录</button>' +
				'<div class="form-msg" id="aMsg"></div>';
			$('#aDo').addEventListener('click', function () {
				var box = $('#aMsg');
				box.className = 'form-msg';
				register($('#aName').value, $('#aMail').value, $('#aPwd').value)
					.then(function () { toast('注册成功'); router(); })
					.catch(function (e) { box.className = 'form-msg is-on err'; box.textContent = e.message; });
			});
		}
	}

	function paintMyOrders() {
		var box = $('#myOrders');
		if (!box) { return; }
		loadLocalOrders();
		var mine = localOrders.filter(function (o) {
			return String(o.email || '').toLowerCase() === String(user.email || '').toLowerCase();
		});
		var all = localOrders;   /* 本机下过的都算，换邮箱也能看到 */
		if (!all.length) {
			box.innerHTML = '<div class="empty"><i class="fa-solid fa-receipt"></i><h3>还没有订单</h3>' +
				'<p>下过单之后会出现在这里；也可以直接凭订单号查询。</p>' +
				'<a class="btn btn--ghost btn--sm" href="#/shop">去逛逛</a></div>';
			return;
		}

		loadOrders().then(function (remote) {
			box.innerHTML = all.map(function (o) {
				var hit = findOrder(o.no, remote);
				return orderCard(o, hit.remote);
			}).join('');
		});
	}

	/* ---------------- 订单查询 ---------------- */
	function doTrack(no) {
		var box = $('#trackMsg');
		var out = $('#trackResult');
		if (!box || !out) { return; }
		if (!no) { box.className = 'form-msg is-on info'; box.textContent = '先填订单号。'; return; }
		box.className = 'form-msg is-on info';
		box.textContent = '正在核对…';
		out.innerHTML = '';

		loadLocalOrders();
		loadOrders().then(function (remote) {
			var hit = findOrder(no, remote);
			if (!hit.remote && !hit.own) {
				box.className = 'form-msg is-on err';
				box.textContent = '没找到这个订单号。核对一下大小写和末尾几位；刚提交的订单可能要店主确认后才会进状态库。';
				return;
			}
			box.className = 'form-msg';
			box.textContent = '';
			var base = hit.own || hit.remote;
			out.innerHTML = orderCard(
				{
					no: base.no,
					date: base.date,
					amount: base.amount,
					items: base.items || (hit.remote && hit.remote.items) || [],
					status: base.status || 'pending',
					pay: base.pay || null
				},
				hit.remote
			);
		});
	}

	/* ---------------- 事件绑定（事件委托） ---------------- */
	function bind() {
		document.addEventListener('click', function (e) {
			var t = e.target;

			/* 通用跳转按钮 */
			var goEl = t.closest('[data-go]');
			if (goEl) { go(goEl.getAttribute('data-go')); return; }

			/* 付款页：切换收款码 */
			var payTab = t.closest('[data-pay]');
			if (payTab) { switchQr(payTab.getAttribute('data-pay')); return; }

			/* 付款页：放大收款码 */
			if (t.closest('[data-qr-zoom]')) { zoomQr(); return; }
			if (t.closest('#payZoom')) {
				$('#payZoom').classList.remove('is-on');
				return;
			}

			/* 付款页：复制金额 / 备注 */
			var cp = t.closest('[data-copy]');
			if (cp) { copyText(cp.getAttribute('data-copy')); return; }

			/* 付款页：我已完成付款 */
			var pd = t.closest('#payDone');
			if (pd) { reportPaid(pd.getAttribute('data-pay-no')); return; }

			/* 加入购物车 */
			var add = t.closest('[data-add]');
			if (add) {
				var qtyEl = $('#buyQty');
				addToCart(add.getAttribute('data-add'), qtyEl ? qtyEl.value : 1);
				return;
			}

			/* 立即购买 */
			var buy = t.closest('[data-buynow]');
			if (buy) {
				var q2 = $('#buyQty');
				addToCart(buy.getAttribute('data-buynow'), q2 ? q2.value : 1);
				closeDrawer();
				go('#/checkout');
				return;
			}

			/* 数量 +/-（详情页） */
			if (t.closest('[data-q-inc]')) {
				var i1 = $('#buyQty'); if (i1) { i1.value = Math.min(99, (parseInt(i1.value, 10) || 1) + 1); }
				return;
			}
			if (t.closest('[data-q-dec]')) {
				var i2 = $('#buyQty'); if (i2) { i2.value = Math.max(1, (parseInt(i2.value, 10) || 1) - 1); }
				return;
			}

			/* 抽屉里的数量与删除 */
			var inc = t.closest('[data-inc]');
			if (inc) {
				var id1 = inc.getAttribute('data-inc');
				var cur1 = (cart.filter(function (x) { return x.id === id1; })[0] || {}).qty || 1;
				setQty(id1, cur1 + 1);
				return;
			}
			var dec = t.closest('[data-dec]');
			if (dec) {
				var id2 = dec.getAttribute('data-dec');
				var cur2 = (cart.filter(function (x) { return x.id === id2; })[0] || {}).qty || 1;
				setQty(id2, cur2 - 1);
				return;
			}
			var del = t.closest('[data-del]');
			if (del) { removeFromCart(del.getAttribute('data-del')); return; }

			/* 列表筛选 */
			var chip = t.closest('[data-cat]');
			if (chip) {
				var q3 = Object.assign({}, parseHash().query, { cat: chip.getAttribute('data-cat') });
				go('#/shop' + qs(q3));
				return;
			}
			if (t.closest('[data-reset-filter]')) { go('#/shop'); return; }

			/* 图集缩略图 */
			var thumb = t.closest('[data-thumb]');
			if (thumb) {
				$('#gMain').src = thumb.getAttribute('data-thumb');
				$$('.g-thumb').forEach(function (b) { b.classList.remove('is-on'); });
				thumb.classList.add('is-on');
				return;
			}

			/* 抽屉开关 */
			if (t.closest('#cartOpen')) { openDrawer(); return; }
			if (t.closest('#cartClose') || t.closest('#cartMask')) { closeDrawer(); return; }
			if (t.closest('[data-cart-go]')) { closeDrawer(); go('#/checkout'); return; }

			/* 登出 */
			if (t.closest('[data-logout]')) { logout(); return; }

			/* 移动端导航 */
			if (t.closest('#mNavBtn')) {
				var panel = $('#mNavPanel');
				if (panel) { panel.classList.toggle('is-on'); }
				return;
			}
			if (t.closest('#mNavPanel a')) {
				var mp = $('#mNavPanel'); if (mp) { mp.classList.remove('is-on'); }
			}

			/* 登录 / 注册切换 */
			var authTab = t.closest('[data-auth]');
			if (authTab) { paintAuth(authTab.getAttribute('data-auth')); return; }

			/* 提交订单 */
			if (t.closest('#coSubmit')) { submitCheckout(); return; }

			/* 订单查询 */
			if (t.closest('#trackGo')) { doTrack($('#trackNo').value); return; }

			/* 留言发送 */
			if (t.closest('#spSend')) { sendSupport(); return; }
		});

		document.addEventListener('change', function (e) {
			var t = e.target;
			if (t.id === 'fType' || t.id === 'fPrice' || t.id === 'fSort') {
				var q = parseHash().query;
				if (t.id === 'fType') { q.type = t.value; }
				if (t.id === 'fPrice') { q.price = t.value; }
				if (t.id === 'fSort') { q.sort = t.value; }
				go('#/shop' + qs(q));
				return;
			}
			if (t.hasAttribute && t.hasAttribute('data-num')) {
				setQty(t.getAttribute('data-num'), Math.max(1, parseInt(t.value, 10) || 1));
			}
		});

		document.addEventListener('input', function (e) {
			if (e.target.id === 'shopSearch') {
				clearTimeout(bind._st);
				var val = e.target.value;
				bind._st = setTimeout(function () {
					state.q = val.trim();
					var g = $('#shopGrid');
					var list = filtered();
					if (g) { g.innerHTML = grid(list); }
					var fn = $('#filterNote');
					if (fn) { fn.innerHTML = filterNoteHTML(); }
					var c = $('#shopCount');
					if (c) { c.textContent = '共 ' + list.length + ' 件'; }
					var q = parseHash().query;
					q.q = state.q;
					history.replaceState(null, '', '#/shop' + qs(q));
				}, 320);
			}
		});

		document.addEventListener('keydown', function (e) {
			if (e.key === 'Escape') {
				closeDrawer();
				var z = $('#payZoom');
				if (z) { z.classList.remove('is-on'); }
			}
			if (e.key === 'Enter' && e.target.id === 'trackNo') { doTrack(e.target.value); }
		});

		window.addEventListener('hashchange', function () {
			closeDrawer();
			var mp = $('#mNavPanel');
			if (mp) { mp.classList.remove('is-on'); }
			router();
		});
	}

	function qs(obj) {
		var parts = [];
		Object.keys(obj).forEach(function (k) {
			if (obj[k] && obj[k] !== 'all' && !(k === 'sort' && obj[k] === 'rec')) {
				parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]));
			}
		});
		return parts.length ? '?' + parts.join('&') : '';
	}

	/* ---------------- 结算提交 ---------------- */
	function submitCheckout() {
		var box = $('#coMsg');
		var name = ($('#coName') ? $('#coName').value : '').trim();
		var mail = ($('#coMail') ? $('#coMail').value : '').trim();
		var phone = ($('#coPhone') ? $('#coPhone').value : '').trim();
		var addr = ($('#coAddr') ? $('#coAddr').value : '').trim();
		var note = ($('#coNote') ? $('#coNote').value : '').trim();

		function fail(msg) {
			box.className = 'form-msg is-on err';
			box.textContent = msg;
		}

		if (!name) { return fail('请填一个称呼。'); }
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { return fail('邮箱格式不对，交付内容要发到这里。'); }
		if (hasPhysical() && !addr) { return fail('订单里有实物商品，需要填收货地址。'); }
		if (hasPhysical() && !phone) { return fail('实物商品需要留一个电话或微信，方便快递联系。'); }

		try {
			var o = placeOrder({ name: name, email: mail, phone: phone, address: addr, note: note });
			box.className = 'form-msg is-on ok';
			box.textContent = '订单已提交：' + o.no;
			toast('订单已提交');
			setTimeout(function () { go('#/pay?no=' + encodeURIComponent(o.no)); }, 420);
			paintDrawer();
			paintCartBadge();
		} catch (err) {
			fail(err.message || '提交失败，再试一次。');
		}
	}

	/* ---------------- 付款页交互 ---------------- */
	function copyText(text) {
		var t = String(text == null ? '' : text);
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(t).then(
				function () { toast('已复制：' + t); },
				function () { toast('复制失败，手动选一下'); }
			);
			return;
		}
		var ta = document.createElement('textarea');
		ta.value = t;
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		try { document.execCommand('copy'); toast('已复制：' + t); }
		catch (e) { toast('复制失败，手动选一下'); }
		document.body.removeChild(ta);
	}

	function switchQr(kind) {
		var img = $('#payQr');
		if (!img) { return; }
		var src = PAY_QR[kind] || PAY_QR.wx;
		img.src = src;
		img.alt = (kind === 'ali' ? '支付宝' : '微信') + '收款码';
		var tip = $('#payQrTip');
		if (tip) { tip.textContent = (kind === 'ali' ? '支付宝扫一扫' : '微信扫一扫') + ' · 或长按图片保存后从相册识别'; }
		$$('[data-pay]').forEach(function (b) {
			b.classList.toggle('is-on', b.getAttribute('data-pay') === kind);
		});
		switchQr.kind = kind;
	}

	function zoomQr() {
		var img = $('#payQr');
		var box = $('#payZoom');
		if (!img || !box) { return; }
		var big = box.querySelector('img');
		if (big) {
			big.src = img.src;
			big.alt = img.alt;
		}
		box.classList.add('is-on');
	}

	function reportPaid(no) {
		var box = $('#payMsg');
		var btn = $('#payDone');
		var o = payOrder(no);
		if (!box || !o) { return; }
		if (o.pay && o.pay.reported) { return; }

		var ref = ($('#payRef') ? $('#payRef').value.trim() : '');
		box.className = 'form-msg is-on info';
		box.textContent = '正在提交回执…';
		if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }

		o.pay = { reported: true, ref: ref, at: new Date().toISOString() };
		var idx = -1;
		for (var i = 0; i < localOrders.length; i++) {
			if (localOrders[i].no === o.no) { idx = i; break; }
		}
		if (idx < 0) { localOrders.unshift(o); } else { localOrders[idx] = o; }
		saveLocalOrders();

		var lines = (o.items || []).map(function (it) {
			return it.title + ' × ' + it.qty + ' = ' + money(it.price * it.qty);
		}).join('\n');

		fetch(MAIL_API, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({
				access_key: MAIL_KEY,
				subject: '【付款回执】' + o.no + ' · ' + money(o.amount),
				from_name: 'AZLH Shop',
				name: o.name,
				email: o.email,
				message: [
					'订单号：' + o.no,
					'下单时间：' + o.date,
					'应付金额：' + money(o.amount),
					'称呼：' + o.name,
					'邮箱：' + o.email,
					'',
					'买家已声明付款完成，请核对到账。',
					'付款凭证（后四位 / 交易单号）：' + (ref || '（买家未填）'),
					'声明时间：' + new Date().toLocaleString('zh-CN'),
					'',
					'商品：',
					lines,
					'',
					'下一步：核对账单 → 后台把订单状态改成「已付款」→ 填交付内容 / 物流单号。'
				].join('\n'),
				botcheck: ''
			})
		}).then(function (r) { return r.json(); }).catch(function () { return null; }).then(function (res) {
			var okMail = !!(res && res.success);
			box.className = 'form-msg is-on ok';
			box.textContent = okMail
				? '回执已发出。我核对到账后会改成「已付款」。'
				: '回执已记录在本机，但邮件没发出去（网络问题）。请把订单号 ' + o.no + ' 发我微信 / 邮箱。';
			toast('已提交付款回执');
			if (btn) { btn.textContent = '已提交付款回执 · 等我核对'; }
			setTimeout(function () { go('#/checkout?done=1&no=' + encodeURIComponent(o.no)); }, 900);
		});
	}

	/* ---------------- 留言 ---------------- */
	function sendSupport() {
		var box = $('#spMsgBox');
		var name = ($('#spName').value || '').trim();
		var mail = ($('#spMail').value || '').trim();
		var order = ($('#spOrder').value || '').trim();
		var msg = ($('#spMsg').value || '').trim();

		if (!name) { box.className = 'form-msg is-on err'; box.textContent = '留个称呼吧。'; return; }
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { box.className = 'form-msg is-on err'; box.textContent = '邮箱格式不对。'; return; }
		if (msg.length < 4) { box.className = 'form-msg is-on err'; box.textContent = '多写两句，我好判断。'; return; }

		var btn = $('#spSend');
		btn.disabled = true;
		btn.textContent = '发送中…';
		box.className = 'form-msg is-on info';
		box.textContent = '正在发送…';

		fetch(MAIL_API, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({
				access_key: MAIL_KEY,
				subject: '【商城留言】' + name + (order ? ' · ' + order : ''),
				from_name: 'AZLH Shop',
				name: name,
				email: mail,
				message: (order ? '订单号：' + order + '\n\n' : '') + msg,
				botcheck: ''
			})
		}).then(function (r) { return r.json(); }).then(function (j) {
			if (j && j.success) {
				box.className = 'form-msg is-on ok';
				box.textContent = '收到了。工作日当天会回你，检查一下邮箱（包括垃圾箱）。';
				$('#spMsg').value = '';
			} else {
				box.className = 'form-msg is-on err';
				box.textContent = '没发出去，可以直接写信到 lhcarl@live.com。';
			}
		}).catch(function () {
			box.className = 'form-msg is-on err';
			box.textContent = '网络不通，直接写信到 lhcarl@live.com 也行。';
		}).then(function () {
			btn.disabled = false;
			btn.textContent = '发送';
		});
	}

	/* ---------------- 启动 ---------------- */
	function boot() {
		loadCart();
		loadLocalOrders();
		user = readJSON(LS_USER, null);
		bind();
		paintCartBadge();

		var root = $('#viewRoot');
		root.innerHTML = '<div class="loading-line">正在装载商品</div>';

		load().then(function () {
			router();
			paintCartBadge();
			document.dispatchEvent(new CustomEvent('shop:ready', { detail: data }));
		}).catch(function (err) {
			root.innerHTML = '<div class="container"><div class="empty" style="margin-top:40px">' +
				'<i class="fa-solid fa-plug-circle-xmark"></i><h3>商品没读进来</h3>' +
				'<p>本地打开会读不到 <code>data/shop.json</code>，请用 <code>preview.bat</code> 起服务后访问。<br>' +
				'<span style="color:var(--faint)">' + esc(err && err.message) + '</span></p></div></div>';
		});
	}

	window.ShopKit = {
		data: function () { return data; },
		cart: function () { return cart; },
		user: function () { return user; },
		orders: function () { return localOrders; },
		STATUS: STATUS,
		money: money,
		esc: esc
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})();
