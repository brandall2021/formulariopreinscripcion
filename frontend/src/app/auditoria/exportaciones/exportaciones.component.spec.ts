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
      { id: 3, numero: 'FACE-3', dni: '333', carrera: 'A', estado: 'FINALIZADA' },
    ]);
    httpMock.expectOne(`${base}/catalogos/carreras`).flush([{ id: 1, nombre: 'Sistemas' }]);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('exige elegir una solicitud antes de exportar el legajo', () => {
    fixture.componentInstance.exportarLegajo();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Seleccioná una solicitud para exportar el legajo.');
    httpMock.expectNone(`${base}/auditorias/solicitudes/0/legajo`);
  });

  it('descarga el legajo de la solicitud elegida', () => {
    const component = fixture.componentInstance;
    component.solicitudSeleccionada.set('3');
    component.exportarLegajo();
    const req = httpMock.expectOne(`${base}/auditorias/solicitudes/3/legajo`);
    expect(req.request.method).toBe('GET');
    req.flush(new Blob(['zip'], { type: 'application/zip' }));
    expect(component.exportandoLegajo()).toBeFalse();
  });

  it('valida el rango de fechas del listado', () => {
    const component = fixture.componentInstance;
    component.desde.set('2026-12-10');
    component.hasta.set('2026-12-01');
    component.exportarListado();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent)
      .toContain('La fecha desde debe ser anterior o igual a la fecha hasta.');
  });

  it('envía los filtros elegidos al exportar el listado', () => {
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
