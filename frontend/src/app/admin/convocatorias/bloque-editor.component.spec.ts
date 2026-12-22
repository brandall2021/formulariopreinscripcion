import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminConvocatoriasService } from './admin-convocatorias.service';
import { BloqueEditorComponent } from './bloque-editor.component';

describe('BloqueEditorComponent', () => {
  function create() {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', [
      'listConvocatorias', 'listMaterias', 'listBloques', 'occupancy',
    ]);
    service.listConvocatorias.and.returnValue(of([]));
    service.listMaterias.and.returnValue(of([]));
    service.listBloques.and.returnValue(of([]));
    service.occupancy.and.returnValue(of({
      bloque_id: 1, cupo_inicial: 0, incrementos: 0, capacidad_efectiva: 0,
      ocupados: 0, disponibles: 0,
    }));
    TestBed.configureTestingModule({ imports: [BloqueEditorComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    return TestBed.createComponent(BloqueEditorComponent).componentInstance;
  }

  it('rejects duplicate subjects and invalid time ranges', () => {
    const component = create();
    component.subjects.set([
      { materia_id: 1, dia_semana: 1, hora_inicio: '10:00', hora_fin: '09:00' },
      { materia_id: 1, dia_semana: 2, hora_inicio: '11:00', hora_fin: '12:00' },
    ]);
    expect(component.subjectError()).toContain('duplicada');
    expect(component.validSubject()).toBeFalse();
  });

  it('accepts a positive quota and keeps one idempotency key for retries', () => {
    const component = create();
    component.quotaCantidad.set(3);
    const key = component.quotaIdempotencyKey();
    expect(key).toBeTruthy();
    expect(component.quotaPayload('2027-01-01')).toEqual({
      cantidad: 3, fecha: '2027-01-01', idempotency_key: key,
    });
    expect(component.quotaIdempotencyKey()).toBe(key);
  });
});
