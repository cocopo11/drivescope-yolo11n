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
  let index = 0;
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
    text('frame', 'F' + row.frame);
    text('mobile-frame', 'F' + row.frame);
    text('mode', modes[row.mode]);
    text('speed', speed(row.speed));
    text('target', speed(row.target));
    text('demand', percent(row.demand));
    text('applied', percent(row.applied));
    text('gap', value(row.gap, 2, ' m'));
    text('v-now', (row.speed * 3.6).toFixed(2));
    text('v-target', (row.target * 3.6).toFixed(2));
    text('v-brake', percent(row.demand));
    // Keep the last milestone readable between the single-frame events.
    const stage = events.filter(i => i <= index).length - 1;
    let title = labels[stage];
    let note = explanations[stage];
    if (stage < 0) {
      title = '출발 준비';
      note = '선행차가 감속한 뒤 제동 명령과 적용값이 어떻게 바뀌는지 살펴보세요.';
    } else if (stage === 2 && index > events[2]) {
      title = '첫 제동 적용';
      note = '5.10초에 보낸 첫 제동 명령이 5.15초에 적용됐습니다. 자차 속도도 낮아졌습니다.';
    } else if (index === last) {
      title = '마지막 관측';
      note = '이 관측에서는 제어 명령을 보내지 않았습니다.';
    }
    text('event', title);
    text('explanation', note);
    markers.forEach(draw => draw(index));
  }

  // All manual navigation pauses at a measured sample. Only the video advances time.
  const video = $('drive');
  const board = $('board');
  const lens = $('lens');
  const image = lens.getContext('2d', {alpha: false});
  const fps = 1 / (samples[1].t - samples[0].t);
  const presented = typeof video.requestVideoFrameCallback === 'function';
  let ready = false;
  let pending = null;
  let seekRetry = 0;
  let attempts = 0;
  let callback = null;
  let generation = 0;

  // A native video layer can be composited one refresh before its DOM telemetry.
  // Paint both in one rendering task and hold the last pair while a seek decodes.
  function paint(i, source = video) {
    if (!ready || video.seeking || video.readyState < 2) return;
    image.drawImage(source, 0, 0);
    pending = null;
    select(i);
  }

  // Some decoders signal "seeked" before the replacement frame is available.
  // Verify the timestamp on the exact pixels we present when WebCodecs is available.
  function finishSeek() {
    if (!ready || pending === null || video.seeking) return;
    if (!window.VideoFrame || location.protocol === 'file:') {
      const target = pending;
      seekRetry = requestAnimationFrame(() => {
        if (pending === target) paint(target);
      });
      return;
    }
    let frame;
    try {
      frame = new VideoFrame(video);
    } catch {
      paint(pending);
      return;
    }
    try {
      if (Math.round(frame.timestamp * fps / 1e6) !== pending) {
        if (video.paused) {
          if (++attempts > 60) unavailable();
          else seekRetry = requestAnimationFrame(finishSeek);
        }
        return;
      }
      paint(pending, frame);
    } finally {
      frame.close();
    }
  }

  function cancelUpdates() {
    generation++;
    if (callback === null) return;
    if (presented) video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
    callback = null;
  }

  function followVideo() {
    cancelUpdates();
    const ticket = generation;
    const update = (_, frame) => {
      if (ticket !== generation || video.paused || !ready) return;
      if (!video.seeking) {
        // mediaTime is the PTS of the decoded frame. currentTime also includes sub-frame time.
        const i = frame ? Math.round(frame.mediaTime * fps) : Math.floor(video.currentTime * fps);
        if (i !== index || pending !== null) paint(i);
      }
      callback = schedule();
    };
    const schedule = () => presented ? video.requestVideoFrameCallback(update) : requestAnimationFrame(update);
    callback = schedule();
  }

  function transport() {
    const playing = ready && !video.paused;
    const label = playing ? '일시정지' : '재생';
    $('play').setAttribute('aria-label', label);
    $('play').title = label + ' (Space)';
    $('play').classList.toggle('playing', playing);
    $('start').hidden = !ready || playing || (pending ?? index) !== 0;
    for (const id of ['play', 'restart', 'rate']) $(id).disabled = !ready;
  }

  function position(i) {
    // Seek just inside the frame to avoid timestamp rounding down at a sample boundary.
    cancelAnimationFrame(seekRetry);
    attempts = 0;
    pending = i;
    video.currentTime = samples[i].t + (i === 0 ? 0 : 0.001);
  }

  function jump(i) {
    cancelUpdates();
    video.pause();
    const target = Math.max(0, Math.min(last, Math.round(i)));
    if (ready) position(target);
    else select(target);
    transport();
  }

  async function toggle() {
    if (!ready) return;
    if (!video.paused) {
      jump(index);
      return;
    }
    if ((pending ?? index) === last || video.ended) jump(0);
    $('notice').hidden = true;
    try {
      await video.play();
    } catch (error) {
      if (error.name !== 'AbortError' && ready) {
        text('notice', '영상을 재생할 수 없습니다. 그래프에서 관측을 선택하세요.');
        $('notice').hidden = false;
      }
    }
    transport();
  }

  function unavailable() {
    ready = false;
    cancelUpdates();
    video.pause();
    board.classList.add('unavailable');
    if (pending !== null) select(pending);
    pending = null;
    text('notice', '영상을 불러오지 못했습니다. 그래프와 이벤트에서 측정값을 볼 수 있습니다.');
    $('notice').hidden = false;
    transport();
  }

  video.addEventListener('error', unavailable);
  video.addEventListener('loadedmetadata', () => {
    if (Math.abs(video.duration - samples.length / fps) > 0.001 ||
        !Number.isFinite(video.duration) || video.videoWidth !== 1280 || video.videoHeight !== 720) {
      unavailable();
      return;
    }
    ready = true;
    $('notice').hidden = true;
    if (index !== 0) position(index);
    transport();
  });
  video.addEventListener('loadeddata', () => {
    if (pending === null) paint(index);
    else finishSeek();
  });
  video.addEventListener('seeked', finishSeek);
  video.addEventListener('play', () => {
    if (!ready || video.paused) return;
    transport();
    followVideo();
  });
  video.addEventListener('pause', () => {
    if (video.paused) {
      cancelUpdates();
      transport();
    }
  });
  video.addEventListener('ended', () => {
    if (video.ended) {
      cancelUpdates();
      paint(last);
      transport();
    }
  });
  $('play').addEventListener('click', toggle);
  $('start').addEventListener('click', toggle);
  lens.addEventListener('click', toggle);
  $('restart').addEventListener('click', () => { jump(0); toggle(); });
  $('rate').addEventListener('change', () => { video.playbackRate = Number($('rate').value); });
  $('applied-event').hidden = false;
  $('applied-event').addEventListener('click', () => jump(events[2]+1));

  function fullLabel() {
    const expanded = document.fullscreenElement === board || board.classList.contains('expanded');
    const label = expanded ? '전체화면 종료' : '전체화면';
    $('full').setAttribute('aria-label', label);
    $('full').title = label + ' (F)';
    $('full').setAttribute('aria-pressed', String(expanded));
  }
  document.addEventListener('fullscreenchange', fullLabel);
  $('full').addEventListener('click', async () => {
    if (document.fullscreenElement === board) await document.exitFullscreen();
    else if (board.classList.contains('expanded')) board.classList.remove('expanded');
    else {
      try {
        await board.requestFullscreen();
      } catch {
        // Keep the controls and live graphs together even without the Fullscreen API.
        board.classList.add('expanded');
      }
    }
    fullLabel();
  });
  document.addEventListener('keydown', e => {
    if ($('figure').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && board.classList.contains('expanded')) {
      $('full').click();
      return;
    }
    if (e.target.matches('select, input, summary, a') ||
        (e.code === 'Space' && e.target.matches('button'))) return;
    if (board.getBoundingClientRect().bottom < 0) return;
    if (e.key === 'ArrowLeft') jump((pending ?? index) - 1);
    else if (e.key === 'ArrowRight') jump((pending ?? index) + 1);
    else if (e.code === 'Space' && !e.repeat) toggle();
    else if (e.key.toLowerCase() === 'f' && !e.repeat) $('full').click();
    else return;
    e.preventDefault();
  });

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
    button.addEventListener('click', () => jump(i));
    $('events').append(button);
  }
  video.src = './drive.mp4';
  document.querySelector('.board').hidden = false;
  range.max = last;
  range.disabled = false;
  range.addEventListener('input', () => jump(range.valueAsNumber));
  $('prev').addEventListener('click', () => jump((pending ?? index)-1));
  $('next').addEventListener('click', () => jump((pending ?? index)+1));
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
      jump((e.clientX - box.left - left) * last / (box.width - left - right));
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
