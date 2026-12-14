var imageTuneKey = 'resume-site-images-v1';
var imageDeletedKey = 'resume-site-image-deleted-v1';
var addedDbPromise = null;
var alignGuideEl = null;
var registerAddedImage = function (img) { applyStoredImage(img); };
var flowReady = false;
// 关闭页面内文案编辑与「调整图片」；本机已保存的调整仍会显示
var siteEditable = false;

(function () {
  // Slow-motion / custom-rate videos (e.g. about reel at 1/3)
  document.querySelectorAll('video[data-rate]').forEach(function (v) {
    var rate = parseFloat(v.getAttribute('data-rate'));
    if (!(rate > 0)) return;
    var apply = function () { v.playbackRate = rate; };
    apply();
    v.addEventListener('loadedmetadata', apply);
    v.addEventListener('play', apply);
    var tryPlay = function () { v.play().catch(function () {}); };
    if (v.readyState >= 2) tryPlay();
    else v.addEventListener('canplay', tryPlay, { once: true });
  });

  // Hero entrance (TasteSkill-style rise / breathe, site colors)
  var hero = document.querySelector('.hero');
  if (hero) {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { hero.classList.add('is-ready'); });
    });
  }

  // Nav solidifies after leaving hero
  var nav = document.querySelector('.nav');
  if (nav) {
    var onScrollNav = function () {
      nav.classList.toggle('is-solid', window.scrollY > 28);
    };
    onScrollNav();
    window.addEventListener('scroll', onScrollNav, { passive: true });
  }

  // Scroll reveal + light stagger on stacked blocks
  var items = document.querySelectorAll('.reveal');
  items.forEach(function (el) {
    if (el.matches('.about-stack, .cols, .media-stack, .solo, .nw-board, .skills')) {
      el.classList.add('in-stagger');
    }
  });
  if (!('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    items.forEach(function (el) { io.observe(el); });
  }

  // 文案草稿仍从本机读取并显示；siteEditable 为 false 时不可再改
  // v7：关于正文/图注改用稳定 data-edit-id，避免布局对调后再靠数字下标对位
  var editKey = 'resume-site-edits-v7';
  var plainOk = 'plaintextOnly' in document.createElement('div');
  var editables = Array.prototype.slice.call(document.querySelectorAll([
    '.brand',
    '.hero-intro', '.c-bl', '.c-br',
    '.about .h-display', '.about-text', '.about-photo figcaption',
    '.what .h-display', '.what h3', '.what p',
    '.film .h-display', '#assets .section-note', '.film-text h3', '.film-text .sub', '.film-text li', '.film-row > .yr',
    '.work .h-display', '#work > .section-note',
    '.ttl', '.meta',
    '.row-body h4', '.row-body li', '.row-body figcaption span',
    '.gallery .h-display', '.gallery figcaption span',
    '.career .h-display', '.timeline .yr', '.timeline h3', '.timeline p',
    '.skills h4', '.skills p', '.edu',
    '.foot h2', '.foot dt', '.foot dd'
  ].join(',')));
  editables.forEach(function (el, i) {
    var sid = el.getAttribute('data-edit-id');
    el.setAttribute('data-edit', sid || String(i));
  });
  function shiftEditMap(src, from, by) {
    var out = {};
    Object.keys(src).forEach(function (k) {
      var n = parseInt(k, 10);
      out[String(n >= from ? n + by : n)] = src[k];
    });
    return out;
  }
  function reorderWorkEdits(src, editables) {
    // 旧顺序：AI美术、AI视频、影视、女娲、游戏 → 新：影视、女娲、游戏、AI美术、AI视频
    var start = -1;
    for (var i = 0; i < editables.length; i++) {
      if (editables[i].classList.contains('ttl')) { start = i; break; }
    }
    if (start < 0) return src;
    var probe = String(src[String(start)] || '');
    if (probe.indexOf('影视角色资产') >= 0) return src;
    var oldSizes = [6, 12, 10, 6, 4];
    var newFromOld = [2, 3, 4, 0, 1];
    var total = oldSizes.reduce(function (a, b) { return a + b; }, 0);
    var blocks = [];
    var at = start;
    oldSizes.forEach(function (sz) {
      var block = [];
      for (var j = 0; j < sz; j++) block.push(src[String(at + j)]);
      blocks.push(block);
      at += sz;
    });
    var out = {};
    Object.keys(src).forEach(function (k) {
      var n = parseInt(k, 10);
      if (n < start || n >= start + total) out[k] = src[k];
    });
    at = start;
    newFromOld.forEach(function (oi) {
      blocks[oi].forEach(function (v) {
        if (v != null) out[String(at)] = v;
        at += 1;
      });
    });
    return out;
  }
  function looksAboutCaption(v) {
    var s = String(v || '');
    if (!s) return false;
    var plain = s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return plain.length > 0 && plain.length < 64 && /3D\s*资产/.test(plain) && plain.indexOf('角色美术') < 0;
  }
  function looksAboutBody(v) {
    var s = String(v || '');
    if (!s) return false;
    var plain = s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return plain.length > 64 || /角色美术|lead|转向 AI|主机 3A/.test(s);
  }
  function scrubAboutEditSwap(map) {
    if (!map) return map;
    var textEl = document.querySelector('.about-text');
    var capEl = document.querySelector('.about-photo figcaption');
    if (!textEl || !capEl) return map;
    var ti = textEl.getAttribute('data-edit'); // about-text
    var ci = capEl.getAttribute('data-edit'); // about-caption
    var idxText = String(editables.indexOf(textEl)); // 当前树序 ≈ 5
    var idxCap = String(editables.indexOf(capEl));   // 当前树序 ≈ 6
    // 历史「图在上」：caption 在前一个下标、正文在后一个
    var legacyKeys = [idxText, idxCap, '5', '6'];

    // 把旧数字下标提升到稳定 id；对调串台则纠正或丢弃
    var rawText = map[ti] != null ? map[ti] : (map[idxText] != null ? map[idxText] : map['5']);
    var rawCap = map[ci] != null ? map[ci] : (map[idxCap] != null ? map[idxCap] : map['6']);
    // 若现下标对位后一边像图注、一边像正文，说明仍是旧树序缓存
    if (looksAboutCaption(rawText) && looksAboutBody(rawCap)) {
      var swapped = rawText;
      rawText = rawCap;
      rawCap = swapped;
    } else if (looksAboutCaption(rawText) && !looksAboutBody(rawCap)) {
      // 正文位被写成短图注，且图注位也不可用 → 两侧回退 HTML
      rawText = null;
      rawCap = null;
    } else if (looksAboutBody(rawCap) && !looksAboutCaption(rawText)) {
      // 图注位是长正文
      if (looksAboutBody(rawText)) rawCap = null;
      else {
        rawText = rawCap;
        rawCap = null;
      }
    }

    legacyKeys.forEach(function (k) { delete map[k]; });
    delete map[ti];
    delete map[ci];

    // 正文必须像完整关于段；半截缓存宁可不写，回退 HTML
    if (rawText != null && !looksAboutCaption(rawText) && /转向 AI|端游、手游|角色美术\s*13/.test(String(rawText)) && String(rawText).replace(/<[^>]+>/g, '').length > 80) {
      map[ti] = rawText;
    }
    // 旧「上城之下」图注丢弃，回退页面 HTML（《天幕》）
    if (rawCap != null && !looksAboutBody(rawCap) && !/上城之下/.test(String(rawCap)) && looksAboutCaption(rawCap)) {
      map[ci] = rawCap;
    }
    return map;
  }
  function scrubCareerYouku(map) {
    if (!map) return map;
    var el = document.querySelector('[data-edit-id="career-youku"]');
    if (!el) return map;
    var id = el.getAttribute('data-edit');
    var idx = String(editables.indexOf(el));
    var raw = map[id] != null ? map[id] : map[idx];
    // 旧职务串：资产负责人 → 资产总监… 一律回退到页面 HTML
    if (raw != null && /资产负责人\s*→\s*资产总监/.test(String(raw))) {
      delete map[id];
      delete map[idx];
    } else if (raw != null) {
      map[id] = raw;
      if (idx !== id) delete map[idx];
    }
    return map;
  }
  function applyCaptionFixes(map) {
    var captionFix = {
      '《剑来》明暗场景与双蛇缠斗': '《剑来》成片与对比',
      '65 秒': '明暗场景 / 双蛇缠斗',
      '《仙逆》剧场版 特效与质感增强': '《仙逆》成片与对比',
      '48 秒': '特效与质感增强',
      '《刺客伍六七》2D 风格化打斗': '《刺客伍六七》成片与对比',
      '30 个镜头': '2D 风格化打斗'
    };
    Object.keys(map || {}).forEach(function (k) {
      if (captionFix[map[k]]) map[k] = captionFix[map[k]];
    });
    return map;
  }
  try {
    var saved = JSON.parse(localStorage.getItem(editKey) || 'null');
    if (!saved) {
      var v6 = JSON.parse(localStorage.getItem('resume-site-edits-v6') || 'null');
      var v5 = JSON.parse(localStorage.getItem('resume-site-edits-v5') || 'null');
      var v4 = JSON.parse(localStorage.getItem('resume-site-edits-v4') || 'null');
      var v3 = JSON.parse(localStorage.getItem('resume-site-edits-v3') || 'null');
      var v2 = JSON.parse(localStorage.getItem('resume-site-edits-v2') || 'null');
      if (v6) {
        saved = v6;
      } else if (v5) {
        saved = v5;
      } else if (v4) {
        saved = v4;
      } else if (v3) {
        saved = reorderWorkEdits(v3, editables);
      } else if (v2) {
        var shiftFrom = null;
        Object.keys(v2).forEach(function (k) {
          if (shiftFrom == null && String(v2[k]).indexOf('SELECTED WORK') >= 0) shiftFrom = parseInt(k, 10);
        });
        saved = shiftFrom != null ? shiftEditMap(v2, shiftFrom, 5) : v2;
        saved = reorderWorkEdits(saved, editables);
      } else {
        var old = JSON.parse(localStorage.getItem('resume-site-edits-v1') || '{}');
        var legacy = ['.hero-intro', '.c-bl', '.c-br', '.about-text'];
        saved = {};
        legacy.forEach(function (sel, i) {
          var node = document.querySelector(sel);
          if (node && old[i]) saved[node.getAttribute('data-edit')] = old[i];
        });
      }
      saved = applyCaptionFixes(saved || {});
    }
    saved = scrubAboutEditSwap(saved || {});
    saved = scrubCareerYouku(saved || {});
    try { localStorage.setItem(editKey, JSON.stringify(saved)); } catch (e) {}
    editables.forEach(function (el) {
      var v = saved[el.getAttribute('data-edit')];
      if (!v) return;
      var sid = el.getAttribute('data-edit-id') || '';
      // 联系方式已写入页面时，不再用本机旧的「待填」盖住
      if (el.closest('.foot') && el.tagName === 'DD' && String(v).indexOf('待填') >= 0) return;
      // 只读站点：关键字段以页面 HTML 为准，避免旧缓存半截盖住
      if (!siteEditable && (sid === 'about-text' || sid === 'about-caption' || sid === 'career-youku')) return;
      // 关于图注：本机若仍是「上城之下」则不盖住页面上的「天幕」
      if (sid === 'about-caption' && /上城之下/.test(String(v))) return;
      // 关于正文：短图注绝不盖住 HTML
      if (sid === 'about-text' && looksAboutCaption(v)) return;
      // 优酷经历：旧职务串不盖住新文案
      if (sid === 'career-youku' && /资产负责人\s*→\s*资产总监/.test(String(v))) return;
      el.innerHTML = v;
    });
  } catch (e) {}
  if (siteEditable) {
    editables.forEach(function (el) {
      el.setAttribute('contenteditable', plainOk ? 'plaintext-only' : 'true');
      el.setAttribute('spellcheck', 'false');
    });
    var saveTimer;
    function persistEdits() {
      var data = {};
      editables.forEach(function (el) { data[el.getAttribute('data-edit')] = el.innerHTML; });
      try { localStorage.setItem(editKey, JSON.stringify(data)); } catch (e) {}
    }
    editables.forEach(function (el) {
      el.addEventListener('input', function () {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(persistEdits, 200);
      });
      if (el.closest('summary')) {
        el.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        el.addEventListener('click', function (e) { e.stopPropagation(); });
      }
      if (el.closest('a')) {
        el.addEventListener('click', function (e) { e.preventDefault(); });
      }
    });
  }

  // Only one video plays at a time
  var videos = document.querySelectorAll('video');
  videos.forEach(function (v) {
    v.addEventListener('play', function () {
      videos.forEach(function (o) { if (o !== v) o.pause(); });
    });
  });

  // Closing a project row pauses its videos
  document.querySelectorAll('details.row').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open) d.querySelectorAll('video').forEach(function (v) { v.pause(); });
    });
  });

  // Gallery strip: wheel sideways + slow auto scroll
  var strip = document.querySelector('.strip');
  if (strip) {
    strip.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      var max = strip.scrollWidth - strip.clientWidth;
      var next = strip.scrollLeft + e.deltaY;
      if ((e.deltaY < 0 && strip.scrollLeft <= 0) || (e.deltaY > 0 && strip.scrollLeft >= max)) return;
      e.preventDefault();
      strip.scrollLeft = Math.max(0, Math.min(max, next));
    }, { passive: false });
  }

  // ?print=1 → expand everything for PDF / print
  if (/[?&]print=1(?:&|$)/.test(location.search)) {
    document.documentElement.classList.add('print-ready');
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
    document.querySelectorAll('details.row').forEach(function (d) { d.open = true; });
    document.querySelectorAll('[contenteditable]').forEach(function (el) {
      el.removeAttribute('contenteditable');
    });
    if (strip) {
      strip.style.overflowX = 'visible';
      strip.style.flexWrap = 'wrap';
      strip.style.height = 'auto';
    }
    document.querySelectorAll('img').forEach(applyStoredImage);

    document.querySelectorAll('video').forEach(function (v) {
      var src = v.getAttribute('poster') || '';
      // 关于区成片无 poster 时，用静态 still，避免 ?print=1 直接删掉视频后只剩图注
      if (!src && v.closest('.about-photo')) src = './素材/about.jpg';
      if (!src) {
        v.remove();
        return;
      }
      var img = document.createElement('img');
      img.src = src;
      img.alt = v.getAttribute('aria-label') || '';
      img.className = 'print-poster';
      if (v.parentElement && v.parentElement.tagName === 'FIGURE') {
        v.replaceWith(img);
      } else {
        var fig = document.createElement('figure');
        fig.className = 'print-still';
        fig.appendChild(img);
        v.replaceWith(fig);
      }
    });
  }

  hideDeletedImages();
  if (!document.documentElement.classList.contains('print-ready')) {
    stampLightboxSources();
    setupImageLightbox();
    if (siteEditable) setupImageTuner();
    else setupViewLayout();
    if (strip) setupGalleryAutoScroll(strip);
  }
  loadAddedImages().then(loadCrops).then(function () {
    unpackPacked();
    packTunedFlow();
    flowReady = true;
  });
})();

