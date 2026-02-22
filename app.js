/* ======================================================
   BAND-MAID INFO – app.js  (マルチバンド対応)
   ====================================================== */
'use strict';

const CORS_PROXY = 'https://api.allorigins.win/raw?url=';

// ── バンド定義 ───────────────────────────────────────────────
const BANDS = [
    {
        id: 'band-maid',
        name: 'BAND-MAID',
        emoji: '🎸',
        color: '#e8195a',
        colorLight: '#ff6ba8',
        itunesQuery: 'BAND-MAID',
        newsQuery: 'BAND-MAID',
        youtubeId: 'UCJToUvYrmkmTCR-bluEaQfA',
        youtubeHandle: '@BANDMAID',
        officialSite: 'https://bandmaid.tokyo/'
    },
    {
        id: 'babymetal',
        name: 'BABYMETAL',
        emoji: '🤘',
        color: '#9b59b6',
        colorLight: '#c39bd3',
        itunesQuery: 'BABYMETAL',
        newsQuery: 'BABYMETAL',
        youtubeId: 'UC33_tIj4m1_XaqfFcomShvw',
        youtubeHandle: '@BABYMETAL',
        officialSite: 'https://www.babymetal.com/'
    },
    {
        id: 'hitsujibungaku',
        name: '羊文学',
        emoji: '🐑',
        color: '#16a085',
        colorLight: '#1abc9c',
        itunesQuery: '羊文学',
        newsQuery: '羊文学',
        youtubeId: 'UCm0qsuAG6RN2FYKZ_r1nPyg',
        youtubeHandle: '@hitsujibungaku_official',
        officialSite: 'https://www.hitsujibungaku.info/'
    },
];

const bandMap = Object.fromEntries(BANDS.map(b => [b.id, b]));
const cache = {};          // bandId → items[]
let currentBandId = 'band-maid';
let currentFilter = 'all';

// ── 1. iTunes Search API (JP) ─────────────────────────────────
async function fetchItunes(band) {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(band.itunesQuery)}&media=music&entity=album&limit=30&country=JP`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('iTunes failed');
    const data = await res.json();
    return data.results.map(item => ({
        id: 'itunes-' + item.collectionId,
        type: 'music',
        title: item.collectionName,
        desc: `${item.artistName} · ${item.primaryGenreName || 'Rock'}`,
        date: new Date(item.releaseDate),
        url: `https://music.amazon.co.jp/search/${encodeURIComponent(item.collectionName + ' ' + item.artistName)}`,
        thumb: (item.artworkUrl100 || '').replace('100x100', '600x600'),
        source: 'Amazon Prime Music',
        isNew: false,
    }));
}

// ── 2. Google ニュース RSS (国内・日本語) ─────────────────────
async function fetchNewsJP(band) {
    const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(band.newsQuery)}&hl=ja&gl=JP&ceid=JP:ja`;
    const proxyUrl = CORS_PROXY + encodeURIComponent(feedUrl);
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('News JP failed');
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'application/xml');
    const items = Array.from(xml.querySelectorAll('item'));
    const now = Date.now();
    return items.slice(0, 20).map((item, idx) => {
        const title = item.querySelector('title')?.textContent || '';
        const link = item.querySelector('link')?.textContent ||
            item.getElementsByTagName('link')[0]?.nextSibling?.textContent || '';
        const pubDate = new Date(item.querySelector('pubDate')?.textContent || '');
        const rawDesc = item.querySelector('description')?.textContent || '';
        const desc = rawDesc.replace(/<[^>]+>/g, '').slice(0, 160);
        const source = item.querySelector('source')?.textContent || 'Google ニュース';
        return {
            id: `news-jp-${idx}-${pubDate.getTime()}`,
            type: 'news', region: 'jp',
            title, desc, date: pubDate, url: link, thumb: null, source,
            isNew: (now - pubDate.getTime()) < 48 * 3600 * 1000,
        };
    });
}

// ── 3. Google News RSS (海外・英語) ──────────────────────────
async function fetchNewsWorld(band) {
    const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(band.newsQuery)}&hl=en&gl=US&ceid=US:en`;
    const proxyUrl = CORS_PROXY + encodeURIComponent(feedUrl);
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('News World failed');
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'application/xml');
    const items = Array.from(xml.querySelectorAll('item'));
    const now = Date.now();
    return items.slice(0, 20).map((item, idx) => {
        const title = item.querySelector('title')?.textContent || '';
        const link = item.querySelector('link')?.textContent ||
            item.getElementsByTagName('link')[0]?.nextSibling?.textContent || '';
        const pubDate = new Date(item.querySelector('pubDate')?.textContent || '');
        const rawDesc = item.querySelector('description')?.textContent || '';
        const desc = rawDesc.replace(/<[^>]+>/g, '').slice(0, 160);
        const source = item.querySelector('source')?.textContent || 'Google News';
        return {
            id: `news-world-${idx}-${pubDate.getTime()}`,
            type: 'news', region: 'world',
            title, desc, date: pubDate, url: link, thumb: null, source,
            isNew: (now - pubDate.getTime()) < 48 * 3600 * 1000,
        };
    });
}


