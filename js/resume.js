/* ==========================================================================
   Resume.html 交互
   纯原生实现（无需 jQuery）：滚动进度、顶栏收缩、滚动入场、数字递增、
   案例灯箱、返回顶部、导航高亮、打印。
   ========================================================================== */

(function () {
	'use strict';

	var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ---------------- 滚动进度 + 顶栏状态 + 返回顶部 ---------------- */
	var progress = document.getElementById('progress');
	var topbar = document.getElementById('topbar');
	var toTop = document.getElementById('toTop');

	function onScroll() {
		var doc = document.documentElement;
		var max = doc.scrollHeight - doc.clientHeight;
		var y = window.pageYOffset || doc.scrollTop;

		if (progress) {
			progress.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
		}
		if (topbar) {
			topbar.classList.toggle('is-stuck', y > 60);
		}
		if (toTop) {
			toTop.classList.toggle('is-show', y > window.innerHeight * 0.8);
		}
	}

	window.addEventListener('scroll', onScroll, { passive: true });
	window.addEventListener('resize', onScroll);
	onScroll();

	if (toTop) {
		toTop.addEventListener('click', function () {
			window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
		});
	}

	/* ---------------- 滚动入场 ---------------- */
	var reveals = Array.prototype.slice.call(document.querySelectorAll('.reveal'));

	if (!('IntersectionObserver' in window) || reduceMotion) {
		reveals.forEach(function (el) { el.classList.add('is-in'); });
	} else {
		var revealObserver = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (entry.isIntersecting) {
					entry.target.classList.add('is-in');
					revealObserver.unobserve(entry.target);
				}
			});
		}, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });

		reveals.forEach(function (el) { revealObserver.observe(el); });

		/* 兜底：进入视口却没被观察到的元素，直接显示（防止内容空白） */
		var sweep = function () {
			var vh = window.innerHeight;
			reveals.forEach(function (el) {
				if (el.classList.contains('is-in')) { return; }
				var r = el.getBoundingClientRect();
				if (r.top < vh * 0.94 && r.bottom > 0) {
					el.classList.add('is-in');
					revealObserver.unobserve(el);
				}
			});
		};
		window.addEventListener('load', function () { window.setTimeout(sweep, 260); });
	}

	/* ---------------- 数字递增 ---------------- */
	var nums = Array.prototype.slice.call(document.querySelectorAll('.fig-num .num'));

	function runCount(el) {
		var target = parseFloat(el.getAttribute('data-count')) || 0;
		if (reduceMotion) {
			el.textContent = target;
			return;
		}
		var duration = 1500;
		var start = null;

		function step(now) {
			if (start === null) { start = now; }
			var p = Math.min((now - start) / duration, 1);
			var eased = 1 - Math.pow(1 - p, 3);
			el.textContent = Math.round(target * eased);
			if (p < 1) {
				window.requestAnimationFrame(step);
			} else {
				el.textContent = target;
			}
		}
		window.requestAnimationFrame(step);
	}

	if (nums.length) {
		if (!('IntersectionObserver' in window)) {
			nums.forEach(runCount);
		} else {
			var numObserver = new IntersectionObserver(function (entries) {
				entries.forEach(function (entry) {
					if (entry.isIntersecting) {
						runCount(entry.target);
						numObserver.unobserve(entry.target);
					}
				});
			}, { threshold: 0.4 });
			nums.forEach(function (el) { numObserver.observe(el); });
		}
	}

	/* ---------------- 案例灯箱 ---------------- */
	var lb = document.getElementById('lightbox');
	var lbImg = document.getElementById('lbImg');
	var lbCap = document.getElementById('lbCap');
	var lbClose = document.getElementById('lbClose');

	if (lb && lbImg) {
		document.querySelectorAll('.wcard').forEach(function (card) {
			card.addEventListener('click', function () {
				lbImg.src = card.getAttribute('data-img') || '';
				lbImg.alt = card.getAttribute('data-cap') || '';
				if (lbCap) { lbCap.textContent = card.getAttribute('data-cap') || ''; }
				if (typeof lb.showModal === 'function') {
					lb.showModal();
				} else {
					window.open(lbImg.src, '_blank');
				}
			});
		});

		// 点击遮罩关闭
		lb.addEventListener('click', function (e) {
			var rect = lb.getBoundingClientRect();
			var outside = e.clientX < rect.left || e.clientX > rect.right ||
				e.clientY < rect.top || e.clientY > rect.bottom;
			if (outside) { lb.close(); }
		});

		if (lbClose) {
			lbClose.addEventListener('click', function () { lb.close(); });
		}
	}

	/* ---------------- 导航高亮 ---------------- */
	var navLinks = Array.prototype.slice.call(document.querySelectorAll('#topnav a'));

	if (navLinks.length && 'IntersectionObserver' in window) {
		var sections = navLinks.map(function (a) {
			return document.querySelector(a.getAttribute('href'));
		}).filter(Boolean);

		var navObserver = new IntersectionObserver(function (entries) {
			entries.forEach(function (entry) {
				if (!entry.isIntersecting) { return; }
				navLinks.forEach(function (a) {
					a.classList.toggle('is-active', a.getAttribute('href') === '#' + entry.target.id);
				});
			});
		}, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });

		sections.forEach(function (sec) { navObserver.observe(sec); });
	}

	/* ---------------- Hero：动态别名（打字效果） ---------------- */
	var aliasText = document.getElementById('aliasText');

	if (aliasText) {
		var aliasWords = ['一介凡人.', '有趣灵魂.', '写写画画.'];
		var wIdx = 0;
		var chIdx = 0;
		var deleting = false;

		var typeStep = function () {
			var word = aliasWords[wIdx];

			if (!deleting) {
				chIdx += 1;
				aliasText.textContent = word.slice(0, chIdx);
				if (chIdx >= word.length) {
					deleting = true;
					return window.setTimeout(typeStep, 1900);
				}
				return window.setTimeout(typeStep, 135);
			}

			chIdx -= 1;
			aliasText.textContent = word.slice(0, chIdx);
			if (chIdx <= 0) {
				deleting = false;
				wIdx = (wIdx + 1) % aliasWords.length;
				return window.setTimeout(typeStep, 380);
			}
			return window.setTimeout(typeStep, 55);
		};

		aliasText.textContent = '';
		window.setTimeout(typeStep, 800);
	}

	/* ---------------- Hero：柔光跟随 + 滚动淡出 ---------------- */
	var hero = document.querySelector('.hero');
	var heroInner = document.querySelector('.hero-inner');

	if (hero && window.matchMedia && window.matchMedia('(hover: hover)').matches) {
		hero.addEventListener('mousemove', function (e) {
			var r = hero.getBoundingClientRect();
			hero.style.setProperty('--hx', ((e.clientX - r.left) / r.width * 100).toFixed(2) + '%');
			hero.style.setProperty('--hy', ((e.clientY - r.top) / r.height * 100).toFixed(2) + '%');
			hero.classList.add('is-live');
		});
	}

	if (heroInner && !reduceMotion) {
		var heroFade = function () {
			var y = window.pageYOffset || document.documentElement.scrollTop;
			var h = window.innerHeight || 1;
			if (y > h * 1.15) { return; }
			heroInner.style.transform = 'translate3d(0,' + (-y * 0.07).toFixed(1) + 'px,0)';
			heroInner.style.opacity = (1 - (y / (h * 0.85)) * 0.8).toFixed(3);
		};
		window.addEventListener('scroll', heroFade, { passive: true });
		heroFade();
	}

	/* ---------------- 履历折叠 ---------------- */
	Array.prototype.forEach.call(document.querySelectorAll('.tmore-btn'), function (btn) {
		var target = document.getElementById(btn.getAttribute('data-more'));
		var label = btn.querySelector('.tmore-txt');
		if (!target || !label) { return; }

		var openLabel = label.textContent.trim();

		btn.addEventListener('click', function () {
			var open = target.classList.toggle('is-open');
			btn.classList.toggle('is-open', open);
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
			label.textContent = open ? '收起' : openLabel;
		});
	});

	/* ---------------- 能力卡：光标柔光 ---------------- */
	if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
		Array.prototype.forEach.call(document.querySelectorAll('.mcard'), function (card) {
			card.addEventListener('mousemove', function (e) {
				var r = card.getBoundingClientRect();
				card.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(2) + '%');
				card.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(2) + '%');
			});
		});
	}

	/* ---------------- 数字带：悬停复跳 ---------------- */
	Array.prototype.forEach.call(document.querySelectorAll('.fig'), function (fig) {
		var num = fig.querySelector('.num');
		if (!num) { return; }

		var stamp = 0;

		fig.addEventListener('mouseenter', function () {
			var target = parseFloat(num.getAttribute('data-count')) || 0;
			var id = ++stamp;

			fig.classList.remove('is-hit');
			void fig.offsetWidth;
			fig.classList.add('is-hit');

			var duration = 640;
			var started = performance.now();

			var run = function () {
				if (id !== stamp) { return; }
				var p = Math.min((performance.now() - started) / duration, 1);
				var eased = 1 - Math.pow(1 - p, 3);
				num.textContent = Math.round(target * eased);
				if (p < 1) {
					window.setTimeout(run, 16);
				} else {
					num.textContent = target;
				}
			};

			num.textContent = '0';
			window.setTimeout(run, 16);
		});
	});

	/* ---------------- 打印 ---------------- */
	var printBtn = document.getElementById('printBtn');
	if (printBtn) {
		printBtn.addEventListener('click', function () { window.print(); });
	}

})();