function lightboxTargets() {
  return document.querySelectorAll([
    '#assets .film-row > img',
    '#work .row-body img',
    '#gallery .strip img'
  ].join(','));
}

function stampLightboxSources() {
  // 展示仍用 素材/ 裁切图；浮窗优先用 素材/full/ 的 2K 原图
  var fullNames = {
    'a1.jpg': 1, 'a2.jpg': 1, 'a3.jpg': 1, 'a4.jpg': 1,
    'g1.jpg': 1, 'g2.jpg': 1, 'g3.jpg': 1, 'g4.jpg': 1, 'g5.jpg': 1,
    'g6.jpg': 1, 'g7.jpg': 1, 'g8.jpg': 1, 'g9.jpg': 1,
    'tm_v1.jpg': 1, 'tm_v2.jpg': 1, 'tm_v3.jpg': 1, 'tm_v4.jpg': 1,
    'p_sc.jpg': 1, 'p_tm.jpg': 1, 'p_koa.jpg': 1, 'p_smwmd.jpg': 1, 'p_chx.jpg': 1,
    'p_nw.jpg': 1, 'p_nw_1.jpg': 1, 'p_nw_2.jpg': 1, 'p_nw_3.jpg': 1
  };
  lightboxTargets().forEach(function (img) {
    if (img.getAttribute('data-full-src')) return;
    var src = img.getAttribute('src') || '';
    if (!src || src.indexOf('blob:') === 0) return;
    var clean = src.split('?')[0];
    var name = clean.split('/').pop();
    if (fullNames[name]) {
      img.setAttribute('data-full-src', './素材/full/' + name + '?v=1');
    } else {
      img.setAttribute('data-full-src', src);
    }
  });
}

