import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AdminOperationsService, AuditPage } from './admin-operations.service';
import { AuditoriaAccionesComponent } from './auditoria-acciones.component';
import { expectNarrowAdminPage } from './admin-page-viewport.helper.spec';

const PAGE: AuditPage = {
  items: [{
    id: 1, entidad: 'bloque', entidad_id: 4, accion: 'AUMENTAR_CUPO',
    actor_usuario_id: 2, motivo: 'Más lugares', valor_anterior: null,
    valor_nuevo: '5', created_at: '2026-12-23T10:00:00Z',
  }],
  page: 1, page_size: 25, total: 1, pages: 1,
};

describe('AuditoriaAccionesComponent', () => {
  let fixture: ComponentFixture<AuditoriaAccionesComponent>;
  let service: jasmine.SpyObj<AdminOperationsService>;

  beforeEach(async () => {
    service = jasmine.createSpyObj<AdminOperationsService>('AdminOperationsService', ['auditoria']);
    service.auditoria.and.returnValue(of(PAGE));
    await TestBed.configureTestingModule({
      imports: [AuditoriaAccionesComponent],
      providers: [{ provide: AdminOperationsService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(AuditoriaAccionesComponent);
  });

  it('renders audit fields and sends filters', () => {
    fixture.componentInstance.filtros.entidad = 'bloque';
    fixture.detectChanges();
    expect(service.auditoria).toHaveBeenCalledWith(jasmine.objectContaining({ entidad: 'bloque' }));
    expect(fixture.nativeElement.textContent).toContain('AUMENTAR_CUPO');
    expect(fixture.nativeElement.textContent).toContain('Más lugares');
    expect(fixture.nativeElement.querySelector('caption')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('th[scope="col"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#audit-entity')).toBeTruthy();
  });

  it('keeps pagination outside the horizontal table scroller and wraps long values', () => {
    fixture.detectChanges();
    const scroller = fixture.nativeElement.querySelector('.table-wrap') as HTMLElement;
    const pager = fixture.nativeElement.querySelector('.pager') as HTMLElement;
    const cell = scroller.querySelector('td')!;
    expect(scroller.contains(pager)).toBeFalse();
    expect(scroller.tabIndex).toBe(0);
    expect(scroller.getAttribute('aria-label')).toBeTruthy();
    expect(getComputedStyle(cell).overflowWrap).toBe('anywhere');
  });

  it('contains long audit values and applies filters in narrow viewports', async () => {
    service.auditoria.and.returnValue(of({
      ...PAGE, pages: 2, items: [{ ...PAGE.items[0], motivo: 'motivo'.repeat(30),
        entidad: 'entidad'.repeat(20), valor_nuevo: 'valor'.repeat(30) }],
    }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, {
      filters: '.filters', table: 'table', pager: '.pager',
      onViewport: width => {
        const input = fixture.nativeElement.querySelector('#audit-entity') as HTMLInputElement;
        input.value = `entidad${width}`;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.nativeElement.querySelector('form button[type="submit"]').click();
        expect(service.auditoria).toHaveBeenCalledWith(jasmine.objectContaining({ entidad: `entidad${width}` }));
        fixture.detectChanges();
      },
    });
  });

  it('shows loading, empty, pagination and error states', () => {
    const response = new Subject<AuditPage>();
    service.auditoria.and.returnValue(response);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--loading')).toBeTruthy();
    response.next({ ...PAGE, items: [], total: 0, pages: 0 });
    response.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--empty')).toBeTruthy();

    service.auditoria.and.returnValue(of({ ...PAGE, pages: 2 }));
    fixture.componentInstance.cargar();
    fixture.detectChanges();
    (fixture.nativeElement.querySelectorAll('.pager button')[1] as HTMLButtonElement).click();
    expect(service.auditoria).toHaveBeenCalledWith(jasmine.objectContaining({ page: 2 }));

    service.auditoria.and.returnValue(throwError(() => new Error('offline')));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--error')).toBeTruthy();
  });
});
