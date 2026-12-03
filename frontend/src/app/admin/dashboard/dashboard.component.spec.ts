import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { DashboardComponent } from './dashboard.component';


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
          por_estado: { EN_AUDITORIA: 3 },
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

  it('mantiene los indicadores e integra la gestión de usuarios', () => {
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/reportes/resumen');
    expect(api.get).toHaveBeenCalledWith('/admin/usuarios');
    expect(fixture.nativeElement.textContent).toContain('3');
    expect(fixture.nativeElement.textContent).toContain('Usuarios');
    expect(fixture.nativeElement.querySelector('app-admin-users')).toBeTruthy();
  });
});