function setupImageLightbox() {
  if (document.getElementById('lightbox')) return;

  var root = document.createElement('div');
  root.id = 'lightbox';
  root.className = 'lightbox';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '图片预览');
  root.innerHTML = ''
    + '<button type="button" class="lightbox-close" aria-label="关闭">×</button>'
    + '<div class="lightbox-stage"><img class="lightbox-img" alt=""></div>'
    + '<div class="lightbox-tools" role="toolbar" aria-label="缩放">'
    +   '<button type="button" class="lightbox-zoom-out" aria-label="缩小">−</button>'
    +   '<button type="button" class="lightbox-zoom-reset" aria-label="重置缩放">100%</button>'
    +   '<button type="button" class="lightbox-zoom-in" aria-label="放大">+</button>'
    + '</div>';
  document.body.appendChild(root);

  var stage = root.querySelector('.lightbox-stage');
  var fullImg = root.querySelector('.lightbox-img');
  var closeBtn = root.querySelector('.lightbox-close');
  var zoomInBtn = root.querySelector('.lightbox-zoom-in');
  var zoomOutBtn = root.querySelector('.lightbox-zoom-out');
  var zoomResetBtn = root.querySelector('.lightbox-zoom-reset');
  var lastFocus = null;
  var drag = null;
  var scale = 1;
  var tx = 0;
  var ty = 0;
  var pan = null;
  var minScale = 0.5;
  var maxScale = 5;
  var step = 0.25;

  function applyZoom() {
    fullImg.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
    zoomResetBtn.textContent = Math.round(scale * 100) + '%';
    root.classList.toggle('is-zoomed', scale > 1.01);
  }

  function setZoom(next, aroundX, aroundY) {
    var prev = scale;
    scale = Math.max(minScale, Math.min(maxScale, next));
    if (aroundX != null && aroundY != null && prev > 0) {
      var rect = stage.getBoundingClientRect();
      var cx = aroundX - (rect.left + rect.width / 2);
      var cy = aroundY - (rect.top + rect.height / 2);
      var k = scale / prev;
      tx = cx - (cx - tx) * k;
      ty = cy - (cy - ty) * k;
    }
    if (scale <= 1) {
      scale = Math.min(scale, 1);
      tx = 0;
      ty = 0;
    }
    applyZoom();
  }

  function resetZoom() {
    scale = 1;
    tx = 0;
    ty = 0;
    applyZoom();
  }

  function open(src, alt) {
    if (!src) return;
    lastFocus = document.activeElement;
    fullImg.removeAttribute('src');
    fullImg.alt = alt || '';
    fullImg.src = src;
    resetZoom();
    root.hidden = false;
    document.body.classList.add('lightbox-open');
    closeBtn.focus();
  }

  function close() {
    if (root.hidden) return;
    root.hidden = true;
    document.body.classList.remove('lightbox-open');
    fullImg.removeAttribute('src');
    resetZoom();
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch (e) {}
    }
  }

  function fullSrcOf(img) {
    return img.getAttribute('data-full-src')
      || ((img.getAttribute('src') || '').indexOf('blob:') === 0 ? '' : (img.getAttribute('src') || ''))
      || img.currentSrc
      || '';
  }

  function isLightboxImage(img) {
    if (!img || img.tagName !== 'IMG') return false;
    if (img.classList.contains('img-removed')) return false;
    if (img.closest('.thumbs')) return false;
    if (img.closest('#assets .film-row') && img.parentElement && img.parentElement.classList.contains('film-row')) return true;
    if (img.closest('#work .row-body')) return true;
    if (img.closest('#gallery .strip')) return true;
    return false;
  }

  document.addEventListener('click', function (e) {
    if (document.body.classList.contains('img-edit') || document.body.classList.contains('img-crop')) return;
    if (!root.hidden) {
      if (e.target === root || e.target === stage || e.target === closeBtn) {
        e.preventDefault();
        close();
        return;
      }
      if (e.target.closest && e.target.closest('.lightbox-tools')) return;
    }
    var img = e.target && e.target.closest ? e.target.closest('img') : null;
    if (!isLightboxImage(img)) return;
    if (drag && drag.moved) return;
    e.preventDefault();
    open(fullSrcOf(img), img.alt || '');
  });

  zoomInBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    setZoom(scale + step);
  });
  zoomOutBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    setZoom(scale - step);
  });
  zoomResetBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    resetZoom();
  });

  stage.addEventListener('wheel', function (e) {
    if (root.hidden) return;
    e.preventDefault();
    var delta = e.deltaY > 0 ? -step : step;
    setZoom(scale + delta, e.clientX, e.clientY);
  }, { passive: false });

  fullImg.addEventListener('pointerdown', function (e) {
    if (root.hidden || e.button !== 0 || scale <= 1.01) return;
    e.preventDefault();
    e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, ox: tx, oy: ty };
    try { fullImg.setPointerCapture(e.pointerId); } catch (err) {}
  });
  fullImg.addEventListener('pointermove', function (e) {
    if (!pan) return;
    tx = pan.ox + (e.clientX - pan.x);
    ty = pan.oy + (e.clientY - pan.y);
    applyZoom();
  });
  fullImg.addEventListener('pointerup', function () { pan = null; });
  fullImg.addEventListener('pointercancel', function () { pan = null; });

  document.addEventListener('pointerdown', function (e) {
    var img = e.target && e.target.closest ? e.target.closest('img') : null;
    if (!isLightboxImage(img)) { drag = null; return; }
    drag = { x: e.clientX, y: e.clientY, moved: false };
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) > 8 || Math.abs(e.clientY - drag.y) > 8) drag.moved = true;
  }, true);
  document.addEventListener('pointerup', function () {
    setTimeout(function () { drag = null; }, 0);
  }, true);

  document.addEventListener('keydown', function (e) {
    if (root.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setZoom(scale + step);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setZoom(scale - step);
    } else if (e.key === '0') {
      e.preventDefault();
      resetZoom();
    }
  });

  fullImg.addEventListener('click', function (e) { e.stopPropagation(); });
}

