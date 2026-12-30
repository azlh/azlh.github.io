/*
 * 单页中英切换（合并原 indexe.html）
 * 思路：以中文原文为 key 建立词典，切换时逐个文本节点替换；
 *       每个节点的原始值只在首次索引时记录一次，切回中文即原样还原。
 * 不依赖任何 class / 结构改动，以后改 HTML 也不会失效（只要中文原文不变）。
 */
(function () {
	'use strict';

	/* ---------------- 词典：中文 → 英文 ---------------- */
	var TEXT = {
		/* 导航 */
		'首页': 'Home',
		'主页': 'Home',
		'在下': 'About',
		'经历': 'Career',
		'能力': 'Skills',
		'奇思': 'Projects',
		'随写': 'Journal',
		'联系': 'Contact',

		/* 首屏 */
		'阿左': 'Carl',
		'幸会, 在下': "Hi, I'm",
		'一介凡人.': 'an ordinary person.',
		'有趣灵魂.': 'an interesting soul.',
		'写写画画.': 'an inspirational writer.',
		'为一片落叶, 去驻足聆听它作为有机体的最后一声呐喊': 'I took time to stop and admire the last shout of fallen leaves as an organism.',
		'这既是浪漫又是愚蠢': 'This is both romantic and stupid.',
		'收藏': 'Favorite',

		/* 我是 */
		'我是': 'About me',
		'阿左是我用了许久的绰号, 你可以这样称呼我.': 'Carl as my English name in junior high school in 2008.',
		'李华是我的本名, 当然你也能这样称呼我.': 'The reason why I chose it is because there are few letters and simple pronunciation.',
		'生于鹭岛, 学于申城, 根在中华, 心系天下.': 'My Chinese name is 李华-Li Hua-, maybe you canot make the sound of Hua,',
		'" 裳裳者华，或黄或白。左之左之，君子宜之。"': 'just call me Carl.',
		'姓名:': 'Name:',
		'李华': 'Carl Li',
		'现职:': 'Role:',
		'设计': 'Design',
		'现居:': 'Based in:',
		'厦门': 'Xiamen',
		'厦门市湖里区': 'Huli District, Xiamen',
		'邮箱:': 'Email:',
		'微信:': 'WeChat:',
		'对话': 'Talk',
		'扫码': 'Scan',

		/* 浅学 */
		'浅学': 'Skills',
		'技能': 'Skills',
		'网页': 'Web',
		'品牌': 'Brand',
		'文案': 'Copy',
		'图像': 'Image',
		'图像绘制,处理,设计': 'Drawing, retouching, design',
		'演示': '3D',
		'动态演示,三维建模': 'Motion graphics, 3D modelling',
		'视频': 'Video',
		'音频视频编辑,特效处理': 'Editing, VFX, sound',
		'品牌全案, 营销方案': 'Brand systems, marketing plans',
		'编程': 'Code',
		'网页代码, 脚本爬虫': 'Web code, scraping scripts',
		'摄影': 'Photo',
		'单反拍摄, 样品,模特': 'DSLR, product & model shoots',

		/* 经历 */
		'工作': 'Work',
		'教育': 'Education',
		'设计主管': 'Design Lead',
		'2023-至今': '2023 — now',
		'/ 防骚扰隐去.': '/ employer undisclosed.',
		'统筹项目,负责产品外观功能,及配套包装一体化,主导品牌全案搭建:品牌标识,视觉体系,线上店铺,网页视觉,数据分析,迭代优化产品方案.':
			'Own the project end to end: product form and function, packaging as one system, and the whole brand build — identity, visual language, online store, web visuals, data review, and iteration.',
		'视觉传达与设计': 'Visual Communication Design',
		'/ 上海师范大学': '/ Shanghai Normal University',
		'懂艺术, 悉市场, 察人性, 革故鼎新, 创造价值, 方为视传.':
			'Know art, read the market, see people, break the old, create value — that is visual communication.',

		/* 简历获取 */
		'Résumé · 完整版': 'Résumé · Full version',
		'简历获取': 'Get the résumé',
		'含完整项目案例与量化业绩 · 需许可码 · 当日有效': 'Full case studies and measured results · access code required · valid today only',
		'本页完整简历仅供受邀方查阅。': 'This résumé is shared with invited parties only.',
		'请向本人索取当日许可码后进入。': "Ask me for today's access code to continue.",
		'进入': 'Enter',
		'许可码每日更新 · 当日有效': 'New code every day · valid today only',

		/* 项目 */
		'项目': 'Projects',
		'奇思 · 自己写的工具和游戏，都在这儿跑着。': 'Small tools and games I built myself — all running live.',
		'见微知著': 'Taxonomy Index',
		'生物分类 · 检索与图鉴': 'Species · search & field guide',
		'个人小店': 'Cloud Shop',
		'感谢你的充电': 'Thank you for your recharge.',
		'幼儿教育': 'Kids Learning',
		'给小孩的互动练习': 'Interactive drills for kids',
		'云棋牌室': 'Cloud Arcade',
		'线上棋牌 · 对局娱乐': 'Board & card games online',
		'更多详见 github.com/azlh/': 'More on github.com/azlh/',

		/* 随写 */
		'查看全部文章': 'Read all posts',
		'其它': 'Other',
		'随笔': 'Notes',
		'分享': 'Sharing',
		'写作': 'Writing',
		'全部': 'All',

		/* 联系 */
		'沟通常乐': 'Keep in touch',
		'请君提笔': 'Leave a note',
		'辍笔': 'Send'
	};

	/* ---------------- 属性类文案 ---------------- */
	var ATTR = {
		'微信二维码': 'WeChat QR code',
		'尊姓大名': 'Your name',
		'联系邮箱': 'Your email',
		'留诗一首': 'Your message',
		'请输入许可码': 'Enter access code'
	};

	var KEY = 'azlh-lang';
	var nodes = null;   // {n, key, lead, tail, orig}
	var attrs = null;   // {el, name, orig}
	var current = 'zh';

	function norm(s) {
		return s.replace(/\s+/g, ' ').trim();
	}

	/* 首次索引：把每个文本节点 / 属性与其原文绑定 */
	function index() {
		if (nodes) { return; }
		nodes = [];
		attrs = [];

		var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
		var n;
		while ((n = walker.nextNode())) {
			var parent = n.parentNode;
			if (!parent || parent.nodeName === 'SCRIPT' || parent.nodeName === 'STYLE') { continue; }
			/* 打字机输出区的内容由 typed 插件实时写入，交给 restartTyped 处理，不要在此静态替换 */
			if (parent.closest && parent.closest('.typed-title')) { continue; }
			var raw = n.nodeValue;
			var key = norm(raw);
			if (!key || !TEXT[key]) { continue; }
			nodes.push({
				n: n,
				key: key,
				lead: raw.match(/^\s*/)[0],
				tail: raw.match(/\s*$/)[0],
				orig: raw
			});
		}

		Array.prototype.forEach.call(document.querySelectorAll('[placeholder], [title], [alt]'), function (el) {
			['placeholder', 'title', 'alt'].forEach(function (name) {
				var v = el.getAttribute(name);
				if (v && ATTR[v]) {
					attrs.push({ el: el, name: name, orig: v });
				}
			});
		});
	}

	function apply(next) {
		index();
		var en = next === 'en';

		nodes.forEach(function (item) {
			item.n.nodeValue = en ? (item.lead + TEXT[item.key] + item.tail) : item.orig;
		});

		attrs.forEach(function (a) {
			a.el.setAttribute(a.name, en ? ATTR[a.orig] : a.orig);
		});

		document.documentElement.lang = en ? 'en' : 'zh-CN';
		document.title = en ? 'AZLH · Carl Li' : '左之';

		var toggle = document.getElementById('langToggle');
		if (toggle) {
			toggle.textContent = en ? '中文' : 'ENGLISH';
			toggle.setAttribute('aria-label', en ? '切换到中文' : 'Switch to English');
		}

		current = en ? 'en' : 'zh';
	}

	/* 打字效果用 stringsElement 取词，切换语言后需要重启一次 */
	function restartTyped() {
		var $ = window.jQuery;
		if (!$ || !$.fn || !$.fn.typed) { return; }
		var $strings = $('.typing-title');
		if (!$strings.length) { return; }

		$('.typed-title').each(function () {
			var $old = $(this);
			var inst = $old.data('typed');

			/* 停掉旧实例（typed.js 的 stop 是布尔位而非方法，需手动置位 + 清定时器） */
			if (inst) {
				inst.stop = true;
				clearTimeout(inst.timeout);
				if (inst.cursor) { inst.cursor.remove(); }
			}

			/* 光标是插件用 .after() 插在元素外的兄弟节点，换元素时要一并清掉，否则会出现两个 */ 
			$old.parent().children('.typed-cursor').remove();

			var fresh = document.createElement('span');
			fresh.className = this.className;
			this.parentNode.replaceChild(fresh, this);
			$(fresh).typed({
				stringsElement: $strings,
				backDelay: 1000,
				typeSpeed: 0,
				loop: true
			});
		});
	}

	window.AZLHLang = {
		get: function () { return current; },
		set: function (lang, silent) {
			apply(lang === 'en' ? 'en' : 'zh');
			try { localStorage.setItem(KEY, current); } catch (e) { }
			if (!silent) { restartTyped(); }
		},
		toggle: function () { window.AZLHLang.set(current === 'en' ? 'zh' : 'en'); }
	};

	document.addEventListener('DOMContentLoaded', function () {
		/* 优先级：URL 上的 ?lang= > 上次选择 > 浏览器语言 */
		var fromUrl = (location.search.match(/[?&]lang=(en|zh)/i) || [])[1];
		var saved = null;
		try { saved = localStorage.getItem(KEY); } catch (e) { }
		var guess = fromUrl || saved || ((navigator.language || '').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en');

		var toggle = document.getElementById('langToggle');
		if (toggle) {
			toggle.addEventListener('click', function (e) {
				e.preventDefault();
				window.AZLHLang.toggle();
			});
		}

		/* 英文首屏：script.js 已在解析阶段用中文词表启动了打字机，这里翻完词表再重启一次 */
		if (guess === 'en') { window.AZLHLang.set('en'); }
		else { apply('zh'); }
	});
})();