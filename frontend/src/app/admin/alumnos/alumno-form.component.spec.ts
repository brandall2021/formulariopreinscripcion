import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlumnoFicha, AlumnoInput } from './admin-alumnos.service';
import { AlumnoFormComponent } from './alumno-form.component';


const FICHA: AlumnoFicha = {
  id: 7,
  apellido: 'Pérez',
  nombres: 'Ana',
  dni: '30123456',
  fecha_nacimiento: '1990-01-01',
  email: 'ana@example.com',
  celular: '+5493815555555',
  domicilio: 'Calle 1',
  discapacidad: true,
  activo: true,
  solicitudes: [],
  notificaciones: [],
};


describe('AlumnoFormComponent', () => {
  let fixture: ComponentFixture<AlumnoFormComponent>;
  let component: AlumnoFormComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AlumnoFormComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(AlumnoFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('exige apellido, nombres, DNI de 6 a 8 dígitos y email válido', () => {
    component.form.setValue({
      apellido: '',
      nombres: '',
      dni: '123',
      fecha_nacimiento: '',
      email: 'sin-arroba',
      celular: '',
      domicilio: '',
      discapacidad: false,
    });
    expect(component.form.invalid).toBeTrue();

    component.form.patchValue({
      apellido: 'Pérez',
      nombres: 'Ana',
      dni: '30.123.456',
      email: 'ana@example.com',
    });
    expect(component.form.valid).toBeTrue();
  });

  it('precarga todos los campos al editar', () => {
    fixture.componentRef.setInput('alumno', FICHA);
    fixture.detectChanges();

    expect(component.form.getRawValue()).toEqual({
      apellido: 'Pérez',
      nombres: 'Ana',
      dni: '30123456',
      fecha_nacimiento: '1990-01-01',
      email: 'ana@example.com',
      celular: '+5493815555555',
      domicilio: 'Calle 1',
      discapacidad: true,
    });
  });

  it('emite datos normalizados y discapacidad booleana', () => {
    const emitidos: AlumnoInput[] = [];
    component.guardar.subscribe(value => emitidos.push(value));
    component.form.setValue({
      apellido: '  Gómez ',
      nombres: ' Laura ',
      dni: '30.123.456',
      fecha_nacimiento: '',
      email: ' LAURA@Example.COM ',
      celular: ' 3815550000 ',
      domicilio: ' Calle 2 ',
      discapacidad: true,
    });

    component.enviar();

    expect(emitidos).toEqual([{
      apellido: 'Gómez',
      nombres: 'Laura',
      dni: '30123456',
      fecha_nacimiento: null,
      email: 'laura@example.com',
      celular: '3815550000',
      domicilio: 'Calle 2',
      discapacidad: true,
    }]);
  });

  it('cancela sin emitir guardado', () => {
    const guardar = jasmine.createSpy('guardar');
    const cancelar = jasmine.createSpy('cancelar');
    component.guardar.subscribe(guardar);
    component.cancelar.subscribe(cancelar);

    component.cancelarFormulario();

    expect(cancelar).toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });
});
