import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { DashboardComponent } from './dashboard.component';
import { expectNarrowAdminPage } from '../operaciones/admin-page-viewport.helper.spec';


describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let api: jasmine.SpyObj<ApiService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'post']);
    api.get.and.callFake(((path: string) => {
      if (path === '/reportes/resumen') {
        return of({
          total: 3,
          notificaciones_enviadas: 2,
          notificaciones_fallidas: 1,
          por_estado: { EN_AUDITORIA: 2, RECHAZADA: 1 },
          por_carrera: [{ carrera: 'Sistemas', total: 2 }],
        });
      }
      return of([]);
    }) as never);
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [{ provide: ApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
  });

  it('muestra los indicadores del tablero', () => {
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/reportes/resumen');
    expect(fixture.nativeElement.textContent).toContain('En auditoría: 2');
    expect(fixture.nativeElement.textContent).toContain('Rechazada: 1');
    expect(fixture.nativeElement.textContent).toContain('Sistemas');
    const torta = fixture.nativeElement.querySelector('svg[role="img"]') as SVGElement;
    expect(torta.getAttribute('aria-label')).toContain('En auditoría 2 (67%)');
  });

  it('organiza el tablero con encabezado y paneles administrativos compartidos', () => {
    fixture.detectChanges();

    const pagina = fixture.nativeElement.querySelector('.admin-page') as HTMLElement;
    expect(pagina).toBeTruthy();
    if (!pagina) return;
    expect(pagina.querySelector('header.admin-page-header h1.admin-page-title')).toBeTruthy();
    expect(pagina.querySelectorAll('.admin-panel').length).toBeGreaterThanOrEqual(2);
    expect(pagina.querySelector('app-page-header')).toBeTruthy();
    expect(pagina.querySelector('app-feedback-state')).toBeFalsy();
  });

  it('allows long status names in the legend to wrap', () => {
    api.get.and.returnValue(of({
      total: 1, notificaciones_enviadas: 0, notificaciones_fallidas: 0,
      por_estado: { ['ESTADO'.repeat(30)]: 1 }, por_carrera: [],
    }) as never);
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('.leyenda li span:not(.punto)') as HTMLElement;
    expect(getComputedStyle(text).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(text).minWidth).toBe('0px');
  });

  it('contains long dashboard labels at 320px and 390px', () => {
    api.get.and.returnValue(of({
      total: 1, notificaciones_enviadas: 0, notificaciones_fallidas: 0,
      por_estado: { ['ESTADO'.repeat(24)]: 1 },
      por_carrera: [{ carrera: 'Carrera'.repeat(24), total: 1 }],
    }) as never);
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement);
  });

  it('shows feedback only while the initial report is loading and after an error', () => {
    const response = new Subject<unknown>();
    api.get.and.returnValue(response as never);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-feedback-state')).toBeTruthy();
    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--error')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('No hay solicitudes todavía.');
  });
});
