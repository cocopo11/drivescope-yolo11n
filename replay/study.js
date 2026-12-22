'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const wrap = (index, count) => (index + count) % count;

  // Leave vertical scroll and pinch zoom to the browser. Suppress the tap after a swipe.
  function swipe(area, move) {
    let start, swiped;
    area.addEventListener('pointerdown', e => {
      if (e.isPrimary && !e.button) {
        start = {id: e.pointerId, x: e.clientX, y: e.clientY};
        swiped = false;
      } else start = null;
    });
    area.addEventListener('pointercancel', () => { start = null; });
    area.addEventListener('pointerup', e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      swiped = true;
      move(dx < 0 ? 1 : -1);
    });
    area.addEventListener('click', e => {
      if (swiped && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        swiped = false;
      }
    }, true);
    area.addEventListener('dragstart', e => e.preventDefault());
    area.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      const focused = document.activeElement;
      move(e.key === 'ArrowRight' ? 1 : -1);
      if (focused.hidden) area.querySelector(':not([hidden]):is(button, a)').focus({preventScroll:true});
    });
  }

  const clips = [...$('clips').querySelectorAll('button')];
  const dots = clips.map(() => $('dots').appendChild(document.createElement('i')));
  let preview = 0;
  function showPreview(delta) {
    preview = wrap(preview + delta, clips.length);
    clips.forEach((clip, i) => {
      clip.hidden = preview !== i;
      dots[i].classList.toggle('current', preview === i);
    });
    $('clip-label').textContent = (preview + 1) + ' / ' + clips.length + ' ' + clips[preview].getAttribute('aria-label');
  }
  showPreview(0);
  $('back').onclick = () => showPreview(-1);
  $('forward').onclick = () => showPreview(1);
  swipe($('clips'), showPreview);

  // The test table supplies both the bars and the comparison against COCO.
  const choices = [...document.querySelectorAll('.choices button')];
  const rows = [...$('test-metrics').tBodies[0].rows];
  function compare(button) {
    const column = Number(button.dataset.column);
    const values = rows.map(row => parseFloat(row.cells[column].textContent));
    const limit = Math.ceil(Math.max(...values) / 10) * 10;
    const chart = document.createDocumentFragment();
    rows.forEach(({cells}, i) => {
      const line = document.createElement('div');
      line.innerHTML = '<b></b><small></small><svg width="100%" height="24" aria-hidden="true"><rect height="100%" rx="6"/></svg><strong></strong>';
      line.children[0].textContent = cells[0].textContent;
      line.children[1].textContent = cells[1].textContent;
      line.querySelector('rect').setAttribute('width', 100 * values[i] / limit + '%');
      line.lastChild.textContent = cells[column].textContent;
      chart.append(line);
    });
    $('metric').textContent = 'YOLO11n v4 · ' + button.textContent;
    $('best').textContent = rows.at(-1).cells[column].textContent;
    $('delta').textContent = '+' + (values.at(-1) - values[0]).toFixed(2) + '%p';
    $('bars').replaceChildren(chart);
    $('scale').textContent = '막대 범위 0–' + limit + '%';
    for (const option of choices) option.setAttribute('aria-pressed', String(option === button));
  }

  const topics = [...document.querySelectorAll('.topics button')];
  const images = document.querySelectorAll('.charts a');
  function explain(selected) {
    topics.forEach((button, i) => {
      const current = button === selected;
      button.setAttribute('aria-pressed', String(current));
      $(button.getAttribute('aria-controls')).hidden = !current;
      images[i].hidden = !current;
    });
  }
  function controls(buttons, area, select) {
    for (const button of buttons) button.onclick = () => select(button);
    select(buttons[0]);
    buttons[0].parentElement.hidden = false;
    function move(delta) {
      const index = buttons.findIndex(b => b.getAttribute('aria-pressed') === 'true');
      select(buttons[wrap(index + delta, buttons.length)]);
    }
    swipe(area, move);
    return move;
  }
  controls(choices, $('comparison'), compare);
  $('comparison').hidden = false;
  const moveChart = controls(topics, document.querySelector('.charts'), explain);
  $('earlier').onclick = () => moveChart(-1);
  $('later').onclick = () => moveChart(1);

  for (const link of document.querySelectorAll('.pair a')) {
    link.addEventListener('click', () => { $('original').href = link.href; });
  }
  const menu = $('menu');
  const expanded = () => menu.getAttribute('aria-expanded') === 'true';
  const setMenu = open => menu.setAttribute('aria-expanded', String(open));
  menu.onclick = () => setMenu(!expanded());
  document.addEventListener('click', e => {
    if (!menu.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (expanded() && e.key === 'Escape') {
      setMenu(false);
      menu.focus();
    }
  });
  document.addEventListener('focusin', e => {
    if (!e.target.closest('header')) setMenu(false);
  });
  const sections = [...document.querySelectorAll('nav a')].map(link => ({
    link, target: document.querySelector(link.hash)
  }));
  function markSection() {
    const current = sections.filter(({target}) =>
      target.getBoundingClientRect().top <= Math.max(innerHeight / 3, 100)).pop();
    for (const entry of sections) {
      if (entry === current) entry.link.setAttribute('aria-current', 'location');
      else entry.link.removeAttribute('aria-current');
    }
  }
  addEventListener('scroll', markSection, {passive:true});
  addEventListener('resize', markSection);
  markSection();
})();
