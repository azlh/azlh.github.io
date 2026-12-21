/* ==========================================================================
   blog.js — 随写：列表页 / 文章页 / 首页最新五篇 共用
   纯原生 JS，无依赖。对外暴露 window.BlogKit 供首页调用。
   ========================================================================== */
(function () {
	'use strict';

	var DATA_URL = 'data/posts.json';
	var CATEGORIES = ['随笔', '分享', '写作', '其它'];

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

	function readingTime(body) {
		var n = String(body || '').replace(/\s/g, '').length;
		return Math.max(1, Math.round(n / 380)) + ' 分钟';
	}

	/* 取正文第一行纯文字，末尾补省略号 */
	function excerpt(body, max) {
		max = max || 88;
		var lines = String(body || '')
			.replace(/\r/g, '')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
			.replace(/^#{1,6}\s+/gm, '')
			.replace(/^>\s?/gm, '')
			.replace(/^[-*+]\s+/gm, '')
			.replace(/```[\s\S]*?```/g, '')
			.split('\n');
		var line = '';
		for (var i = 0; i < lines.length; i++) {
			var t = lines[i].trim();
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

	/* ---------------------------- 数据 ---------------------------- */

	function fetchPosts() {
		return fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' })
			.then(function (r) {
				if (!r.ok) { throw new Error('HTTP ' + r.status); }
				return r.json();
			})
			.then(function (data) {
				var posts = (data && data.posts) || [];
				posts = posts.filter(function (p) { return p && p.title; });
				posts.forEach(function (p) {
					p.date = normalizeDate(p.date);
					p.category = (p.category || '其它');
					if (CATEGORIES.indexOf(p.category) === -1) { p.category = '其它'; }
				});
				posts.sort(function (a, b) {
					if (a.date === b.date) { return String(b.id).localeCompare(String(a.id)); }
					return a.date < b.date ? 1 : -1;
				});
				return posts;
			});
	}

	function postUrl(p) {
		var base = document.body.getAttribute('data-base') || '';
		return base + 'post.html?id=' + encodeURIComponent(p.id);
	}

	/* ---------------------------- 列表页 ---------------------------- */

	function initList(posts) {
		var wrap = document.getElementById('postList');
		var tabs = document.getElementById('tabs');
		if (!wrap) { return; }

		var current = '全部';
		var counts = { '全部': posts.length };
		CATEGORIES.forEach(function (c) { counts[c] = 0; });
		posts.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });

		if (tabs) {
			Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (btn) {
				var cat = btn.getAttribute('data-cat');
				var b = btn.querySelector('b');
				if (b && counts[cat] != null) { b.textContent = counts[cat]; }
				btn.addEventListener('click', function () {
					current = cat;
					Array.prototype.forEach.call(tabs.querySelectorAll('.tab'), function (x) {
						x.classList.toggle('is-on', x === btn);
					});
					render();
				});
			});
		}

		function render() {
			var list = posts.filter(function (p) { return current === '全部' || p.category === current; });
			if (!list.length) {
				wrap.innerHTML =
					'<div class="empty">' +
						'<div class="empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
						'<h3>' + (posts.length ? '这个栏目还空着' : '还没有文章') + '</h3>' +
						'<p>' + (posts.length ? '换一个标签看看，或者稍后再来。' : '去后台写第一篇，保存后自动出现在这里。') + '</p>' +
						(posts.length ? '' : '<a href="admin.html">写第一篇</a>') +
					'</div>';
				return;
			}
			wrap.innerHTML = list.map(function (p, i) {
				var d = shortDate(p.date);
				return '<a class="post-row reveal" style="transition-delay:' + Math.min(i * 45, 300) + 'ms" href="' + postUrl(p) + '">' +
					'<div class="post-date"><strong>' + d.md + '</strong>' + d.y + '</div>' +
					'<div>' +
						'<h2 class="post-row-title">' + escapeHtml(p.title) + '</h2>' +
						'<p class="post-row-excerpt">' + escapeHtml(excerpt(p.body)) + '</p>' +
						'<div class="post-row-meta">' +
							'<span class="chip' + (p.category === '随笔' ? ' chip--violet' : '') + '">' + p.category + '</span>' +
							'<span class="dot"></span><span>' + readingTime(p.body) + '</span>' +
						'</div>' +
					'</div>' +
					'<span class="post-row-go"><i class="fa-solid fa-arrow-right"></i></span>' +
				'</a>';
			}).join('');
			requestAnimationFrame(function () {
				Array.prototype.forEach.call(wrap.querySelectorAll('.reveal'), function (el) {
					el.classList.add('is-in');
				});
			});
		}

		render();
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

		host.innerHTML =
			'<a class="article-back" href="blog.html"><i class="fa-solid fa-arrow-left"></i> 随写</a>' +
			'<div class="article-head">' +
				'<span class="chip chip--violet">' + p.category + '</span>' +
				'<h1 class="article-title">' + escapeHtml(p.title) + '</h1>' +
				'<div class="article-meta">' +
					'<span>' + p.date + '</span><span class="dot"></span>' +
					'<span>' + readingTime(p.body) + '</span>' +
					(tags ? '<span class="dot"></span>' + tags : '') +
				'</div>' +
			'</div>' +
			'<div class="article-body" id="articleBody">' + renderMarkdown(p.body) + '</div>';

		/* 上下篇 */
		var prev = posts[idx + 1];
		var next = posts[idx - 1];
		if (prev || next) {
			var nav = document.createElement('div');
			nav.className = 'article-nav';
			nav.innerHTML =
				(prev ? '<a href="' + postUrl(prev) + '"><span>上一篇</span><strong>' + escapeHtml(prev.title) + '</strong></a>'
					: '<span class="is-empty"></span>') +
				(next ? '<a class="next" href="' + postUrl(next) + '"><span>下一篇</span><strong>' + escapeHtml(next.title) + '</strong></a>'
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
		var wants = document.getElementById('postList') ||
			document.getElementById('articleBody') ||
			document.getElementById('latestPosts');
		if (!wants) { return; }

		fetchPosts().then(function (posts) {
			if (document.getElementById('postList')) { initList(posts); }
			if (document.getElementById('articleBody')) { initArticle(posts); }
			if (document.getElementById('latestPosts')) { initLatest(posts); }
		}).catch(function (err) {
			var msg = '<div class="notice"><h3>文章加载失败</h3><p>' +
				'如果你是在本地双击打开的 HTML，浏览器会拦截读取 <code>data/posts.json</code>。' +
				'请用仓库里的 <code>preview.bat</code> 起一个本地服务再看。</p>' +
				'<p style="margin-top:8px;color:var(--faint)">' + escapeHtml(err && err.message) + '</p></div>';
			if (document.getElementById('postList')) { document.getElementById('postList').innerHTML = msg; }
			if (document.getElementById('latestPosts')) {
				document.getElementById('latestPosts').innerHTML = '<div class="latest-empty">文章加载失败</div>';
			}
		});
	}

	window.BlogKit = {
		fetchPosts: fetchPosts,
		renderMarkdown: renderMarkdown,
		excerpt: excerpt,
		escapeHtml: escapeHtml,
		CATEGORIES: CATEGORIES
	};

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();