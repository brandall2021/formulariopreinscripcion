import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { DocumentosComponent } from './documentos.component';

describe('DocumentosComponent: varios archivos por requisito', () => {
  let fixture: ComponentFixture<DocumentosComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DocumentosComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '7' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DocumentosComponent);
    http = TestBed.inject(HttpTestingController);
    localStorage.setItem('solicitudId', '7');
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

  afterEach(() => {
    localStorage.removeItem('solicitudId');
    http.verify();
  });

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

  it('permite volver a datos personales conservando la solicitud en edición', () => {
    const router = TestBed.inject(Router) as unknown as { navigate: jasmine.Spy };
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    const button = Array.from(buttons)
      .find(item => item.textContent?.includes('Volver a datos personales'));

    expect(button).toBeTruthy();
    button!.click();

    expect(router.navigate).toHaveBeenCalledWith(['/portal/datos']);
    expect(localStorage.getItem('solicitudId')).toBe('7');
  });

  it('keeps editable navigation disabled until a loaded draft is confirmed', () => {
    const component = fixture.componentInstance;
    component.contextoCargado = false;
    fixture.detectChanges();
    expect(component.steps[0].enabled).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Verificando el estado');
    component.volverDatos();
    const router = TestBed.inject(Router) as unknown as { navigate: jasmine.Spy };
    expect(router.navigate).not.toHaveBeenCalledWith(['/portal/datos']);
  });

  it('keeps confirmation on the existing endpoint and version payload', () => {
    fixture.componentInstance.confirmar();
    const req = http.expectOne(r => r.url.endsWith('/solicitudes/7/confirmar'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ version: 1 });
    req.flush({ numero: 'FACE-2026-00007', estado: 'RECIBIDA' });
    expect(fixture.componentInstance.confirmado).toBeTrue();
  });
});
