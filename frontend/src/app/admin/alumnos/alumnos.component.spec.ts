import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AlumnoFicha, AlumnoPage } from './admin-alumnos.service';
import { AlumnoFormComponent } from './alumno-form.component';
import { AdminAlumnosComponent } from './alumnos.component';
import { expectNarrowAdminPage } from '../operaciones/admin-page-viewport.helper.spec';


function token(rol: 'admin' | 'auditor' | 'superadmin'): string {
  const payload = btoa(JSON.stringify({ sub: `${rol}@face.unt.edu.ar`, rol }))
    .replace(/=+$/, '');
  return `x.${payload}.y`;
}

const ficha: AlumnoFicha = {
  id: 7,
  apellido: 'Pérez',
  nombres: 'Ana',
  dni: '30123456',
  fecha_nacimiento: '1990-01-01',
  email: 'ana@example.com',
  celular: '+5493815555555',
  domicilio: null,
  discapacidad: false,
  activo: true,
  solicitudes: [{
    id: 11, numero: 'FACE-2026-00011', estado: 'PENDIENTE_ALUMNO',
    tipo_ingresante: 'nuevo', convocatoria: '2026', anio: 2026,
    carrera: 'Contador Público', created_at: '2026-12-01T10:00:00',
  }],
  notificaciones: [{
    id: 3, solicitud_id: 11, evento: 'OBSERVADA', canal: 'email',
    destinatario: 'ana@example.com', estado: 'ENVIADA',
    asunto: 'Observaciones', created_at: '2026-12-02T10:00:00',
  }],
};

function pagina(items: AlumnoFicha[], page = 1, pages = 1): AlumnoPage {
  return { items, page, page_size: 25, total: items.length, pages: items.length ? pages : 0 };
}

function expectIconOnly(root: ParentNode) {
  const buttons = Array.from(
    root.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
  );
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    const label = button.getAttribute('aria-label');
    expect(button.textContent?.trim()).withContext('visible button text').toBe('');
    expect(label).withContext('accessible action name').toBeTruthy();
    expect(button.title).withContext(`tooltip for ${label}`).toBe(label ?? '');
    expect(button.querySelector('svg[aria-hidden="true"]'))
      .withContext(`hidden icon for ${label}`)
      .toBeTruthy();
  }
}


