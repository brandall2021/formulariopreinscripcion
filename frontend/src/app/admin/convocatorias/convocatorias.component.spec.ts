import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AdminConvocatoriasService, Convocatoria } from './admin-convocatorias.service';
import { ConvocatoriasComponent } from './convocatorias.component';
import { expectNarrowAdminPage } from '../operaciones/admin-page-viewport.helper.spec';

describe('ConvocatoriasComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('contains the results in a scrollable table and exposes the action column at narrow viewports', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([
      { id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: '2027-01-01', fecha_cierre: '2027-02-01', activa: true },
    ]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      provideHttpClient(), { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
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

  it('keeps the form fields and table actions usable in a narrow admin page', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([
      { id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: null, fecha_cierre: null, activa: true },
      { id: 2, nombre: 'Otra', anio: 2026, fecha_apertura: null, fecha_cierre: null, activa: false },
    ]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display:block;width:390px';
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const fields = host.querySelector('.form-fields') as HTMLElement;
    expect(fields).toBeTruthy();
    expect(getComputedStyle(fields).display).toBe('grid');
    expect(host.textContent).toContain('Activa');
    expect(host.textContent).toContain('Inactiva');
    expect(host.querySelector('a[href="/admin/bloques"]')).toBeTruthy();
    expect(host.scrollWidth).withContext(Array.from(host.querySelectorAll('*'))
      .filter(el => el.getBoundingClientRect().right > host.getBoundingClientRect().right)
      .map(el => `${el.tagName}.${el.className}`).join(', ')).toBeLessThanOrEqual(host.clientWidth);
    (host.querySelector('tbody button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.textContent).toContain('Editar convocatoria');
    expect(host.querySelector('button.button-ghost')).toBeTruthy();
  });

  it('loads convocatorias and confirms before activation', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService',
      ['listConvocatorias', 'activateConvocatoria', 'deactivateConvocatoria']);
    service.listConvocatorias.and.returnValue(of([
      { id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: null, fecha_cierre: null, activa: false },
      { id: 2, nombre: 'Otra', anio: 2026, fecha_apertura: null, fecha_cierre: null, activa: true },
    ]));
    service.activateConvocatoria.and.returnValue(of({} as Convocatoria));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.convocatorias().length).toBe(2);
    spyOn(window, 'confirm').and.returnValue(false);
    component.activar(component.convocatorias()[0]);
    expect(service.activateConvocatoria).not.toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalled();
  });

  it('uses shared page and status presentation primitives', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([
      { id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: null, fecha_cierre: null, activa: true },
    ]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('h1#conv-title')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-responsive-table')).toBeTruthy();
  });

  it('keeps the empty table hidden until the initial request finishes', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    const response = new Subject<Convocatoria[]>();
    service.listConvocatorias.and.returnValue(response);
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.loading()).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('No hay convocatorias.');
    response.next([]);
    fixture.detectChanges();
    expect(fixture.componentInstance.loading()).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('No hay convocatorias.');
  });

  it('edits dates and sends an update payload', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService',
      ['listConvocatorias', 'updateConvocatoria']);
    const item = { id: 4, nombre: 'Ingreso', anio: 2027, fecha_apertura: '2027-01-01', fecha_cierre: null, activa: false };
    service.listConvocatorias.and.returnValue(of([item]));
    service.updateConvocatoria.and.returnValue(of(item));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const component = TestBed.createComponent(ConvocatoriasComponent).componentInstance;
    component.editar(item);
    component.form.patchValue({ nombre: 'Ingreso extendido', fecha_cierre: '2027-02-01' });
    component.guardar();
    expect(service.updateConvocatoria).toHaveBeenCalledWith(4, jasmine.objectContaining({
      nombre: 'Ingreso extendido', fecha_apertura: '2027-01-01', fecha_cierre: '2027-02-01',
    }));
  });

  it('maps API errors to a visible message', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService',
      ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const component = TestBed.createComponent(ConvocatoriasComponent).componentInstance;
    component.mensajeError({ status: 409, error: { detail: 'Existe una relación histórica' } });
    expect(component.error()).toContain('Existe una relación histórica');
  });

  it('retries the failed initial load from the error feedback', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValues(
      throwError(() => new Error('fallo inicial')),
      of([{ id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: null, fecha_cierre: null, activa: true }]),
    );
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('app-feedback-state button') as HTMLButtonElement).click();
    expect(service.listConvocatorias).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.convocatorias()).toHaveSize(1);
  });

  it('does not expose initial-load retry for mutation errors', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService',
      ['listConvocatorias', 'activateConvocatoria']);
    service.listConvocatorias.and.returnValue(of([
      { id: 1, nombre: 'Ingreso', anio: 2027, fecha_apertura: null, fecha_cierre: null, activa: false },
    ]));
    service.activateConvocatoria.and.returnValue(throwError(() => new Error('fallo al activar')));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);
    fixture.componentInstance.activar(fixture.componentInstance.convocatorias()[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-feedback-state')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
    expect(service.listConvocatorias).toHaveBeenCalledTimes(1);
  });

  it('shows required text on required form fields', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nombre (obligatorio)');
    expect(fixture.nativeElement.textContent).toContain('Año (obligatorio)');
  });

  it('ofrece acceso visible para administrar bloques y materias', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a[href="/admin/bloques"]') as HTMLAnchorElement;
    expect(link).toBeTruthy();
    expect(link.textContent).toContain('Administrar bloques y materias');
  });

  it('muestra la acción de bloques con contraste sobre el contenido administrativo', () => {
    const service = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listConvocatorias']);
    service.listConvocatorias.and.returnValue(of([]));
    TestBed.configureTestingModule({ imports: [ConvocatoriasComponent], providers: [
      { provide: AdminConvocatoriasService, useValue: service },
    ]});
    const fixture = TestBed.createComponent(ConvocatoriasComponent);
    fixture.nativeElement.classList.add('admin-content');
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a[href="/admin/bloques"]') as HTMLAnchorElement;
    expect(link.textContent).toContain('Administrar bloques y materias');
    const style = getComputedStyle(link);
    expect(style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(style.color).toBe('rgb(31, 55, 99)');
    expect(style.borderTopWidth).toBe('1px');
    expect(style.borderTopStyle).toBe('solid');
    expect(style.borderTopColor).toBe('rgb(31, 55, 99)');
  });
});
