// ライブラリ：曲の一覧（アイコン付き）・新規・複製・削除・アイコン編集
import { h, $, bus, fmtDate, toast } from '../util.js';
import { icon, medallion, GLYPHS, GLYPH_NAMES, MATERIALS } from '../ui/icons.js';
import { modal, menu, confirmBox, promptBox } from '../ui/overlay.js';
import { state, listProjects, openProject, newProject, demoProject, setProject, deleteProject, duplicateProject, patchProject } from '../project.js';
import { KEY_NAMES } from '../theory.js';

let root, grid, query = '', sort = 'updated';

export function mountLibrary(el, { go }) {
  root = el;
  el.innerHTML = `
  <div class="lib">
    <header class="lib-head">
      <div>
        <p class="eyebrow">LIBRARY</p>
        <h1 class="h-display">あなたの曲</h1>
        <p class="lib-sub">曲ごとに刻印のメダルを付けて、並べて、すぐ開く。</p>
      </div>
      <div class="lib-actions">
        <label class="search"><span class="search-ico">${icon('search')}</span><input type="search" placeholder="曲名で探す" aria-label="曲名で探す"></label>
        <select class="select" aria-label="並べ替え">
          <option value="updated">最近さわった順</option>
          <option value="created">作った順</option>
          <option value="name">名前順</option>
        </select>
        <button class="btn btn--gold" type="button" data-new>${icon('plus')}<span>新しい曲</span></button>
      </div>
    </header>
    <div class="lib-grid" role="list"></div>
    <footer class="lib-foot">
      <span>楽器の音は実物の録音（Salamander Grand Piano・アイオワ大学・Karoryfer）を使っています。</span>
      <button class="btn btn--sm" type="button" data-credits>${icon('note')}<span>クレジット</span></button>
    </footer>
  </div>`;
  grid = $('.lib-grid', el);
  $('input', el).addEventListener('input', (e) => { query = e.target.value.trim(); render(); });
  $('select', el).addEventListener('change', (e) => { sort = e.target.value; render(); });
  $('[data-new]', el).addEventListener('click', async () => {
    const name = await promptBox('新しい曲の名前', '新しい曲', { ok: '作る' });
    if (name == null) return;
    const p = newProject(name || '新しい曲');
    await setProject(p);
    go('studio');
  });
  $('[data-credits]', el).addEventListener('click', showCredits);
  bus.on('project', () => { if (!root.hidden) render(); });
  bus.on('project-open', () => { if (!root.hidden) render(); });
  return { show: render };

  function showCredits() {
    const row = (inst, title, who, lic, link) => h('div', { class: 'credit' },
      h('p', { class: 'credit-inst' }, inst),
      h('p', { class: 'credit-title' }, title),
      h('p', { class: 'credit-who' }, who),
      h('p', { class: 'credit-lic' }, lic, ' · ', h('a', { href: link, target: '_blank', rel: 'noopener' }, '出どころ')));
    const by = h('a', { href: 'https://creativecommons.org/licenses/by/3.0/', target: '_blank', rel: 'noopener' }, 'CC-BY 3.0');
    modal({
      title: 'クレジット',
      cls: 'modal--credits',
      body: h('div', { class: 'credits' },
        h('p', { class: 'modal-text' }, '楽器の音は、次の録音を使わせてもらっています（どれも ', by, '）。頭の無音を詰め、長い録音の終わりをフェードし、音ごとの音量をならして使っています。'),
        row('グランドピアノ', 'Salamander Grand Piano（Yamaha C5）', '作者：Alexander Holm', 'CC-BY 3.0', 'https://github.com/Tonejs/audio'),
        row('アコースティックギター', 'University of Iowa Electronic Music Studios の録音', '編集・配布：Nicholaus P. Brosowsky（tonejs-instruments）', 'CC-BY 3.0', 'https://github.com/nbrosowsky/tonejs-instruments'),
        row('エレキギター', 'Karoryfer Samples の録音', '編集・配布：Nicholaus P. Brosowsky（tonejs-instruments）', 'CC-BY 3.0', 'https://github.com/nbrosowsky/tonejs-instruments'),
        row('エレキベース', 'Karoryfer Samples の録音', '編集・配布：Nicholaus P. Brosowsky（tonejs-instruments）', 'CC-BY 3.0', 'https://github.com/nbrosowsky/tonejs-instruments')),
      actions: [{ label: '閉じる', primary: true }],
    });
  }

  async function render() {
    let list = await listProjects();
    if (query) list = list.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    if (sort === 'created') list.sort((a, b) => b.createdAt - a.createdAt);
    const cur = state.project?.id;
    const cards = list.map((p) => card(p, p.id === cur));
    const newCard = h('div', { class: 'lib-card lib-card--new', role: 'listitem' },
      h('button', { class: 'lib-new-main', type: 'button', onclick: () => $('[data-new]', root).click() }, h('span', { class: 'lib-new-ico', html: icon('plus') }), h('b', {}, '新しい曲'), h('small', {}, '空のスタジオから始める')),
      h('button', { class: 'lib-new-demo', type: 'button', onclick: async () => { await setProject(demoProject()); go('studio'); } }, h('span', { html: icon('sparkles') }), 'デモ曲を入れる'));
    grid.replaceChildren(newCard, ...cards);
    if (!list.length && query) grid.append(h('p', { class: 'empty' }, `「${query}」に一致する曲はありません`));
  }

  function card(p, current) {
    const notes = p.tracks.reduce((a, t) => a + t.clips.length, 0);
    const el = h('article', { class: 'lib-card' + (current ? ' is-current' : ''), role: 'listitem', style: `--d:${Math.random() * 0.2}s` });
    const open = h('button', { class: 'lib-open', type: 'button', 'aria-label': `${p.name} を開く` },
      h('span', { class: 'lib-medal' }, medallion(p.icon, 92)),
      h('span', { class: 'lib-card-text' },
        h('b', { class: 'lib-card-name' }, p.name),
        h('span', { class: 'lib-card-meta' }, `${Math.round(p.bpm)} BPM · ${KEY_NAMES[p.key]}${p.mode === 'minor' ? 'm' : ''} · ${p.tracks.length} トラック · ${notes} クリップ`),
        h('span', { class: 'lib-card-date' }, fmtDate(p.updatedAt) + ' 更新')),
      current ? h('span', { class: 'lib-badge' }, '編集中') : null);
    open.addEventListener('click', async () => { if (p.id !== state.project?.id) await openProject(p.id); go('studio'); });
    const ib = h('button', { class: 'ibtn', type: 'button', 'aria-label': 'アイコンを変える', title: 'アイコンを変える', html: icon('palette') });
    ib.addEventListener('click', () => iconPicker(p, render));
    const mb = h('button', { class: 'ibtn', type: 'button', 'aria-label': 'その他の操作', html: icon('more') });
    mb.addEventListener('click', () => menu(mb, [
      { label: '名前を変える', icon: 'edit', onClick: async () => { const n = await promptBox('曲の名前', p.name); if (n) { await patchProject(p.id, { name: n }); render(); } } },
      { label: '複製する', icon: 'copy', onClick: async () => { await duplicateProject(p.id); toast('複製しました', 'ok'); render(); } },
      '-',
      { label: '削除する', icon: 'trash', danger: true, onClick: async () => {
        if (p.id === state.project?.id) { toast('編集中の曲は削除できません。別の曲を開いてから削除してください', 'info', 3600); return; }
        if (await confirmBox(`「${p.name}」を削除します。録音した音声も消え、元に戻せません。`, { ok: '削除する', danger: true })) { await deleteProject(p.id); render(); }
      } },
    ]));
    el.append(open, h('div', { class: 'lib-card-tools' }, ib, mb));
    return el;
  }
}

