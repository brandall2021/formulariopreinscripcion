import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminPlantillasComponent } from './plantillas.component';

const respuesta = {
  plantillas: [
    { evento: 'OBSERVADA', asunto: 'Observaciones', cuerpo: 'Hola {{alumno_nombre}}', updated_at: null, updated_by: 'sistema' },
    { evento: 'APROBADA', asunto: 'Aprobada', cuerpo: 'Aprobada {{solicitud_numero}}', updated_at: null, updated_by: 'sistema' },
    { evento: 'RECHAZADA', asunto: 'Rechazada', cuerpo: 'Rechazada', updated_at: null, updated_by: 'sistema' },
  ],
  variables: [
    { nombre: 'alumno_nombre', descripcion: 'Nombre del alumno' },
    { nombre: 'solicitud_numero', descripcion: 'Número de la solicitud' },
  ],
};

describe('AdminPlantillasComponent', () => {
  let fixture: ComponentFixture<AdminPlantillasComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminPlantillasComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminPlantillasComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  function cargar() {
    http.expectOne(r => r.url.endsWith('/admin/plantillas')).flush(respuesta);
    fixture.detectChanges();
  }

  it('lista las tres plantillas con sus variables', () => {
    cargar();
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Documentación observada');
    expect(texto).toContain('Documentación aprobada');
    expect(texto).toContain('Solicitud rechazada');
    expect(texto).toContain('{{alumno_nombre}}');
  });

  it('inserta una variable en el cuerpo y guarda la plantilla', () => {
    cargar();
    const card: HTMLElement = fixture.nativeElement.querySelector('article');
    const textarea = card.querySelector('textarea') as HTMLTextAreaElement;
    textarea.dispatchEvent(new Event('focus'));

    const chip = Array.from(card.querySelectorAll('button.variable'))
      .find(b => b.textContent?.includes('solicitud_numero')) as HTMLButtonElement;
    chip.click();
    fixture.detectChanges();
    expect(textarea.value).toContain('{{solicitud_numero}}');

    const form = card.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const put = http.expectOne(r => r.url.endsWith('/admin/plantillas/OBSERVADA') && r.method === 'PUT');
    expect(put.request.body.cuerpo).toContain('{{solicitud_numero}}');
    put.flush({ ...respuesta.plantillas[0], cuerpo: put.request.body.cuerpo, updated_by: 'admin@face.unt.edu.ar' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Plantilla guardada.');
  });

  it('muestra la vista previa con datos de ejemplo', () => {
    cargar();
    const boton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Ver vista previa')) as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();

    const previa = fixture.nativeElement.querySelector('.vista-previa') as HTMLElement;
    expect(previa.textContent).toContain('Ana Pérez');
  });
});
