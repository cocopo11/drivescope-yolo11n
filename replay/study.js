'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const choices = document.querySelectorAll('.choices button');
  const rows = [...$('test-metrics').tBodies[0].rows];

  // Use the published test table as the single data source for the bars.
  function compare(button) {
    const column = Number(button.dataset.column);
    const values = rows.map(row => parseFloat(row.cells[column].textContent));
    const limit = Math.ceil(Math.max(...values) / 10) * 10;
    const chart = document.createDocumentFragment();
    rows.forEach(({cells}, i) => {
      const line = document.createElement('div');
      line.innerHTML = '<b></b><small></small><svg width="100%" height="12" aria-hidden="true"><rect height="12" rx="4"/></svg><strong></strong>';
      line.children[0].textContent = cells[0].textContent;
      line.children[1].textContent = cells[1].textContent;
      line.querySelector('rect').setAttribute('width', 100 * values[i] / limit + '%');
      line.lastChild.textContent = cells[column].textContent;
      chart.append(line);
    });
    $('bars').replaceChildren(chart);
    $('scale').textContent = '막대 범위 0–' + limit + '%';
    for (const option of choices) option.setAttribute('aria-pressed', String(option === button));
  }
  for (const button of choices) button.onclick = () => compare(button);
  compare(choices[0]);
  $('comparison').hidden = false;

  const topics = document.querySelectorAll('.topics button');
  const images = document.querySelectorAll('.charts a');
  function explain(selected) {
    topics.forEach((button, i) => {
      const current = button === selected;
      button.setAttribute('aria-pressed', String(current));
      $(button.getAttribute('aria-controls')).hidden = !current;
      images[i].hidden = !current;
    });
  }
  for (const button of topics) button.onclick = () => explain(button);
  explain(topics[0]);
  document.querySelector('.topics').hidden = false;

  // The dialog fits the viewport. The original image allows closer inspection on phones.
  for (const link of document.querySelectorAll('.pair a')) {
    link.addEventListener('click', () => { $('original').href = link.href; });
  }

  const sections = [...document.querySelectorAll('nav a')].map(link => ({
    link, target: document.querySelector(link.hash)
  }));
  function markSection() {
    const current = sections.filter(({target}) => target.getBoundingClientRect().top <= innerHeight / 3).pop() || sections[0];
    for (const entry of sections) {
      if (entry === current) entry.link.setAttribute('aria-current', 'location');
      else entry.link.removeAttribute('aria-current');
    }
  }
  addEventListener('scroll', markSection, {passive:true});
  markSection();
})();
