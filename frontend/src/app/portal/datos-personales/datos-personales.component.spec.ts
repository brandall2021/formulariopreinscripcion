import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DatosPersonalesComponent } from './datos-personales.component';
import { SolicitudService } from '../solicitud.service';

describe('DatosPersonalesComponent', () => {
  let fixture: ComponentFixture<DatosPersonalesComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatosPersonalesComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(DatosPersonalesComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/catalogos/convocatoria-activa')).flush({
      id: 3, nombre: 'Ingreso 2026', anio: 2026, activa: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/carreras')).flush([
      { id: 1, nombre: 'Sistemas', codigo: 'SIS', activa: true },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('envía únicamente bloque_id al seleccionar un bloque', () => {
    const service = TestBed.inject(SolicitudService);
    service.selectBlock(12, 8).subscribe();
    const req = http.expectOne(r => r.url.endsWith('/solicitudes/12/bloque'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ bloque_id: 8 });
    req.flush({ id: 12, estado: 'BORRADOR', version: 2 });
  });

  it('muestra la convocatoria activa como información y no como selector', () => {
    expect(fixture.nativeElement.textContent).toContain('Ingreso 2026');
    expect(fixture.nativeElement.querySelector('#convocatoria')).toBeNull();
    expect(fixture.nativeElement.querySelector('select[formControlName="convocatoria_id"]')).toBeNull();
  });

  it('mapea cierre o ausencia de convocatoria y autenticación a mensajes accesibles', () => {
    const component = fixture.componentInstance;
    expect(component.mensajeErrorCatalogo(404)).toContain('No hay una convocatoria activa');
    expect(component.mensajeErrorCatalogo(401)).toContain('sesión venció');
  });

  it('anuncia los errores de campos del formulario', () => {
    const component = fixture.componentInstance;
    component.form.controls.apellido.markAsTouched();
    component.form.controls.nombres.markAsTouched();
    fixture.detectChanges();

    const alerts = fixture.nativeElement.querySelectorAll('[role="alert"]');
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(fixture.nativeElement.textContent).toContain('Ingresá tu apellido.');
  });

  it('carga bloques al elegir carrera y muestra sus horarios', () => {
    const carrera = fixture.nativeElement.querySelector('#carrera') as HTMLSelectElement;
    carrera.value = '1';
    carrera.dispatchEvent(new Event('change'));
    const req = http.expectOne(r => r.url.endsWith('/catalogos/bloques') && r.params.get('carrera_id') === '1');
    req.flush([{
      id: 8, nombre: 'Bloque mañana', disponibles: 4, materias: [
        { nombre: 'Álgebra', dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00' },
      ],
    }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bloque mañana');
    expect(fixture.nativeElement.textContent).toContain('4 cupos disponibles');
    expect(fixture.nativeElement.textContent).toContain('Álgebra');
  });

  it('recupera el borrador del flujo actual antes de permitir reemplazar el bloque', () => {
    localStorage.setItem('solicitudId', '77');
    const loadedFixture = TestBed.createComponent(DatosPersonalesComponent);
    const component = loadedFixture.componentInstance;
    loadedFixture.detectChanges();
    expect(component.solicitudLoading).toBeTrue();
    http.expectOne(r => r.url.endsWith('/catalogos/convocatoria-activa')).flush({
      id: 3, nombre: 'Ingreso 2026', anio: 2026, activa: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/carreras')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/77')).flush({
      id: 77, numero: null, estado: 'BORRADOR', carrera_id: 1, bloque_id: 8,
      apellido: 'Gómez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Calle 1',
      discapacidad: true, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    const blocks = http.expectOne(r => r.url.endsWith('/catalogos/bloques'));
    blocks.flush([{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }]);
    loadedFixture.detectChanges();
    expect(component.solicitudExistente?.id).toBe(77);
    expect(component.bloqueId).toBe(8);
    expect(component.solicitudLoading).toBeFalse();
    expect(component.form.getRawValue()).toEqual(jasmine.objectContaining({
      apellido: 'Gómez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Calle 1',
      discapacidad: true, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    }));
    localStorage.removeItem('solicitudId');
  });

  it('el formulario empieza inválido y se habilita con los datos obligatorios', () => {
    const component = fixture.componentInstance;
    expect(component.form.valid).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Apellido (obligatorio)');
    expect(fixture.nativeElement.textContent).toContain('Celular (obligatorio)');
    expect(fixture.nativeElement.textContent).toContain('(obligatorio) Declaro');
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456',
      email: 'ana@example.com', celular: '+5493815555555',
      fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900', discapacidad: false,
       carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: false,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    expect(component.form.valid).toBeFalse();
    component.form.controls.acepta_declaracion.setValue(true);
    expect(component.form.valid).toBeTrue();
    component.form.controls.carrera_id.setValue(0);
    expect(component.form.controls.carrera_id.invalid).toBeTrue();
  });

  it('protege una solicitud confirmada contra el reemplazo de bloque', () => {
    const component = fixture.componentInstance;
    component.solicitudExistente = { id: 12, numero: null, estado: 'RECIBIDA', carrera_id: 1 };
    component.blocks = [{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900',
      discapacidad: false, carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    fixture.detectChanges();
    expect(component.puedeEditarBloque).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('no se puede cambiar el bloque');
    expect(fixture.nativeElement.querySelector('input[type="radio"]').disabled).toBeTrue();
    component.guardar();
    expect(component.loading).toBeFalse();
    expect(component.error).toContain('no se puede cambiar');
  });

  it('reemplaza el bloque de una solicitud en borrador sin crear otra solicitud', () => {
    const component = fixture.componentInstance;
    component.solicitudExistente = { id: 12, numero: null, estado: 'BORRADOR', carrera_id: 1, bloque_id: 7 };
    component.blocks = [{ id: 8, nombre: 'Bloque nuevo', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    const navigate = spyOn((component as any).router, 'navigate').and.returnValue(Promise.resolve(true));
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900',
      discapacidad: false, carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    component.blocks = [{ id: 8, nombre: 'Bloque nuevo', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.guardar();
    const update = http.expectOne(r => r.url.endsWith('/solicitudes'));
    expect(update.request.method).toBe('POST');
    expect(update.request.body).toEqual(jasmine.objectContaining({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', celular: '+5493815555555',
    }));
    update.flush({ id: 12, estado: 'BORRADOR', version: 3 });
    const req = http.expectOne(r => r.url.endsWith('/solicitudes/12/bloque'));
    expect(req.request.body).toEqual({ bloque_id: 8 });
    req.flush({ id: 12, estado: 'BORRADOR', version: 4 });
    expect(component.loading).toBeFalse();
    expect(component.saved).toBeTrue();
    expect(navigate).toHaveBeenCalledWith(['/portal/documentos', 12]);
  });

  it('bloquea crear si no puede recuperar la solicitud existente', () => {
    const component = fixture.componentInstance;
    const crear = spyOn((component as any).service, 'crear').and.callThrough();
    component.cargarSolicitudExistente(88);
    expect(component.solicitudLoading).toBeTrue();
    http.expectOne(r => r.url.endsWith('/solicitudes/88'))
      .flush({ detail: 'error' }, { status: 500, statusText: 'Server Error' });
    expect(component.solicitudLoading).toBeFalse();
    expect(component.solicitudLoadError).toContain('No pudimos recuperar');
    component.guardar();
    expect(crear).not.toHaveBeenCalled();
  });

  it('mantiene el manejo de sesión para un fallo auth al recuperar la solicitud', () => {
    const component = fixture.componentInstance;
    component.cargarSolicitudExistente(89);
    http.expectOne(r => r.url.endsWith('/solicitudes/89'))
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(component.catalogosError).toContain('sesión venció');
    expect(component.solicitudLoadError).toBe('');
  });

  it('muestra un mensaje útil cuando el bloque se queda sin cupo', () => {
    const component = fixture.componentInstance;
    component.solicitudExistente = { id: 12, numero: null, estado: 'BORRADOR', carrera_id: 1 };
    component.blocks = [{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900',
      discapacidad: false, carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    component.blocks = [{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.guardar();
    http.expectOne(r => r.url.endsWith('/solicitudes')).flush({ id: 12, estado: 'BORRADOR', version: 1 });
    http.expectOne(r => r.url.endsWith('/solicitudes/12/bloque'))
      .flush({ detail: 'El bloque está completo.' }, { status: 409, statusText: 'Conflict' });
    expect(component.loading).toBeFalse();
    expect(component.error).toContain('completo');
  });

  it('mapea auth y validación al reemplazar un bloque', () => {
    const component = fixture.componentInstance;
    component.solicitudExistente = { id: 12, numero: null, estado: 'BORRADOR', carrera_id: 1 };
    component.blocks = [{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900',
      discapacidad: false, carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    component.blocks = [{ id: 8, nombre: 'Bloque', disponibles: 1, materias: [] }];
    component.bloqueId = 8;
    component.guardar();
    http.expectOne(r => r.url.endsWith('/solicitudes')).flush({ id: 12, estado: 'BORRADOR', version: 1 });
    http.expectOne(r => r.url.endsWith('/solicitudes/12/bloque'))
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(component.error).toContain('sesión venció');
    component.guardar();
    http.expectOne(r => r.url.endsWith('/solicitudes')).flush({ id: 12, estado: 'BORRADOR', version: 1 });
    http.expectOne(r => r.url.endsWith('/solicitudes/12/bloque'))
      .flush({}, { status: 422, statusText: 'Unprocessable Entity' });
    expect(component.error).toContain('Revisá el bloque');
  });

  it('mapea errores de autenticación y validación al guardar', () => {
    const component = fixture.componentInstance;
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456', email: 'ana@example.com',
      celular: '+5493815555555', fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900',
      discapacidad: false, carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    component.guardar();
    http.expectOne(r => r.url.endsWith('/solicitudes')).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(component.error).toContain('sesión venció');
    component.guardar();
    http.expectOne(r => r.url.endsWith('/solicitudes')).flush({}, { status: 422, statusText: 'Unprocessable Entity' });
    expect(component.error).toContain('Revisá');
  });
});