// ── 3. YouTube RSS via CORS proxy ─────────────────────────────
async function fetchYoutube(band) {
    if (!band.youtubeId) return [];
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${band.youtubeId}`;
    const proxyUrl = CORS_PROXY + encodeURIComponent(feedUrl);
    const res = await fetch(proxyUrl);
    if (!res.ok) throw new Error('YouTube failed');
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, 'application/xml');
    const entries = Array.from(xml.querySelectorAll('entry'));
    const now = Date.now();
    return entries.slice(0, 25).map(entry => {
        const vidId = entry.querySelector('videoId')?.textContent || '';
        const published = new Date(entry.querySelector('published')?.textContent || '');
        const title = entry.querySelector('title')?.textContent || '(no title)';
        const desc = entry.querySelector('description')?.textContent?.slice(0, 120) || '';
        return {
            id: 'yt-' + vidId,
            type: 'video',
            title,
            desc: desc || `${band.name} 公式動画`,
            date: published,
            url: `https://www.youtube.com/watch?v=${vidId}`,
            thumb: vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : null,
            source: 'YouTube',
            isNew: (now - published.getTime()) < 72 * 3600 * 1000,
        };
    });
}

// ── バンドデータをロード（キャッシュ付き）──────────────────
async function loadBand(bandId) {
    const band = bandMap[bandId];
    if (!band) return;

    // キャッシュがあればそのまま描画
    if (cache[bandId]) {
        renderCards(currentFilter);
        return;
    }

    setLoading(true);
    hideError();

    const results = await Promise.allSettled([
        fetchItunes(band),
        fetchNewsJP(band),
        fetchNewsWorld(band),
        fetchYoutube(band),
    ]);

    const items = [];
    results.forEach(r => {
        if (r.status === 'fulfilled') items.push(...r.value);
    });

    if (items.length === 0) {
        showError();
        setLoading(false);
        return;
    }

    const typeOrder = { news: 0, video: 1, music: 2 };
    items.sort((a, b) => {
        const typeDiff = (typeOrder[a.type] ?? 3) - (typeOrder[b.type] ?? 3);
        return typeDiff !== 0 ? typeDiff : b.date - a.date;
    });
    cache[bandId] = items;

    setLoading(false);
    renderCards(currentFilter);
    updateLastUpdated();
}

// ── カード描画 ────────────────────────────────────────────────
function renderCards(filter) {
    const grid = document.getElementById('cards-grid');
    const countEl = document.getElementById('item-count');
    const items = cache[currentBandId] || [];

    const filtered =
        filter === 'all' ? items :
            filter === 'news-jp' ? items.filter(i => i.type === 'news' && i.region === 'jp') :
                filter === 'news-world' ? items.filter(i => i.type === 'news' && i.region === 'world') :
                    items.filter(i => i.type === filter);

    grid.innerHTML = '';

    // 「動画」または「すべて」の場合、公式チャンネルリンクを先頭に追加
    if (filter === 'all' || filter === 'video') {
        const band = bandMap[currentBandId];
        if (band.youtubeHandle) {
            const officialCard = buildOfficialCard(band);
            grid.appendChild(officialCard);
        }
    }

    filtered.forEach((item, idx) => {
        const card = buildCard(item);
        card.style.animationDelay = `${Math.min(idx * 35, 400)}ms`;
        grid.appendChild(card);
    });
    grid.hidden = false;
    countEl.textContent = `${filtered.length} 件表示中`;
}

function buildCard(item) {
    const a = document.createElement('a');
    a.className = 'info-card';
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    const typeMap = {
        music: { strip: 'strip-music', badge: 'badge-music', label: '🎵 音楽', emoji: '🎵' },
        video: { strip: 'strip-video', badge: 'badge-video', label: '🎬 動画', emoji: '🎬' },
        news: { strip: 'strip-news', badge: 'badge-news', label: '📰 ニュース', emoji: '📰' },
    };
    const t = { ...(typeMap[item.type] || typeMap.music) };
    if (item.type === 'news') t.label = item.region === 'world' ? '🌐 海外' : '📰 国内';

    const newBadge = item.isNew ? `<span class="card-new-badge">NEW</span>` : '';

    let thumbHTML;
    if (item.thumb) {
        thumbHTML = `<img class="card-thumb" src="${escHtml(item.thumb)}"
      alt="${escHtml(item.title)}" loading="lazy"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
      <div class="card-thumb-placeholder" style="display:none">${t.emoji}</div>`;
    } else {
        thumbHTML = `<div class="card-thumb-placeholder">${t.emoji}</div>`;
    }

    a.innerHTML = `
    <div class="card-category-strip ${t.strip}"></div>
    ${thumbHTML}
    ${newBadge}
    <div class="card-body">
      <div class="card-meta">
        <span class="card-badge ${t.badge}">${t.label}</span>
        <span class="card-date">${formatDate(item.date)}</span>
      </div>
      <div class="card-title">${escHtml(item.title)}</div>
      ${item.desc ? `<div class="card-desc">${escHtml(item.desc)}</div>` : ''}
      <div class="card-source">
        <span class="src-dot"></span>
        ${escHtml(item.source)}
      </div>
    </div>
  `;
    return a;
}

