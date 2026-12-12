/* AJPL 官网脚本：导航状态、滚动渐显、版本信息与更新日志
 *
 * 数据源优先级：
 *   1. 同源 releases.json —— 构建时由 scripts/gen_releases.py 预生成，无跨域、无 API 限额
 *   2. GitHub API —— releases.json 缺失时的兜底（file:// 打开时会被跨域拦）
 *   3. 静态降级文案 —— 都失败时保证页面不空
 */

(function () {
  'use strict';

  var REPO = '1kk449/AJPL-Launcher';
  var LOCAL_DATA = 'releases.json';
  var API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=8';
  var RELEASES_PAGE = 'https://github.com/' + REPO + '/releases';

  /* ---------------- 导航 ---------------- */

  var nav = document.getElementById('nav');
  function onScroll() {
    if (!nav) return;
    nav.classList.toggle('scrolled', window.scrollY > 12);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- 滚动渐显 ---------------- */

  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------------- 工具函数 ---------------- */

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 只处理更新日志里最常见的写法：标题、列表、粗体、行内代码
  function renderInline(text) {
    return text
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function renderMarkdown(markdown) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var html = '';
    var inList = false;

    function closeList() {
      if (inList) { html += '</ul>'; inList = false; }
    }

    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      var trimmed = line.trim();

      if (!trimmed) { closeList(); return; }

      if (/^#{1,4}\s+/.test(trimmed)) {
        closeList();
        var title = trimmed.replace(/^#{1,4}\s+/, '');
        html += '<h4>' + renderInline(escapeHtml(title)) + '</h4>';
        return;
      }

      if (/^[-*+]\s+/.test(trimmed)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + renderInline(escapeHtml(trimmed.replace(/^[-*+]\s+/, ''))) + '</li>';
        return;
      }

      if (/^\d+[.)]\s+/.test(trimmed)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + renderInline(escapeHtml(trimmed.replace(/^\d+[.)]\s+/, ''))) + '</li>';
        return;
      }

      // 分隔线、图片、引用之类一律当普通文本，避免引入不可控内容
      closeList();
      html += '<p>' + renderInline(escapeHtml(trimmed.replace(/^>\s?/, ''))) + '</p>';
    });

    closeList();
    return html;
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  // 与启动器一致的安装包规则：小写以 ajpl 开头、含 _setup-windows-x64、.exe 结尾
  function findInstallerAsset(assets) {
    assets = assets || [];
    for (var i = 0; i < assets.length; i++) {
      var name = String(assets[i].name || '').toLowerCase();
      if (name.indexOf('ajpl') !== 0) continue;
      if (name.indexOf('_setup-windows-x64') === -1) continue;
      if (name.slice(-4) !== '.exe') continue;
      return assets[i];
    }
    return null;
  }

  // 把「预生成 json」和「GitHub API 原始 json」统一成同一种结构
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;

    if (raw.tag !== undefined || raw.installer !== undefined) {
      var ins = raw.installer || null;
      return {
        tag: raw.tag || '',
        body: raw.body || '',
        prerelease: !!raw.prerelease,
        publishedAt: raw.publishedAt || '',
        url: raw.url || '',
        installer: ins ? {
          name: ins.name || '',
          url: ins.url || '',
          size: ins.size || 0,
          sha256: String(ins.sha256 || '').toLowerCase()
        } : null
      };
    }

    var asset = findInstallerAsset(raw.assets);
    var digest = asset && asset.digest ? String(asset.digest).toLowerCase() : '';
    if (digest.indexOf('sha256:') === 0) digest = digest.slice(7);

    return {
      tag: raw.tag_name || '',
      body: raw.body || '',
      prerelease: !!raw.prerelease,
      publishedAt: raw.published_at || raw.created_at || '',
      url: raw.html_url || '',
      installer: asset ? {
        name: asset.name || '',
        url: asset.browser_download_url || '',
        size: asset.size || 0,
        sha256: digest
      } : null
    };
  }

  /* ---------------- 元素引用 ---------------- */

  var logList = document.getElementById('log-list');
  var logNote = document.getElementById('log-note');
  var heroMeta = document.getElementById('hero-meta');
  var dlVersion = document.getElementById('dl-version');
  var dlSize = document.getElementById('dl-size');
  var dlMain = document.getElementById('dl-main');
  var dlFile = document.getElementById('dl-file');
  var dlHash = document.getElementById('dl-hash');
  var dlHashValue = document.getElementById('dl-hash-value');
  var dlHashCopy = document.getElementById('dl-hash-copy');
  var heroDownload = document.getElementById('hero-download');

  var currentHash = '';

  function fallback(message) {
    if (logList) {
      logList.innerHTML = '<div class="log-empty">' + escapeHtml(message) + '</div>';
    }
    if (logNote) logNote.hidden = true;
    if (heroMeta) {
      heroMeta.textContent = 'Windows 10 / 11 · x64 · 版本信息见 GitHub Releases';
    }
    if (dlVersion) dlVersion.textContent = '最新版本';
    if (dlHash) dlHash.hidden = true;
    if (dlFile) dlFile.hidden = true;
  }

  /* ---------------- 更新日志 ---------------- */

  function renderLog(releases) {
    var html = '';
    releases.slice(0, 4).forEach(function (release) {
      var isBeta = release.prerelease || /-beta/i.test(release.tag);
      var body = release.body && release.body.trim()
        ? renderMarkdown(release.body)
        : '<p>该版本没有提供更新说明。</p>';

      html += '<div class="log-item">';
      html += '<div class="log-head">';
      html += '<span class="log-ver">' + escapeHtml(release.tag) + '</span>';
      if (isBeta) html += '<span class="log-badge">PRE-RELEASE</span>';
      html += '<span class="log-date">' + escapeHtml(formatDate(release.publishedAt)) + '</span>';
      html += '</div>';
      html += '<div class="log-body">' + body + '</div>';
      html += '</div>';
    });
    logList.innerHTML = html;
  }

  /* ---------------- 下载区 ---------------- */

  function renderHash(installer) {
    var sha = installer && installer.sha256 ? installer.sha256 : '';
    currentHash = sha;
    if (!dlHash) return;
    if (!sha) {
      dlHash.hidden = true;
      return;
    }
    dlHash.hidden = false;
    if (dlHashValue) dlHashValue.textContent = sha;
  }

  function renderDownload(releases) {
    var primary = null;
    var installer = null;

    for (var i = 0; i < releases.length; i++) {
      if (releases[i].installer) {
        primary = releases[i];
        installer = releases[i].installer;
        break;
      }
    }
    if (!primary) primary = releases[0];

    var tag = primary.tag || '';
    if (heroMeta) {
      heroMeta.textContent = '最新版本 ' + tag + ' · Windows 10 / 11 x64';
    }
    if (dlVersion) {
      dlVersion.textContent = tag + (primary.prerelease ? ' · 测试版' : '');
    }

    if (installer) {
      var size = formatSize(installer.size);
      if (dlSize) dlSize.textContent = size ? 'Windows x64 · ' + size : 'Windows x64';
      if (dlMain) dlMain.href = installer.url;
      if (heroDownload) heroDownload.href = installer.url;
      if (dlFile) {
        dlFile.textContent = installer.name;
        dlFile.hidden = !installer.name;
      }
      renderHash(installer);
    } else {
      if (dlSize) dlSize.textContent = 'Windows x64';
      if (dlMain) dlMain.href = primary.url || RELEASES_PAGE;
      if (heroDownload) heroDownload.href = primary.url || RELEASES_PAGE;
      if (dlFile) dlFile.hidden = true;
      renderHash(null);
    }
  }

  function render(data) {
    var list = Array.isArray(data) ? data : (data && data.releases) || [];
    var releases = list.map(normalize).filter(function (item) {
      return item && item.tag;
    });

    if (!releases.length) {
      fallback('还没有已发布的版本。');
      return;
    }

    renderLog(releases);
    renderDownload(releases);

    if (logNote) {
      var generated = data && data.generatedAt ? formatDate(data.generatedAt) : '';
      logNote.hidden = false;
      logNote.textContent = Array.isArray(data)
        ? '版本信息更新于 ' + formatDate(new Date().toISOString())
        : (generated ? '版本信息更新于 ' + generated : '');
      if (!logNote.textContent) logNote.hidden = true;
    }
  }

  /* ---------------- 复制 SHA256 ---------------- */

  function legacyCopy(text) {
    var box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.top = '-1000px';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(box);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }, function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  if (dlHashCopy) {
    dlHashCopy.addEventListener('click', function () {
      if (!currentHash) return;
      copyText(currentHash).then(function (ok) {
        dlHashCopy.textContent = ok ? '已复制' : '请手动选中';
        dlHashCopy.classList.toggle('done', !!ok);
        window.setTimeout(function () {
          dlHashCopy.textContent = '复制';
          dlHashCopy.classList.remove('done');
        }, 1600);
      });
    });
  }

  /* ---------------- 载入数据 ---------------- */

  function fetchJson(url, options) {
    return fetch(url, options).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  fetchJson(LOCAL_DATA + '?t=' + Date.now(), { cache: 'no-cache' })
    .then(render)
    .catch(function () {
      // releases.json 不在（例如直接双击打开了 html），退回 GitHub API
      return fetchJson(API, { headers: { 'Accept': 'application/vnd.github+json' } })
        .then(render);
    })
    .catch(function () {
      fallback('暂时无法读取版本信息，请直接前往 GitHub 查看。');
      if (dlMain) dlMain.href = RELEASES_PAGE;
      if (heroDownload) heroDownload.href = RELEASES_PAGE;
    });
})();