import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AdminOperationsService, AlumnoOperacionPage } from './admin-operations.service';
import { AlumnosOperacionesComponent } from './alumnos-operaciones.component';

const PAGE: AlumnoOperacionPage = {
  items: [{
    id: 1, apellido: 'Pérez', nombres: 'Ana', dni: '12345678',
    email: 'ana@example.com', activo: true,
    solicitud: { id: 9, numero: 'FACE-9', estado: 'RECIBIDA', convocatoria_id: 1,
      carrera_id: 2, bloque_id: 3, created_at: '2026-12-01' },
  }],
  page: 1, page_size: 25, total: 26, pages: 2,
};

describe('AlumnosOperacionesComponent', () => {
  let fixture: ComponentFixture<AlumnosOperacionesComponent>;
  let service: jasmine.SpyObj<AdminOperationsService>;

  beforeEach(async () => {
    service = jasmine.createSpyObj<AdminOperationsService>('AdminOperationsService', ['alumnos']);
    service.alumnos.and.returnValue(of(PAGE));
    await TestBed.configureTestingModule({
      imports: [AlumnosOperacionesComponent],
      providers: [provideRouter([]), { provide: AdminOperationsService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(AlumnosOperacionesComponent);
  });

  it('keeps filters, readable rows, action and pagination together', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('h1').length).toBe(1);
    expect(root.querySelector('form input[name="q"]')).toBeTruthy();
    expect(root.querySelector('a[href="/admin/operaciones/cambio-bloque/9"]')).toBeTruthy();
    const wrap = root.querySelector('.table-wrap') as HTMLElement;
    expect(getComputedStyle(wrap).overflowX).toBe('auto');
    expect(wrap.tabIndex).toBe(0);
    expect(wrap.getAttribute('aria-label')).toBeTruthy();
    expect(getComputedStyle(wrap.querySelector('td')!).overflowWrap).toBe('anywhere');
    expect(root.querySelector('nav[aria-label="Paginación"]')?.textContent).toContain('Página 1 de 2');
    (root.querySelectorAll('nav button')[1] as HTMLButtonElement).click();
    expect(service.alumnos).toHaveBeenCalledWith(jasmine.objectContaining({ page: 2 }));
  });

  it('retains loading, empty and error feedback', () => {
    const response = new Subject<AlumnoOperacionPage>();
    service.alumnos.and.returnValue(response);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--loading')).toBeTruthy();
    response.next({ ...PAGE, items: [], total: 0, pages: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--empty')).toBeTruthy();
    service.alumnos.and.returnValue(throwError(() => new Error('offline')));
    fixture.componentInstance.cargar();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--error')).toBeTruthy();
  });

  it('keeps filters and pagination within real 320px and 390px viewports', () => {
    service.alumnos.and.returnValue(of({
      ...PAGE, items: [{ ...PAGE.items[0], email: `${'verylong'.repeat(20)}@example.com` }],
    }));
    fixture.detectChanges();
    for (const width of [320, 390]) {
      const frame = document.createElement('iframe');
      frame.style.cssText = `position:fixed;left:-2000px;width:${width}px;height:800px;border:0`;
      document.body.appendChild(frame);
      try {
        const doc = frame.contentDocument!;
        document.querySelectorAll('style, link[rel="stylesheet"]').forEach(style =>
          doc.head.appendChild(style.cloneNode(true)));
        doc.body.style.margin = '0';
        doc.body.classList.add('admin-content');
        doc.body.appendChild(doc.importNode(fixture.nativeElement, true));
        expect(frame.contentWindow!.innerWidth).toBe(width);
        const page = doc.querySelector('.admin-page') as HTMLElement;
        const filters = doc.querySelector('.filters') as HTMLElement;
        const pager = doc.querySelector('.pages') as HTMLElement;
        expect(page.scrollWidth).withContext(`${width}px page`).toBeLessThanOrEqual(page.clientWidth + 1);
        expect(filters.scrollWidth).withContext(`${width}px filters`).toBeLessThanOrEqual(filters.clientWidth + 1);
        expect(pager.scrollWidth).withContext(`${width}px pagination`).toBeLessThanOrEqual(pager.clientWidth + 1);
      } finally {
        frame.remove();
      }
    }
  });
});
