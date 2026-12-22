import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminConvocatoriasService } from './admin-convocatorias.service';
import { BloqueEditorComponent } from './bloque-editor.component';

describe('BloqueEditorComponent', () => {
  function create() {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', [
      'listConvocatorias', 'listMaterias', 'listCarreras', 'listBloques', 'occupancy', 'addQuota',
    ]);
    service.listConvocatorias.and.returnValue(of([]));
    service.listMaterias.and.returnValue(of([]));
    service.listCarreras.and.returnValue(of([]));
    service.listBloques.and.returnValue(of([]));
    service.occupancy.and.returnValue(of({
      bloque_id: 1, cupo_inicial: 0, incrementos: 0, capacidad_efectiva: 0,
      ocupados: 0, disponibles: 0,
    }));
    service.addQuota.and.returnValue(of({
      id: 10, bloque_id: 1, cantidad: 3, fecha: '2027-01-01',
      actor_usuario_id: 1, idempotency_key: 'key', created_at: '',
    }));
    TestBed.configureTestingModule({ imports: [BloqueEditorComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    return TestBed.createComponent(BloqueEditorComponent).componentInstance;
  }

  it('rejects duplicate subjects and invalid time ranges', () => {
    const component = create();
    component.subjects.set([
      { name: 'Matemática', materia_id: 1, dia_semana: 1, hora_inicio: '10:00', hora_fin: '09:00' },
      { name: 'Matemática', materia_id: 1, dia_semana: 2, hora_inicio: '11:00', hora_fin: '12:00' },
    ]);
    expect(component.subjectError(component.subjects()[0])).toContain('anterior');
    expect(component.validSubjects()).toBeFalse();
  });

  it('accepts a positive quota and keeps one idempotency key for retries', () => {
    const component = create();
    component.quotaForm.controls.cantidad.setValue(3);
    const key = component.quotaIdempotencyKey();
    expect(key).toBeTruthy();
    expect(component.quotaPayload('2027-01-01')).toEqual({
      cantidad: 3, fecha: '2027-01-01', idempotency_key: key,
    });
    expect(component.quotaIdempotencyKey()).toBe(key);
  });

  it('posts quota and refreshes occupancy using the same key', () => {
    const component = create();
    component.selectedBlock.set({
      id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana',
      cupo_inicial: 5, activo: true, horarios: [],
    });
    component.quotaForm.setValue({ cantidad: 3, fecha: '2027-01-01' });
    component.submitQuota();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    expect(service.addQuota).toHaveBeenCalledWith(1, {
      cantidad: 3, fecha: '2027-01-01', idempotency_key: component.quotaIdempotencyKey(),
    });
    expect(service.occupancy).toHaveBeenCalledWith(1);
    expect(component.history().length).toBe(1);
  });
});
