import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AdminOperationsService, DashboardData } from './admin-operations.service';
import { DashboardOperativoComponent } from './dashboard-operativo.component';
import { expectNarrowAdminPage } from './admin-page-viewport.helper.spec';

const DATA: DashboardData = {
  total_solicitudes: 1,
  solicitudes_por_estado: [{ estado: 'RECIBIDA', total: 1 }],
  alumnos_por_carrera: [{ carrera: 'Economía', total: 1 }],
  ocupacion_bloques: [{
    id: 1, bloque: 'Mañana', capacidad_efectiva: 10, ocupadas: 1, disponibles: 9,
  }],
  documentos: { pendientes: 1, observados: 0 },
  confirmaciones_diarias: [{ fecha: '2026-02-03', total: 1 }],
  cambios_administrativos: [],
};

describe('DashboardOperativoComponent', () => {
  let fixture: ComponentFixture<DashboardOperativoComponent>;
  let service: jasmine.SpyObj<AdminOperationsService>;

  beforeEach(async () => {
    service = jasmine.createSpyObj<AdminOperationsService>('AdminOperationsService', ['dashboard']);
    service.dashboard.and.returnValue(of(DATA));
    await TestBed.configureTestingModule({
      imports: [DashboardOperativoComponent],
      providers: [{ provide: AdminOperationsService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardOperativoComponent);
  });

  it('renders the filtered operational metrics and tables', () => {
    fixture.componentInstance.filtros.convocatoria_id = 7;
    fixture.detectChanges();
    expect(service.dashboard).toHaveBeenCalledWith({ convocatoria_id: 7 });
    expect(fixture.nativeElement.textContent).toContain('Mañana');
    expect(fixture.nativeElement.textContent).toContain('Documentos pendientes');
    expect(fixture.nativeElement.textContent).toContain('RECIBIDA');
  });

  it('keeps long dashboard values within independently scrollable tables', () => {
    service.dashboard.and.returnValue(of({
      ...DATA,
      alumnos_por_carrera: [{ carrera: 'Carrera'.repeat(40), total: 1 }],
    }));
    fixture.detectChanges();
    const tables = fixture.nativeElement.querySelectorAll('.tables table') as NodeListOf<HTMLTableElement>;
    expect(tables.length).toBe(5);
    tables.forEach(table => {
      expect(getComputedStyle(table.parentElement!).overflowX).toBe('auto');
      expect(table.parentElement!.tabIndex).toBe(0);
      expect(table.parentElement!.getAttribute('aria-label')).toBeTruthy();
      const cell = table.querySelector('td');
      if (cell) expect(getComputedStyle(cell).overflowWrap).toBe('anywhere');
    });
  });

  it('contains long dashboard rows and applies filters in narrow viewports', async () => {
    service.dashboard.and.returnValue(of({
      ...DATA,
      alumnos_por_carrera: [{ carrera: 'Carrera'.repeat(24), total: 1 }],
      cambios_administrativos: [{
        id: 7, entidad: 'solicitud', entidad_id: 1, accion: 'CAMBIO'.repeat(15),
        actor_usuario_id: 1, motivo: 'Motivo'.repeat(24), created_at: '2026-12-23T10:00:00Z',
      }],
    }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, {
      filters: '.filters', table: '.tables table',
      onViewport: width => {
        const input = fixture.nativeElement.querySelector('input[name="convocatoria_id"]') as HTMLInputElement;
        input.value = String(width);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.nativeElement.querySelector('form button[type="submit"]').click();
        expect(service.dashboard).toHaveBeenCalledWith(jasmine.objectContaining({ convocatoria_id: width }));
        fixture.detectChanges();
      },
    });
  });

  it('renders loading, empty and error feedback states', () => {
    const response = new Subject<DashboardData>();
    service.dashboard.and.returnValue(response);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--loading')).toBeTruthy();
    response.next({ ...DATA, total_solicitudes: 0 });
    response.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--empty')).toBeTruthy();
    service.dashboard.and.returnValue(throwError(() => new Error('offline')));
    fixture.componentInstance.cargar();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--error')).toBeTruthy();
  });
});
