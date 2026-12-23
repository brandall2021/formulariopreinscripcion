import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { AdminConvocatoriasService } from './admin-convocatorias.service';
import { BloqueEditorComponent } from './bloque-editor.component';
import { expectNarrowAdminPage } from '../operaciones/admin-page-viewport.helper.spec';

describe('BloqueEditorComponent', () => {
  it('contains the block table and exposes its edit action at narrow viewports', () => {
    setup();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.listBloques.and.returnValue(of([{
      id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana',
      cupo_inicial: 5, activo: true, horarios: [],
    }]));
    const fixture = TestBed.createComponent(BloqueEditorComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expectNarrowAdminPage(host, { table: 'table', onViewport: width => {
      const scroller = host.querySelector('.admin-table-wrap') as HTMLElement;
      const action = host.querySelector('tbody button') as HTMLButtonElement;
      scroller.scrollLeft = scroller.scrollWidth;
      const visible = scroller.getBoundingClientRect();
      const target = action.getBoundingClientRect();
      expect(scroller.scrollLeft).withContext(`${width}px action column scroll`).toBeGreaterThan(0);
      expect(target.left).toBeGreaterThanOrEqual(visible.left - 1);
      expect(target.right).toBeLessThanOrEqual(visible.right + 1);
    }});
  });

  it('keeps schedule controls and capacity values within a narrow page', () => {
    setup();
    const fixture = TestBed.createComponent(BloqueEditorComponent);
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display:block;width:390px';
    fixture.detectChanges();
    fixture.componentInstance.selectedBlock.set({
      id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [],
    });
    fixture.componentInstance.subjects.set([
      { name: 'Materia', materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' },
    ]);
    fixture.componentInstance.occupancy.set({
      bloque_id: 1, cupo_inicial: 5, incrementos: 2, capacidad_efectiva: 7, ocupados: 3, disponibles: 4,
    });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector('.subject') as HTMLElement;
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    expect(host.querySelector('.quota-summary')?.textContent).toContain('7');
    const remove = Array.from(row.querySelectorAll('button')).find(b => b.textContent?.includes('Quitar'))!;
    expect(remove.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    remove.focus();
    expect(document.activeElement).toBe(remove);
    expect(host.scrollWidth).withContext(Array.from(host.querySelectorAll('*'))
      .filter(el => el.getBoundingClientRect().right > host.getBoundingClientRect().right)
      .map(el => `${el.tagName}.${el.className}`).join(', ')).toBeLessThanOrEqual(host.clientWidth);
  });

  function setup() {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', [
      'listConvocatorias', 'listMaterias', 'listCarreras', 'listBloques', 'occupancy', 'listQuotaIncrements', 'addQuota',
      'updateBlock', 'createSchedule', 'updateSchedule',
    ]);
    service.listConvocatorias.and.returnValue(of([]));
    service.listMaterias.and.returnValue(of([]));
    service.listCarreras.and.returnValue(of([]));
    service.listBloques.and.returnValue(of([]));
    service.occupancy.and.returnValue(of({
      bloque_id: 1, cupo_inicial: 0, incrementos: 0, capacidad_efectiva: 0,
      ocupados: 0, disponibles: 0,
    }));
    service.listQuotaIncrements.and.returnValue(of([{
      id: 9, bloque_id: 1, cantidad: 2, fecha: '2027-01-01',
      actor_usuario_id: 1, idempotency_key: 'persisted', created_at: '',
    }]));
    service.addQuota.and.returnValue(of({
      id: 10, bloque_id: 1, cantidad: 3, fecha: '2027-01-01',
      actor_usuario_id: 1, idempotency_key: 'key', created_at: '',
    }));
    service.updateBlock.and.returnValue(of({
      id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana',
      cupo_inicial: 5, activo: true, horarios: [],
    }));
    service.createSchedule.and.returnValue(of({ id: 20, bloque_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' }));
    service.updateSchedule.and.returnValue(of({ id: 19, bloque_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' }));
    TestBed.configureTestingModule({ imports: [BloqueEditorComponent], providers: [provideHttpClient(),
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
  }

  function create() {
    setup();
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
    const key = component.quotaPayload('2027-01-01').idempotency_key;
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
    const payload = service.addQuota.calls.mostRecent().args[1];
    expect(payload.cantidad).toBe(3);
    expect(payload.fecha).toBe('2027-01-01');
    expect(payload.idempotency_key).toEqual(jasmine.any(String));
    expect(service.occupancy).toHaveBeenCalledWith(1);
    expect(component.history().length).toBe(1);
  });

  it('creates new schedules and patches persisted schedules when editing a block', () => {
    const component = create();
    const block = { id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] };
    component.editarBloque(block);
    component.subjects.set([
      { name: 'Nueva', materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' },
      { name: 'Existente', id: 19, bloque_id: 1, materia_id: 2, dia_semana: 2, hora_inicio: '10:00', hora_fin: '11:00' },
    ]);
    component.guardarBloque();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    expect(service.createSchedule).toHaveBeenCalledWith(1, jasmine.objectContaining({ materia_id: 1 }));
    expect(service.updateSchedule).toHaveBeenCalledWith(1, 19, jasmine.objectContaining({ dia_semana: 2 }));
  });

  it('rejects invalid subject edits before making schedule calls', () => {
    const component = create();
    const block = { id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] };
    component.editarBloque(block);
    component.subjects.set([{ name: 'Materia', id: 19, bloque_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' }]);
    component.editSubject(component.subjects()[0], '25:00', 'hora_inicio');
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    expect(service.updateSchedule).not.toHaveBeenCalled();
    expect(component.subjects()[0].hora_inicio).toBe('08:00');
  });

  it('patches materia_id for an existing subject and keeps it after reload', () => {
    const component = create();
    const block = { id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] };
    component.editarBloque(block);
    component.subjects.set([{ name: 'Materia', id: 19, bloque_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' }]);
    component.editSubject(component.subjects()[0], '2', 'materia_id');
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    expect(service.updateSchedule).toHaveBeenCalledWith(1, 19, { materia_id: 2 });
    expect(component.subjects()[0].materia_id).toBe(2);
  });

  it('loads persisted dated quota history when selecting a block', () => {
    const component = create();
    component.editarBloque({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] });
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    expect(service.listQuotaIncrements).toHaveBeenCalledWith(1);
    expect(component.history()[0].fecha).toBe('2027-01-01');
  });

  it('exposes the shared header, status badge, table and quota values', () => {
    setup();
    const fixture = TestBed.createComponent(BloqueEditorComponent);
    fixture.detectChanges();
    fixture.componentInstance.bloques.set([{
      id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana',
      cupo_inicial: 5, activo: true, horarios: [],
    }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('h1#blocks-title')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-responsive-table')).toBeTruthy();
  });

  it('keeps saving true until block and all schedule calls complete', () => {
    const component = create();
    const update = new Subject<any>();
    const schedule = new Subject<any>();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.updateBlock.and.returnValue(update);
    service.createSchedule.and.returnValue(schedule);
    component.selectedBlock.set({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] });
    component.form.patchValue({ convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true });
    component.subjects.set([{ name: 'Nueva', materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' }]);
    component.guardarBloque();
    expect(component.saving()).toBeTrue();
    update.next({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] });
    expect(component.saving()).toBeTrue();
    schedule.next({ id: 20, bloque_id: 1, materia_id: 1, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00' });
    expect(component.saving()).toBeFalse();
  });

  it('retains one key when the same quota submission is retried after failure', () => {
    const component = create();
    component.selectedBlock.set({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] });
    component.quotaForm.setValue({ cantidad: 2, fecha: '2027-01-02' });
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.addQuota.and.returnValue(throwError(() => ({ status: 409, error: { detail: 'reintento' } })));
    component.submitQuota();
    const firstKey = service.addQuota.calls.mostRecent().args[1].idempotency_key;
    component.submitQuota();
    expect(service.addQuota.calls.mostRecent().args[1].idempotency_key).toBe(firstKey);
  });

  it('does not apply an in-flight quota result to a newly selected block', () => {
    const component = create();
    const response = new Subject<any>();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.addQuota.and.returnValue(response);
    component.selectedBlock.set({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Primero', cupo_inicial: 5, activo: true, horarios: [] });
    component.quotaForm.setValue({ cantidad: 2, fecha: '2027-01-03' });
    component.submitQuota();
    component.selectedBlock.set({ id: 2, convocatoria_id: 1, carrera_id: 1, nombre: 'Segundo', cupo_inicial: 8, activo: true, horarios: [] });
    component.quotaForm.setValue({ cantidad: 7, fecha: '2027-02-03' });
    response.next({ id: 11, bloque_id: 1, cantidad: 2, fecha: '2027-01-03', actor_usuario_id: 1, idempotency_key: 'x', created_at: '' });
    expect(component.quotaForm.getRawValue()).toEqual({ cantidad: 7, fecha: '2027-02-03' });
    expect(component.success()).toBe('');
    expect(service.listQuotaIncrements).not.toHaveBeenCalled();
    expect(service.occupancy).not.toHaveBeenCalled();
  });

  it('does not expose catalog retry for secondary-load errors', () => {
    const component = create();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.occupancy.and.returnValue(throwError(() => new Error('fallo secundario')));
    component.editarBloque({ id: 1, convocatoria_id: 1, carrera_id: 1, nombre: 'Mañana', cupo_inicial: 5, activo: true, horarios: [] });
    const fixture = TestBed.createComponent(BloqueEditorComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-feedback-state')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
    expect(service.listConvocatorias).toHaveBeenCalledTimes(1);
  });

  it('retries all catalog operations only after an initial catalog failure', () => {
    setup();
    const service = TestBed.inject(AdminConvocatoriasService) as jasmine.SpyObj<AdminConvocatoriasService>;
    service.listConvocatorias.calls.reset();
    service.listMaterias.calls.reset();
    service.listCarreras.calls.reset();
    service.listBloques.calls.reset();
    service.listConvocatorias.and.returnValues(
      throwError(() => new Error('fallo inicial')),
      of([]),
    );
    const fixture = TestBed.createComponent(BloqueEditorComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('app-feedback-state button') as HTMLButtonElement).click();
    expect(service.listConvocatorias).toHaveBeenCalledTimes(2);
    expect(service.listMaterias).toHaveBeenCalledTimes(2);
    expect(service.listCarreras).toHaveBeenCalledTimes(2);
    expect(service.listBloques).toHaveBeenCalledTimes(2);
  });
});
