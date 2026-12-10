import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AlumnoFicha, AlumnoPage } from './admin-alumnos.service';
import { AlumnoFormComponent } from './alumno-form.component';
import { AdminAlumnosComponent } from './alumnos.component';


function token(rol: 'admin' | 'auditor'): string {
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


describe('AdminAlumnosComponent', () => {
  let fixture: ComponentFixture<AdminAlumnosComponent>;
  let http: HttpTestingController;

  async function crear(rol: 'admin' | 'auditor' = 'admin') {
    localStorage.setItem('face_token', token(rol));
    await TestBed.configureTestingModule({
      imports: [AdminAlumnosComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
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
    expect(texto).toContain('Editar');
    expect(texto).toContain('Desactivar');
  });

  it('búsqueda y filtro reinician la primera página', async () => {
    await crear();
    esperarListado().flush(pagina([ficha], 1, 3));
    fixture.detectChanges();

    const siguiente = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((button: any) => button.textContent.includes('Siguiente')) as HTMLButtonElement;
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
    const botones = () => Array.from(fixture.nativeElement.querySelectorAll('button'));
    const anterior = botones().find((b: any) => b.textContent.includes('Anterior')) as HTMLButtonElement;
    const siguiente = botones().find((b: any) => b.textContent.includes('Siguiente')) as HTMLButtonElement;
    expect(anterior.disabled).toBeTrue();
    expect(siguiente.disabled).toBeFalse();

    siguiente.click();
    fixture.detectChanges();
    esperarListado('2').flush(pagina([ficha], 2, 2));
    fixture.detectChanges();
    const anteriorPagina2 = botones().find(
      (b: any) => b.textContent.includes('Anterior'),
    ) as HTMLButtonElement;
    const siguientePagina2 = botones().find(
      (b: any) => b.textContent.includes('Siguiente'),
    ) as HTMLButtonElement;
    expect(anteriorPagina2.disabled).toBeFalse();
    expect(siguientePagina2.disabled).toBeTrue();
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

    const nuevo = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Nuevo alumno')) as HTMLButtonElement;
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

    const editar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Editar') as HTMLButtonElement;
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

    const desactivar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Desactivar') as HTMLButtonElement;
    desactivar.click();
    fixture.detectChanges();

    const request = http.expectOne(req => req.url.endsWith('/alumnos/7/desactivar'));
    request.flush({ ...ficha, activo: false });
    const recarga = esperarListado('1');
    expect(recarga.request.params.get('estado')).toBe('todos');
    recarga.flush(pagina([{ ...ficha, activo: false }]));
    fixture.detectChanges();
    expect(window.confirm).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Inactivo');
    expect(fixture.nativeElement.textContent).toContain('Reactivar');
  });

  it('oculta todas las mutaciones al auditor', async () => {
    await crear('auditor');
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).not.toContain('Nuevo alumno');
    expect(texto).not.toContain('Editar');
    expect(texto).not.toContain('Desactivar');
  });

  it('expande la ficha y conserva solicitudes, notificaciones y reenvío', async () => {
    await crear();
    esperarListado().flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const ver = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Ver detalle')) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('FACE-2026-00011');
    expect(fixture.nativeElement.textContent).toContain('OBSERVADA');

    const reenviar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Reenviar') as HTMLButtonElement;
    reenviar.click();
    const post = http.expectOne(req =>
      req.url.endsWith('/solicitudes/11/notificaciones/reenviar')
    );
    post.flush({ id: 9, destinatario: 'ana@example.com', estado: 'PENDIENTE' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Correo reenviado a ana@example.com.');

    const constancia = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Constancia') as HTMLButtonElement;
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

    const ver = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Ver detalle')) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();

    const reenviar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Reenviar') as HTMLButtonElement;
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

    const ver = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Ver detalle')) as HTMLButtonElement;
    ver.click();
    fixture.detectChanges();
    const reenviar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Reenviar') as HTMLButtonElement;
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
    const editar = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Editar') as HTMLButtonElement;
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
});
