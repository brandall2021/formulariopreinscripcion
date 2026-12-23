/** Measure a live Angular fixture in a real, narrow browsing context. */
export function expectNarrowAdminPage(
  host: HTMLElement,
  options: { filters?: string; table?: string; pager?: string } = {},
) {
  const originalParent = host.parentNode!;
  const nextSibling = host.nextSibling;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-2000px;width:320px;height:900px;border:0';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.textContent = Array.from(document.styleSheets)
      .flatMap(sheet => Array.from(sheet.cssRules).map(rule => rule.cssText)).join('\n');
    doc.head.appendChild(style);
    const shell = doc.createElement('div');
    shell.className = 'page-shell';
    const content = doc.createElement('main');
    content.className = 'admin-content';
    shell.appendChild(content);
    doc.body.appendChild(shell);
    content.appendChild(host);

    for (const width of [320, 390]) {
      frame.style.width = `${width}px`;
      expect(frame.contentWindow!.innerWidth).withContext('actual viewport').toBe(width);
      const page = host.querySelector('.admin-page') as HTMLElement;
      expect(page).withContext('admin page').toBeTruthy();
      expect(host.querySelectorAll('h1').length).toBe(1);
      expect(doc.documentElement.scrollWidth).withContext(`${width}px document`).toBeLessThanOrEqual(width + 1);
      expect(page.scrollWidth).withContext(`${width}px page`).toBeLessThanOrEqual(page.clientWidth + 1);
      if (options.filters) {
        const filters = host.querySelector(options.filters) as HTMLElement;
        expect(filters).withContext('filters').toBeTruthy();
        expect(filters.scrollWidth).withContext(`${width}px filters`).toBeLessThanOrEqual(filters.clientWidth + 1);
        if (options.table) {
          const table = host.querySelector(options.table) as HTMLElement;
          expect(filters.getBoundingClientRect().bottom).toBeLessThanOrEqual(table.getBoundingClientRect().top);
        }
      }
      if (options.table) {
        const table = host.querySelector(options.table) as HTMLElement;
        expect(table).withContext('results table').toBeTruthy();
        table.querySelectorAll('td').forEach(cell => {
          expect(cell.scrollWidth).withContext(`${width}px cell: ${cell.textContent?.slice(0, 40)}`)
            .toBeLessThanOrEqual(cell.clientWidth + 1);
        });
      }
      if (options.pager) {
        const pager = host.querySelector(options.pager) as HTMLElement;
        expect(pager).withContext('pagination').toBeTruthy();
        expect(pager.scrollWidth).withContext(`${width}px pager`).toBeLessThanOrEqual(pager.clientWidth + 1);
      }
    }
  } finally {
    originalParent.insertBefore(host, nextSibling);
    frame.remove();
  }
}