// ── アイコン選び ──
export function iconPicker(p, after) {
  let spec = JSON.parse(JSON.stringify(p.icon || { type: 'glyph', glyph: 'note', mat: 'gold' }));
  if (spec.type === 'image' && !spec.mat) spec.mat = 'gold';
  const preview = h('div', { class: 'ip-preview' });
  const name = h('p', { class: 'ip-name' }, p.name);
  const glyphs = h('div', { class: 'ip-glyphs', role: 'radiogroup', 'aria-label': '刻印' });
  const mats = h('div', { class: 'ip-mats', role: 'radiogroup', 'aria-label': '素材' });
  const draw = () => {
    preview.replaceChildren(medallion(spec, 132, 'medal--hero'));
    glyphs.querySelectorAll('button').forEach((b) => { const on = spec.type === 'glyph' && b.dataset.g === spec.glyph; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
    mats.querySelectorAll('button').forEach((b) => { const on = spec.type === 'glyph' && b.dataset.m === spec.mat; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
    mats.querySelectorAll('.medal').forEach((m) => { m.querySelector('.medal-glyph').innerHTML = medallion({ type: 'glyph', glyph: spec.glyph || 'note', mat: 'gold' }).querySelector('.medal-glyph').innerHTML; });
  };
  for (const g of Object.keys(GLYPHS)) {
    const b = h('button', { class: 'ip-glyph', type: 'button', role: 'radio', 'data-g': g, title: GLYPH_NAMES[g] || g, 'aria-label': GLYPH_NAMES[g] || g });
    b.append(medallion({ type: 'glyph', glyph: g, mat: 'black' }, 46));
    b.addEventListener('click', () => { spec = { type: 'glyph', glyph: g, mat: spec.mat || 'gold' }; draw(); });
    glyphs.append(b);
  }
  for (const m of MATERIALS) {
    const b = h('button', { class: 'ip-mat', type: 'button', role: 'radio', 'data-m': m.id, 'aria-label': m.name },
      medallion({ type: 'glyph', glyph: spec.glyph || 'note', mat: m.id }, 44), h('span', {}, m.name));
    b.addEventListener('click', () => { spec = { type: 'glyph', glyph: spec.glyph || 'note', mat: m.id }; draw(); });
    mats.append(b);
  }
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const data = await squareImage(f, 256);
      spec = { type: 'image', data, glyph: spec.glyph, mat: spec.mat };
      draw();
    } catch { toast('画像を読み込めませんでした', 'error'); }
  });
  const up = h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, h('span', { html: icon('image') }), '画像から作る');
  const body = h('div', { class: 'ip' },
    h('div', { class: 'ip-left' }, preview, name, up, file, h('p', { class: 'hint' }, '画像は中央を正方形に切り抜いて、丸いメダルに収めます。')),
    h('div', { class: 'ip-right' },
      h('h3', { class: 'ip-h' }, '刻印'), glyphs,
      h('h3', { class: 'ip-h' }, '素材'), mats));
  draw();
  modal({
    title: '曲のアイコン', body, cls: 'modal--wide',
    actions: [{ label: 'やめる' }, { label: 'このアイコンにする', primary: true, onClick: async () => { await patchProject(p.id, { icon: spec }); after && after(); bus.emit('project-soft'); } }],
  });
}

function squareImage(file, size) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}
