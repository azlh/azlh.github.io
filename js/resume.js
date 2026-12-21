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

	/* ---------------- 打印 ---------------- */
	var printBtn = document.getElementById('printBtn');
	if (printBtn) {
		printBtn.addEventListener('click', function () { window.print(); });
	}

})();