import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  AdminAlumnosService,
  AlumnoInput,
  AlumnoPage,
  PurgaAceptada,
  PurgaStatus,
} from './admin-alumnos.service';


describe('AdminAlumnosService', () => {
  let service: AdminAlumnosService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminAlumnosService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista alumnos con búsqueda, estado y paginación', () => {
    let resultado: AlumnoPage | undefined;
    service.listar({ q: 'Pérez', estado: 'inactivos', page: 2, page_size: 25 })
      .subscribe(value => resultado = value);

    const request = http.expectOne(req =>
      req.url.endsWith('/alumnos')
      && req.params.get('q') === 'Pérez'
      && req.params.get('estado') === 'inactivos'
      && req.params.get('page') === '2'
      && req.params.get('page_size') === '25'
    );
    expect(request.request.method).toBe('GET');
    request.flush({ items: [], page: 2, page_size: 25, total: 0, pages: 0 });
    expect(resultado?.items).toEqual([]);
  });

  it('usa las rutas y payloads exactos para alta, edición y estado', () => {
    const data: AlumnoInput = {
      apellido: 'Pérez',
      nombres: 'Ana',
      dni: '30123456',
      fecha_nacimiento: null,
      email: 'ana@example.com',
      celular: null,
      domicilio: null,
      discapacidad: false,
    };

    service.crear(data).subscribe();
    const crear = http.expectOne(req => req.url.endsWith('/alumnos'));
    expect(crear.request.method).toBe('POST');
    expect(crear.request.body).toEqual(data);
    crear.flush({});

    service.actualizar(7, data).subscribe();
    const actualizar = http.expectOne(req => req.url.endsWith('/alumnos/7'));
    expect(actualizar.request.method).toBe('PATCH');
    expect(actualizar.request.body).toEqual(data);
    actualizar.flush({});

    service.cambiarEstado(7, false).subscribe();
    const desactivar = http.expectOne(req => req.url.endsWith('/alumnos/7/desactivar'));
    expect(desactivar.request.method).toBe('POST');
    expect(desactivar.request.body).toEqual({});
    desactivar.flush({});

    service.cambiarEstado(7, true).subscribe();
    const activar = http.expectOne(req => req.url.endsWith('/alumnos/7/activar'));
    expect(activar.request.method).toBe('POST');
    activar.flush({});
  });

  it('usa rutas y payloads exactos para solicitar, consultar y reintentar purga', () => {
    const accepted: PurgaAceptada = {
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'PENDIENTE',
    };
    service.solicitarPurga(7, '30123456').subscribe();
    const request = http.expectOne(req =>
      req.url.endsWith('/admin/alumnos/7/eliminacion')
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ confirmacion_dni: '30123456' });
    request.flush(accepted);

    let status: PurgaStatus | undefined;
    service.estadoPurga(accepted.operacion_id).subscribe(value => status = value);
    const get = http.expectOne(req =>
      req.url.endsWith(`/admin/alumnos/eliminaciones/${accepted.operacion_id}`)
    );
    expect(get.request.method).toBe('GET');
    get.flush({
      ...accepted,
      intentos: 0,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
      completed_at: null,
    });
    expect(status?.estado).toBe('PENDIENTE');

    service.reintentarPurga(accepted.operacion_id).subscribe();
    const retry = http.expectOne(req =>
      req.url.endsWith(
        `/admin/alumnos/eliminaciones/${accepted.operacion_id}/reintentar`
      )
    );
    expect(retry.request.method).toBe('POST');
    expect(retry.request.body).toEqual({});
    retry.flush(accepted);
  });

  it('recupera una purga activa a partir del alumno tras recargar la página', () => {
    let active: PurgaAceptada | undefined;
    service.estadoPurgaActiva(7).subscribe(value => active = value);
    const request = http.expectOne(req =>
      req.url.endsWith('/admin/alumnos/7/eliminacion-activa')
    );
    expect(request.request.method).toBe('GET');
    request.flush({
      operacion_id: '5cc83b0b-a30b-4ac7-97d0-412f35e10b26',
      estado: 'REINTENTABLE',
    });
    expect(active?.operacion_id).toBe('5cc83b0b-a30b-4ac7-97d0-412f35e10b26');
    expect(active?.estado).toBe('REINTENTABLE');
  });
});
