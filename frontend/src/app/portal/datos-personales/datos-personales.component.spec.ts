import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DatosPersonalesComponent } from './datos-personales.component';

describe('DatosPersonalesComponent', () => {
  let fixture: ComponentFixture<DatosPersonalesComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DatosPersonalesComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(DatosPersonalesComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/catalogos/convocatoria-activa')).flush({
      id: 3, nombre: 'Ingreso 2026', anio: 2026, activa: true,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/carreras')).flush([
      { id: 1, nombre: 'Sistemas', codigo: 'SIS', activa: true },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('muestra la convocatoria activa como información y no como selector', () => {
    expect(fixture.nativeElement.textContent).toContain('Ingreso 2026');
    expect(fixture.nativeElement.querySelector('#convocatoria')).toBeNull();
    expect(fixture.nativeElement.querySelector('select[formControlName="convocatoria_id"]')).toBeNull();
  });

  it('carga bloques al elegir carrera y muestra sus horarios', () => {
    const carrera = fixture.nativeElement.querySelector('#carrera') as HTMLSelectElement;
    carrera.value = '1';
    carrera.dispatchEvent(new Event('change'));
    const req = http.expectOne(r => r.url.endsWith('/catalogos/bloques') && r.params.get('carrera_id') === '1');
    req.flush([{
      id: 8, nombre: 'Bloque mañana', disponibles: 4, materias: [
        { nombre: 'Álgebra', dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00' },
      ],
    }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bloque mañana');
    expect(fixture.nativeElement.textContent).toContain('4 cupos disponibles');
    expect(fixture.nativeElement.textContent).toContain('Álgebra');
  });

  it('el formulario empieza inválido y se habilita con los datos obligatorios', () => {
    const component = fixture.componentInstance;
    expect(component.form.valid).toBeFalse();
    component.form.setValue({
      apellido: 'Pérez', nombres: 'Ana', dni: '30123456',
      email: 'ana@example.com', celular: '+5493815555555',
      fecha_nacimiento: '2000-01-01', domicilio: 'Av. Independencia 1900', discapacidad: false,
       carrera_id: 1, tipo_ingresante: 'nuevo', acepta_declaracion: false,
    });
    http.expectOne(r => r.url.endsWith('/catalogos/bloques')).flush([]);
    expect(component.form.valid).toBeFalse();
    component.form.controls.acepta_declaracion.setValue(true);
    expect(component.form.valid).toBeTrue();
    component.form.controls.carrera_id.setValue(0);
    expect(component.form.controls.carrera_id.invalid).toBeTrue();
  });
});
