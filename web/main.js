'use strict';
const $ = id => document.getElementById(id);
const show = (id, yes) => { $(id).hidden = !yes; };
function el(tag, text, cls) {
  const x = document.createElement(tag);
  if (text) x.textContent = text;
  if (cls) x.className = cls;
  return x;
}
function img(src, alt) {
  const image = el('img');
  image.src = src;
  image.alt = alt;
  return image;
}
let items = [], epoch = 0, url, current, area, start, cropping = false;
const mode = () => $('mode').value ? '?stock' : '';
const photo = item => img('/' + item.photos[0].file, item.title);
function card(item, single = false) {
  const block = el('article', '', single ? 'single' : 'card');
  const cover = photo(item);
  cover.loading = 'lazy';
  const details = el('div');
  if (single) details.append(el('span', item.brand, 'small'));
  const link = el('a', single ? 'Открыть на Wildberries ↗' : 'Wildberries ↗', single ? 'action' : '');
  link.href = item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  details.append(el('h3', item.title), el('div', 'Артикул ' + item.article, 'small'), link);
  block.append(cover, details);
  return block;
}
function empty(title, subtitle, covers = false) {
  const box = el('div', '', 'empty');
  if (covers && items.length >= 3) {
    const fan = el('div', '', 'fan');
    const chosen = ['1046578222', '2578699191', '539062235'].map((n,i) => items.find(d => d.article === n) || items[i]);
    fan.append(...chosen.map(photo));
    box.append(fan);
  }
  box.append(el('h2', title), el('p', subtitle));
  $('result').replaceChildren(box);
}
function idle() {
  empty('Здесь появится результат', 'Загрузите фото одной игрушки. Если подойдут несколько карточек, покажем до трёх вариантов.', true);
}
function display(result) {
  const out = $('result');
  out.replaceChildren();
  if (result.status === 'found') {
    out.append(el('div', 'Товар найден', 'badge'), card(result.hits[0], true));
  } else if (result.status === 'ambiguous') {
    const row = el('div', '', 'variants');
    row.append(...result.hits.map(item => card(item)));
    out.append(el('div', 'Точный товар не определён', 'badge warn'), row);
  } else {
    empty(mode() ? 'Товар не найден среди доступных' : 'Товар не найден в тестовой базе',
          'Попробуйте выделить игрушку на фото или загрузить снимок с другого ракурса.');
  }
  if (out.getBoundingClientRect().top < 0 || out.getBoundingClientRect().bottom > innerHeight) out.scrollIntoView({block:'center', behavior:'smooth'});
  out.append(el('div', 'Поиск по фото · ' + (result.ms / 1000).toFixed(2).replace('.', ',') + ' с', 'time'));
}
function fail(err) {
  show('error', true);
  $('error').textContent = err.message;
  idle();
}
async function search(blob) {
  const id = ++epoch;
  show('error', false);
  empty('Сравниваем фотографии…', 'Поиск выполняется локально');
  try {
    const response = await fetch('/api/search' + mode(), {method:'POST', headers:{'X-Search':'photo'}, body:blob});
    const result = await response.json();
    if (id !== epoch) return;
    if (!response.ok) throw new Error(result.error || 'Ошибка поиска');
    display(result);
  } catch (e) { if (id === epoch) fail(e); }
}
function resetCrop() {
  cropping = false;
  area = start = null;
  $('frame').classList.remove('cropping');
  show('hint', false);
  show('rect', false);
  $('crop').textContent = 'Выделить игрушку';
  $('change').textContent = 'Другое фото';
}
function selectFile(blob, selected) {
  ++epoch;
  resetCrop();
  for (const b of $('examples').children) b.classList.toggle('chosen', b === selected);
  if (!blob || blob.size > 12*1024*1024 || !['image/jpeg','image/webp','image/png'].includes(blob.type)) {
    return fail(new Error('Выберите JPEG, PNG или WebP до 12 МБ'));
  }
  current = blob;
  if (url) URL.revokeObjectURL(url);
  $('photo').src = url = URL.createObjectURL(blob);
  show('preview', true);
  show('drop', false);
  search(blob);
}
function pick() { $('file').value = ''; $('file').click(); }
$('drop').onclick = pick;
$('change').onclick = () => {
  if (!cropping) return pick();
  resetCrop();
  search(current);
};
$('file').onchange = e => { if (e.target.files.length) selectFile(e.target.files[0]); };
const panel = document.querySelector('.left');
panel.ondragover = e => { e.preventDefault(); $('drop').classList.add('drag'); };
panel.ondragleave = () => $('drop').classList.remove('drag');
panel.ondrop = e => { e.preventDefault(); panel.ondragleave(); selectFile(e.dataTransfer.files[0]); };
document.onpaste = e => { if (!$('search').hidden && e.clipboardData.files.length) selectFile(e.clipboardData.files[0]); };

