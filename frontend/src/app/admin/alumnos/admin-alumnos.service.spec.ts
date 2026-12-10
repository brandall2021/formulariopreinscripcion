import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  AdminAlumnosService,
  AlumnoInput,
  AlumnoPage,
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
});
