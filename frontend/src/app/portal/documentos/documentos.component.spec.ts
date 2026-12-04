import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { DocumentosComponent } from './documentos.component';

describe('DocumentosComponent: varios archivos por requisito', () => {
  let fixture: ComponentFixture<DocumentosComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DocumentosComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '7' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DocumentosComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/solicitudes/7/carga')).flush({
      convocatoria_id: 1, carrera_id: 1, tipo_ingresante: 'ingresante', estado: 'BORRADOR',
      version: 1, discapacidad: false, cargados: [3], observaciones: [],
      archivos: [
        { documento_id: 11, tipo_documento_id: 3, orden: 1, version: 1, estado: 'RECIBIDO', nombre: 'DNI', mime: 'application/pdf' },
        { documento_id: 12, tipo_documento_id: 3, orden: 2, version: 1, estado: 'RECIBIDO', nombre: 'DNI', mime: 'application/pdf' },
      ],
    });
    http.expectOne(r => r.url.endsWith('/catalogos/tipos-documentos')).flush([
      { id: 3, codigo: 'dni', nombre: 'DNI', formatos: 'pdf,jpg,png', tamano_maximo_bytes: 5242880 },
    ]);
    http.expectOne(r => r.url.includes('/catalogos/requisitos')).flush([
      { id: 1, convocatoria_id: 1, carrera_id: 1, tipo_ingresante: 'ingresante',
        tipo_documento_id: 3, obligatorio: true },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('muestra ambos archivos y el límite del catálogo sin duplicar el requisito', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Archivo 1');
    expect(text).toContain('Archivo 2');
    expect(text).toContain('5 MB cada uno');
    expect(fixture.componentInstance.documentosCargados).toBe(1);
  });

  it('quita un archivo y permite volver a usar su lugar', () => {
    fixture.componentInstance.quitar(11);
    const req = http.expectOne(r => r.url.endsWith('/documentos/11/quitar'));
    expect(req.request.method).toBe('POST');
    req.flush({ documento_id: 11, estado: 'REEMPLAZADO' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Agregar otro');
    expect(fixture.componentInstance.archivos.map(a => a.orden)).toEqual([2]);
  });
});
