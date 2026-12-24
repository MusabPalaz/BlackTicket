/* global document, window */
// Lays the text of runbook.html out on A4 pages: numbers the sections and figures, draws
// the orange marks on the screenshots, fills the table of contents and the page footers.
(async () => {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const make = (tag, className, text = '') => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  };
  const source = document.getElementById('source');

  const sections = all('h2', source);
  let count = 0;
  for (const heading of sections) {
    heading.dataset.number ??= String(++count);
    heading.prepend(make('span', 'no', heading.dataset.number));
  }
  for (const link of all('a[href^="#"]', source)) {
    const target = source.querySelector(link.hash);
    if (!target) throw new Error(`No section ${link.hash}`);
    if (!link.textContent) link.textContent = `section ${target.dataset.number}`;
  }

  all('figure[data-shot]', source).forEach((figure, index) => {
    const { file, width, height, marks } = window.MARKS[figure.dataset.shot];
    const frame = make('div', 'frame');
    const image = make('img');
    Object.assign(image, { src: `img/${file}`, width, height });
    image.alt = figure.querySelector('figcaption').textContent;
    image.style.height = 'auto';
    frame.append(image);
    marks.forEach(([x, y, w, h], i) => {
      const mark = make('div', 'mark');
      mark.style.cssText = `left:calc(${x}% - 3px);top:calc(${y}% - 3px);width:calc(${w}% + 6px);height:calc(${h}% + 6px)`;
      mark.append(make('i', '', String(i + 1)));
      frame.append(mark);
    });
    figure.prepend(frame);
    if (figure.dataset.width) figure.style.width = `${figure.dataset.width}%`;
    figure.querySelector('figcaption').prepend(make('span', 'fig', `Figure ${index + 1}. `));
    const legend = figure.parentElement.querySelectorAll('.legend > li').length;
    if (marks.length !== legend) throw new Error(`${figure.dataset.shot}: ${marks.length} marks, ${legend} explained`);
  });

  const toc = document.getElementById('toc');
  for (const heading of sections.slice(1)) {
    const link = make('a');
    link.href = `#${heading.id}`;
    link.append(make('span', 'no', heading.dataset.number), heading.lastChild.textContent, make('span', 'pg', '00'));
    toc.append(link);
  }

  const pages = [document.querySelector('.cover')];
  pages[0].classList.add('page');
  let body;
  const newPage = () => {
    const page = make('section', 'page');
    body = make('div', 'body');
    page.append(body);
    document.body.append(page);
    pages.push(page);
  };
  const full = () => body.lastElementChild.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom;
  newPage();
  await document.fonts.ready;
  for (const block of [...source.children]) {
    if (block.classList.contains('break') && body.children.length) newPage();
    body.append(block);
    if (!full() || body.children.length === 1) continue;
    // A heading, or a sentence ending in a colon, moves along with what it introduces.
    const moving = [block];
    while (body.children.length > moving.length + 1) {
      const before = body.children[body.children.length - moving.length - 1];
      if (!/^H[23]$/.test(before.tagName) && !(before.tagName === 'P' && before.textContent.trim().endsWith(':'))) break;
      moving.unshift(before);
    }
    newPage();
    body.append(...moving);
  }
  source.remove();

  pages.forEach((page, index) => {
    const footer = make('div', 'footer');
    footer.append(make('span', '', document.body.dataset.footer), make('span', '', `${index + 1} / ${pages.length}`));
    page.append(footer);
  });
  for (const link of all('a', toc)) {
    const page = document.querySelector(link.hash).closest('.page');
    link.querySelector('.pg').textContent = String(pages.indexOf(page) + 1);
  }
  await Promise.all(all('img').map((image) => image.decode()));
  document.documentElement.dataset.ready = String(pages.length);
})().catch((error) => {
  document.documentElement.dataset.error = String(error);
  document.body.prepend(String(error));
});
