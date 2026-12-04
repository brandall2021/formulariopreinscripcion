import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { SeguimientoComponent } from './seguimiento.component';

describe('SeguimientoComponent', () => {
  let fixture: ComponentFixture<SeguimientoComponent>;
  let http: HttpTestingController;

  const solicitud = { id: 7, numero: 'FACE-2026-00007', estado: 'RECIBIDA', version: 1 };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeguimientoComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '7' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SeguimientoComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([
      { estado_anterior: null, estado_nuevo: 'RECIBIDA', etiqueta: 'Solicitud recibida',
        descripcion: null, fecha: '2026-12-01T14:00:00', motivo: null, actor: 'Alumno' },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('muestra el recorrido de la solicitud', () => {
    expect(fixture.nativeElement.textContent).toContain('Recorrido de tu solicitud');
    expect(fixture.nativeElement.textContent).toContain('Solicitud recibida');
  });

  it('descarga el comprobante cuando la solicitud fue presentada', () => {
    const boton: HTMLButtonElement = [...fixture.nativeElement.querySelectorAll('button')]
      .find((b: HTMLButtonElement) => b.textContent!.includes('comprobante'))!;
    expect(boton).toBeTruthy();
    boton.click();
    const req = http.expectOne(r => r.url.endsWith('/solicitudes/7/comprobante'));
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.descargandoComprobante).toBeFalse();
  });

  it('no ofrece comprobante en borrador', () => {
    fixture.componentInstance.solicitud = { ...solicitud, estado: 'BORRADOR' } as never;
    fixture.detectChanges();
    const textos = [...fixture.nativeElement.querySelectorAll('button')].map((b: HTMLElement) => b.textContent);
    expect(textos.some((t: string | null) => t?.includes('comprobante'))).toBeFalse();
  });
});
