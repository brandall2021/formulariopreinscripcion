import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ExportacionesComponent } from './exportaciones.component';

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
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
      { id: 3, numero: 'FACE-3', dni: '30123456', carrera: 'Sistemas', estado: 'FINALIZADA' },
      { id: 4, numero: 'FACE-4', dni: '32123456', carrera: 'Economía', estado: 'RECHAZADA' },
    ]);
    httpMock.expectOne(`${base}/catalogos/carreras`).flush([
      { id: 1, nombre: 'Sistemas' }, { id: 2, nombre: 'Economía' },
    ]);
    fixture.detectChanges();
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
    expect(fixture.nativeElement.textContent).not.toContain('FACE-4');
  });

  it('descarga el legajo de la solicitud elegida', () => {
    const [solicitud] = fixture.componentInstance.solicitudesFiltradas();
    fixture.componentInstance.exportarLegajo(solicitud);

    const req = httpMock.expectOne(`${base}/auditorias/solicitudes/3/legajo`);
    expect(req.request.method).toBe('GET');
    req.flush(new Blob(['zip'], { type: 'application/zip' }));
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