function buildOfficialCard(band) {
    const a = document.createElement('a');
    a.className = 'info-card official-channel-card';
    a.href = `https://www.youtube.com/${band.youtubeHandle}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    a.innerHTML = `
    <div class="card-category-strip strip-video"></div>
    <div class="card-thumb-placeholder">🎬</div>
    <div class="card-body">
      <div class="card-meta">
        <span class="card-badge badge-video">OFFICIAL CHANNEL</span>
      </div>
      <div class="card-title">${escHtml(band.name)} Official YouTube</div>
      <div class="card-desc">チャンネル登録して最新動画をチェック</div>
      <div class="card-source">
        <span class="src-dot"></span>
        YouTube
      </div>
    </div>
  `;
    return a;
}

// ── バンド選択 ────────────────────────────────────────────────
function selectBand(bandId) {
    const band = bandMap[bandId];
    if (!band) return;
    currentBandId = bandId;

    // アクセントカラーを切り替え
    document.documentElement.style.setProperty('--clr-accent', band.color);
    document.documentElement.style.setProperty('--clr-accent2', band.colorLight);
    document.documentElement.style.setProperty('--clr-accent-rgb', hexToRgb(band.color));

    // バンドボタンのアクティブ状態
    document.querySelectorAll('.band-btn').forEach(btn => {
        const active = btn.dataset.band === bandId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
    });

    // サブタイトル更新
    const sub = document.getElementById('band-subtitle');
    if (sub) sub.textContent = `${band.name} の最新情報`;

    // フィルターをリセット
    currentFilter = 'all';

    // 公式リンクボタンの更新
    const siteBtn = document.getElementById('official-site-link');
    const ytBtn = document.getElementById('official-yt-link');
    if (siteBtn) siteBtn.href = band.officialSite;
    if (ytBtn) ytBtn.href = `https://www.youtube.com/${band.youtubeHandle}`;

    document.querySelectorAll('.filter-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
    });
    const allBtn = document.querySelector('.filter-btn[data-filter="all"]');
    allBtn.classList.add('active');
    allBtn.setAttribute('aria-selected', 'true');

    loadBand(bandId);
}

// ── UI ヘルパー ───────────────────────────────────────────────
function setLoading(on) {
    document.getElementById('skeleton-grid').hidden = !on;
    if (on) document.getElementById('cards-grid').hidden = true;
    document.getElementById('refresh-icon').classList.toggle('spinning', on);
}
function showError() {
    document.getElementById('error-state').hidden = false;
    document.getElementById('item-count').textContent = 'エラーが発生しました';
}
function hideError() {
    document.getElementById('error-state').hidden = true;
}
function updateLastUpdated() {
    document.getElementById('last-updated').textContent =
        `最終更新: ${new Date().toLocaleString('ja-JP')}`;
}

// ── 日付フォーマット ──────────────────────────────────────────
function formatDate(date) {
    if (!(date instanceof Date) || isNaN(date)) return '日付不明';
    const now = new Date();
    const diffMs = now - date;
    const diffMin = Math.floor(diffMs / 60000);
    const diffH = Math.floor(diffMs / 3600000);
    const diffD = Math.floor(diffMs / 86400000);
    if (diffMin < 1) return 'たった今';
    if (diffMin < 60) return `${diffMin}分前`;
    if (diffH < 24) return `${diffH}時間前`;
    if (diffD < 7) return `${diffD}日前`;
    return date.toLocaleDateString('ja-JP', { year: 'numeric', month: 'short', day: 'numeric' });
}

// ── サニタイズ ────────────────────────────────────────────────
function escHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `${r}, ${g}, ${b}`;
}

// ── イベントリスナー ──────────────────────────────────────────
document.querySelectorAll('.band-btn').forEach(btn => {
    btn.addEventListener('click', () => selectBand(btn.dataset.band));
});

document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => {
            b.classList.remove('active');
            b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        currentFilter = btn.dataset.filter;
        renderCards(currentFilter);
    });
});

document.getElementById('refresh-btn').addEventListener('click', () => {
    delete cache[currentBandId];  // キャッシュ削除して再取得
    loadBand(currentBandId);
});

// ── 起動 ──────────────────────────────────────────────────────
selectBand('band-maid');
