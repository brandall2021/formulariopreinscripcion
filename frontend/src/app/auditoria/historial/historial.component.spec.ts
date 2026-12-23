import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { HistorialComponent } from './historial.component';
import { expectNarrowAdminPage } from '../../admin/operaciones/admin-page-viewport.helper.spec';

describe('HistorialComponent', () => {
  let fixture: ComponentFixture<HistorialComponent>;
  let httpMock: HttpTestingController;
  const base = environment.apiUrl;
  const fila = {
    auditoria_id: 1, documento_id: 7, solicitud: 'FACE-2026-1', alumno: 'Ana Pérez',
    documento: 'DNI', version: 2, auditor: 'auditor@face.unt.edu.ar',
    resultado: 'RECHAZADO' as const, motivo: 'Ilegible', fecha: '2026-12-03T12:00:00Z',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HistorialComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(HistorialComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    httpMock.expectOne(`${base}/catalogos/carreras`).flush([{ id: 1, nombre: 'Sistemas' }]);
  });

  afterEach(() => httpMock.verify());

  it('lista las aprobaciones y rechazos con su motivo', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([fila]);
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('FACE-2026-1');
    expect(texto).toContain('Ana Pérez');
    expect(texto).toContain('RECHAZADO · Ilegible');
    expect(texto).toContain('auditor@face.unt.edu.ar');
    expect(texto).toContain('1 decisiones encontradas.');
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('form.admin-panel')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.admin-table-wrap table.admin-table')).toBeTruthy();
  });

  it('contiene filtros y motivos largos en pantallas estrechas', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([{
      ...fila, alumno: 'Apellido'.repeat(24), motivo: 'Motivo'.repeat(24),
      auditor: `${'auditor'.repeat(20)}@example.com`,
    }]);
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, { filters: '.filtros', table: 'table' });
  });

  it('envía los filtros elegidos al historial y valida el rango de fechas', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([]);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.desde.set('2026-12-10');
    component.hasta.set('2026-12-01');
    component.cargar();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent)
      .toContain('La fecha desde debe ser anterior o igual a la fecha hasta.');

    component.desde.set('2026-12-01');
    component.hasta.set('2026-12-03');
    component.resultado.set('RECHAZADO');
    component.carreraId.set('1');
    component.texto.set(' ana ');
    component.cargar();

    const req = httpMock.expectOne(r => r.url.split('?')[0].endsWith('/auditorias/aprobaciones'));
    const url = req.request.urlWithParams;
    expect(url).toContain('resultado=RECHAZADO');
    expect(url).toContain('carrera_id=1');
    expect(url).toContain('desde=2026-12-01');
    expect(url).toContain('hasta=2026-12-03');
    expect(url).toContain('q=ana');
    req.flush([fila]);
    fixture.detectChanges();
  });

  it('exporta el CSV con los mismos filtros del historial', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([fila]);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.resultado.set('RECHAZADO');
    component.carreraId.set('1');
    component.texto.set('ana');
    component.exportar();

    const req = httpMock.expectOne(r => r.url.split('?')[0].endsWith('/auditorias/listado.csv'));
    const url = req.request.urlWithParams;
    expect(url).toContain('resultado=RECHAZADA');
    expect(url).toContain('carrera=1');
    expect(url).toContain('q=ana');
    req.flush(new Blob(['csv'], { type: 'text/csv' }));
    expect(component.exportando()).toBeFalse();
  });

  it('permite reintentar cuando falla la carga', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`)
      .flush({ detail: 'error' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se pudo cargar el historial de aprobaciones.');

    const boton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Reintentar') as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent)
      .toContain('No hay aprobaciones ni rechazos para los filtros elegidos.');
  });
});
