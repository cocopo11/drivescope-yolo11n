'use strict';

(() => {
  const $ = id => document.getElementById(id);
  // A standalone copy served at / has no sibling road demo.
  if (location.protocol === 'file:' || ['/', '/index.html'].includes(location.pathname)) {
    document.querySelector('.demo').hidden = true;
  }
  const {samples, events} = driveSeries;
  const last = samples.length - 1;
  const labels = ['출발', '선행차 감속', '첫 제동 명령', '재추종', '목적지 제동', '정지'];
  const explanations = [
    '자차 속도가 출발 판정 기준인 0.2 m/s를 처음 넘었습니다.',
    '선행차가 감속한 시점입니다. 선행차의 변화는 사후 평가 기록에서 확인했습니다.',
    '제동 명령은 1.5%입니다. 이 프레임의 적용값은 0%이고, 다음 관측에서 1.5%가 확인됩니다.',
    '감속을 마치고 다시 선행차를 따라가는 상태로 바뀌었습니다.',
    '목적지에 정지하기 위해 목표 속도를 0 km/h로 설정했습니다.',
    '목적지 제동 중 자차 속도가 정지 판정 기준인 0.02 m/s 이하가 됐습니다.'
  ];
  const modes = {FOLLOW:'추종', DECELERATE:'감속', DESTINATION_STOP:'목적지 제동'};
  const range = $('sample');
  let index = events[2];
  let markers = [];

  const value = (n, digits, unit) => n == null ? '—' : n.toFixed(digits) + unit;
  const speed = mps => value(mps * 3.6, 2, ' km/h');
  const percent = ratio => ratio == null ? '—' : value(100 * ratio, 1, '%');
  const text = (id, str) => { $(id).textContent = str; };

  function select(i) {
    index = Math.min(last, Math.max(0, Math.round(i)));
    const row = samples[index];
    const event = events.indexOf(index);
    range.value = index;
    range.setAttribute('aria-valuetext', row.t.toFixed(2) + '초, 프레임 ' + row.frame);
    $('prev').disabled = index === 0;
    $('next').disabled = index === last;
    for (const [k, button] of Array.from($('events').children).entries()) {
      button.setAttribute('aria-pressed', String(k === event));
    }
    text('time', value(row.t, 2, '초'));
    text('frame', '프레임 ' + row.frame);
    text('mode', modes[row.mode]);
    text('speed', speed(row.speed));
    text('target', speed(row.target));
    text('demand', percent(row.demand));
    text('applied', percent(row.applied));
    text('gap', value(row.gap, 2, ' m'));
    text('v-now', (row.speed * 3.6).toFixed(2));
    text('v-target', (row.target * 3.6).toFixed(2));
    text('v-brake', percent(row.demand));
    text('event', event < 0 ? '관측과 명령' : labels[event]);
    let note = '제동 적용값은 현재 차량에서 관측한 값입니다. 이번 명령은 다음 프레임에서 확인할 수 있습니다.';
    if (index === events[2] + 1) note = '직전 프레임에서 보낸 첫 제동 명령이 적용됐습니다. 자차 속도도 낮아졌습니다.';
    if (index === last) note = '마지막 관측입니다. 이후에 보낸 제어 명령은 없습니다.';
    text('explanation', event < 0 ? note : explanations[event]);
    markers.forEach(draw => draw(index));
  }

  function svgNode(parent, tag, attrs, content) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (content != null) n.textContent = content;
    parent.append(n);
    return n;
  }

  const charts = [
    {id:'velocity', max:6, ticks:[0,2,4,6], lines:[
      {get:r => r.target*3.6, color:'#99bfff', dashed:true},
      {get:r => r.speed*3.6, color:'#54e5c7'}
    ]},
    {id:'commands', max:20, ticks:[0,10,20], lines:[
      {get:r => r.demand == null ? null : r.demand*100, color:'#ffaf74'}
    ]}
  ];
  const left = 30, right = 16;
  function drawChart({id, max, ticks, lines}) {
    const svg = $(id);
    const width = svg.clientWidth;
    const bottom = svg.clientHeight - 23;
    const x = i => left + i / last * (width - left - right);
    const y = v => bottom - v / max * (bottom - 12);
    const add = (tag, attrs, content) => svgNode(svg, tag, attrs, content);
    svg.replaceChildren();
    for (const t of ticks) {
      add('text', {x:left-9, y:y(t)+4, 'text-anchor':'end'}, t);
      add('line', {x1:left, x2:x(last), y1:y(t), y2:y(t), stroke:'#334760'});
    }
    for (let t = 0; t < 15; t += width < 420 ? 5 : 3) {
      add('text', {x:x(t*20), y:bottom+18, 'text-anchor':'middle'}, t+'초');
    }
    add('text', {x:width-1, y:bottom+18, 'text-anchor':'end'}, '14.95초');

    const pointers = [];
    for (const {get, color, dashed} of lines) {
      const points = [];
      for (const [i, row] of samples.entries()) {
        const v = get(row);
        // The final observation did not issue a command.
        if (v != null) points.push(x(i).toFixed(2) + ',' + y(v).toFixed(2));
      }
      add('polyline', {points:points.join(' '), fill:'none', stroke:color,
        'stroke-linejoin':'round', 'stroke-width':dashed?1.9:2.5, 'stroke-dasharray':dashed?'5 4':'none'});
      pointers.push({get, circle:add('circle', {fill:color, r:4.7, stroke:'#101f33', 'stroke-width':2})});
    }
    const cursor = add('line', {y1:5, y2:bottom+3, stroke:'#e8fffb', 'stroke-dasharray':'3 3'});
    return i => {
      cursor.setAttribute('x1', x(i));
      cursor.setAttribute('x2', x(i));
      for (const {get, circle} of pointers) {
        const v = get(samples[i]);
        circle.setAttribute('visibility', v == null ? 'hidden' : 'visible');
        if (v != null) {
          circle.setAttribute('cx', x(i));
          circle.setAttribute('cy', y(v));
        }
      }
    };
  }

  for (const [k, i] of events.entries()) {
    const button = document.createElement('button');
    const time = document.createElement('time');
    time.textContent = samples[i].t.toFixed(2)+'초';
    time.dateTime = 'PT' + samples[i].t.toFixed(2) + 'S';
    button.type = 'button';
    button.append(labels[k], time);
    button.addEventListener('click', () => select(i));
    $('events').append(button);
  }
  $('events').hidden = false;
  document.querySelector('.board').hidden = false;
  range.max = last;
  range.disabled = false;
  range.addEventListener('input', () => select(range.valueAsNumber));
  $('prev').addEventListener('click', () => select(index-1));
  $('next').addEventListener('click', () => select(index+1));
  function resize() {
    markers = charts.map(drawChart);
    select(index);
  }
  const watcher = new ResizeObserver(resize);
  for (const {id} of charts) {
    const svg = $(id);
    watcher.observe(svg);
    const seek = e => {
      const box = svg.getBoundingClientRect();
      select((e.clientX - box.left - left) * last / (box.width - left - right));
    };
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      svg.setPointerCapture(e.pointerId);
      seek(e);
    });
    svg.addEventListener('pointermove', e => {
      if (svg.hasPointerCapture(e.pointerId)) seek(e);
    });
  }
  const dialog = $('figure');
  $('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });
  for (const link of document.querySelectorAll('.pair a, .structure')) {
    link.addEventListener('click', e => {
      if (!dialog.showModal || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const image = dialog.querySelector('img');
      image.alt = link.querySelector('img')?.alt || '주행 인지와 차량 제어 시스템 구조';
      image.src = link.href;
      text('figure-title', image.alt);
      dialog.showModal();
    });
  }
  resize();
})();
