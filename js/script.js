/*
 * 站点交互脚本（精简版）
 * 只保留本站在用的模块：预加载层、单页导航、移动菜单、打字效果、
 * 自定义滚动条、技能圆环、图片灯箱、滚动动画、数字计数。
 * 模板里未使用的 isotope/owl/拉动栏/粘性侧边/表单校验等代码已移除。
 */
(function ($) {

	"use strict";

	/* ---------- 预加载层：DOM 就绪即隐藏，不必等所有图片加载完 ---------- */
	function handlePreloader() {
		var $preloader = $('.preloader');
		if (!$preloader.length) { return; }
		$preloader.delay(100).fadeOut(400);
	}

	/* ---------- 单页导航（移动端菜单） ---------- */
	if ($('.scroll-nav').length) {
		$('.scroll-nav ul').onePageNav();
	}

	$('[data-toggle="tooltip"]').tooltip();

	// 点击导航项后自动收起移动端菜单
	$('.mobile-menu .scroll-nav .navigation li a').on('click', function () {
		if ($(window).width() <= 1199) {
			$('.mobile-menu .navbar-toggle').trigger('click');
		}
	});

	/* ---------- 首页标题打字效果 ---------- */
	if ($('.typed-title').length && $('.typing-title').length) {
		$('.typed-title').typed({
			stringsElement: $('.typing-title'),
			backDelay: 1000,
			typeSpeed: 0,
			loop: true
		});
	}

	/* ---------- 自定义滚动条（仅桌面端） ---------- */
	function customScrollbar() {
		if ($(window).width() > 1199 && $('.card-inner').length) {
			$('.card-inner').niceScroll();
		}
	}
	customScrollbar();

	/* ---------- 卡片切换 ---------- */
	var container = $('.card-outer .container');
	var innerbox = $('.card-outer .card-inner-box');
	var card_items = $('.card-item');
	var animation_in = container.data('animation-in');
	var animation_out = container.data('animation-out');

	$('.main-menu').on('click', 'a', function () {

		var id = $(this).attr('href');
		if (!id || id.charAt(0) !== '#' || !$(id).length) { return true; }

		var card_item = $(id);
		var menu_items = $('.main-menu li');
		var menu_item_home = $('.main-menu li.home');
		var menu_item = $(this).closest('li');

		if (!menu_item.hasClass('active') && $('#home').length) {

			menu_items.removeClass('active');
			container.find(card_items).removeClass('animated ' + animation_in);

			if (container.hasClass('opened')) {
				container.find(card_items).addClass('animated ' + animation_out);
			}

			menu_item.addClass('active');
			container.addClass('opened');
			container.find(card_item).removeClass('animated ' + animation_out);
			container.find(card_item).addClass('animated ' + animation_in);

			$(card_items).addClass('hide-item');
			$(card_item).removeClass('hide-item').addClass('active');
		}

		if (!menu_item_home.hasClass('active')) {
			$(innerbox).addClass('offsetleft');
		} else {
			$(innerbox).removeClass('offsetleft');
		}

		return false;
	});

	/* ---------- 技能圆环 ---------- */
	if ($('.dial').length) {
		$('.dial').appear(function () {
			var elm = $(this);
			var perc = elm.attr('value');

			elm.knob({
				'value': 0,
				'min': 0,
				'max': 100,
				'skin': 'tron',
				'readOnly': true,
				'thickness': 0.12,
				'dynamicDraw': true,
				'displayInput': false
			});

			$({ value: 0 }).animate({ value: perc }, {
				duration: 2000,
				easing: 'swing',
				progress: function () {
					elm.val(Math.ceil(this.value)).trigger('change');
				}
			});

		}, { accY: 0 });
	}

	/* ---------- 案例图灯箱 ---------- */
	if ($('.lightbox-image').length) {
		$('.lightbox-image').fancybox({
			openEffect: 'fade',
			closeEffect: 'fade',
			helpers: {
				media: {}
			}
		});
	}

	/* ---------- 滚动进入动画 ---------- */
	if ($('.wow').length) {
		new WOW({
			boxClass: 'wow',
			animateClass: 'animated',
			offset: 0,
			mobile: true,
			live: true
		}).init();
	}

	/* ---------- 数字计数 ---------- */
	if ($('.count-box').length) {
		$('.count-box').appear(function () {
			var $t = $(this),
				n = $t.find('.count-text').attr('data-stop'),
				r = parseInt($t.find('.count-text').attr('data-speed'), 10) || 2000;

			if (!$t.hasClass('counted')) {
				$t.addClass('counted');
				$({ countNum: $t.find('.count-text').text() }).animate({ countNum: n }, {
					duration: r,
					easing: 'linear',
					step: function () {
						$t.find('.count-text').text(Math.floor(this.countNum));
					},
					complete: function () {
						$t.find('.count-text').text(this.countNum);
					}
				});
			}

		}, { accY: 0 });
	}

	/* ---------- 生命周期 ---------- */
	$(handlePreloader);

	$(window).on('resize', function () {
		customScrollbar();
	});

})(window.jQuery);
