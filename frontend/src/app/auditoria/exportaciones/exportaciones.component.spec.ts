import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ExportacionesComponent } from './exportaciones.component';
import { expectNarrowAdminPage } from '../../admin/operaciones/admin-page-viewport.helper.spec';

describe('ExportacionesComponent', () => {
  let fixture: ComponentFixture<ExportacionesComponent>;
  let httpMock: HttpTestingController;
  const base = environment.apiUrl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExportacionesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(ExportacionesComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    expect(fixture.componentInstance.loading()).toBeTrue();
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
       { id: 3, numero: 'FACE-3', dni: '30123456', carrera: 'Sistemas', estado: 'FINALIZADA',
         bloque: 'Mañana', horarios: [{ materia: 'Álgebra', dia_semana: 1,
           hora_inicio: '08:00:00', hora_fin: '10:00:00' }] },
      { id: 4, numero: 'FACE-4', dni: '32123456', carrera: 'Economía', estado: 'RECHAZADA' },
    ]);
    httpMock.expectOne(`${base}/catalogos/carreras`).flush([
      { id: 1, nombre: 'Sistemas' }, { id: 2, nombre: 'Economía' },
    ]);
    fixture.detectChanges();
    expect(fixture.componentInstance.loading()).toBeFalse();
  });

  afterEach(() => httpMock.verify());

  it('filtra las solicitudes para exportar el legajo por texto y carrera', () => {
    const component = fixture.componentInstance;
    expect(component.solicitudesFiltradas().length).toBe(2);

    component.busquedaLegajo.set('3212');
    expect(component.solicitudesFiltradas().map(sol => sol.id)).toEqual([4]);

    component.busquedaLegajo.set('');
    component.carreraLegajo.set('Sistemas');
    expect(component.solicitudesFiltradas().map(sol => sol.id)).toEqual([3]);

    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('FACE-3');
    expect(fixture.nativeElement.textContent).toContain('Álgebra');
    expect(fixture.nativeElement.textContent).not.toContain('FACE-4');
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-responsive-table')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('.admin-panel').length).toBe(2);
    expect(fixture.nativeElement.querySelector('table.admin-table')).toBeTruthy();
  });

  it('contiene búsqueda, acciones y datos largos en pantallas estrechas', () => {
    fixture.componentInstance.solicitudes.update(items => items.map(item => ({
      ...item, carrera: 'Carrera'.repeat(24), bloque: 'Bloque'.repeat(24),
    })));
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, { filters: '.buscador', table: 'table' });
  });

  it('descarga el legajo con el nombre enviado por el servidor', () => {
    const crearElemento = spyOn(document, 'createElement').and.callThrough();
    const click = spyOn(HTMLAnchorElement.prototype, 'click').and.stub();
    spyOn(URL, 'createObjectURL').and.returnValue('blob:legajo');
    const [solicitud] = fixture.componentInstance.solicitudesFiltradas();
    fixture.componentInstance.exportarLegajo(solicitud);

    const req = httpMock.expectOne(`${base}/auditorias/solicitudes/3/legajo`);
    expect(req.request.method).toBe('GET');
    req.flush(new Blob(['zip'], { type: 'application/zip' }), {
      headers: {
        'Content-Disposition': 'attachment; filename="solicitud-32123456-maria-lopez.zip"',
      },
    });

    const link = crearElemento.calls.all()
      .map(call => call.returnValue)
      .find(element => element instanceof HTMLAnchorElement) as HTMLAnchorElement;
    expect(link.download).toBe('solicitud-32123456-maria-lopez.zip');
    expect(click).toHaveBeenCalled();
    expect(fixture.componentInstance.exportandoLegajo()).toBeNull();
  });

  it('envía los filtros elegidos al exportar el listado sin fechas', () => {
    const component = fixture.componentInstance;
    component.resultado.set('APROBADA');
    component.carrera.set('1');
    component.exportarListado();

    const req = httpMock.expectOne(
      `${base}/auditorias/listado.csv?resultado=APROBADA&carrera=1`);
    expect(req.request.method).toBe('GET');
    req.flush(new Blob(['csv'], { type: 'text/csv' }));
    expect(component.exportandoListado()).toBeFalse();
  });
});