$('crop').onclick = () => {
  if (!cropping) {
    cropping = true;
    $('frame').classList.add('cropping');
    show('hint', true);
    $('crop').textContent = 'Искать выделенное';
    $('change').textContent = 'Всё фото';
    return;
  }
  if (!area) return;
  const src = $('photo'), canvas = el('canvas');
  const {x, y, w, h} = area;
  canvas.width = Math.round(src.naturalWidth * w);
  canvas.height = Math.round(src.naturalHeight * h);
  if (Math.min(canvas.width, canvas.height) < 32) return fail(new Error('Выделите область покрупнее'));
  canvas.getContext('2d').drawImage(src, x*src.naturalWidth, y*src.naturalHeight,
    canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  const old = epoch;
  canvas.toBlob(b => { if (old === epoch && b) search(b); }, 'image/jpeg', .97);
};
const frame = $('frame');
function point(e) {
  const r = frame.getBoundingClientRect();
  const limit = n => Math.min(1, Math.max(0, n));
  return [limit((e.clientX-r.left)/r.width), limit((e.clientY-r.top)/r.height)];
}
frame.onpointerdown = e => {
  if (!cropping) return;
  frame.setPointerCapture(e.pointerId);
  start = point(e);
  area = null;
  show('rect', false);
};
frame.onpointermove = e => {
  if (!start) return;
  const [a,b] = start, [c,d] = point(e);
  const x = Math.min(a,c), y = Math.min(b,d), w = Math.abs(c-a), h = Math.abs(d-b);
  area = {x,y,w,h};
  Object.assign($('rect').style, {left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
  show('rect', true);
};
frame.onpointerup = frame.onpointercancel = () => {start = null;};

function filter() {
  const query = $('filter').value.toLowerCase().trim();
  const found = items.filter(d => (d.title+' '+d.article).toLowerCase().includes(query));
  $('count').textContent = 'Показано ' + found.length + ' из ' + items.length;
  $('grid').replaceChildren(...found.map(item => card(item)));
}
$('filter').oninput = filter;
function tab(list) {
  show('search', !list); show('catalog', list);
  $('find').classList.toggle('active', !list);
  $('list').classList.toggle('active', list);
  if (list) filter();
}
$('find').onclick = () => tab(false);
$('list').onclick = () => tab(true);
async function load(refresh = false) {
  const source = mode();
  const response = await fetch('/api/catalog'+source);
  const data = await response.json();
  if (mode() !== source) return;
  if (refresh && $('notice').textContent === data.note && JSON.stringify(items) === JSON.stringify(data.items)) return;
  ++epoch;
  items = data.items;
  $('num').textContent = items.length;
  $('notice').textContent = data.note;
  const locked = source && !data.connected;
  show('notice', !!source);
  $('info').textContent = locked ? 'Данные о наличии пока недоступны.' : source ? 'Карточек в наличии по отчёту продавца — ' + items.length :
    'В тестовой базе ' + items.length + ' игрушек ASDAMA и ' + items.reduce((s,d) => s+d.photos.length,0) + ' фото из карточек Wildberries.';
  $('examples').replaceChildren();
  for (const file of data.demos) {
    const b = el('button');
    b.append(img('/demo/'+file, 'Фото из отзыва '+file.slice(0,2)), el('span', file.slice(0,2)));
    b.onclick = async () => {
      const id = ++epoch;
      const blob = await (await fetch('/demo/'+file)).blob();
      if (epoch === id) selectFile(blob,b);
    };
    $('examples').append(b);
  }
  show('demo', !!data.demos.length && !locked);
  $('drop').disabled = !!locked;
  panel.hidden = !!locked;
  document.querySelector('.desk').classList.toggle('locked', !!locked);
  if (locked) empty('Нужен отчёт продавца', 'Для обновления остатков подключите WB Аналитику или файл отчёта. Поиск по тестовой базе доступен без подключения.');
  else if (current) { resetCrop(); search(current); }
  else idle();
  filter();
}
$('mode').onchange = () => load().catch(fail);
load().catch(fail);
setInterval(() => { if (mode()) load(true).catch(fail); }, 15000);