describe('AdminAlumnosComponent', () => {
  let fixture: ComponentFixture<AdminAlumnosComponent>;
  let http: HttpTestingController;

  async function crear(rol: 'admin' | 'auditor' | 'superadmin' = 'admin') {
    localStorage.setItem('face_token', token(rol));
    await TestBed.configureTestingModule({
      imports: [AdminAlumnosComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminAlumnosComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function crearSincrono(rol: 'admin' | 'auditor' | 'superadmin' = 'admin') {
    localStorage.setItem('face_token', token(rol));
    TestBed.configureTestingModule({
      imports: [AdminAlumnosComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AdminAlumnosComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function esperarListado(page = '1') {
    return http.expectOne(req =>
      req.url.endsWith('/alumnos')
      && req.params.get('page') === page
      && req.params.get('page_size') === '25'
    );
  }

  function botonAccesible(label: string): HTMLButtonElement {
    const button = fixture.nativeElement.querySelector(
      `button[aria-label="${label}"]`,
    ) as HTMLButtonElement | null;
    expect(button).withContext(`button ${label}`).toBeTruthy();
    return button!;
  }

  function abrirDetalleAlumno() {
    botonAccesible('Ver detalle de Pérez, Ana').click();
    fixture.detectChanges();
  }

  function abrirArchivosSolicitud(numero: string) {
    botonAccesible(`Ver archivos de solicitud ${numero}`).click();
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem('face_token');
    http.verify();
    TestBed.resetTestingModule();
  });

  it('carga automáticamente el padrón y muestra alumno, estado y acciones', async () => {
    await crear();
    const request = esperarListado();
    expect(request.request.params.get('estado')).toBe('todos');
    expect(request.request.params.has('q')).toBeFalse();
    request.flush(pagina([ficha]));
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Pérez, Ana');
    expect(texto).toContain('30123456');
    expect(texto).toContain('Activo');
    expect(fixture.nativeElement.querySelector('button[aria-label^="Editar "]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button[aria-label^="Desactivar "]')).toBeTruthy();
  });

  it('mantiene nombres accesibles y áreas táctiles de al menos 44px', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('app-icon-action-button button') as NodeListOf<HTMLButtonElement>;
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach(button => {
      expect(button.getAttribute('aria-label')).toBeTruthy();
      expect(button.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
      expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    });
  });

  it('contiene nombres largos, filtros y paginación en pantallas estrechas', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([{
      ...ficha, apellido: 'Apellido'.repeat(18), email: `${'correo'.repeat(18)}@example.com`,
    }], 1, 2));
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, {
      filters: 'form[role="search"]', table: 'table.tabla', pager: '.paginacion',
    });
  });

  it('búsqueda y filtro reinician la primera página', async () => {
    await crear();
    esperarListado().flush(pagina([ficha], 1, 3));
    fixture.detectChanges();

    const siguiente = fixture.nativeElement.querySelector(
      'button[aria-label="Página siguiente"]',
    ) as HTMLButtonElement;
    siguiente.click();
    fixture.detectChanges();
    esperarListado('2').flush(pagina([ficha], 2, 3));

    const q = fixture.nativeElement.querySelector(
      'input[formcontrolname="q"]',
    ) as HTMLInputElement;
    q.value = 'Pérez';
    q.dispatchEvent(new Event('input'));
    const estado = fixture.nativeElement.querySelector(
      'select[formcontrolname="estado"]',
    ) as HTMLSelectElement;
    estado.value = 'inactivos';
    estado.dispatchEvent(new Event('change'));
    fixture.nativeElement.querySelector('form[role="search"]')
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const filtrado = esperarListado('1');
    expect(filtrado.request.params.get('q')).toBe('Pérez');
    expect(filtrado.request.params.get('estado')).toBe('inactivos');
    filtrado.flush(pagina([]));
  });

  it('respeta Anterior y Siguiente según los metadatos', async () => {
    await crear();
    esperarListado().flush(pagina([ficha], 1, 2));
    fixture.detectChanges();
    const anterior = () => fixture.nativeElement.querySelector(
      'button[aria-label="Página anterior"]',
    ) as HTMLButtonElement;
    const siguiente = () => fixture.nativeElement.querySelector(
      'button[aria-label="Página siguiente"]',
    ) as HTMLButtonElement;
    expect(anterior().disabled).toBeTrue();
    expect(siguiente().disabled).toBeFalse();

    siguiente().click();
    fixture.detectChanges();
    esperarListado('2').flush(pagina([ficha], 2, 2));
    fixture.detectChanges();
    expect(anterior().disabled).toBeFalse();
    expect(siguiente().disabled).toBeTrue();
  });

  it('muestra un estado vacío sin exigir una búsqueda', async () => {
    await crear();
    esperarListado().flush(pagina([]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay alumnos para mostrar');
  });

  it('permite al admin crear y editar todos los datos', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();

    const nuevo = fixture.nativeElement.querySelector(
      'button[aria-label="Nuevo alumno"]',
    ) as HTMLButtonElement;
    nuevo.click();
    fixture.detectChanges();
    let formulario = fixture.debugElement.query(
      element => element.componentInstance instanceof AlumnoFormComponent,
    ).componentInstance as AlumnoFormComponent;
    formulario.form.setValue({
      apellido: 'Gómez', nombres: 'Laura', dni: '28999888',
      fecha_nacimiento: '', email: 'laura@example.com',
      celular: '', domicilio: '', discapacidad: false,
    });
    formulario.enviar();

    const alta = http.expectOne(req => req.url.endsWith('/alumnos') && req.method === 'POST');
    alta.flush({ ...ficha, id: 8, apellido: 'Gómez', nombres: 'Laura',
      dni: '28999888', email: 'laura@example.com', solicitudes: [], notificaciones: [] });
    esperarListado('1').flush(pagina([ficha]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Alumno creado.');

    const editar = fixture.nativeElement.querySelector(
      'button[aria-label="Editar Pérez, Ana"]',
    ) as HTMLButtonElement;
    editar.click();
    fixture.detectChanges();
    formulario = fixture.debugElement.query(
      element => element.componentInstance instanceof AlumnoFormComponent,
    ).componentInstance as AlumnoFormComponent;
    formulario.form.patchValue({ domicilio: 'Calle 2' });
    formulario.enviar();
    const patch = http.expectOne(req => req.url.endsWith('/alumnos/7') && req.method === 'PATCH');
    expect(patch.request.body.domicilio).toBe('Calle 2');
    patch.flush({ ...ficha, domicilio: 'Calle 2' });
    esperarListado('1').flush(pagina([{ ...ficha, domicilio: 'Calle 2' }]));
  });

  it('confirma desactivación y actualiza localmente el estado', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const desactivar = fixture.nativeElement.querySelector(
      'button[aria-label="Desactivar Pérez, Ana"]',
    ) as HTMLButtonElement;
    desactivar.click();
    fixture.detectChanges();
    expect(desactivar.disabled).toBeTrue();
    expect(desactivar.getAttribute('aria-busy')).toBe('true');
    expect(desactivar.title).toBe('Desactivar Pérez, Ana');

    const request = http.expectOne(req => req.url.endsWith('/alumnos/7/desactivar'));
    request.flush({ ...ficha, activo: false });
    const recarga = esperarListado('1');
    expect(recarga.request.params.get('estado')).toBe('todos');
    recarga.flush(pagina([{ ...ficha, activo: false }]));
    fixture.detectChanges();
    expect(window.confirm).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Inactivo');
    expect(fixture.nativeElement.querySelector(
      'button[aria-label="Reactivar Pérez, Ana"]',
    )).toBeTruthy();
  });

  it('oculta todas las mutaciones al auditor', async () => {
    await crear('auditor');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button[aria-label="Nuevo alumno"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('button[aria-label^="Editar "]')).toBeNull();
    expect(fixture.nativeElement.querySelector('button[aria-label^="Desactivar "]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-purge]')).toBeNull();
  });

  it('permite purgar solo al superadmin y hereda acciones de admin', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-purge]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button[aria-label="Nuevo alumno"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button[aria-label^="Editar "]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button[aria-label^="Desactivar "]')).toBeTruthy();
  });

  it('renderiza las acciones del padrón y el detalle con iconos accesibles', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();

    const detalle = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    )
      .find(button => button.getAttribute('aria-label') === 'Ver detalle de Pérez, Ana') as HTMLButtonElement;
    detalle.click();
    fixture.detectChanges();

    expectIconOnly(fixture.nativeElement);
    const names = Array.from(
      fixture.nativeElement.querySelectorAll('button[aria-label]') as NodeListOf<HTMLButtonElement>,
    ).map(button => button.getAttribute('aria-label'));
    expect(names).toContain('Nuevo alumno');
    expect(names).toContain('Buscar');
    expect(names).toContain('Página anterior');
    expect(names).toContain('Página siguiente');
    expect(names).toContain('Reenviar notificación de solicitud FACE-2026-00011');
    expect(names).toContain('Descargar constancia de solicitud FACE-2026-00011');
    expect(fixture.nativeElement.querySelector(
      'button[aria-label="Buscar"] svg',
    )?.getAttribute('data-icon')).toBe('search');
    expect(fixture.nativeElement.querySelector(
      'button[aria-label="Página anterior"] svg',
    )?.getAttribute('data-icon')).toBe('chevron-left');
    expect(detalle.getAttribute('aria-expanded')).toBe('true');
    expect(detalle.querySelector('svg')?.getAttribute('data-icon')).toBe('eye-off');
    expect(getComputedStyle(fixture.nativeElement.querySelector('.acciones')).flexWrap).toBe('wrap');
  });

  it('presenta el padrón con las estructuras visuales compartidas de administración', async () => {
    await crear('admin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    fixture.nativeElement.classList.add('admin-content');

    const paginaAdmin = fixture.nativeElement.querySelector('.admin-page') as HTMLElement;
    expect(paginaAdmin).toBeTruthy();
    if (!paginaAdmin) return;
    const tabla = paginaAdmin.querySelector('.admin-table-wrap') as HTMLElement;
    expect(paginaAdmin.querySelector('header.admin-page-header h1.admin-page-title')).toBeTruthy();
    expect(paginaAdmin.querySelector('app-page-header')).toBeTruthy();
    expect(paginaAdmin.querySelector('app-status-badge')).toBeTruthy();
    expect(paginaAdmin.querySelector('app-responsive-table')).toBeTruthy();
    expect(paginaAdmin.querySelector('form.admin-panel')).toBeTruthy();
    expect(tabla).toBeTruthy();
    if (!tabla) return;
    expect(tabla.querySelector('table.admin-table')).toBeTruthy();
    const tablaDatos = tabla.querySelector('table.admin-table') as HTMLElement;
    expect(tablaDatos.classList).toContain('admin-table--stacked');
    expect(getComputedStyle(tablaDatos).minWidth).toBe('0px');
    expect(getComputedStyle(tabla).overflowX).toBe('auto');
    const celda = tabla.querySelector('td') as HTMLTableCellElement;
    expect(getComputedStyle(celda).overflowWrap).toBe('anywhere');
  });

  it('oculta la acción de purga al admin regular', async () => {
    await crear('admin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-purge]')).toBeNull();
  });

  it('exige escribir el DNI exacto antes de enviar la purga', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-purge]').click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('no se puede deshacer');
    expectIconOnly(dialog);
    const confirm = dialog.querySelector(
      '[data-purge-confirm] button',
    ) as HTMLButtonElement;
    expect(confirm.getAttribute('aria-label')).toBe('Confirmar eliminación definitiva');
    expect(confirm.querySelector('svg')?.getAttribute('data-icon')).toBe('trash');
    expect(dialog.querySelector('button[aria-label="Cancelar purga"]')).toBeTruthy();
    const input = dialog.querySelector(
      'input[aria-label="Confirmación del DNI"]',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(confirm.disabled).toBeTrue();

    input.value = '30123457';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm.disabled).toBeTrue();
    http.expectNone(req => req.url.includes('/eliminacion'));

    input.value = ficha.dni;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm.disabled).toBeFalse();
    confirm.click();
    const request = http.expectOne(req =>
      req.url.endsWith('/admin/alumnos/7/eliminacion')
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ confirmacion_dni: ficha.dni });
    request.flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'PENDIENTE',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Purga pendiente');
    expect(fixture.nativeElement.textContent).toContain('Inactivo');
  });

  it('permite volver a consultar y cerrar el diálogo tras un error de comprobación', async () => {
    await crear('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    const opener = fixture.nativeElement.querySelector(
      '[data-purge] button',
    ) as HTMLButtonElement;
    const focusSpy = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
    opener.focus();
    focusSpy.calls.reset();
    opener.click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    const retry = dialog.querySelector(
      'button[aria-label="Volver a consultar purga"]',
    ) as HTMLButtonElement;
    const close = dialog.querySelector(
      'button[aria-label="Cerrar diálogo de purga"]',
    ) as HTMLButtonElement;
    expect(retry.querySelector('svg')?.getAttribute('data-icon')).toBe('retry');
    expect(close.querySelector('svg')?.getAttribute('data-icon')).toBe('close');

    retry.click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(dialog.querySelector('input[aria-label="Confirmación del DNI"]')).toBeTruthy();

    (dialog.querySelector('button[aria-label="Cancelar purga"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(focusSpy.calls.mostRecent().object).toBe(opener);
  });

  it('polls hasta completar, elimina la ficha y detiene las consultas', fakeAsync(() => {
    crearSincrono('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    const verDetalle = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de Pérez, Ana"]',
    ) as HTMLButtonElement;
    verDetalle.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.detalleAbierto()).toBe(7);
    fixture.nativeElement.querySelector('[data-purge]').click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    const input = dialog.querySelector(
      'input[aria-label="Confirmación del DNI"]',
    ) as HTMLInputElement;
    input.value = ficha.dni;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (dialog.querySelector('[data-purge-confirm] button') as HTMLButtonElement).click();
    http.expectOne(req => req.url.endsWith('/admin/alumnos/7/eliminacion'))
      .flush({
        operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
        estado: 'PENDIENTE',
      });

    tick(2000);
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'COMPLETADA',
      intentos: 1,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:02Z',
      completed_at: '2026-12-10T10:00:02Z',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Purga completada');
    expect(fixture.nativeElement.textContent).not.toContain('Pérez, Ana');
    expect(fixture.componentInstance.detalleAbierto()).toBeNull();

    tick(6000);
    http.expectNone(req => req.url.includes('/eliminaciones/'));
  }));

  it('mantiene alumno inactivo y permite reintentar solo la operación reintentable', fakeAsync(() => {
    crearSincrono('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-purge]').click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    const input = dialog.querySelector(
      'input[aria-label="Confirmación del DNI"]',
    ) as HTMLInputElement;
    input.value = ficha.dni;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (dialog.querySelector('[data-purge-confirm] button') as HTMLButtonElement).click();
    http.expectOne(req => req.url.endsWith('/admin/alumnos/7/eliminacion'))
      .flush({
        operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
        estado: 'PENDIENTE',
      });

    tick(2000);
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'REINTENTABLE',
      intentos: 1,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:02Z',
      completed_at: null,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('permanece inactivo');
    expect(fixture.nativeElement.querySelector(
      '[data-purge-retry] button[aria-label="Reintentar purga"]',
    )).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Inactivo');
    tick(6000);
    http.expectNone(req => req.url.includes('/eliminaciones/'));

    const retry = fixture.nativeElement.querySelector(
      '[data-purge-retry] button',
    ) as HTMLButtonElement;
    retry.click();
    fixture.detectChanges();
    expect(retry.disabled).toBeTrue();
    expect(retry.getAttribute('aria-busy')).toBe('true');
    const request = http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26/reintentar',
    ));
    expect(request.request.method).toBe('POST');
    request.flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'PENDIENTE',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Purga pendiente');
    tick(2000);
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'COMPLETADA',
      intentos: 2,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:04Z',
      completed_at: '2026-12-10T10:00:04Z',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Pérez, Ana');
  }));

  it('recupera y reintenta una operación activa al volver a abrir la ficha', fakeAsync(() => {
    crearSincrono('superadmin');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-purge]').click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/7/eliminacion-activa',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'REINTENTABLE',
    });
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(dialog.querySelector('[data-purge-dni]')).toBeNull();
    expect(dialog.textContent).toContain('permanece inactivo');
    const retry = dialog.querySelector('[data-purge-retry] button') as HTMLButtonElement;
    retry.click();
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26/reintentar',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'PENDIENTE',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Purga pendiente');

    tick(2000);
    http.expectOne(req => req.url.endsWith(
      '/admin/alumnos/eliminaciones/5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
    )).flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'COMPLETADA',
      intentos: 3,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:06Z',
      completed_at: '2026-12-10T10:00:06Z',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Pérez, Ana');
  }));

  it('expande la ficha y conserva solicitudes, notificaciones y reenvío', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const ver = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de Pérez, Ana"]',
    ) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('FACE-2026-00011');
    expect(fixture.nativeElement.textContent).toContain('OBSERVADA');

    const reenviar = fixture.nativeElement.querySelector(
      'button[aria-label="Reenviar notificación de solicitud FACE-2026-00011"]',
    ) as HTMLButtonElement;
    reenviar.click();
    fixture.detectChanges();
    expect(reenviar.disabled).toBeTrue();
    expect(reenviar.getAttribute('aria-busy')).toBe('true');
    const post = http.expectOne(req =>
      req.url.endsWith('/solicitudes/11/notificaciones/reenviar')
    );
    post.flush({ id: 9, destinatario: 'ana@example.com', estado: 'PENDIENTE' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Correo reenviado a ana@example.com.');

    const constancia = fixture.nativeElement.querySelector(
      'button[aria-label="Descargar constancia de solicitud FACE-2026-00011"]',
    ) as HTMLButtonElement;
    constancia.click();
    http.expectOne(req => req.url.endsWith('/solicitudes/11/constancia'))
      .flush(new Blob(), { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'La constancia se habilita cuando la documentación está aprobada.',
    );
  });

  it('explica cuando no existe una notificación previa para reenviar', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const ver = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de Pérez, Ana"]',
    ) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();

    const reenviar = fixture.nativeElement.querySelector(
      'button[aria-label="Reenviar notificación de solicitud FACE-2026-00011"]',
    ) as HTMLButtonElement;
    reenviar.click();
    http.expectOne(req => req.url.endsWith('/solicitudes/11/notificaciones/reenviar'))
      .flush(
        { detail: 'no hay una notificación previa de ese evento para reenviar' },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'No hay un correo previo de ese evento para reenviar.',
    );
  });

  it('identifica cuando la API desplegada no reconoce la ruta de reenvío', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const ver = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de Pérez, Ana"]',
    ) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();
    const reenviar = fixture.nativeElement.querySelector(
      'button[aria-label="Reenviar notificación de solicitud FACE-2026-00011"]',
    ) as HTMLButtonElement;
    reenviar.click();
    http.expectOne(req => req.url.endsWith('/solicitudes/11/notificaciones/reenviar'))
      .flush({ detail: 'Not Found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'La API no reconoce el endpoint de reenvío.',
    );
  });

  it('muestra errores de duplicado y de carga', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    const editar = fixture.nativeElement.querySelector(
      'button[aria-label="Editar Pérez, Ana"]',
    ) as HTMLButtonElement;
    editar.click();
    fixture.detectChanges();
    const formulario = fixture.debugElement.query(
      element => element.componentInstance instanceof AlumnoFormComponent,
    ).componentInstance as AlumnoFormComponent;
    formulario.enviar();
    http.expectOne(req => req.url.endsWith('/alumnos/7'))
      .flush({ detail: 'duplicado' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('correo o DNI');

    const buscar = fixture.nativeElement.querySelector('form[role="search"]');
    buscar.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    esperarListado().flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar el padrón');
  });

  it('muestra y previsualiza los archivos vigentes de cada solicitud', async () => {
    await crear();
    const segundaSolicitud = {
      ...ficha.solicitudes[0],
      id: 12,
      numero: 'FACE-2026-00012',
      carrera: 'Abogacía',
    };
    esperarListado().flush(pagina([{
      ...ficha,
      solicitudes: [...ficha.solicitudes, segundaSolicitud],
    }]));
    fixture.detectChanges();
    abrirDetalleAlumno();

    abrirArchivosSolicitud('FACE-2026-00011');
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([{
        documento_id: 21,
        tipo_documento_id: 1,
        tipo_nombre: 'DNI',
        orden: 1,
        version: 2,
        estado: 'APROBADO',
        object_key: 'privado/dni.pdf',
        observaciones: [],
      }]);
    fixture.detectChanges();

    const archivosPrimera = fixture.nativeElement.querySelector(
      'section[aria-label="Archivos de solicitud FACE-2026-00011"]',
    ) as HTMLElement;
    expect(archivosPrimera.textContent).toContain('DNI');
    expect(archivosPrimera.textContent).toContain('Archivo 1');
    expect(archivosPrimera.textContent).toContain('v2');
    expect(archivosPrimera.textContent).not.toContain('privado/dni.pdf');
    expectIconOnly(archivosPrimera);

    spyOn(URL, 'createObjectURL').and.returnValue('blob:documento-21');
    const revoke = spyOn(URL, 'revokeObjectURL');
    botonAccesible('Ver archivo DNI de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/21/archivo'))
      .flush(new Blob(['pdf'], { type: 'application/pdf' }));
    fixture.detectChanges();
    expect(archivosPrimera.querySelector('iframe[title="Vista previa del documento 21"]'))
      .toBeTruthy();

    botonAccesible('Cerrar vista previa del archivo DNI de solicitud FACE-2026-00011, archivo 1')
      .click();
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:documento-21');

    abrirArchivosSolicitud('FACE-2026-00012');
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/12/documentos'))
      .flush([{
        documento_id: 22,
        tipo_documento_id: 2,
        tipo_nombre: 'Certificado',
        orden: 1,
        version: 1,
        estado: 'EN_REVISION',
        object_key: 'privado/certificado.pdf',
        observaciones: [],
      }]);
    fixture.detectChanges();
    const archivosSegunda = fixture.nativeElement.querySelector(
      'section[aria-label="Archivos de solicitud FACE-2026-00012"]',
    ) as HTMLElement;
    expect(archivosSegunda.textContent).toContain('Certificado');
    expect(archivosSegunda.textContent).not.toContain('DNI · Archivo 1');
  });

  it('muestra un estado vacío cuando la solicitud no tiene documentos', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    abrirDetalleAlumno();
    abrirArchivosSolicitud('FACE-2026-00011');

    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([]);
    fixture.detectChanges();

    const archivos = fixture.nativeElement.querySelector(
      'section[aria-label="Archivos de solicitud FACE-2026-00011"]',
    ) as HTMLElement;
    expect(archivos.textContent).toContain('No hay archivos subidos para esta solicitud.');
  });

  it('permite reintentar cuando falla la carga de documentos', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    abrirDetalleAlumno();
    abrirArchivosSolicitud('FACE-2026-00011');

    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No se pudieron cargar los archivos de la solicitud.',
    );

    botonAccesible('Reintentar carga de archivos de solicitud FACE-2026-00011').click();
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No hay archivos subidos para esta solicitud.',
    );
  });

  it('muestra un error si el archivo no está disponible', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    abrirDetalleAlumno();
    abrirArchivosSolicitud('FACE-2026-00011');
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([{
        documento_id: 21,
        tipo_documento_id: 1,
        tipo_nombre: 'DNI',
        orden: 1,
        version: 1,
        estado: 'APROBADO',
        object_key: 'privado/dni.pdf',
        observaciones: [],
      }]);
    fixture.detectChanges();

    botonAccesible('Ver archivo DNI de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/21/archivo'))
      .flush(new Blob(), { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('El archivo validado no está disponible.');
    expect(fixture.nativeElement.querySelector('iframe, img[alt^="Vista previa"]')).toBeNull();
  });

  it('previsualiza imágenes y rechaza formatos no compatibles', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    abrirDetalleAlumno();
    abrirArchivosSolicitud('FACE-2026-00011');
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([
        {
          documento_id: 21,
          tipo_documento_id: 1,
          tipo_nombre: 'Foto',
          orden: 1,
          version: 1,
          estado: 'APROBADO',
          object_key: 'privado/foto.png',
          observaciones: [],
        },
        {
          documento_id: 22,
          tipo_documento_id: 2,
          tipo_nombre: 'Adjunto',
          orden: 1,
          version: 1,
          estado: 'APROBADO',
          object_key: 'privado/adjunto.txt',
          observaciones: [],
        },
      ]);
    fixture.detectChanges();
    spyOn(URL, 'createObjectURL').and.returnValues('blob:foto', 'blob:adjunto');

    botonAccesible('Ver archivo Foto de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/21/archivo'))
      .flush(new Blob(['png'], { type: 'image/png' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img[alt="Vista previa del documento 21"]'))
      .toBeTruthy();

    botonAccesible('Ver archivo Adjunto de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/22/archivo'))
      .flush(new Blob(['texto'], { type: 'text/plain' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Este formato no admite vista previa.');
    expect(fixture.nativeElement.querySelector('iframe, img[alt^="Vista previa"]')).toBeNull();
  });

  it('libera las URL temporales al cambiar de documento y destruir la vista', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    abrirDetalleAlumno();
    abrirArchivosSolicitud('FACE-2026-00011');
    http.expectOne(req => req.url.endsWith('/auditorias/solicitudes/11/documentos'))
      .flush([
        {
          documento_id: 21,
          tipo_documento_id: 1,
          tipo_nombre: 'DNI',
          orden: 1,
          version: 1,
          estado: 'APROBADO',
          object_key: 'privado/dni.pdf',
          observaciones: [],
        },
        {
          documento_id: 22,
          tipo_documento_id: 2,
          tipo_nombre: 'Certificado',
          orden: 1,
          version: 1,
          estado: 'APROBADO',
          object_key: 'privado/certificado.pdf',
          observaciones: [],
        },
      ]);
    fixture.detectChanges();
    spyOn(URL, 'createObjectURL').and.returnValues('blob:primero', 'blob:segundo');
    const revoke = spyOn(URL, 'revokeObjectURL');

    botonAccesible('Ver archivo DNI de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/21/archivo'))
      .flush(new Blob(['pdf 1'], { type: 'application/pdf' }));
    fixture.detectChanges();

    botonAccesible('Ver archivo Certificado de solicitud FACE-2026-00011, archivo 1').click();
    http.expectOne(req => req.url.endsWith('/documentos/22/archivo'))
      .flush(new Blob(['pdf 2'], { type: 'application/pdf' }));
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:primero');

    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:segundo');
  });
});