function setupGalleryAutoScroll(strip) {
  if (!strip || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (strip.getAttribute('data-auto-scroll') === '1') return;
  strip.setAttribute('data-auto-scroll', '1');
  var originals = Array.prototype.slice.call(strip.children);
  if (originals.length < 2) return;
  originals.forEach(function (node) {
    var clone = node.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelectorAll('[data-edit]').forEach(function (el) {
      el.removeAttribute('data-edit');
      el.removeAttribute('contenteditable');
    });
    strip.appendChild(clone);
  });
  var paused = false;
  var resumeTimer = null;
  var speed = 0.45;
  function pauseTemp(ms) {
    paused = true;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(function () { paused = false; }, ms || 2200);
  }
  strip.addEventListener('pointerenter', function () { paused = true; clearTimeout(resumeTimer); });
  strip.addEventListener('pointerleave', function () { paused = false; });
  strip.addEventListener('wheel', function () { pauseTemp(2400); }, { passive: true });
  strip.addEventListener('pointerdown', function () { pauseTemp(2800); });
  function tick() {
    if (!paused && strip.scrollWidth > strip.clientWidth + 8) {
      strip.scrollLeft += speed;
      var loopAt = strip.scrollWidth / 2;
      if (strip.scrollLeft >= loopAt) strip.scrollLeft -= loopAt;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function setupViewLayout() {
  document.querySelectorAll('img').forEach(function (img) {
    img.draggable = false;
    applyStoredImage(img);
  });
  window.addEventListener('resize', function () {
    var y = window.scrollY;
    var html = document.documentElement;
    var prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    unpackTunedFlow();
    packTunedFlow();
    window.scrollTo(0, y);
    html.style.scrollBehavior = prev;
  });
  document.querySelectorAll('details.row').forEach(function (d) {
    var summary = d.querySelector('summary');
    if (summary) {
      summary.addEventListener('click', function (e) {
        e.preventDefault();
        var html = document.documentElement;
        var prev = html.style.scrollBehavior;
        html.style.scrollBehavior = 'auto';
        var anchor = summary.getBoundingClientRect().top;
        d.open = !d.open;
        var drift = summary.getBoundingClientRect().top - anchor;
        if (Math.abs(drift) > 1) window.scrollBy(0, drift);
        html.style.scrollBehavior = prev;
      });
    }
    d.addEventListener('toggle', function () {
      if (d.open) packTunedFlow(d);
    });
  });
}

function imageTuneKeyOf(img) {
  var own = img.getAttribute('data-tune-key');
  if (own) return own;
  try {
    return decodeURIComponent(new URL(img.getAttribute('src'), location.href).pathname.replace(/^\//, ''));
  } catch (e) {
    return img.getAttribute('src') || '';
  }
}

function scrubStaleAboutImageKeys(saved) {
  // 关于区已改为视频 about_tm_team.mp4；旧 about.jpg 的位移/删除记录不应再影响页面
  if (!saved) return saved;
  var changed = false;
  Object.keys(saved).forEach(function (k) {
    if (/about\.jpg$/i.test(k) || /素材\/about\.jpg/i.test(k)) {
      delete saved[k];
      changed = true;
    }
  });
  return changed;
}

function readImageTunes() {
  try {
    var saved = JSON.parse(localStorage.getItem(imageTuneKey) || '{}') || {};
    if (scrubStaleAboutImageKeys(saved)) {
      try { localStorage.setItem(imageTuneKey, JSON.stringify(saved)); } catch (e) {}
    }
    return saved;
  } catch (e) { return {}; }
}

function applyStoredImage(img) {
  var st = readImageTunes()[imageTuneKeyOf(img)];
  if (!st) return;
  applyImageTune(img, st);
}

function applyImageTune(img, st) {
  if (img.getAttribute('data-packed-img') === '1') return;
  var x = st.x || 0;
  var y = st.y || 0;
  var s = st.s || 1;
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(s - 1) < 0.005) {
    img.style.translate = '';
    img.style.scale = '';
    return;
  }
  if (img.classList.contains('hero-figure')) {
    img.style.translate = 'calc(-52% + ' + x + 'px) ' + y + 'px';
  } else if (img.classList.contains('added-hero')) {
    img.style.translate = 'calc(-50% + ' + x + 'px) ' + y + 'px';
  } else {
    img.style.translate = x + 'px ' + y + 'px';
  }
  img.style.scale = String(s);
}

function setupImageTuner() {
  var images = Array.prototype.slice.call(document.querySelectorAll('img'));
  var saved = readImageTunes();
  images.forEach(function (img) {
    img.draggable = false;
    var st = saved[imageTuneKeyOf(img)];
    if (st) applyImageTune(img, st);
  });

  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'img-tune-toggle';
  toggle.textContent = '调整图片';
  toggle.setAttribute('aria-pressed', 'false');

  var bar = document.createElement('div');
  bar.className = 'img-tune-bar';
  bar.hidden = true;
  bar.innerHTML = ''
    + '<span class="img-tune-hint">Ctrl 多选一起拖，Shift 只走横或竖。只吸上下左右的图</span>'
    + '<label>大小 <input type="range" min="35" max="220" value="100" aria-label="图片大小" disabled></label>'
    + '<button type="button" class="img-tune-add">添加图片</button>'
    + '<button type="button" class="img-tune-del" disabled>删除这张</button>'
    + '<button type="button" class="img-tune-align" disabled>对齐</button>'
    + '<button type="button" class="img-tune-crop" disabled>裁剪</button>'
    + '<button type="button" class="img-tune-one" disabled>重置这张</button>'
    + '<button type="button" class="img-tune-all">全部重置</button>'
    + '<button type="button" class="img-tune-done">完成</button>';

  var box = document.createElement('div');
  box.className = 'img-tune-box';
  box.hidden = true;
  box.innerHTML = ''
    + '<button type="button" class="nw" aria-label="缩放"></button>'
    + '<button type="button" class="ne" aria-label="缩放"></button>'
    + '<button type="button" class="sw" aria-label="缩放"></button>'
    + '<button type="button" class="se" aria-label="缩放"></button>';

  var guides = document.createElement('div');
  guides.className = 'img-tune-guides';
  guides.hidden = true;
  guides.innerHTML = '<i class="v"></i><i class="h"></i>';
  document.body.appendChild(toggle);
  document.body.appendChild(bar);
  document.body.appendChild(box);
  document.body.appendChild(guides);
  alignGuideEl = guides;

  var slider = bar.querySelector('input');
  var resetOne = bar.querySelector('.img-tune-one');
  var deleteBtn = bar.querySelector('.img-tune-del');
  var alignBtn = bar.querySelector('.img-tune-align');
  var cropBtn = bar.querySelector('.img-tune-crop');
  var selected = null;
  var group = [];
  var multiBoxes = [];
  var deleteArmed = false;

  function disarmDelete() {
    deleteArmed = false;
    deleteBtn.classList.remove('is-armed');
    deleteBtn.textContent = group.length > 1 ? '删除所选' : '删除这张';
  }

  function stateFor(img) {
    var key = imageTuneKeyOf(img);
    if (!saved[key]) saved[key] = { x: 0, y: 0, s: 1 };
    return saved[key];
  }

  function persist() {
    var data = {};
    Object.keys(saved).forEach(function (key) {
      var st = saved[key];
      if (!st) return;
      if (Math.abs(st.x) < 0.5 && Math.abs(st.y) < 0.5 && Math.abs(st.s - 1) < 0.005) return;
      data[key] = { x: Math.round(st.x), y: Math.round(st.y), s: Math.round(st.s * 1000) / 1000 };
    });
    saved = data;
    try { localStorage.setItem(imageTuneKey, JSON.stringify(saved)); } catch (e) {}
  }

  function placeBox() {
    var editing = document.body.classList.contains('img-edit');
    var extras = [];
    if (editing) group.forEach(function (img) { if (img !== selected) extras.push(img); });
    while (multiBoxes.length < extras.length) {
      var extra = document.createElement('div');
      extra.className = 'img-tune-box img-tune-multi';
      extra.hidden = true;
      document.body.appendChild(extra);
      multiBoxes.push(extra);
    }
    multiBoxes.forEach(function (el, i) {
      if (!editing || i >= extras.length) { el.hidden = true; return; }
      var rect = extras[i].getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) { el.hidden = true; return; }
      el.hidden = false;
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.width = rect.width + 'px';
      el.style.height = rect.height + 'px';
    });
    if (!selected || !editing) {
      box.hidden = true;
      return;
    }
    var r = selected.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) { box.hidden = true; return; }
    box.hidden = false;
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  }

  function select(img, mode) {
    var details = img.closest('details');
    if (details && !details.open) details.open = true;
    if (mode === 'toggle') {
      var at = group.indexOf(img);
      if (at === -1) group.push(img);
      else group.splice(at, 1);
      if (!group.length) { clearSelection(); return; }
      if (group.indexOf(img) === -1) img = group[group.length - 1];
    } else if (mode === 'keep') {
      var keepAt = group.indexOf(img);
      if (keepAt !== -1) group.splice(keepAt, 1);
      group.push(img);
    } else {
      group = [img];
    }
    selected = img;
    var st = stateFor(img);
    slider.disabled = false;
    resetOne.disabled = false;
    deleteBtn.disabled = false;
    alignBtn.disabled = false;
    cropBtn.disabled = false;
    disarmDelete();
    slider.value = String(Math.round((st.s || 1) * 100));
    placeBox();
  }

  function clearSelection() {
    selected = null;
    group = [];
    slider.disabled = true;
    resetOne.disabled = true;
    deleteBtn.disabled = true;
    alignBtn.disabled = true;
    cropBtn.disabled = true;
    disarmDelete();
    hideAlignGuides();
    slider.value = '100';
    box.hidden = true;
    multiBoxes.forEach(function (el) { el.hidden = true; });
  }

  function setMode(on) {
    if (!on && document.body.classList.contains('img-crop')) endCropMode();
    document.body.classList.toggle('img-edit', on);
    toggle.hidden = on;
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    bar.hidden = !on;
    if (!on) {
      clearSelection();
      packTunedFlow();
    } else {
      unpackTunedFlow();
      placeBox();
    }
  }

  toggle.addEventListener('click', function () { setMode(true); });
  bar.querySelector('.img-tune-done').addEventListener('click', function () { setMode(false); });
  alignBtn.addEventListener('click', function () {
    if (!selected) return;
    var st = stateFor(selected);
    var next = alignImageToNeighbor(selected, st);
    st.x = next.x;
    st.y = next.y;
    st.s = next.s;
    applyImageTune(selected, st);
    slider.value = String(Math.round((st.s || 1) * 100));
    placeBox();
    persist();
  });
  resetOne.addEventListener('click', function () {
    if (!selected) return;
    delete saved[imageTuneKeyOf(selected)];
    applyImageTune(selected, { x: 0, y: 0, s: 1 });
    persist();
    select(selected);
  });
  bar.querySelector('.img-tune-all').addEventListener('click', function () {
    saved = {};
    images.forEach(function (img) { applyImageTune(img, { x: 0, y: 0, s: 1 }); });
    persist();
    clearSelection();
  });
  slider.addEventListener('input', function () {
    if (!selected) return;
    var st = stateFor(selected);
    var view = previewTuneScale(selected, { x: st.x || 0, y: st.y || 0, s: clampTune(Number(slider.value) / 100) });
    st.x = view.x;
    st.y = view.y;
    st.s = view.s;
    applyImageTune(selected, st);
    if (Math.round(st.s * 100) !== Number(slider.value)) slider.value = String(Math.round(st.s * 100));
    placeBox();
    persist();
  });

  function bindImage(img) {
    if (img.getAttribute('data-tune-bound') === '1') return;
    img.setAttribute('data-tune-bound', '1');
    img.draggable = false;
    img.addEventListener('pointerdown', function (e) {
      if (!document.body.classList.contains('img-edit') || document.body.classList.contains('img-crop') || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        select(img, 'toggle');
        return;
      }
      if (group.indexOf(img) !== -1 && group.length > 1) select(img, 'keep');
      else select(img);
      var bases = group.map(function (node) {
        var base = stateFor(node);
        return { img: node, x: base.x || 0, y: base.y || 0, s: base.s || 1 };
      });
      var lead = null;
      bases.forEach(function (base) { if (base.img === img) lead = base; });
      var sx = e.clientX, sy = e.clientY;
      var dragView = null;
      function move(ev) {
        var dx = ev.clientX - sx;
        var dy = ev.clientY - sy;
        var frozen = null;
        if (ev.shiftKey) {
          if (Math.abs(dx) >= Math.abs(dy)) { dy = 0; frozen = 'y'; }
          else { dx = 0; frozen = 'x'; }
        }
        dragView = previewTunePosition(img, { x: lead.x + dx, y: lead.y + dy, s: lead.s }, frozen);
        var adx = dragView.x - lead.x;
        var ady = dragView.y - lead.y;
        bases.forEach(function (base) {
          if (base.img === img) return;
          var st = stateFor(base.img);
          st.x = base.x + adx;
          st.y = base.y + ady;
          st.s = base.s;
          applyImageTune(base.img, st);
        });
        placeBox();
      }
      function end() {
        img.removeEventListener('pointermove', move);
        img.removeEventListener('pointerup', end);
        img.removeEventListener('pointercancel', end);
        if (dragView) {
          var st = stateFor(img);
          st.x = dragView.x;
          st.y = dragView.y;
          st.s = dragView.s;
          applyImageTune(img, st);
        }
        hideAlignGuides();
        persist();
      }
      try { img.setPointerCapture(e.pointerId); } catch (err) {}
      img.addEventListener('pointermove', move);
      img.addEventListener('pointerup', end);
      img.addEventListener('pointercancel', end);
    });
    img.addEventListener('click', function (e) {
      if (!document.body.classList.contains('img-edit')) return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
  images.forEach(bindImage);

  var picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.multiple = true;
  picker.hidden = true;
  document.body.appendChild(picker);
  bar.querySelector('.img-tune-add').addEventListener('click', function () { picker.click(); });
  picker.addEventListener('change', function () {
    if (picker.files && picker.files.length) addImageFiles(picker.files, selected);
    picker.value = '';
  });
  deleteBtn.addEventListener('click', function () {
    if (!selected) return;
    if (!deleteArmed) {
      deleteArmed = true;
      deleteBtn.classList.add('is-armed');
      deleteBtn.textContent = '确认删除';
      return;
    }
    var batch = group.slice();
    clearSelection();
    batch.forEach(removeTunedImage);
    persist();
    fillMediaGaps();
  });

  function removeTunedImage(img) {
    var key = imageTuneKeyOf(img);
    delete saved[key];
    if (img.getAttribute('data-added') === '1') {
      idbDelete(key);
      var fig = img.closest('figure.added-shot, figure.added-block');
      if (fig) fig.remove();
      else img.remove();
      images = images.filter(function (n) { return n !== img; });
    } else {
      var gone = readDeleted();
      if (gone.indexOf(key) === -1) gone.push(key);
      writeDeleted(gone);
      concealImage(img);
    }
  }

  registerAddedImage = function (img, quiet) {
    images.push(img);
    var st = saved[imageTuneKeyOf(img)];
    if (st) applyImageTune(img, st);
    bindImage(img);
    img.addEventListener('load', function () {
      if (!flowReady || img.getAttribute('data-crop-loading') === '1') return;
      var details = img.closest('details');
      if (details) unpackPacked(details);
      packTunedFlow(details || undefined);
    });
    if (!quiet && document.body.classList.contains('img-edit')) {
      select(img);
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      img.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
  };

  window.addEventListener('dragover', function (e) {
    if (!document.body.classList.contains('img-edit')) return;
    if (!e.dataTransfer || [].indexOf.call(e.dataTransfer.types || [], 'Files') === -1) return;
    e.preventDefault();
  });
  window.addEventListener('drop', function (e) {
    if (!document.body.classList.contains('img-edit')) return;
    if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault();
    var under = document.elementFromPoint(e.clientX, e.clientY);
    var hit = under && under.closest ? under.closest('img') : null;
    addImageFiles(e.dataTransfer.files, hit || selected);
  });

  Array.prototype.forEach.call(box.querySelectorAll('button'), function (handle) {
    handle.addEventListener('pointerdown', function (e) {
      if (!selected || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      var img = selected;
      var st = stateFor(img);
      var rect = img.getBoundingClientRect();
      var box = layoutBox(img, st);
      var opposite = handle.classList.contains('nw') ? { fx: 1, fy: 1 }
        : handle.classList.contains('ne') ? { fx: 0, fy: 1 }
        : handle.classList.contains('sw') ? { fx: 1, fy: 0 }
        : { fx: 0, fy: 0 };
      var ax = opposite.fx * box.width;
      var ay = opposite.fy * box.height;
      var anchorX = opposite.fx ? rect.right : rect.left;
      var anchorY = opposite.fy ? rect.bottom : rect.top;
      var startDist = Math.max(12, Math.hypot(e.clientX - anchorX, e.clientY - anchorY));
      var startScale = st.s || 1;
      var scaleView = null;
      function move(ev) {
        var dist = Math.hypot(ev.clientX - anchorX, ev.clientY - anchorY);
        scaleView = resizeFromCorner(img, box, ax, ay, anchorX, anchorY, startScale * (dist / startDist));
        slider.value = String(Math.round(scaleView.s * 100));
        placeBox();
      }
      function end() {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        if (scaleView) {
          st.x = scaleView.x;
          st.y = scaleView.y;
          st.s = scaleView.s;
          applyImageTune(img, st);
        }
        hideAlignGuides();
        persist();
      }
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });
  });

  var cropSession = null;
  var cropBar = document.createElement('div');
  cropBar.className = 'img-tune-bar img-crop-bar';
  cropBar.hidden = true;
  cropBar.innerHTML = ''
    + '<span class="img-tune-hint">拖动裁剪框，拖边调整范围</span>'
    + '<button type="button" class="img-crop-ok img-tune-done">完成裁剪</button>'
    + '<button type="button" class="img-crop-cancel">取消</button>';
  var cropWin = document.createElement('div');
  cropWin.className = 'img-crop-win';
  cropWin.hidden = true;
  cropWin.innerHTML = '<div class="grid"></div>'
    + '<button type="button" data-edge="n" class="n" aria-label="上边"></button>'
    + '<button type="button" data-edge="e" class="e" aria-label="右边"></button>'
    + '<button type="button" data-edge="s" class="s" aria-label="下边"></button>'
    + '<button type="button" data-edge="w" class="w" aria-label="左边"></button>'
    + '<button type="button" data-edge="nw" class="nw" aria-label="左上"></button>'
    + '<button type="button" data-edge="ne" class="ne" aria-label="右上"></button>'
    + '<button type="button" data-edge="sw" class="sw" aria-label="左下"></button>'
    + '<button type="button" data-edge="se" class="se" aria-label="右下"></button>';
  document.body.appendChild(cropBar);
  document.body.appendChild(cropWin);

  function placeCrop() {
    if (!cropSession) return;
    var r = cropSession.img.getBoundingClientRect();
    cropWin.style.left = (r.left + cropSession.x * r.width) + 'px';
    cropWin.style.top = (r.top + cropSession.y * r.height) + 'px';
    cropWin.style.width = (cropSession.w * r.width) + 'px';
    cropWin.style.height = (cropSession.h * r.height) + 'px';
  }

  function endCropMode() {
    document.body.classList.remove('img-crop');
    cropSession = null;
    cropWin.hidden = true;
    cropBar.hidden = true;
    if (document.body.classList.contains('img-edit')) {
      bar.hidden = false;
      placeBox();
    }
  }

  function startCrop() {
    if (!selected) return;
    var r = selected.getBoundingClientRect();
    if (r.width < 16 || r.height < 16) return;
    cropSession = { img: selected, x: 0, y: 0, w: 1, h: 1 };
    document.body.classList.add('img-crop');
    bar.hidden = true;
    box.hidden = true;
    cropBar.hidden = false;
    cropWin.hidden = false;
    placeCrop();
  }

  function confirmCrop() {
    if (!cropSession) return;
    var img = cropSession.img;
    var r = img.getBoundingClientRect();
    var anchor = {
      left: r.left + cropSession.x * r.width,
      top: r.top + cropSession.y * r.height,
      width: cropSession.w * r.width,
      height: cropSession.h * r.height
    };
    var src = sourceCrop(img, anchor);
    endCropMode();
    if (!src) return;
    var maxEdge = 4096;
    var cw = Math.max(1, Math.round(src.sw));
    var ch = Math.max(1, Math.round(src.sh));
    if (cw > maxEdge || ch > maxEdge) {
      var k = maxEdge / Math.max(cw, ch);
      cw = Math.max(1, Math.round(cw * k));
      ch = Math.max(1, Math.round(ch * k));
    }
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, src.sx, src.sy, src.sw, src.sh, 0, 0, cw, ch);
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var key = imageTuneKeyOf(img);
      if (!img.getAttribute('data-tune-key')) img.setAttribute('data-tune-key', key);
      var rec = { id: key, blob: blob, width: Math.round(anchor.width), height: Math.round(anchor.height) };
      idbPut(rec, 'crops').catch(function () {}).then(function () {
        var url = URL.createObjectURL(blob);
        img.onload = function () {
          img.onload = null;
          img.style.width = rec.width + 'px';
          img.style.height = rec.height + 'px';
          img.style.maxWidth = 'none';
          img.style.objectFit = 'fill';
          var st = stateFor(img);
          st.s = 1;
          st.x = st.x || 0;
          st.y = st.y || 0;
          applyImageTune(img, st);
          var now = img.getBoundingClientRect();
          st.x += anchor.left - now.left;
          st.y += anchor.top - now.top;
          applyImageTune(img, st);
          persist();
          if (selected === img) {
            slider.value = '100';
            placeBox();
          }
        };
        img.src = url;
      });
    }, 'image/png');
  }

  cropBtn.addEventListener('click', startCrop);
  cropBar.querySelector('.img-crop-ok').addEventListener('click', confirmCrop);
  cropBar.querySelector('.img-crop-cancel').addEventListener('click', endCropMode);
  cropWin.addEventListener('pointerdown', function (e) {
    if (!cropSession || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    var edge = e.target.getAttribute ? (e.target.getAttribute('data-edge') || '') : '';
    var bounds = cropSession.img.getBoundingClientRect();
    var sx = e.clientX, sy = e.clientY;
    var start = { x: cropSession.x, y: cropSession.y, w: cropSession.w, h: cropSession.h };
    function move(ev) {
      var dx = (ev.clientX - sx) / bounds.width;
      var dy = (ev.clientY - sy) / bounds.height;
      var x1 = start.x, y1 = start.y, x2 = start.x + start.w, y2 = start.y + start.h;
      if (!edge) {
        x1 += dx; x2 += dx; y1 += dy; y2 += dy;
      } else {
        if (edge.indexOf('w') >= 0) x1 += dx;
        if (edge.indexOf('e') >= 0) x2 += dx;
        if (edge.indexOf('n') >= 0) y1 += dy;
        if (edge.indexOf('s') >= 0) y2 += dy;
      }
      var minW = Math.min(1, 28 / bounds.width);
      var minH = Math.min(1, 28 / bounds.height);
      if (x2 - x1 < minW) { if (edge.indexOf('w') >= 0) x1 = x2 - minW; else x2 = x1 + minW; }
      if (y2 - y1 < minH) { if (edge.indexOf('n') >= 0) y1 = y2 - minH; else y2 = y1 + minH; }
      if (x1 < 0) { if (!edge) x2 -= x1; x1 = 0; }
      if (y1 < 0) { if (!edge) y2 -= y1; y1 = 0; }
      if (x2 > 1) { if (!edge) x1 -= x2 - 1; x2 = 1; }
      if (y2 > 1) { if (!edge) y1 -= y2 - 1; y2 = 1; }
      x1 = Math.max(0, Math.min(x1, 1 - minW));
      y1 = Math.max(0, Math.min(y1, 1 - minH));
      x2 = Math.max(x1 + minW, Math.min(1, x2));
      y2 = Math.max(y1 + minH, Math.min(1, y2));
      cropSession.x = x1;
      cropSession.y = y1;
      cropSession.w = x2 - x1;
      cropSession.h = y2 - y1;
      placeCrop();
    }
    function finish() {
      cropWin.removeEventListener('pointermove', move);
      cropWin.removeEventListener('pointerup', finish);
      cropWin.removeEventListener('pointercancel', finish);
    }
    try { cropWin.setPointerCapture(e.pointerId); } catch (err) {}
    cropWin.addEventListener('pointermove', move);
    cropWin.addEventListener('pointerup', finish);
    cropWin.addEventListener('pointercancel', finish);
  });

  window.addEventListener('scroll', function () { placeBox(); if (cropSession) placeCrop(); }, true);
  window.addEventListener('resize', function () {
    placeBox();
    if (cropSession) placeCrop();
    if (document.body.classList.contains('img-edit')) return;
    var y = window.scrollY;
    var html = document.documentElement;
    var prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    unpackTunedFlow();
    packTunedFlow();
    window.scrollTo(0, y);
    html.style.scrollBehavior = prev;
  });
  document.querySelectorAll('details.row').forEach(function (d) {
    var summary = d.querySelector('summary');
    if (summary) {
      summary.addEventListener('click', function (e) {
        e.preventDefault();
        var html = document.documentElement;
        var prev = html.style.scrollBehavior;
        html.style.scrollBehavior = 'auto';
        var anchor = summary.getBoundingClientRect().top;
        d.open = !d.open;
        var drift = summary.getBoundingClientRect().top - anchor;
        if (Math.abs(drift) > 1) window.scrollBy(0, drift);
        html.style.scrollBehavior = prev;
      });
    }
    d.addEventListener('toggle', function () {
      if (!d.open && group.some(function (img) { return d.contains(img); })) {
        group = group.filter(function (img) { return !d.contains(img); });
        if (!group.length || (selected && d.contains(selected))) clearSelection();
        else {
          selected = group[group.length - 1];
          placeBox();
        }
      } else placeBox();
      if (d.open) packTunedFlow(d);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (!document.body.classList.contains('img-edit')) return;
    if (e.key === 'Escape') {
      if (document.body.classList.contains('img-crop')) { endCropMode(); return; }
      setMode(false);
      return;
    }
    if (document.body.classList.contains('img-crop')) return;
    if (!selected || e.target.closest('input, [contenteditable]')) return;
    var step = e.shiftKey ? 10 : 1;
    var dx = 0;
    var dy = 0;
    var nextScale = null;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else if (e.key === '+' || e.key === '=') nextScale = clampTune((stateFor(selected).s || 1) + 0.02);
    else if (e.key === '-' || e.key === '_') nextScale = clampTune((stateFor(selected).s || 1) - 0.02);
    else return;
    e.preventDefault();
    if (nextScale != null) {
      var one = stateFor(selected);
      one.s = nextScale;
      applyImageTune(selected, one);
      slider.value = String(Math.round(one.s * 100));
    } else {
      group.forEach(function (img) {
        var st = stateFor(img);
        st.x += dx;
        st.y += dy;
        applyImageTune(img, st);
      });
    }
    placeBox();
    persist();
  });
}

function clampTune(n) {
  return Math.max(0.35, Math.min(2.2, n));
}

function hideAlignGuides() {
  if (!alignGuideEl) return;
  alignGuideEl.hidden = true;
}

function showAlignGuides(x, y) {
  if (!alignGuideEl) return;
  var v = alignGuideEl.querySelector('.v');
  var h = alignGuideEl.querySelector('.h');
  v.hidden = x == null;
  h.hidden = y == null;
  if (x == null && y == null) {
    alignGuideEl.hidden = true;
    return;
  }
  if (x != null) v.style.left = x + 'px';
  if (y != null) h.style.top = y + 'px';
  alignGuideEl.hidden = false;
}

function tuneImages(except) {
  var list = [];
  document.querySelectorAll('img').forEach(function (img) {
    if (img === except || img.classList.contains('img-removed') || img.closest('.img-removed')) return;
    var r = img.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    list.push(img);
  });
  return list;
}

function overlapsCardinal(mine, other) {
  var overlapX = Math.min(mine.right, other.right) - Math.max(mine.left, other.left);
  var overlapY = Math.min(mine.bottom, other.bottom) - Math.max(mine.top, other.top);
  var minW = Math.min(mine.width, other.width);
  var minH = Math.min(mine.height, other.height);
  return (minH > 0 && overlapY / minH >= 0.5) || (minW > 0 && overlapX / minW >= 0.5);
}

function cardinalImages(img) {
  var mine = img.getBoundingClientRect();
  return tuneImages(img).filter(function (other) {
    return overlapsCardinal(mine, other.getBoundingClientRect());
  });
}

function positionGuides(img) {
  var xs = [];
  var ys = [];
  cardinalImages(img).forEach(function (other) {
    var r = other.getBoundingClientRect();
    xs.push(r.left, (r.left + r.right) / 2, r.right);
    ys.push(r.top, (r.top + r.bottom) / 2, r.bottom);
  });
  return { x: xs, y: ys };
}

function snapAxis(edges, guides, limit) {
  var best = null;
  guides.forEach(function (guide) {
    edges.forEach(function (edge) {
      var d = guide - edge;
      if (Math.abs(d) <= limit && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, at: guide };
    });
  });
  return best;
}

function previewTunePosition(img, raw, frozen) {
  var st = { x: raw.x || 0, y: raw.y || 0, s: raw.s || 1 };
  applyImageTune(img, st);
  var r = img.getBoundingClientRect();
  var g = positionGuides(img);
  var hx = frozen === 'x' ? null : snapAxis([r.left, (r.left + r.right) / 2, r.right], g.x, 8);
  var hy = frozen === 'y' ? null : snapAxis([r.top, (r.top + r.bottom) / 2, r.bottom], g.y, 8);
  if (hx) st.x += hx.d;
  if (hy) st.y += hy.d;
  if (hx || hy) applyImageTune(img, st);
  showAlignGuides(hx ? hx.at : null, hy ? hy.at : null);
  return st;
}

function resizeFromCorner(img, box, ax, ay, anchorX, anchorY, newS) {
  function place(scale) {
    var s = clampTune(scale);
    return {
      s: s,
      x: anchorX - box.left - box.ox - (ax - box.ox) * s,
      y: anchorY - box.top - box.oy - (ay - box.oy) * s
    };
  }
  var st = place(newS);
  applyImageTune(img, st);
  var r = img.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return st;
  var best = null;
  cardinalImages(img).forEach(function (other) {
    var o = other.getBoundingClientRect();
    [[o.width, r.width], [o.height, r.height]].forEach(function (pair) {
      var d = pair[0] - pair[1];
      if (Math.abs(d) <= 12 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, target: pair[0], current: pair[1] };
    });
  });
  if (!best || best.current < 1) return st;
  st = place(st.s * (best.target / best.current));
  applyImageTune(img, st);
  return st;
}

function previewTuneScale(img, raw) {
  var st = { x: raw.x || 0, y: raw.y || 0, s: clampTune(raw.s || 1) };
  applyImageTune(img, st);
  var r = img.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return st;
  var best = null;
  cardinalImages(img).forEach(function (other) {
    var o = other.getBoundingClientRect();
    [[o.width, r.width, 'w'], [o.height, r.height, 'h']].forEach(function (pair) {
      var d = pair[0] - pair[1];
      if (Math.abs(d) <= 12 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, target: pair[0], current: pair[1] };
    });
  });
  if (!best || best.current < 1) return st;
  st.s = clampTune(st.s * (best.target / best.current));
  applyImageTune(img, st);
  return st;
}

function layoutBox(img, st) {
  var s = st.s || 1;
  var rect = img.getBoundingClientRect();
  var origin = (getComputedStyle(img).transformOrigin || '0px 0px').split(/\s+/);
  var ox = parseFloat(origin[0]) || 0;
  var oy = parseFloat(origin[1]) || 0;
  return {
    left: rect.left - (st.x || 0) + ox * (s - 1),
    top: rect.top - (st.y || 0) + oy * (s - 1),
    width: rect.width / s,
    height: rect.height / s,
    ox: ox,
    oy: oy
  };
}

function hasOtherImage(img) {
  var scope = img.closest('section') || document.body;
  var nodes = scope.querySelectorAll('img');
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i] === img || nodes[i].classList.contains('img-removed') || nodes[i].closest('.img-removed')) continue;
    var r = nodes[i].getBoundingClientRect();
    if (r.width >= 8 && r.height >= 8) return true;
  }
  return false;
}

function referenceImage(img) {
  var scope = img.closest('section') || document.body;
  var mine = img.getBoundingClientRect();
  var best = null;
  var bestScore = Infinity;
  scope.querySelectorAll('img').forEach(function (other) {
    if (other === img || other.classList.contains('img-removed') || other.closest('.img-removed')) return;
    var r = other.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || !overlapsCardinal(mine, r)) return;
    var sizePenalty = (r.width < mine.width * 0.35 || r.width > mine.width * 2.8) ? 900 : 0;
    var d = Math.hypot((r.left + r.right) / 2 - (mine.left + mine.right) / 2, (r.top + r.bottom) / 2 - (mine.top + mine.bottom) / 2) + sizePenalty;
    if (d < bestScore) { best = other; bestScore = d; }
  });
  return best;
}

function alignImageToNeighbor(img, st) {
  var current = { x: st.x || 0, y: st.y || 0, s: st.s || 1 };
  applyImageTune(img, current);
  var ref = referenceImage(img);
  if (!ref) return hasOtherImage(img) ? current : { x: 0, y: 0, s: 1 };
  var box = layoutBox(img, current);
  if (box.width < 1 || box.height < 1) return current;
  var mine = img.getBoundingClientRect();
  var rr = ref.getBoundingClientRect();
  var vertical = Math.abs((rr.top + rr.bottom) / 2 - (mine.top + mine.bottom) / 2) >= Math.abs((rr.left + rr.right) / 2 - (mine.left + mine.right) / 2);
  var next = { x: current.x, y: current.y, s: current.s };
  if (vertical) {
    next.s = clampTune(rr.width / box.width);
    next.x = rr.left - box.left + box.ox * (next.s - 1);
  } else {
    next.s = clampTune(rr.height / box.height);
    next.y = rr.top - box.top + box.oy * (next.s - 1);
  }
  return next;
}

function readDeleted() {
  try {
    var list = JSON.parse(localStorage.getItem(imageDeletedKey) || '[]') || [];
    var next = list.filter(function (k) {
      return !(/about\.jpg$/i.test(String(k)) || /素材\/about\.jpg/i.test(String(k)));
    });
    if (next.length !== list.length) {
      try { localStorage.setItem(imageDeletedKey, JSON.stringify(next)); } catch (e) {}
    }
    return next;
  } catch (e) { return []; }
}

function writeDeleted(list) {
  try { localStorage.setItem(imageDeletedKey, JSON.stringify(list)); } catch (e) {}
}

function restorePackedImage(img) {
  img.style.width = img.getAttribute('data-pack-width') || '';
  img.style.height = img.getAttribute('data-pack-height') || '';
  img.style.maxWidth = img.getAttribute('data-pack-max') || '';
  img.style.objectFit = img.getAttribute('data-pack-fit') || '';
  img.style.translate = '';
  img.style.scale = '';
  img.removeAttribute('data-packed-img');
  img.removeAttribute('data-pack-width');
  img.removeAttribute('data-pack-height');
  img.removeAttribute('data-pack-max');
  img.removeAttribute('data-pack-fit');
  applyStoredImage(img);
}

function restorePackedBox(stack) {
  stack.style.position = '';
  stack.style.paddingTop = '';
  stack.style.height = '';
  stack.style.overflow = '';
  stack.removeAttribute('data-packed');
  Array.prototype.forEach.call(stack.children, function (el) {
    el.style.position = '';
    el.style.left = '';
    el.style.top = '';
    el.style.width = '';
    el.style.height = '';
    el.style.margin = '';
  });
}

function unpackPacked(root) {
  var scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('[data-packed-img]').forEach(restorePackedImage);
  if (scope !== document && scope.getAttribute && scope.getAttribute('data-packed-img') === '1') restorePackedImage(scope);
  scope.querySelectorAll('[data-packed]').forEach(restorePackedBox);
  if (scope !== document && scope.getAttribute && scope.getAttribute('data-packed') === '1') restorePackedBox(scope);
}

function unpackTunedFlow() {
  unpackPacked(document);
}

function whenImageReady(img) {
  if (!img || img.classList.contains('img-removed') || img.getAttribute('data-pack-wait') === '1') return;
  if (img.complete && img.naturalWidth) return;
  img.setAttribute('data-pack-wait', '1');
  img.addEventListener('load', function () {
    img.removeAttribute('data-pack-wait');
    if (!flowReady) return;
    var details = img.closest('details');
    if (details) unpackPacked(details);
    packTunedFlow(details || undefined);
  });
}

function packTunedFlow(root) {
  if (document.body.classList.contains('img-edit')) return;
  var scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('.media-stack').forEach(function (stack) {
    if (stack.getAttribute('data-packed') === '1') return;
    var origin = stack.getBoundingClientRect();
    if (origin.height < 8) return;
    var stackWaiting = false;
    stack.querySelectorAll('img').forEach(function (img) {
      if (img.classList.contains('img-removed') || (img.complete && img.naturalWidth)) return;
      stackWaiting = true;
      whenImageReady(img);
    });
    if (stackWaiting) return;
    var placed = [];
    var hasRest = false;
    var sawRest = false;
    var interleaved = false;
    Array.prototype.forEach.call(stack.children, function (el) {
      var placedImg = el.tagName === 'IMG' || el.classList.contains('added-block') || el.classList.contains('added-shot');
      var img = el.tagName === 'IMG' ? el : (placedImg && el.querySelector ? el.querySelector('img') : null);
      var ir = img && !img.classList.contains('img-removed') ? img.getBoundingClientRect() : null;
      if (placedImg && ir && ir.height > 2) {
        // 图中间夹了视频/其它块时不能绝对定位，否则中间会留黑洞、内容被挤到下面
        if (sawRest) interleaved = true;
        placed.push({
          el: el,
          img: img,
          left: ir.left - origin.left,
          top: ir.top - origin.top,
          width: ir.width,
          height: ir.height
        });
      } else if (el.getBoundingClientRect().height > 2) {
        sawRest = true;
        hasRest = true;
      }
    });
    if (!placed.length || interleaved) return;
    var visualBottom = 0;
    var lead = null;
    placed.forEach(function (p) {
      visualBottom = Math.max(visualBottom, p.top + p.height);
      lead = lead == null ? p.top : Math.min(lead, p.top);
    });
    var slack = origin.height - visualBottom;
    // 缩放和位移不占布局，图会悬在格子中间或掉到下一段上。把整组挪到容器顶部，高度收到图的下沿。
    if (slack < 48 && slack > -8 && !(lead > 24 || lead < -2)) return;
    if (lead > 8 || lead < -2) {
      placed.forEach(function (p) { p.top -= lead; });
      visualBottom -= lead;
    }
    stack.style.position = 'relative';
    stack.setAttribute('data-packed', '1');
    if (hasRest) stack.style.paddingTop = Math.max(0, visualBottom + 18) + 'px';
    else stack.style.height = Math.max(0, visualBottom + 18) + 'px';
    placed.forEach(function (p) {
      p.img.setAttribute('data-pack-width', p.img.style.width);
      p.img.setAttribute('data-pack-height', p.img.style.height);
      p.img.setAttribute('data-pack-max', p.img.style.maxWidth);
      p.img.setAttribute('data-pack-fit', p.img.style.objectFit);
      p.img.setAttribute('data-packed-img', '1');
      p.el.style.position = 'absolute';
      p.el.style.margin = '0';
      p.el.style.left = p.left + 'px';
      p.el.style.top = p.top + 'px';
      p.el.style.width = p.width + 'px';
      p.el.style.height = p.height + 'px';
      p.img.style.translate = 'none';
      p.img.style.scale = '1';
      p.img.style.maxWidth = 'none';
      p.img.style.objectFit = 'fill';
      if (p.img === p.el) {
        p.img.style.width = p.width + 'px';
        p.img.style.height = p.height + 'px';
      } else {
        p.img.style.width = '100%';
        p.img.style.height = '100%';
      }
    });
  });
  scope.querySelectorAll('.row-body').forEach(function (box) {
    var origin = box.getBoundingClientRect();
    if (origin.height < 8) return;
    var contentBottom = origin.top;
    Array.prototype.forEach.call(box.children, function (el) {
      if (el.classList.contains('img-removed')) return;
      if (el.tagName === 'IMG' || el.classList.contains('added-block') || el.classList.contains('added-shot')) {
        var img = el.tagName === 'IMG' ? el : el.querySelector('img:not(.img-removed)');
        if (!img) return;
        var ir = img.getBoundingClientRect();
        if (ir.height > 2) contentBottom = Math.max(contentBottom, ir.bottom);
        return;
      }
      var r = el.getBoundingClientRect();
      if (r.height > 2) contentBottom = Math.max(contentBottom, r.bottom);
    });
    var waiting = false;
    box.querySelectorAll('img').forEach(function (img) {
      if (img.classList.contains('img-removed') || (img.complete && img.naturalWidth)) return;
      waiting = true;
      whenImageReady(img);
    });
    if (waiting) return;
    var slack = origin.bottom - contentBottom;
    if (slack < 48 && slack > -8) return;
    box.style.overflow = 'visible';
    box.style.height = Math.max(0, contentBottom - origin.top + 18) + 'px';
    box.setAttribute('data-packed', '1');
  });
}

function fillMediaGaps() {
  document.querySelectorAll('.film-row').forEach(function (row) {
    var still = false;
    Array.prototype.forEach.call(row.children, function (el) {
      if (el.tagName === 'IMG' && !el.classList.contains('img-removed')) still = true;
    });
    row.classList.toggle('no-still', !still);
  });
  document.querySelectorAll('.tm-posters').forEach(function (box) {
    var n = 0;
    Array.prototype.forEach.call(box.children, function (el) {
      if (el.tagName === 'IMG' && !el.classList.contains('img-removed')) n++;
    });
    box.classList.remove('cols-1', 'cols-2', 'cols-3', 'cols-4', 'cols-5', 'cols-6');
    if (!n) {
      box.classList.add('img-removed');
      return;
    }
    box.classList.remove('img-removed');
    box.classList.add('cols-' + (n <= 6 ? n : 4));
  });
}

function concealImage(img) {
  var figure = img.closest('figure');
  if (figure && figure.querySelectorAll('img').length === 1 && !figure.closest('.film-row')) {
    figure.classList.add('img-removed');
  } else {
    img.classList.add('img-removed');
  }
}

function hideDeletedImages() {
  var gone = readDeleted();
  if (!gone.length) return;
  document.querySelectorAll('img').forEach(function (img) {
    if (gone.indexOf(imageTuneKeyOf(img)) !== -1) concealImage(img);
  });
  fillMediaGaps();
}

function findImageByKey(key) {
  if (!key) return null;
  var all = document.querySelectorAll('img');
  for (var i = 0; i < all.length; i++) {
    if (imageTuneKeyOf(all[i]) === key) return all[i];
  }
  return null;
}

function addedDb() {
  if (!addedDbPromise) {
    addedDbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open('resume-site-added-images', 2);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('crops')) db.createObjectStore('crops', { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  return addedDbPromise;
}

function idbPut(rec, store) {
  return addedDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(store || 'images', 'readwrite');
      tx.objectStore(store || 'images').put(rec);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  });
}

function idbDelete(id) {
  return addedDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').delete(id);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  });
}

function idbAll(store) {
  return addedDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  });
}

function loadCrops() {
  return idbAll('crops').then(function (rows) {
    return Promise.all(rows.map(function (rec) {
      return new Promise(function (resolve) {
        if (!rec || !rec.blob) { resolve(); return; }
        var img = findImageByKey(rec.id);
        if (!img) { resolve(); return; }
        if (!img.getAttribute('data-tune-key')) img.setAttribute('data-tune-key', rec.id);
        var url = URL.createObjectURL(rec.blob);
        img.setAttribute('data-crop-loading', '1');
        img.onload = function () {
          img.onload = null;
          img.removeAttribute('data-crop-loading');
          var st = readImageTunes()[imageTuneKeyOf(img)];
          var keepScale = st && Math.abs((st.s || 1) - 1) >= 0.005;
          if (!keepScale) {
            img.style.width = rec.width + 'px';
            img.style.height = rec.height + 'px';
            img.style.maxWidth = 'none';
            img.style.objectFit = 'fill';
          }
          applyStoredImage(img);
          resolve();
        };
        img.onerror = function () {
          img.removeAttribute('data-crop-loading');
          resolve();
        };
        img.src = url;
      });
    }));
  }).catch(function () {});
}

function parseObjectPos(token) {
  if (!token || token === 'center') return 0.5;
  if (token === 'left' || token === 'top') return 0;
  if (token === 'right' || token === 'bottom') return 1;
  if (token.indexOf('%') >= 0) return parseFloat(token) / 100;
  return 0.5;
}

function sourceCrop(img, crop) {
  var r = img.getBoundingClientRect();
  var nw = img.naturalWidth;
  var nh = img.naturalHeight;
  if (!nw || !nh || r.width < 1 || r.height < 1) return null;
  var scaleCss = parseFloat(img.style.scale) || 1;
  var layoutW = r.width / scaleCss;
  var layoutH = r.height / scaleCss;
  var cl = (crop.left - r.left) / r.width * layoutW;
  var ct = (crop.top - r.top) / r.height * layoutH;
  var cw = crop.width / r.width * layoutW;
  var ch = crop.height / r.height * layoutH;
  var fit = getComputedStyle(img).objectFit || 'fill';
  var parts = (getComputedStyle(img).objectPosition || '50% 50%').split(/\s+/);
  var px = parseObjectPos(parts[0]);
  var py = parseObjectPos(parts[1] || parts[0]);
  var sx, sy, sw, sh;
  if (fit === 'cover' || fit === 'contain' || fit === 'none' || fit === 'scale-down') {
    var rx = layoutW / nw;
    var ry = layoutH / nh;
    var scale = fit === 'cover' ? Math.max(rx, ry) : fit === 'none' ? 1 : Math.min(rx, ry);
    if (fit === 'scale-down') scale = Math.min(scale, 1);
    var dw = nw * scale;
    var dh = nh * scale;
    var ox = (layoutW - dw) * px;
    var oy = (layoutH - dh) * py;
    sx = (cl - ox) / scale;
    sy = (ct - oy) / scale;
    sw = cw / scale;
    sh = ch / scale;
  } else {
    sx = cl / layoutW * nw;
    sy = ct / layoutH * nh;
    sw = cw / layoutW * nw;
    sh = ch / layoutH * nh;
  }
  if (sx < 0) { sw += sx; sx = 0; }
  if (sy < 0) { sh += sy; sy = 0; }
  if (sx + sw > nw) sw = nw - sx;
  if (sy + sh > nh) sh = nh - sy;
  if (sw < 1 || sh < 1) return null;
  return { sx: sx, sy: sy, sw: sw, sh: sh };
}

function loadAddedImages() {
  return addedDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var req = db.transaction('images', 'readonly').objectStore('images').getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }).then(function (rows) {
    rows.sort(function (a, b) { return (a.created || 0) - (b.created || 0); });
    rows.forEach(function (rec) {
      if (!rec || !rec.blob) return;
      insertAddedImage(URL.createObjectURL(rec.blob), rec, findImageByKey(rec.anchor), true);
    });
  }).catch(function () {});
}

