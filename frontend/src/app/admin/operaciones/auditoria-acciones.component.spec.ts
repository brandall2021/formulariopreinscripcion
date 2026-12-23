import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminOperationsService, AuditPage } from './admin-operations.service';
import { AuditoriaAccionesComponent } from './auditoria-acciones.component';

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
  });

  it('shows an error state when audit loading fails', () => {
    service.auditoria.and.returnValue(throwError(() => new Error('offline')));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.feedback-state--error')).toBeTruthy();
  });
});
