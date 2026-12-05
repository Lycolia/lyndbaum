//##############################################################################
// dialog functions
//##############################################################################
{
////////////////////////////////////////////////////////////////////////////////
// sub functions
////////////////////////////////////////////////////////////////////////////////
// idで要素を探す。同じidが2つ以上あるときは使わない（adiary.js の secure() と同じ）
function secure(sel) {
	const id   = sel.replace(/^#/, '');
	const list = document.querySelectorAll('[id="' + id.replace(/["\\]/g, '\\$&') + '"]');
	if (list.length > 1) {
		console.error('secure() error! : id="' + id + '" is duplicate.');
		return null;
	}
	return list[0] || null;
}
function to_dom(x) {
	return x instanceof Node ? x : null;
}
function create(tag, cls) {
	const dom = document.createElement(tag);
	if (cls) dom.className = cls;
	return dom;
}
function add_class(dom, cls) {
	const ary = String(cls).split(/\s+/).filter(Boolean);
	if (ary.length) dom.classList.add(...ary);
}
// 文字列はHTML、要素は要素を足す
function append_any(dom, x) {
	if (x === undefined || x === null) return;
	if (x instanceof Node) return dom.appendChild(x);
	dom.insertAdjacentHTML('beforeend', String(x));
}
// jQueryの .outerWidth()、.outerHeight()。CSSの計算値から求める（getBoundingClientRectとは端数が違う）
function outer(dom, dim) {
	const cs  = getComputedStyle(dom);
	const val = cs[dim];
	if (val === 'auto' || isNaN(parseFloat(val)))
		return dim === 'width' ? dom.offsetWidth : dom.offsetHeight;
	if (cs.boxSizing === 'border-box') return parseFloat(val);

	const ary = dim === 'width' ? ['Left', 'Right'] : ['Top', 'Bottom'];
	let   x   = parseFloat(val);
	for(const s of ary)
		x += (parseFloat(cs['padding' + s]) || 0) + (parseFloat(cs['border' + s + 'Width']) || 0);
	return x;
}
function outer_w(dom) { return outer(dom, 'width');  }
function outer_h(dom) { return outer(dom, 'height'); }
// jQueryの $(window).width()、.height()
function win_w() { return document.documentElement.clientWidth;  }
function win_h() { return document.documentElement.clientHeight; }
// jQueryの .css() に数を渡したとき（pxを付ける）
function px(v) { return typeof(v) === 'number' ? v + 'px' : v; }
function in_body(dom) { return document.body.contains(dom); }

////////////////////////////////////////////////////////////////////////////////
// z-index順に、bodyに足す
////////////////////////////////////////////////////////////////////////////////
const ZIndexStart = 1000;
let   ui_objs     = [];
const ui_zindex   = new WeakMap();

$$.ui_append = function(dom) {
	if (!dom) return;

	let zindex = ZIndexStart - 1;
	ui_objs = ui_objs.filter(function(x){
		if (!in_body(x)) return false;
		const zi = ui_zindex.get(x);
		if (zindex<zi) zindex=zi;
		return true;
	});
	ui_objs.push(dom);

	dom.style.zIndex = ++zindex;
	ui_zindex.set(dom, zindex);

	// 読み込んだHTMLの<script>は、読み込んだ側が take_scripts() で動かす
	document.body.appendChild(dom);
};

$$.overlay = function() {
	return create('div', 'ui-overlay aui-overlay');
};
$$.overlay_show = function() {
	const overlay = this.overlay();
	this.ui_append(overlay);
	return overlay;
};

////////////////////////////////////////////////////////////////////////////////
// 読み込んだHTMLの<script>を、後で動かす
////////////////////////////////////////////////////////////////////////////////
//	const scripts = $$.take_scripts(dom);	… 中の<script>を取り出し、目印に置き換える
//	（ダイアログを開くなど、文書に入れた後で）scripts.run();
// innerHTML で入れた<script>は動かないので、取り出しておき、後で作り直して動かす。
// 動かすのは、type が無いか JavaScript のものだけ（text/template などはそのまま残す）
const ScriptType = /^$|^module$|\/(?:java|ecma)script/i;
$$.take_scripts = function(dom) {
	const ary = [];
	dom.querySelectorAll('script').forEach(function(scr){
		if (!ScriptType.test(scr.getAttribute('type') || '')) return;
		const mark = document.createComment('script');
		scr.replaceWith(mark);
		ary.push({ mark: mark, script: scr });
	});
	return {
		run: function() {
			for(const x of ary) {
				const scr = document.createElement('script');
				for(const a of x.script.attributes) scr.setAttribute(a.name, a.value);
				scr.textContent = x.script.textContent;
				x.mark.replaceWith(scr);
			}
		}
	};
};

////////////////////////////////////////////////////////////////////////////////
// progressbar
////////////////////////////////////////////////////////////////////////////////
//	const bar = $$.progressbar(dom, { value: 0, change: func(value), complete: func(value) });
//	bar.set(50);	bar.value();
// 呼ぶたびに作り直す（中の .ui-progressbar-value を作り直し、changeを呼ぶ）
$$.progressbar = function(dom, opt) {
	opt = opt || {};
	dom.querySelectorAll('.ui-progressbar-value').forEach(function(x){ x.remove() });
	const bar = create('div', 'ui-progressbar-value');
	dom.classList.add('ui-progressbar');
	dom.appendChild( bar );

	const data = { change: opt.change, complete: opt.complete };
	let   init = true;
	const ret  = {
		value: function(){ return data.value },
		set:   function(o){
			if (typeof(o) !== 'object') o = { value: o };
			if (o.change)   data.change   = o.change;
			if (o.complete) data.complete = o.complete;

			const old   = data.value;
			const value = o.value;
			data.value  = value;
			bar.style.width = value + '%';

			if (init || data.change && old != value) data.change  (data.value);
			if (        data.complete && 100 <= value) data.complete(data.value);
			init = false;
			return ret;
		}
	};
	return ret.set(opt.value);
};

////////////////////////////////////////////////////////////////////////////////
// show / hide with delay
////////////////////////////////////////////////////////////////////////////////
// jQueryの.show(300)、.hide(300)、.toggle(300)、.show()、.hide()と同じ動き。
// 高さ、幅、余白、濃さを0から広げて出す、または0まで縮めて隠す（swing）。
// 出ている要素を出す、隠れている要素を隠すときは何もしない。
// 動いている間に呼ぶと、終わった後に動く（jQueryのfxの列と同じ）
//	adiary.show_delay(dom)	adiary.hide_delay(dom)	adiary.toggle_delay(dom)
//	adiary.show(dom)	adiary.hide(dom)	… すぐに出す、隠す
//	adiary.showing(dom)	… 動いている途中か（jQueryの:animated）。フェードの途中も含む
// フェードは、大きさを変えずに濃さだけを変えて出す（動きはbase.cssの.aui-fade-in）。
// 隠すときは、すぐに隠す。msが0のとき、OSで動きを減らす設定のときは、すぐに出す。
//	adiary.fade_show(dom, ms)	adiary.fade_toggle(dom, ms)
// jQueryと同じ順に書く（styleの並びも同じになる）
const ShowProps = ['height', 'paddingTop', 'marginTop', 'paddingRight', 'marginRight',
		   'paddingBottom', 'marginBottom', 'paddingLeft', 'marginLeft', 'width', 'opacity'];
const OldDisplay = new WeakMap();	// 隠す前のdisplay（jQueryのdataPrivの"display"）
const Anim       = new WeakMap();	// 動いている間：{ queue: [後で動かすもの] }
const FadeBound  = new WeakSet();	// フェードの終わりを受ける処理を付けた要素
const FadeClass  = 'aui-fade-in';

function is_hidden(dom) {	// jQueryのisHiddenWithinTree
	return dom.style.display === 'none'
	    || dom.style.display === '' && dom.isConnected && getComputedStyle(dom).display === 'none';
}
function default_display(dom) {	// jQueryのgetDefaultDisplay
	const tmp = document.body.appendChild( document.createElement(dom.nodeName) );
	const display = getComputedStyle(tmp).display;
	tmp.remove();
	return display === 'none' ? 'block' : display;
}
function show_now(dom) {	// jQueryのshowHide(dom, true)
	let val = null;
	if (dom.style.display === 'none') {
		val = OldDisplay.get(dom) || null;
		if (!val) dom.style.display = '';
	}
	if (dom.style.display === '' && is_hidden(dom)) val = default_display(dom);
	if (val != null) dom.style.display = val;
}
function hide_now(dom) {	// jQueryのshowHide(dom)
	const display = dom.style.display;
	if (display === 'none') return;
	OldDisplay.set(dom, display);
	dom.style.display = 'none';
}
// 動いている間は列に入れる
function enqueue(dom, func) {
	const a = Anim.get(dom);
	if (a) return a.queue.push(func);
	func();
}
// 動き終わったら、列のものを順に動かす
function dequeue(dom) {
	const a = Anim.get(dom);
	Anim.delete(dom);
	const rest = a ? a.queue : [];
	while(rest.length) {
		rest.shift()();
		const b = Anim.get(dom);
		if (b) return b.queue.push(...rest);
	}
}
function animate(dom, show, ms) {
	const style = dom.style;
	const orig  = {};
	for(const p of ShowProps) orig[p] = style[p];
	const overflow = [ style.overflow, style.overflowX, style.overflowY ];
	if (show) show_now(dom);	// jQueryと同じく、出してからoverflowを入れる（styleの並びも同じになる）
	style.overflow = 'hidden';
	const cs  = getComputedStyle(dom);
	const val = {};
	for(const p of ShowProps) val[p] = parseFloat(cs[p]) || 0;

	Anim.set(dom, { queue: [] });
	const start = Date.now();
	const tick  = function(){
		const percent = ms ? Math.min(1, (Date.now() - start) / ms) : 1;
		const eased   = 0.5 - Math.cos(percent * Math.PI) / 2;	// swing
		for(const p of ShowProps) {
			const v = val[p] * (show ? eased : 1 - eased);
			style[p] = (p === 'opacity') ? v : v + 'px';
		}
		if (percent < 1) return requestAnimationFrame(tick);

		// 終わったら、隠して、元のスタイルに戻す
		style.overflow  = overflow[0];
		style.overflowX = overflow[1];
		style.overflowY = overflow[2];
		if (!show) hide_now(dom);
		for(const p of ShowProps) style[p] = orig[p];
		dequeue(dom);
	};
	tick();		// jQueryと同じく、最初の1回はすぐに動かす
}
function reduced_motion() {
	return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function fade_in(dom, ms) {
	ms = Number(ms) || 0;
	if (!ms || reduced_motion()) return;

	if (!FadeBound.has(dom)) {
		FadeBound.add(dom);
		const end = function(evt){
			if (evt.target === dom) dom.classList.remove(FadeClass);
		};
		dom.addEventListener('animationend',    end);
		dom.addEventListener('animationcancel', end);
	}
	dom.style.setProperty('--aui-fade-time', ms + 'ms');
	dom.classList.remove(FadeClass);
	void dom.offsetWidth;		// 付け直したときに、最初から動かす
	dom.classList.add(FadeClass);
}
$$.showing = function(dom) {
	return !!(dom && (Anim.has(dom) || dom.classList.contains(FadeClass)));
};
$$.show = function(dom) {	// jQueryの.show()（すぐに出す）
	if (dom) show_now(dom);
};
$$.hide = function(dom) {	// jQueryの.hide()（すぐに隠す）
	if (!dom) return;
	dom.classList.remove(FadeClass);
	hide_now(dom);
};
$$.fade_show = function(dom, ms) {
	if (!dom || !is_hidden(dom)) return;
	if (ms === undefined) ms = this.DefaultFadeSpeed;
	show_now(dom);
	fade_in(dom, ms);
};
$$.fade_toggle = function(dom, ms) {
	if (!dom) return;
	if (is_hidden(dom)) this.fade_show(dom, ms);
		else	    this.hide(dom);
};
$$.show_delay = function(dom, ms) {
	if (!dom) return;
	if (ms === undefined) ms = this.DefaultShowSpeed;
	enqueue(dom, function(){
		if (is_hidden(dom)) animate(dom, true, ms);
	});
};
$$.hide_delay = function(dom, ms) {
	if (!dom) return;
	if (ms === undefined) ms = this.DefaultShowSpeed;
	enqueue(dom, function(){
		if (!is_hidden(dom)) animate(dom, false, ms);
	});
};
$$.toggle_delay = function(dom, ms) {
	if (!dom) return;
	if (ms === undefined) ms = this.DefaultShowSpeed;
	enqueue(dom, function(){
		animate(dom, is_hidden(dom), ms);
	});
};

////////////////////////////////////////////////////////////////////////////////
// draggable
////////////////////////////////////////////////////////////////////////////////
function set_iframe_events(val) {
	document.querySelectorAll('iframe').forEach(function(f){ f.style.pointerEvents = val });
}
$$.draggable = function(dom, opt) {
	let sx;
	let sy;
	let obj;
	dom.classList.add('aui-draggable');

	dom.addEventListener('mousedown', function(evt){
		set_iframe_events('none');
		const tar = evt.target;
		obj = tar.classList.contains('aui-draggable') ? tar : tar.parentElement.closest('.aui-draggable');

		// 押した要素そのものだけで判断する（今までと同じ。見出しの文字を押しても動かさない）
		if (opt) {
			if (opt.cancel &&  tar.matches(opt.cancel)) return;
			if (opt.handle && !tar.matches(opt.handle)) return;
		}
		const r = obj.getBoundingClientRect();
		sx = r.left + window.pageXOffset - evt.pageX;
		sy = r.top  + window.pageYOffset - evt.pageY;
		document.addEventListener('mousemove', move);
		evt.preventDefault();
	});

	// mouseupではpreventDefaultしない。ダイアログの中の数値入力の矢印を押して離したとき、
	// 値が増え（減り）続けてしまうため（Chromeでは、離したときの既定の動作で繰り返しを止める）
	dom.addEventListener('mouseup', function(evt){
		set_iframe_events('auto');
		document.removeEventListener('mousemove', move);
	});

	function move(evt) {
		const x = sx + evt.pageX;
		const y = sy + evt.pageY;
		obj.style.position = 'absolute';
		obj.style.left     = x + 'px';
		obj.style.top      = y + 'px';
		evt.preventDefault();
	}
};

////////////////////////////////////////////////////////////////////////////////
// dialog, only modal mode.
////////////////////////////////////////////////////////////////////////////////
//	const dlg = $$.dialog(dom, opt);	dlg.open();  dlg.close();
//	$$.dialog(dom, 'open')、$$.dialog(dom, 'close') でも開け閉めできる
//
//	opt.title, width(-1 is auto), minWidth, minHeight, maxWidth, maxHeight,
//	    dialogClass, buttons{label: func}, autoOpen, closeOnEscape, dialog(use <dialog>),
//	    open(null, dom), beforeClose(dom), close(dom), exit()
const dialog_data = new WeakMap();
let   esc_dialogs = [];
let   esc_hook;

$$.dialog = function(dom, opt) {
	if (opt === 'open' )	return this.dialog_open (dom);
	if (opt === 'close')	return this.dialog_close(dom);
	opt = opt || {};

	const useDialog = opt.dialog;

	////////////////////////////////////////////////////////////////////////
	// init dialog
	////////////////////////////////////////////////////////////////////////
	const dialog = create(useDialog ? 'dialog' : 'div', 'ui-dialog aui-dialog');
	if (useDialog) {
		dialog.setAttribute('method', 'dialog');
	}
	const min_w = opt.minWidth  || 200;
	const min_h = opt.minHeight || 150;
	let   width = opt.width     || 300;
	if (width<0) width='auto';
	dialog.style.width     = px(width);
	dialog.style.minWidth  = px(min_w);
	dialog.style.minHeight = px(min_h);
	if (opt.maxWidth)  dialog.style.maxWidth  = px(opt.maxWidth);
	if (opt.maxHeight) dialog.style.maxHeight = px(opt.maxHeight);
	if (opt.dialogClass)
		add_class(dialog, opt.dialogClass);

	const data = {};
	dialog_data.set(dom, data);
	////////////////////////////////////////////////////////////////////////
	// header
	////////////////////////////////////////////////////////////////////////
	{
		const title = create('div', 'ui-dialog-titlebar ui-widget-header');
		const span  = create('span', 'ui-dialog-title');
		span.innerHTML = opt.title || dom.getAttribute('title') || '&ensp;';
		title.appendChild( span );
		const close = create('button', 'ui-button');
		close.setAttribute('title',    'Close');
		close.setAttribute('tabindex', -1);
		close.appendChild( create('span', 'ui-icon ui-icon-closethick') );
		title.appendChild( close );
		dialog.appendChild( title );

		close.addEventListener('click', function(){
			if (opt.exit) opt.exit();
			$$.dialog_close(dom);
		});
		data.header = title;
	}

	////////////////////////////////////////////////////////////////////////
	// ESC
	////////////////////////////////////////////////////////////////////////
	if (!('closeOnEscape' in opt) || opt.closeOnEscape) {
		esc_dialogs = esc_dialogs.filter(in_body);
		esc_dialogs.push( dialog );

		if (!esc_hook) {
			esc_hook = true;
			window.addEventListener('keydown', function(evt){
				if (evt.keyCode != 27)  return;	// ESC

				// 閉じた後のダイアログが残っていれば、何もしない
				const dialog = esc_dialogs.pop();
				if (!dialog || !in_body(dialog)) return;
				const btn    = dialog.querySelector('div.ui-dialog-titlebar .ui-icon-closethick');
				if (btn) btn.click();
			});
		}
	}

	////////////////////////////////////////////////////////////////////////
	// main
	////////////////////////////////////////////////////////////////////////
	dom.classList.add('ui-dialog-content');
	data.restore = dom.parentElement;
	dialog.appendChild( dom );
	if (dom.style.display === 'none') dom.style.display = '';	// 出す（まだ文書の外なので、CSSで隠れていても変えない）

	////////////////////////////////////////////////////////////////////////
	// button
	////////////////////////////////////////////////////////////////////////
	if (opt.buttons) {
		const footer = create('div', 'ui-dialog-buttonpane');
		const btnset = create('div', 'ui-dialog-buttonset');
		const btns   = opt.buttons;
		for(let i in btns) {
			const btn = create('button', 'ui-button');
			btn.setAttribute('type', 'button');
			btn.textContent = i;
			btn.addEventListener('click', btns[i]);
			btnset.appendChild(btn);
		}
		footer.appendChild( btnset );
		dialog.appendChild( footer );
		data.footer = footer;
	}

	////////////////////////////////////////////////////////////////////////
	// disable tab indexes
	////////////////////////////////////////////////////////////////////////
	if (!useDialog) {
		const tabs = [];
		data.tabs = tabs;
		document.querySelectorAll('a, input, button, select, textarea').forEach(function(obj){
			tabs.push({
				obj:	obj,
				index:	obj.getAttribute('tabindex')
			});
			obj.setAttribute('tabindex', -1);
		});
		if (document.activeElement) document.activeElement.blur();
	}

	////////////////////////////////////////////////////////////////////////
	// append dialog obj
	////////////////////////////////////////////////////////////////////////
	if (!useDialog) data.overlay = this.overlay();
	data.dialog      = dialog;
	data.open        = opt.open;
	data.close       = opt.close;
	data.beforeClose = opt.beforeClose;
	data.useDialog   = useDialog;
	data.min_h       = min_h;

	const ret = {
		dom:	dom,
		open:	function(){ return $$.dialog_open (dom) },
		close:	function(){ return $$.dialog_close(dom) }
	};
	if (opt && !opt.autoOpen && 'autoOpen' in opt) return ret;

	this.dialog_open(dom);
	return ret;
};

$$.dialog_open = function(dom) {
	const data    = dialog_data.get(dom) || {};
	const overlay = data.overlay;
	const dialog  = data.dialog;
	if (!dialog) throw("Do not open dialog!");

	if (overlay) overlay.style.visibility = 'hidden';
	dialog.style.visibility = 'hidden';
	this.ui_append( overlay );
	this.ui_append( dialog  );

	// set css
	const hf = outer_h(data.header) + (data.footer ? outer_h(data.footer) : 0);
	dom.style.minHeight = (data.min_h - hf) + 'px';
	dom.style.maxHeight = (win_h()    - hf) + 'px';

	const x = window.pageXOffset + (win_w() - outer_w(dialog))/2;
	const y = window.pageYOffset + (win_h() - outer_h(dialog))/2;
	dialog.style.left = x + 'px';
	dialog.style.top  = y + 'px';
	this.draggable(dialog, {
		handle: '.ui-dialog-titlebar'
	});
	if (overlay) overlay.style.visibility = 'visible';
	dialog.style.visibility = 'visible';

	if (data.open) data.open( null, dom );

	return dom;
};

$$.dialog_close = function(dom) {
	const data = dialog_data.get(dom) || {};
	if (!data.dialog) return dom;		// 閉じた後（閉じるボタンとOKを続けて押したときなど）
	if (data.beforeClose) data.beforeClose.call( null, dom );

	if (data.overlay) data.overlay.remove();
	data.dialog.remove();
	if (data.restore) data.restore.appendChild( dom );

	data.overlay=null;
	data.dialog =null;

	// recovery tab index
	if (!data.useDialog) {
		const tabs = data.tabs;
		for(let i in tabs) {
			let tab = tabs[i];
			let idx = tab.index;
			if (idx === null) tab.obj.removeAttribute('tabindex');
				else	  tab.obj.setAttribute('tabindex', idx);
		}
	}
	if (data.close) data.close.call( null, dom );

	return dom;
};

////////////////////////////////////////////////////////////////////////////////
// error dialog
////////////////////////////////////////////////////////////////////////////////
$$.show_error = function(h, _arg) {
	if (typeof(h) === 'string') h = {id: h, html:h, hash:_arg};
	h.class = (h.class ? h.class : '') + ' error-dialog';
	h.default_title = this.msg('error');
	return this.show_dialog(h, _arg);
}
$$.show_dialog = function(h, _arg, callback) {
	if (!callback && typeof(_arg) === 'function') {
		callback = _arg; _arg = {};
	}
	if (typeof(h) === 'string') h = {id: h, html:h, hash:_arg};
	// 要素を渡されたとき。#idが無いときは、今までどおり中身の無いダイアログにする
	let obj = to_dom(h);
	if (!obj && h.id && h.id.substr(0,1) == '#') obj = secure( h.id ) || create('div');

	let div;
	if (h.hash && Object.keys(h.hash).length || !obj) {
		div = create('div');
		let html = obj ? obj.innerHTML : h.html;
		html = html.replace(/%([A-Za-z])/g, function(w,m1){ return h.hash[m1] });
		html = html.replace(/%[A-Za-z]/g, '');
		div.innerHTML = html;
	} else {
		div = obj;
	}

	div.setAttribute('title', h.title || obj && obj.dataset.title || (_arg && _arg.title) || h.default_title || this.msg('confirm'));
	this.dialog(div, {
		modal: true,
		dialogClass: h.class,
		buttons: {
			OK: function(){
				$$.dialog_close(div);
				if (callback) callback( true, div );
			}
		},
		exit: function(){
			if (callback) callback( false )
		}
	});
	return false;
}

////////////////////////////////////////////////////////////////////////////////
// confirm dialog
////////////////////////////////////////////////////////////////////////////////
$$.confirm = function(h, callback) {
	if (typeof(h) === 'string') h = {id: h, html:h };
	const obj = h.id && h.id.substr(0,1) == '#' && secure( h.id ) || null;
	let html = (obj && obj.innerHTML) || h.html;
	if (h.hash) html = html.replace(/%([A-Za-z])/g, function(w,m1){ return h.hash[m1] });

	callback = callback || h.callback;

	const div = create('div');
	div.innerHTML = html;
	div.setAttribute('title', h.title || obj && obj.dataset.title || this.msg('confirm'));
	const btn = {};
	btn[ h.btn_ok || this.msg('ok') ] = function(){
		$$.dialog_close(div);
		if (callback) callback(true);
	};
	btn[ h.btn_cancel || this.msg('cancel') ] = function(){
		$$.dialog_close(div);
		if (callback) callback(false);
	};
	this.dialog(div, {
		modal: true,
		dialogClass: h.class,
		buttons: btn,
		open: function(){
			const btns = div.parentElement.querySelectorAll('.ui-dialog-buttonpane button');
			if (h.focus == 'ok'     && btns[0]) btns[0].focus();
			if (h.focus == 'cancel' && btns[1]) btns[1].focus();
		},
		exit: function(){
			if (callback) callback(false);
		}
	});
}

////////////////////////////////////////////////////////////////////////////////
// textarea dialog
////////////////////////////////////////////////////////////////////////////////
$$.textarea_dialog = function(dom, func) {
	dom = to_dom(dom);
	this.form_dialog({
		title: dom.dataset.title,
		elements: [
			{type: 'p', html: dom.dataset.msg},
			{type: 'textarea', name: 'ta'}
		],
		callback: function( h ) { func( h.ta ) }
	});
}

////////////////////////////////////////////////////////////////////////////////
// form dialog
////////////////////////////////////////////////////////////////////////////////
$$.form_dialog = function(h) {
	let ele = h.elements || { type:'text', name:'str', class:'w80p' };
	if (!Array.isArray(ele)) ele = [ ele ];
	const div = create('div');
	div.setAttribute('id', 'popup-dialog');

	const form = create('form');
	for(let i=0; i<ele.length; i++) {
		const x = ele[i];
		if (!x) continue;
		if (typeof(x) == 'string') {
			const line = create('div');
			line.innerHTML = x;
			form.appendChild( line );
			continue;
		}
		if (x.type == 'p') {
			const p = create('p');
			if (x.html !== undefined) p.innerHTML = x.html;
			form.appendChild( p );
			continue;
		}
		if (x.type == 'textarea') {
			const t = create('textarea');
			t.setAttribute('rows', x.rows || 5);
			if (x.name !== undefined) t.setAttribute('name', x.name);
			t.className = 'w100p';
			if (x.val !== undefined && x.val != '') t.textContent = x.val === null ? '' : x.val;
			if (x.placeholder) t.setAttribute('placeholder', x.placeholder);
			form.appendChild( t );
			continue;
		}
		if (x.type == '*') {
			append_any(form, x.html);
			continue;
		}
		// else
		const inp = create('input');
		inp.setAttribute('type', x.type || 'text');
		if (x.name !== undefined && x.name !== null) inp.setAttribute('name',  x.name);
		if (x.val  !== undefined && x.val  !== null) inp.setAttribute('value', x.val );
		if (x.placeholder) inp.setAttribute('placeholder', x.placeholder);
		add_class(inp, x.class || 'w80p');
		form.appendChild( inp );
	}
	div.appendChild( form );

	// button setting
	const buttons = {};
	const ok_func = buttons[ this.msg('ok') ] = function(){
		const inputs = div.querySelectorAll('input');
		for(let i=0; i<inputs.length; i++) {
			const obj = inputs[i];
			if (obj.validity && !obj.validity.valid) return; // validation error
		}
		$$.dialog_close(div);
		const ret = {};
		for(const [name, val] of new FormData(form)) {
			if (typeof(val) !== 'string') continue;		// ファイルは使わない（今までの serializeArray と同じ）
			ret[ name ] = val.replace(/\r/g, '');
		}
		h.callback( ret );	// callback
	};
	buttons[ this.msg('cancel') ] = function(){
		$$.dialog_close(div);
		if (h.cancel) h.cancel();
	};
	// stop submit by enter
	form.addEventListener('keypress', function(evt) {
		if (!evt.target.closest('input') || evt.keyCode !== 13) return;
		ok_func();
		evt.preventDefault();
		evt.stopPropagation();
	});

	// show dialog
	const title = document.getElementById('msg-setting-title');
	this.dialog(div, {
		modal:     true,
		width:     this.DialogWidth     || -1,
		minWidth:  this.DialogMinWidth  || 200,
		minHeight: this.DialogMinHeight || 100,
		title:   h.title || (title ? title.textContent : ''),
		buttons: buttons,
		open: function(){	// 開いたら、すぐ打てるように最初の入力欄にフォーカスする
			const inp = form.querySelector('textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])');
			if (inp) inp.focus();
		}
	});
}

//##############################################################################
}
