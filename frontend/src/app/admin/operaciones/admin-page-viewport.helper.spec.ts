import { createComponent, createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminLayoutComponent } from '../layout/admin-layout.component';

/** Measure a live Angular fixture inside the actual admin layout at narrow widths. */
export function expectNarrowAdminPage(
  host: HTMLElement,
  options: { filters?: string; table?: string; pager?: string; onViewport?: (width: number) => void } = {},
) {
  const originalParent = host.parentNode!;
  const nextSibling = host.nextSibling;
  const injector = createEnvironmentInjector([provideRouter([])], TestBed.inject(EnvironmentInjector));
  const layout = createComponent(AdminLayoutComponent, { environmentInjector: injector });
  layout.changeDetectorRef.detectChanges();
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-2000px;width:320px;height:900px;border:0';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.textContent = Array.from(document.styleSheets)
      .flatMap(sheet => Array.from(sheet.cssRules).map(rule => rule.cssText)).join('\n');
    doc.head.appendChild(style);
    const pageShell = doc.createElement('main');
    pageShell.className = 'page-shell';
    const layoutHost = layout.location.nativeElement as HTMLElement;
    pageShell.appendChild(layoutHost);
    doc.body.appendChild(pageShell);
    const shell = layoutHost.querySelector('.admin-shell') as HTMLElement;
    const sidebar = shell.querySelector('.admin-sidebar') as HTMLElement;
    const content = shell.querySelector('.admin-content') as HTMLElement;
    const layoutAttribute = shell.getAttributeNames().find(name => name.startsWith('_ngcontent-'));
    expect(layoutAttribute).withContext('Angular layout encapsulation').toBeTruthy();
    expect(sidebar.hasAttribute(layoutAttribute!)).toBeTrue();
    expect(content.hasAttribute(layoutAttribute!)).toBeTrue();
    content.appendChild(host);

    for (const width of [320, 390]) {
      frame.style.width = `${width}px`;
      expect(frame.contentWindow!.innerWidth).withContext('actual viewport').toBe(width);
      expect(frame.contentWindow!.getComputedStyle(shell).display).toBe('grid');
      expect(sidebar.getBoundingClientRect().width).withContext('rendered sidebar').toBeGreaterThan(0);
      expect(content.getBoundingClientRect().top).withContext('content below sidebar')
        .toBeGreaterThanOrEqual(sidebar.getBoundingClientRect().bottom);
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
        const tables = host.querySelectorAll(options.table) as NodeListOf<HTMLElement>;
        expect(tables.length).withContext('results tables').toBeGreaterThan(0);
        tables.forEach(table => {
          table.querySelectorAll('td').forEach(cell => {
            expect(cell.scrollWidth).withContext(`${width}px cell: ${cell.textContent?.slice(0, 40)}`)
              .toBeLessThanOrEqual(cell.clientWidth + 1);
          });
          let container: HTMLElement | null = table.parentElement;
          while (container && container !== page && container.scrollWidth <= container.clientWidth + 1) {
            container = container.parentElement;
          }
          if (container && container !== page) {
            const overflow = frame.contentWindow!.getComputedStyle(container).overflowX;
            expect(['auto', 'scroll']).withContext(`${width}px table scroller`).toContain(overflow);
            container.scrollLeft = container.scrollWidth;
            expect(container.scrollLeft).withContext(`${width}px table scrolls`).toBeGreaterThan(0);
            container.scrollLeft = 0;
          } else {
            expect(table.getBoundingClientRect().right).withContext(`${width}px table fits`)
              .toBeLessThanOrEqual(page.getBoundingClientRect().right + 1);
          }
        });
      }
      host.querySelectorAll<HTMLElement>('input:not([type="hidden"]), select, textarea, button, a[href]')
        .forEach(control => {
          const style = frame.contentWindow!.getComputedStyle(control);
          if (style.display === 'none' || style.visibility === 'hidden' || !control.getClientRects().length) return;
          const rect = control.getBoundingClientRect();
          expect(rect.width).withContext(`${width}px control width`).toBeGreaterThanOrEqual(44);
          expect(rect.height).withContext(`${width}px control height`).toBeGreaterThanOrEqual(44);
          if (!(control as HTMLButtonElement).disabled) {
            expect(control.tabIndex).withContext(`${width}px control tab order`).toBeGreaterThanOrEqual(0);
            control.focus();
            expect(doc.activeElement).withContext(`${width}px control focus`).toBe(control);
            let ancestor = control.parentElement;
            while (ancestor && ancestor !== page) {
              const overflow = frame.contentWindow!.getComputedStyle(ancestor).overflowX;
              if (['auto', 'scroll'].includes(overflow) && ancestor.scrollWidth > ancestor.clientWidth + 1) {
                const viewport = ancestor.getBoundingClientRect();
                const focused = control.getBoundingClientRect();
                expect(focused.left).withContext(`${width}px focused control left`).toBeGreaterThanOrEqual(viewport.left - 1);
                expect(focused.right).withContext(`${width}px focused control right`).toBeLessThanOrEqual(viewport.right + 1);
              }
              ancestor = ancestor.parentElement;
            }
          }
        });
      if (options.pager) {
        const pager = host.querySelector(options.pager) as HTMLElement;
        expect(pager).withContext('pagination').toBeTruthy();
        expect(pager.scrollWidth).withContext(`${width}px pager`).toBeLessThanOrEqual(pager.clientWidth + 1);
      }
      options.onViewport?.(width);
    }
  } finally {
    originalParent.insertBefore(host, nextSibling);
    frame.remove();
    layout.destroy();
    injector.destroy();
  }
}