function slotFor(afterImg) {
  if (!afterImg) return 'gallery';
  if (afterImg.classList.contains('hero-figure') || afterImg.classList.contains('added-hero') || (afterImg.closest('.hero') && !afterImg.closest('.strip'))) return 'hero';
  if (afterImg.closest('.tm-posters')) return 'posters';
  if (afterImg.closest('.strip')) return 'gallery';
  if (afterImg.closest('summary')) return 'row-body';
  if (afterImg.closest('.film-row')) return 'after-row';
  return 'block';
}

function addedBlock(img) {
  var block = document.createElement('figure');
  block.className = 'added-block';
  block.appendChild(img);
  return block;
}

function galleryFigure(img, name) {
  var fig = document.createElement('figure');
  fig.className = 'added-shot';
  var cap = document.createElement('figcaption');
  var title = document.createElement('span');
  var mark = document.createElement('span');
  title.textContent = name || '添加的图片';
  mark.textContent = '添加';
  cap.appendChild(title);
  cap.appendChild(mark);
  fig.appendChild(cap);
  fig.appendChild(img);
  return fig;
}

function insertAddedImage(url, meta, afterImg, quiet) {
  var img = document.createElement('img');
  img.src = url;
  img.alt = meta.name || '添加的图片';
  img.setAttribute('data-tune-key', meta.id);
  img.setAttribute('data-added', '1');
  var slot = meta.slot || slotFor(afterImg);
  var anchor = afterImg;
  var placed = false;

  if (slot === 'hero' && document.querySelector('.hero')) {
    img.className = 'added-hero';
    document.querySelector('.hero').appendChild(img);
    placed = true;
  } else if (slot === 'posters') {
    var posters = (anchor && anchor.closest('.tm-posters')) || document.querySelector('.tm-posters');
    if (posters) { posters.appendChild(img); placed = true; }
  } else if (slot === 'gallery' && document.querySelector('.strip')) {
    var strip = document.querySelector('.strip');
    var fig = galleryFigure(img, meta.name);
    var host = anchor && anchor.closest('.strip figure');
    if (host) host.insertAdjacentElement('afterend', fig);
    else strip.appendChild(fig);
    placed = true;
  } else if (slot === 'row-body') {
    var details = anchor && anchor.closest('details');
    var body = details && details.querySelector('.row-body');
    if (body) { body.insertBefore(addedBlock(img), body.firstChild); placed = true; }
  } else if (slot === 'after-row') {
    var row = anchor && anchor.closest('.film-row');
    if (row) { row.insertAdjacentElement('afterend', addedBlock(img)); placed = true; }
  } else if (anchor && anchor.parentNode) {
    var hostNode = anchor.closest('figure') || anchor;
    hostNode.insertAdjacentElement('afterend', addedBlock(img));
    placed = true;
  }

  if (!placed) {
    var fallback = document.querySelector('.strip') || document.querySelector('main') || document.body;
    if (fallback.classList && fallback.classList.contains('strip')) fallback.appendChild(galleryFigure(img, meta.name));
    else fallback.appendChild(addedBlock(img));
  }

  var detailsOpen = img.closest('details');
  if (!quiet && detailsOpen) detailsOpen.open = true;
  registerAddedImage(img, quiet);
  fillMediaGaps();
  return img;
}

function addImageFiles(files, afterImg) {
  var chain = Promise.resolve(afterImg || null);
  Array.prototype.forEach.call(files, function (file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) return;
    chain = chain.then(function (prev) {
      return file.arrayBuffer().then(function (buf) {
        var blob = new Blob([buf], { type: file.type });
        var rec = {
          id: 'add-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
          name: file.name,
          anchor: prev ? imageTuneKeyOf(prev) : '',
          slot: slotFor(prev),
          created: Date.now(),
          blob: blob
        };
        return idbPut(rec).then(function () {
          return insertAddedImage(URL.createObjectURL(blob), rec, prev, false);
        });
      });
    });
  });
  return chain.catch(function () {});
}
