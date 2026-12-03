import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { HistorialComponent } from './historial.component';

describe('HistorialComponent', () => {
  let fixture: ComponentFixture<HistorialComponent>;
  let httpMock: HttpTestingController;
  const base = environment.apiUrl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HistorialComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(HistorialComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('lista las aprobaciones y rechazos con su motivo', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([
      { auditoria_id: 1, documento_id: 7, solicitud: 'FACE-2026-1', alumno: 'Ana Pérez',
        documento: 'DNI', version: 2, auditor: 'auditor@face.unt.edu.ar',
        resultado: 'RECHAZADO', motivo: 'Ilegible', fecha: '2026-12-03T12:00:00Z' },
    ]);
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('FACE-2026-1');
    expect(texto).toContain('Ana Pérez');
    expect(texto).toContain('RECHAZADO · Ilegible');
    expect(texto).toContain('auditor@face.unt.edu.ar');
  });

  it('permite reintentar cuando falla la carga', () => {
    httpMock.expectOne(`${base}/auditorias/aprobaciones`)
      .flush({ detail: 'error' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se pudo cargar el historial de aprobaciones.');

    const boton: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    boton.click();
    fixture.detectChanges();
    httpMock.expectOne(`${base}/auditorias/aprobaciones`).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay aprobaciones ni rechazos registrados.');
  });
});
