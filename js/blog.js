/* ==========================================================================
   blog.js — 随写：列表页（分页 + 专题）/ 文章页 / 首页最新五篇 共用
   纯原生 JS，无依赖。对外暴露 window.BlogKit。
   数据：data/posts.json → { site, updated, series:[{name,intro}], posts:[{...}] }
   ========================================================================== */
(function () {
	'use strict';

	var DATA_URL = 'data/posts.json';
	var CATEGORIES = ['随笔', '分享', '写作', '其它'];
	var PAGE_SIZE = 20;

	/* ---------------------------- 工具 ---------------------------- */

	function escapeHtml(s) {
		return String(s == null ? '' : s)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	function pad2(n) { return (n < 10 ? '0' : '') + n; }

	function normalizeDate(d) {
		if (!d) { return ''; }
		var s = String(d).replace(/[./]/g, '-').trim();
		var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
		if (m) { return m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]); }
		return s;
	}

	function shortDate(d) {
		var s = normalizeDate(d);
		var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
		if (!m) { return { md: s, y: '' }; }
		return { md: m[2] + ' / ' + m[3], y: m[1] };
	}

	function fullDate(d) {
		var s = normalizeDate(d);
		var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
		if (!m) { return s; }
		return m[1] + '.' + m[2] + '.' + m[3];
	}

	/* ---------------- 正文格式：Markdown 与 HTML 两种 ---------------- */

	var ALLOWED_TAGS = {
		P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, S: 1, DEL: 1, MARK: 1, SMALL: 1, SUB: 1, SUP: 1,
		SPAN: 1, A: 1, FIGURE: 1, FIGCAPTION: 1, IMG: 1, IFRAME: 1, HR: 1,
		H2: 1, H3: 1, H4: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, PRE: 1, CODE: 1,
		TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1
	};

	var ALLOWED_ATTR = {
		A: ['href', 'title', 'target', 'rel'],
		IMG: ['src', 'alt', 'title', 'width', 'height', 'loading'],
		IFRAME: ['src', 'width', 'height', 'frameborder', 'allow', 'allowfullscreen', 'title', 'scrolling', 'loading'],
		TD: ['colspan', 'rowspan'],
		TH: ['colspan', 'rowspan']
	};

	/* 允许外链的播放器域名（音乐 / 视频嵌入）：只认这些，其余 iframe 一律丢弃 */
	var EMBED_HOSTS = ['music.163.com', 'y.music.163.com', 'y.qq.com', 'i.y.qq.com',
		'player.bilibili.com', 'www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com',
		'player.vimeo.com', 'v.qq.com'];

	function hostAllowed(host) {
		host = String(host || '').toLowerCase().replace(/\.$/, '');
		for (var i = 0; i < EMBED_HOSTS.length; i++) {
			var h = EMBED_HOSTS[i];
			if (host === h || host.slice(-(h.length + 1)) === '.' + h) { return true; }
		}
		return false;
	}

	/* 播放器 iframe：只留白名单域名 + https，尺寸只认纯数字 */
	function cleanIframe(node) {
		var raw = String(node.getAttribute('src') || '').trim();
		if (!raw) { return []; }
		if (raw.indexOf('//') === 0) { raw = 'https:' + raw; }
		var url;
		try { url = new URL(raw, location.href); } catch (e) { return []; }
		if (url.protocol !== 'https:' && url.protocol !== 'http:') { return []; }
		if (!hostAllowed(url.hostname)) { return []; }
		if (url.protocol === 'http:') { url.protocol = 'https:'; }   /* https 页面里 http 播放器会被浏览器拦掉 */

		var out = document.createElement('iframe');
		out.setAttribute('src', url.href);
		out.setAttribute('loading', 'lazy');
		out.setAttribute('frameborder', node.getAttribute('frameborder') === '1' ? '1' : '0');
		['width', 'height', 'allow', 'title', 'scrolling'].forEach(function (name) {
			var v = node.getAttribute(name);
			if (v == null || v === '') { return; }
			if ((name === 'width' || name === 'height') && !/^\d{1,4}$/.test(String(v).trim())) { return; }
			out.setAttribute(name, String(v).trim());
		});
		if (node.hasAttribute('allowfullscreen')) { out.setAttribute('allowfullscreen', ''); }
		return [out];
	}

	var ALLOWED_STYLE = ['color', 'background-color', 'font-size', 'font-weight',
		'font-style', 'text-decoration', 'text-align', 'line-height', 'letter-spacing'];

	function sanitizeStyle(el) {
		var raw = el.getAttribute('style');
		if (!raw) { return; }
		var keep = [];
		raw.split(';').forEach(function (decl) {
			var i = decl.indexOf(':');
			if (i < 0) { return; }
			var key = decl.slice(0, i).trim().toLowerCase();
			var val = decl.slice(i + 1).trim();
			if (ALLOWED_STYLE.indexOf(key) === -1) { return; }
			if (/expression|javascript:|url\s*\(/i.test(val)) { return; }
			keep.push(key + ':' + val);
		});
		if (keep.length) { el.setAttribute('style', keep.join(';')); }
		else { el.removeAttribute('style'); }
	}

	function cleanNode(node) {
		if (node.nodeType === 3) { return [document.createTextNode(node.nodeValue)]; }
		if (node.nodeType !== 1) { return []; }

		var tag = node.tagName;

		/* 脚本 / 样式这类标签连内容一起丢掉，不要变成可见文字 */
		if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') { return []; }

		/* 外链播放器单独处理：白名单域名才放行 */
		if (tag === 'IFRAME') { return cleanIframe(node); }

		var kids = [];
		Array.prototype.forEach.call(node.childNodes, function (c) {
			kids = kids.concat(cleanNode(c));
		});

		if (!ALLOWED_TAGS[tag]) { return kids; }          /* 不认识的标签只留内容 */

		/* data: 图片会把 JSON 撑爆，直接丢掉 */
		if (tag === 'IMG' && /^\s*data:/i.test(node.getAttribute('src') || '')) { return []; }

		var out = document.createElement(tag);
		var allow = ALLOWED_ATTR[tag] || [];
		Array.prototype.forEach.call(node.attributes, function (a) {
			var name = a.name.toLowerCase();
			if (name === 'style') { out.setAttribute('style', a.value); return; }   /* 具体属性由 sanitizeStyle 过滤 */
			if (allow.indexOf(name) === -1) { return; }
			if (/^(href|src)$/.test(name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(a.value)) { return; }
			out.setAttribute(name, a.value);
		});
		sanitizeStyle(out);
		if (tag === 'IMG' && !out.getAttribute('loading')) { out.setAttribute('loading', 'lazy'); }
		if (tag === 'A' && out.getAttribute('href') && !out.getAttribute('rel')) {
			out.setAttribute('rel', 'noopener');
		}
		kids.forEach(function (k) { out.appendChild(k); });
		return [out];
	}

	/* 白名单消毒：后台富文本 / 源码模式保存前都会过一遍 */
	function sanitizeHtml(html) {
		var src = String(html == null ? '' : html);
		if (!src) { return ''; }
		var tpl = document.createElement('template');   /* template 里的内容不会执行、不会加载 */
		tpl.innerHTML = src;
		var out = document.createElement('div');
		Array.prototype.forEach.call(tpl.content.childNodes, function (n) {
			cleanNode(n).forEach(function (k) { out.appendChild(k); });
		});
		return out.innerHTML;
	}

	/* 把正文转成纯文字（用于摘要、字数、阅读时长） */
	function toText(body) {
		var s = String(body == null ? '' : body).replace(/\r/g, '');
		if (/<\/?[a-z][\s\S]*>/i.test(s)) {
			s = s
				.replace(/<\s*br\s*\/?>/gi, '\n')
				.replace(/<\s*\/(p|div|li|h[1-6]|blockquote|figure|figcaption|tr|pre)\s*>/gi, '\n')
				.replace(/<\s*hr\s*\/?>/gi, '\n');
			var tpl = document.createElement('template');
			tpl.innerHTML = s;
			s = tpl.content.textContent || '';
		}
		return s;
	}

	function readingTime(body) {
		var n = toText(body).replace(/\s/g, '').length;
		return Math.max(1, Math.round(n / 380)) + ' 分钟';
	}

	/* 取正文第一行纯文字，末尾补省略号 */
	function excerpt(body, max) {
		max = max || 88;
		var text = toText(body).replace(/!\[[^\]]*\]\([^)]*\)/g, '');
		var lines = text.split('\n');
		var line = '';
		for (var i = 0; i < lines.length; i++) {
			var t = lines[i]
				.replace(/^#{1,6}\s+/, '')
				.replace(/^>\s?/, '')
				.replace(/^[-*+]\s+/, '')
				.replace(/^\d+[.)]\s+/, '')
				.replace(/```/g, '')
				.trim();
			if (t) { line = t; break; }
		}
		line = line.replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim();
		if (!line) { return ''; }
		if (line.length > max) { line = line.slice(0, max); }
		line = line.replace(/[，,。.、；;：:！!？?\s]+$/, '');
		return line + '…';
	}

	/* ---------------- 极简 Markdown（够用即可） ---------------- */

	function inline(s) {
		return s
			.replace(/`([^`]+)`/g, function (_, c) { return '<code>' + c + '</code>'; })
			.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
			.replace(/(^|[\s（(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
			.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
				var ext = /^https?:/i.test(u) ? ' target="_blank" rel="noopener"' : '';
				return '<a href="' + u + '"' + ext + '>' + t + '</a>';
			});
	}

	function renderMarkdown(src) {
		var text = String(src || '').replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
		var blocks = text.split(/\n{2,}/);
		var out = [];
		var listType = null;

		function closeList() {
			if (listType) { out.push('</' + listType + '>'); listType = null; }
		}

		blocks.forEach(function (raw) {
			var block = raw.replace(/^\n+|\n+$/g, '');
			if (!block) { return; }

			/* 代码块 */
			if (/^```/.test(block)) {
				closeList();
				var code = block.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '');
				out.push('<pre><code>' + escapeHtml(code) + '</code></pre>');
				return;
			}

			/* 图片单独成段 */
			var imgOnly = block.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
			if (imgOnly) {
				closeList();
				out.push('<figure><img src="' + imgOnly[2] + '" alt="' + imgOnly[1] + '" loading="lazy"></figure>');
				return;
			}

			/* 水平线 */
			if (/^(-{3,}|\*{3,})$/.test(block)) {
				closeList();
				out.push('<hr>');
				return;
			}

			/* 标题 */
			var h = block.match(/^(#{1,4})\s+(.*)$/);
			if (h) {
				closeList();
				var level = Math.min(4, Math.max(2, h[1].length)); /* # 与 ## 都当 h2 */
				out.push('<h' + level + '>' + inline(escapeHtml(h[2])) + '</h' + level + '>');
				return;
			}

			/* 引用 */
			if (/^>\s?/.test(block)) {
				closeList();
				var q = block.split('\n').map(function (l) {
					return inline(escapeHtml(l.replace(/^>\s?/, '')));
				}).join('<br>');
				out.push('<blockquote><p>' + q + '</p></blockquote>');
				return;
			}

			/* 列表 */
			var lines = block.split('\n');
			var isUl = lines.every(function (l) { return /^[-*+]\s+/.test(l); });
			var isOl = lines.every(function (l) { return /^\d+[.)]\s+/.test(l); });
			if (isUl || isOl) {
				var want = isUl ? 'ul' : 'ol';
				if (listType !== want) { closeList(); out.push('<' + want + '>'); listType = want; }
				lines.forEach(function (l) {
					out.push('<li>' + inline(escapeHtml(l.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, ''))) + '</li>');
				});
				return;
			}

			/* 段落 */
			closeList();
			out.push('<p>' + inline(escapeHtml(block)).replace(/\n/g, '<br>') + '</p>');
		});
		closeList();
		return out.join('\n');
	}

	/* 正文渲染：format==='html' 走 HTML（消毒后直出），否则按 Markdown 解析。
	   旧文章没有 format 字段，一律当 Markdown，完全兼容。 */
	function renderBody(p) {
		if (!p) { return ''; }
		if (p.format === 'html') { return sanitizeHtml(p.body); }
		return renderMarkdown(p.body);
	}

	/* ---------------------------- 数据 ---------------------------- */

	function fetchData() {
		return fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' })
			.then(function (r) {
				if (!r.ok) { throw new Error('HTTP ' + r.status); }
				return r.json();
			})
			.then(function (data) {
				var posts = ((data && data.posts) || []).filter(function (p) { return p && p.title; });

				posts.forEach(function (p) {
					p.date = normalizeDate(p.date);
					p.category = p.category || '其它';
					if (CATEGORIES.indexOf(p.category) === -1) { p.category = '其它'; }
					p.series = String(p.series == null ? '' : p.series).trim();
				});

				/* 新→旧 */
				posts.sort(function (a, b) {
					if (a.date === b.date) { return String(b.id).localeCompare(String(a.id)); }
					return a.date < b.date ? 1 : -1;
				});

				/* 专题：允许写成字符串或 {name, intro} */
				var series = ((data && data.series) || []).map(function (s) {
					if (typeof s === 'string') { return { name: s.trim(), intro: '' }; }
					return {
						name: String((s && s.name) || '').trim(),
						intro: String((s && s.intro) || '').trim()
					};
				}).filter(function (s) { return s.name; });

				/* 文章里出现、但没登记的专题，自动补一条，保证不丢文章 */
				posts.forEach(function (p) {
					if (!p.series) { return; }
					var hit = series.some(function (s) { return s.name === p.series; });
					if (!hit) { series.push({ name: p.series, intro: '' }); }
				});

				return { posts: posts, series: series };
			});
	}

	function postUrl(p) {
		var base = document.body.getAttribute('data-base') || '';
		return base + 'post.html?id=' + encodeURIComponent(p.id);
	}

	function seriesUrl(name) {
		var base = document.body.getAttribute('data-base') || '';
		return base + 'blog.html?s=' + encodeURIComponent(name);
	}

	/* ---------------------------- 列表页 ---------------------------- */

	function initList(data) {
		var posts = data.posts;
		var wrap = document.getElementById('postList');
		var tabs = document.getElementById('tabs');
		var pager = document.getElementById('pager');
		if (!wrap) { return; }

		var state = { cat: '全部', page: 1 };
		var counts = { '全部': posts.length };
		CATEGORIES.forEach(function (c) { counts[c] = 0; });
		posts.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });

		if (tabs) {
			Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (btn) {
				var cat = btn.getAttribute('data-cat');
				var b = btn.querySelector('b');
				if (b && counts[cat] != null) { b.textContent = counts[cat]; }
				btn.addEventListener('click', function () {
					if (state.cat === cat) { return; }
					state.cat = cat;
					state.page = 1;
					Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (x) {
						x.classList.toggle('is-on', x === btn);
					});
					render();
				});
			});
		}

		function filtered() {
			return posts.filter(function (p) { return state.cat === '全部' || p.category === state.cat; });
		}

		function renderPager(total) {
			if (!pager) { return; }
			var pages = Math.ceil(total / PAGE_SIZE);
			if (pages <= 1) {
				pager.innerHTML = '';
				pager.classList.remove('is-on');
				return;
			}
			pager.classList.add('is-on');

			var nums = [];
			for (var i = 1; i <= pages; i++) {
				if (i === 1 || i === pages || Math.abs(i - state.page) <= 1) { nums.push(i); }
			}
			var html = '<button type="button" class="pager-arrow" data-page="' + (state.page - 1) + '"' +
				(state.page === 1 ? ' disabled' : '') + ' aria-label="上一页">' +
				'<i class="fa-solid fa-arrow-left"></i></button>';

			var last = 0;
			nums.forEach(function (n) {
				if (last && n - last > 1) { html += '<span class="pager-gap">…</span>'; }
				html += '<button type="button" class="pager-num' + (n === state.page ? ' is-on' : '') +
					'" data-page="' + n + '">' + n + '</button>';
				last = n;
			});

			html += '<button type="button" class="pager-arrow" data-page="' + (state.page + 1) + '"' +
				(state.page === pages ? ' disabled' : '') + ' aria-label="下一页">' +
				'<i class="fa-solid fa-arrow-right"></i></button>' +
				'<span class="pager-total">共 ' + total + ' 篇 · 第 ' + state.page + ' / ' + pages + ' 页</span>';

			pager.innerHTML = html;
		}

		function render() {
			var list = filtered();
			var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
			if (state.page > pages) { state.page = pages; }

			if (!list.length) {
				wrap.innerHTML =
					'<div class="empty">' +
						'<div class="empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
						'<h3>' + (posts.length ? '这个栏目还空着' : '还没有文章') + '</h3>' +
						'<p>' + (posts.length ? '换一个标签看看，或者从菜单进专题。' : '从菜单进后台写第一篇，保存后自动出现在这里。') + '</p>' +
						(posts.length ? '' : '<a href="admin.html">写第一篇</a>') +
					'</div>';
				renderPager(0);
				return;
			}

			var start = (state.page - 1) * PAGE_SIZE;
			var slice = list.slice(start, start + PAGE_SIZE);

			wrap.innerHTML = slice.map(function (p, i) {
				var d = shortDate(p.date);
				var seriesChip = p.series
					? '<span class="chip chip--series"><i class="fa-solid fa-layer-group"></i> ' + escapeHtml(p.series) + '</span>'
					: '';
				return '<a class="post-row reveal" style="transition-delay:' + Math.min(i * 40, 280) + 'ms" href="' + postUrl(p) + '">' +
					'<div class="post-date"><strong>' + d.md + '</strong>' + d.y + '</div>' +
					'<div>' +
						'<h2 class="post-row-title">' + escapeHtml(p.title) + '</h2>' +
						'<p class="post-row-excerpt">' + escapeHtml(excerpt(p.body)) + '</p>' +
						'<div class="post-row-meta">' +
							'<span class="chip' + (p.category === '随笔' ? ' chip--violet' : '') + '">' + p.category + '</span>' +
							seriesChip +
							'<span class="dot"></span><span>' + readingTime(p.body) + '</span>' +
						'</div>' +
					'</div>' +
					'<span class="post-row-go"><i class="fa-solid fa-arrow-right"></i></span>' +
				'</a>';
			}).join('');

			renderPager(list.length);

			requestAnimationFrame(function () {
				Array.prototype.forEach.call(wrap.querySelectorAll('.reveal'), function (el) {
					el.classList.add('is-in');
				});
			});
		}

		if (pager) {
			pager.addEventListener('click', function (e) {
				var btn = e.target.closest('[data-page]');
				if (!btn || btn.disabled) { return; }
				var n = parseInt(btn.getAttribute('data-page'), 10);
				if (!n || n === state.page) { return; }
				state.page = n;
				render();
				window.scrollTo({ top: Math.max(0, wrap.offsetTop - 140), behavior: 'smooth' });
			});
		}

		render();
	}

	/* ---------------------------- 专题 ---------------------------- */

	function initSeries(data) {
		var box = document.getElementById('seriesList');
		if (!box) { return; }

		var posts = data.posts;
		var groups = [];

		data.series.forEach(function (s) {
			var list = posts.filter(function (p) { return p.series === s.name; });
			if (!list.length) { return; }
			var asc = list.slice().reverse();           /* posts 是新的在前，反转即最早→最新 */
			groups.push({
				name: s.name,
				intro: s.intro,
				postsAsc: asc,
				from: asc[0].date,
				to: asc[asc.length - 1].date
			});
		});

		/* 最近还在写的专题排前面 */
		groups.sort(function (a, b) { return a.to < b.to ? 1 : a.to > b.to ? -1 : 0; });

		if (!groups.length) {
			box.innerHTML =
				'<div class="empty">' +
					'<div class="empty-icon"><i class="fa-solid fa-layer-group"></i></div>' +
					'<h3>还没有专题</h3>' +
					'<p>在后台给文章选一个「专题」，同一主题的几篇就会自动串成一条线。</p>' +
				'</div>';
			return;
		}

		box.innerHTML = groups.map(function (g, i) {
			return '<article class="series-card" data-name="' + escapeHtml(g.name) + '">' +
				'<button type="button" class="series-head" aria-expanded="false">' +
					'<span class="series-num">' + pad2(i + 1) + '</span>' +
					'<span class="series-main">' +
						'<span class="series-name">' + escapeHtml(g.name) + '</span>' +
						'<span class="series-intro">' + (g.intro ? escapeHtml(g.intro) : '还没有写专题说明。') + '</span>' +
					'</span>' +
					'<span class="series-meta">' +
						'<b>' + g.postsAsc.length + '</b> 篇' +
						'<i>' + fullDate(g.from) + (g.from === g.to ? '' : ' — ' + fullDate(g.to)) + '</i>' +
					'</span>' +
					'<span class="series-chev"><i class="fa-solid fa-chevron-down"></i></span>' +
				'</button>' +
				'<div class="series-body"><div class="series-body-in">' +
					'<div class="series-tools">' +
						'<span class="series-order-label">时间线 · 从早到晚</span>' +
						'<button type="button" class="series-order" data-order="asc">倒序 <i class="fa-solid fa-arrow-down-wide-short"></i></button>' +
					'</div>' +
					'<ol class="series-posts">' + g.postsAsc.map(function (p) {
						return '<li>' +
							'<a href="' + postUrl(p) + '">' +
								'<span class="sp-date">' + fullDate(p.date) + '</span>' +
								'<span class="sp-title">' + escapeHtml(p.title) + '</span>' +
								'<i class="fa-solid fa-arrow-right"></i>' +
							'</a>' +
						'</li>';
					}).join('') + '</ol>' +
				'</div></div>' +
			'</article>';
		}).join('');

		box.addEventListener('click', function (e) {
			var card = e.target.closest('.series-card');
			if (!card) { return; }

			/* 倒序开关 */
			var orderBtn = e.target.closest('.series-order');
			if (orderBtn) {
				e.stopPropagation();
				var ol = card.querySelector('.series-posts');
				var desc = orderBtn.getAttribute('data-order') !== 'desc';
				Array.prototype.slice.call(ol.children).reverse().forEach(function (li) { ol.appendChild(li); });
				orderBtn.setAttribute('data-order', desc ? 'desc' : 'asc');
				orderBtn.innerHTML = desc
					? '正序 <i class="fa-solid fa-arrow-up-wide-short"></i>'
					: '倒序 <i class="fa-solid fa-arrow-down-wide-short"></i>';
				card.querySelector('.series-order-label').textContent = desc ? '时间线 · 从晚到早' : '时间线 · 从早到晚';
				return;
			}

			var head = e.target.closest('.series-head');
			if (!head) { return; }
			var open = card.classList.toggle('is-open');
			head.setAttribute('aria-expanded', open ? 'true' : 'false');
		});

		/* 从文章页 ?s=专题名 过来，自动展开那一个 */
		var want = new URLSearchParams(location.search).get('s');
		if (want) {
			var target = box.querySelector('.series-card[data-name="' + want.replace(/"/g, '\\"') + '"]');
			if (target) {
				target.classList.add('is-open');
				target.querySelector('.series-head').setAttribute('aria-expanded', 'true');
				setTimeout(function () {
					target.scrollIntoView({ behavior: 'smooth', block: 'center' });
				}, 260);
			}
		}
	}

	/* ---------------------------- 顶栏汉堡菜单 ---------------------------- */
	/* blog.html / post.html 共用：悬停有缓冲，点击可开可关 */

	function initNavMenu() {
		var menu = document.getElementById('navMenu');
		var btn = document.getElementById('navMenuBtn');
		if (!menu || !btn) { return; }

		var openTimer = null;
		var closeTimer = null;

		function isOpen() { return menu.classList.contains('is-open'); }
		function open() {
			menu.classList.add('is-open');
			btn.setAttribute('aria-expanded', 'true');
		}
		function close() {
			menu.classList.remove('is-open');
			btn.setAttribute('aria-expanded', 'false');
		}
		function clearTimers() {
			clearTimeout(openTimer);
			clearTimeout(closeTimer);
		}

		/* 点击：开着就关，关着就开 */
		btn.addEventListener('click', function (e) {
			e.stopPropagation();
			clearTimers();
			if (isOpen()) { close(); } else { open(); }
		});

		/* 悬停：进 100ms 后开，出 220ms 后关（足够把鼠标从按钮挪到面板） */
		menu.addEventListener('mouseenter', function () {
			clearTimers();
			if (isOpen()) { return; }
			openTimer = setTimeout(open, 100);
		});
		menu.addEventListener('mouseleave', function () {
			clearTimers();
			closeTimer = setTimeout(close, 220);
		});

		/* 点面板里的项之后自动收起（按钮点击已 stopPropagation，不会误触） */
		menu.addEventListener('click', function (e) {
			if (e.target.closest('a, button')) { clearTimers(); close(); }
		});

		document.addEventListener('click', function (e) {
			if (menu.contains(e.target)) { return; }
			clearTimers();
			close();
		});

		document.addEventListener('keydown', function (e) {
			if (e.key === 'Escape' || e.key === 'Esc') { clearTimers(); close(); }
		});
	}

	/* ---------------------------- 文章页 ---------------------------- */

	function initArticle(posts) {
		var box = document.getElementById('articleBody');
		if (!box) { return; }

		var host = document.getElementById('article');
		var id = new URLSearchParams(location.search).get('id') || '';
		var idx = -1;
		for (var i = 0; i < posts.length; i++) {
			if (posts[i].id === id) { idx = i; break; }
		}

		if (idx < 0) {
			host.innerHTML =
				'<div class="notice">' +
					'<h3>没有找到这篇文章</h3>' +
					'<p>链接可能已经失效，或者文章被删除了。<a href="blog.html" style="color:var(--violet)">回到随写列表</a>。</p>' +
				'</div>';
			return;
		}

		var p = posts[idx];
		var d = shortDate(p.date);
		document.title = p.title + ' · 随写 | 李华';

		var tags = (p.tags || []).filter(Boolean).map(function (t) {
			return '<span class="chip">#' + escapeHtml(t) + '</span>';
		}).join('');

		var seriesChip = p.series
			? '<a class="chip chip--series" href="' + seriesUrl(p.series) + '">' +
				'<i class="fa-solid fa-layer-group"></i> ' + escapeHtml(p.series) + '</a>'
			: '';

		host.innerHTML =
			'<a class="article-back" href="blog.html"><i class="fa-solid fa-arrow-left"></i> 随写</a>' +
			'<div class="article-head">' +
				'<span class="chip chip--violet">' + p.category + '</span>' +
				'<h1 class="article-title">' + escapeHtml(p.title) + '</h1>' +
				'<div class="article-meta">' +
					'<span>' + p.date + '</span><span class="dot"></span>' +
					'<span>' + readingTime(p.body) + '</span>' +
					(seriesChip ? '<span class="dot"></span>' + seriesChip : '') +
					(tags ? '<span class="dot"></span>' + tags : '') +
				'</div>' +
			'</div>' +
			'<div class="article-body" id="articleBody">' + renderBody(p) + '</div>';

		/* 底部：同一专题里串成连载章节；非专题文章退回站点上下篇 */
		var sib = p.series ? posts.filter(function (x) { return x.series === p.series; }) : [];

		if (sib.length > 1) {
			var ordered = sib.slice().sort(function (a, b) {
				var da = normalizeDate(a.date);
				var db = normalizeDate(b.date);
				if (da === db) { return 0; }
				return da < db ? -1 : 1;   /* 早的是第一章 */
			});
			var at = -1;
			for (var s = 0; s < ordered.length; s++) {
				if (ordered[s].id === p.id) { at = s; break; }
			}
			var prevC = at > 0 ? ordered[at - 1] : null;
			var nextC = at > -1 && at < ordered.length - 1 ? ordered[at + 1] : null;

			var chapter = document.createElement('div');
			chapter.className = 'chapter';
			chapter.innerHTML =
				'<div class="chapter-head">' +
					'<span class="chapter-label"><i class="fa-solid fa-layer-group"></i> 专题连载</span>' +
					'<a class="chapter-name" href="' + seriesUrl(p.series) + '">' + escapeHtml(p.series) + '</a>' +
					'<span class="chapter-count">第 ' + (at + 1) + ' / ' + ordered.length + ' 篇</span>' +
				'</div>' +
				'<div class="chapter-links">' +
					(prevC
						? '<a class="chapter-link" href="' + postUrl(prevC) + '">' +
							'<span class="chapter-dir"><i class="fa-solid fa-arrow-left"></i> 上一章</span>' +
							'<strong>' + escapeHtml(prevC.title) + '</strong></a>'
						: '<span class="chapter-link is-empty"><span class="chapter-dir"><i class="fa-solid fa-arrow-left"></i> 上一章</span><strong>已经是第一章</strong></span>') +
					(nextC
						? '<a class="chapter-link next" href="' + postUrl(nextC) + '">' +
							'<span class="chapter-dir">下一章 <i class="fa-solid fa-arrow-right"></i></span>' +
							'<strong>' + escapeHtml(nextC.title) + '</strong></a>'
						: '<span class="chapter-link next is-empty"><span class="chapter-dir">下一章 <i class="fa-solid fa-arrow-right"></i></span><strong>已经是最新一章</strong></span>') +
				'</div>';
			host.appendChild(chapter);
			return;
		}

		var prev = posts[idx + 1];
		var next = posts[idx - 1];

		if (prev || next) {
			var nav = document.createElement('div');
			nav.className = 'article-nav';
			nav.innerHTML =
				(prev ? '<a href="' + postUrl(prev) + '"><span>上一片</span><strong>' + escapeHtml(prev.title) + '</strong></a>'
					: '<span class="is-empty"></span>') +
				(next ? '<a class="next" href="' + postUrl(next) + '"><span>下一片</span><strong>' + escapeHtml(next.title) + '</strong></a>'
					: '<span class="is-empty"></span>');
			host.appendChild(nav);
		}
	}

	/* ---------------------------- 首页最新五篇 ---------------------------- */

	function initLatest(posts) {
		var wrap = document.getElementById('latestPosts');
		if (!wrap) { return; }

		var latest = posts.slice(0, 5);
		if (!latest.length) {
			wrap.innerHTML = '<div class="latest-empty">还没有文章 · <a href="admin.html">去写第一篇</a></div>';
			return;
		}
		var base = wrap.getAttribute('data-base') || '';
		wrap.innerHTML = latest.map(function (p, i) {
			var d = shortDate(p.date);
			return '<a class="latest-item" href="' + base + 'post.html?id=' + encodeURIComponent(p.id) + '">' +
				'<span class="latest-idx">' + pad2(i + 1) + '</span>' +
				'<span class="latest-main">' +
					'<strong>' + escapeHtml(p.title) + '</strong>' +
					'<em>' + escapeHtml(excerpt(p.body, 42)) + '</em>' +
				'</span>' +
				'<span class="latest-meta">' + p.category + '<i>' + d.md + '</i></span>' +
			'</a>';
		}).join('');
	}

	/* ---------------------------- 启动 ---------------------------- */

	function init() {
		initNavMenu();

		var wants = document.getElementById('postList') ||
			document.getElementById('articleBody') ||
			document.getElementById('latestPosts');
		if (!wants) { return; }

		fetchData().then(function (data) {
			if (document.getElementById('postList')) { initList(data); }
			if (document.getElementById('seriesList')) { initSeries(data); }
			if (document.getElementById('articleBody')) { initArticle(data.posts); }
			if (document.getElementById('latestPosts')) { initLatest(data.posts); }

			document.dispatchEvent(new CustomEvent('blog:ready', { detail: data }));
		}).catch(function (err) {
			var msg = '<div class="notice"><h3>文章加载失败</h3><p>' +
				'如果你是在本地双击打开的 HTML，浏览器会拦截读取 <code>data/posts.json</code>。' +
				'请用仓库里的 <code>preview.bat</code> 起一个本地服务再看。</p>' +
				'<p style="margin-top:8px;color:var(--faint)">' + escapeHtml(err && err.message) + '</p></div>';
			if (document.getElementById('postList')) { document.getElementById('postList').innerHTML = msg; }
			if (document.getElementById('seriesList')) { document.getElementById('seriesList').innerHTML = msg; }
			if (document.getElementById('latestPosts')) {
				document.getElementById('latestPosts').innerHTML = '<div class="latest-empty">文章加载失败</div>';
			}
		});
	}

	window.BlogKit = {
		fetchData: fetchData,
		fetchPosts: function () { return fetchData().then(function (d) { return d.posts; }); },
		renderMarkdown: renderMarkdown,
		renderBody: renderBody,
		sanitizeHtml: sanitizeHtml,
		toText: toText,
		excerpt: excerpt,
		escapeHtml: escapeHtml,
		normalizeDate: normalizeDate,
		CATEGORIES: CATEGORIES,
		PAGE_SIZE: PAGE_SIZE
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();