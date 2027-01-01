const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const repo = 'https://github.com/mechiland/gitea-theme-github';
const query = new URLSearchParams(location.search);
const narrow = matchMedia('(max-width: 720px)').matches;
const chinese = query.has('lang') ? query.get('lang') === 'zh' : navigator.language.startsWith('zh');
const label = names => names[Number(chinese)];
const t = (en, zh) => chinese ? zh : en;
document.documentElement.lang = t('en', 'zh-CN');
if (chinese) {
  for (const el of all('[data-zh]')) el.textContent = el.dataset.zh;
  for (const el of all('[data-label]')) el.setAttribute('aria-label', el.dataset.label);
  $('#search').placeholder = '搜索场景';
  $('#language').textContent = 'EN';
  $('#language').setAttribute('aria-label', 'English');
}
for (const el of all('button[aria-label]')) el.title = el.getAttribute('aria-label');

try {
  const response = await fetch('./manifest.json' + new URL(import.meta.url).search);
  if (!response.ok) throw new Error(response.statusText);
  start(await response.json());
} catch (error) {
  $('#notice').textContent = t('Could not load previews. Refresh to try again.', '预览加载失败，请刷新重试。');
  console.error(error);
}

function start({version, versions, commit, groups}) {
  const state = {
    v: versions.includes(query.get('v')) ? query.get('v') : versions[0],
    scene: query.get('scene'),
    scheme: query.get('scheme') === 'dark' ? 'dark' : 'light',
    device: ['desktop', 'mobile'].includes(query.get('device')) ? query.get('device') : narrow ? 'mobile' : 'desktop',
    view: ['github', 'native'].includes(query.get('view')) ? query.get('view') : 'compare',
    split: /^([0-9]{1,2}|100)$/.test(query.get('split')) ? Number(query.get('split')) : 50,
    lang: t('en', 'zh'),
  };
  let scenes;
  const path = () => location.pathname + '?' + new URLSearchParams(state);
  const save = () => history.replaceState(null, '', path());
  const zoom = $('#zoom');
  const current = () => scenes.find(scene => scene.id === state.scene);

  $('#revision').textContent = 'v' + version;
  $('#revision').href = $('#commit').href = repo + '/commit/' + commit;
  $('#commit').textContent = commit.slice(0, 7);
  for (const v of versions) $('#version').add(new Option('Gitea ' + v, v));

  function list() {
    const term = $('#search').value.trim().toLowerCase();
    $('#scenes').replaceChildren();
    $('#scene').replaceChildren();
    scenes = [];
    for (const group of groups) {
      const section = document.createElement('section');
      const heading = document.createElement('h2');
      heading.innerHTML = '<svg aria-hidden="true"><use href="#i-' + group.icon + '"/></svg>';
      heading.append(label(group.label));
      section.append(heading);
      const optgroup = document.createElement('optgroup');
      optgroup.label = label(group.label);
      for (const scene of group.scenes) {
        if (scene.since && parseInt(state.v) < scene.since) continue;
        scenes.push(scene);
        optgroup.append(new Option(label(scene.label), scene.id));
        if (![...scene.label, ...group.label, scene.id].join(' ').toLowerCase().includes(term)) continue;
        const button = document.createElement('button');
        button.textContent = label(scene.label);
        button.dataset.scene = scene.id;
        button.onclick = () => select(scene.id);
        section.append(button);
      }
      if (section.childElementCount > 1) $('#scenes').append(section);
      if (optgroup.childElementCount) $('#scene').append(optgroup);
    }
    $('#empty').hidden = !!$('#scenes').childElementCount;
    $('#scene').value = state.scene;
    highlight();
  }

  function highlight() {
    for (const button of all('[data-scene]')) {
      if (button.dataset.scene === state.scene) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }

  function select(id) {
    state.scene = id;
    render();
    const selected = $('#scenes [aria-current]');
    if (selected && selected.offsetParent) {
      const nav = $('#scenes');
      const top = selected.offsetTop - nav.scrollTop;
      if (top < 0 || top + selected.offsetHeight > nav.clientHeight) {
        nav.scrollTop = selected.offsetTop - nav.clientHeight / 2;
      }
    }
  }

  function step(delta) {
    const matches = all('[data-scene]').map(b => b.dataset.scene);
    const index = matches.indexOf(state.scene);
    if (matches.length) select(matches[index < 0 ? 0 : (index + delta + matches.length) % matches.length]);
  }

  function split(value) {
    state.split = Number(value);
    $('#split').value = value;
    $('#split').setAttribute('aria-valuetext', 'Gitea ' + value + '%, GitHub ' + (100 - value) + '%');
    $('#stage').style.setProperty('--split', value + '%');
  }

  // Keep the previous pair out of view while decoding, and ignore obsolete selections.
  let generation = 0;
  async function loadImages(project, title) {
    const id = ++generation;
    $('#images').replaceChildren();
    const status = $('#loading');
    status.textContent = t('Loading preview…', '正在加载预览…');
    try {
      const sides = state.view === 'compare' ? ['native', 'github'] : [state.view];
      const images = await Promise.all(sides.map(async side => {
        const img = new Image();
        img.className = side;
        img.alt = title + ' · ' + (side === 'native' ? 'Gitea' : 'GitHub') + ' · ' + project;
        img.src = $('#' + side).href;
        await img.decode();
        return img;
      }));
      if (generation !== id) return;
      $('#images').replaceChildren(...images);
      status.textContent = '';
    } catch {
      if (generation === id) status.textContent = t('Preview unavailable. Refresh to try again.', '图片加载失败，请刷新重试。');
    }
  }

  function render() {
    const {scene, scheme, v, device, view} = state;
    const project = scheme + (device === 'mobile' ? '-390' : '-1440');
    const title = label(current().label);
    document.title = title + ' · Gitea ' + v + ' · GitHub theme';
    document.documentElement.dataset.scheme = scheme;
    $('#viewer').dataset.device = device;
    $('#viewer').dataset.view = view;
    $('#scene').value = scene;
    $('#version').value = v;
    $('#title').textContent = title;
    $('#zoom strong').textContent = title + ' · Gitea ' + v;
    $('#dimensions').textContent = device === 'mobile' ? '390 × 844' : '1440 × 1000';
    highlight();
    for (const button of all('[data-value]')) {
      button.setAttribute('aria-pressed', state[button.parentElement.dataset.key] === button.dataset.value);
    }
    for (const side of ['native', 'github']) {
      $('#' + side).href = './screens/' + v + '/' + scene + '/' + project + '-' + side + '.png?v=' + commit.slice(0, 12);
    }
    split(state.split);
    save();
    loadImages(project, title);
  }

  $('#version').onchange = e => {
    state.v = e.target.value;
    $('#search').value = '';
    list();
    if (!current()) {
      notify(t('This scene is unavailable on this version. Showing the repository.', '此版本未收录这个场景，已切换到仓库首页。'));
      state.scene = 'repository';
    }
    select(state.scene);
  };
  $('#scene').onchange = e => select(e.target.value);
  $('#search').oninput = list;
  $('#search').onkeydown = e => {
    if (e.key === 'Enter') $('#scenes button')?.click();
    if (e.key === 'Escape') { e.target.value = ''; list(); e.target.blur(); }
  };
  $('#previous').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || zoom.open || e.target.matches('input, select')) return;
    if (e.key === '/' && $('#search').offsetWidth) { e.preventDefault(); $('#search').focus(); }
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  });
  for (const button of all('[data-value]')) {
    button.onclick = () => {
      const key = button.parentElement.dataset.key;
      if (key === 'view' && button.dataset.value === 'compare' && (state.split === 0 || state.split === 100)) state.split = 50;
      state[key] = button.dataset.value;
      render();
    };
  }
  $('#language').onclick = () => { state.lang = t('zh', 'en'); location.assign(path()); };
  $('#split').oninput = e => split(e.target.value);
  $('#split').onchange = save;
  $('#expand').onclick = () => {
    zoom.append($('#viewer'));
    zoom.showModal();
  };
  $('#close').onclick = () => zoom.close();
  zoom.onclose = () => $('#home').append($('#viewer'));
  let timeout;
  function notify(message) {
    clearTimeout(timeout);
    $('#notice').textContent = message;
    timeout = setTimeout(() => { $('#notice').textContent = ''; }, 3500);
  }
  $('#share').onclick = async () => {
    save();
    try {
      await navigator.clipboard.writeText(location.href);
      notify(t('Link copied', '链接已复制'));
    } catch {
      window.prompt(t('Copy this link', '请复制这个链接'), location.href);
    }
  };
  list();
  select(current()?.id ?? 'repository');
}
