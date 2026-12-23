import { Component, effect, input, output, inject } from '@angular/core';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { AlumnoFicha, AlumnoInput } from './admin-alumnos.service';


function dniValido(control: AbstractControl): ValidationErrors | null {
  const valor = String(control.value ?? '').trim();
  const digitos = valor.replace(/\D/g, '');
  const caracteresValidos = /^[\d.\s]+$/.test(valor);
  return caracteresValidos && digitos.length >= 6 && digitos.length <= 8
    ? null
    : { dni: true };
}


function emailValido(control: AbstractControl): ValidationErrors | null {
  const valor = String(control.value ?? '').trim();
  return Validators.email({ value: valor } as AbstractControl);
}


@Component({
  selector: 'app-alumno-form',
  standalone: true,
  imports: [ReactiveFormsModule, IconActionButtonComponent],
  styles: [`
    form { display: grid; gap: 10px; }
    .campos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
    .checkbox { display: flex; align-items: center; gap: 8px; }
    .checkbox input { width: auto; }
    .acciones { display: flex; gap: 8px; flex-wrap: wrap; }
    @media (max-width: 680px) { .campos { grid-template-columns: 1fr; } }
  `],
  template: `
    <form [formGroup]="form" (ngSubmit)="enviar()">
      <h3>{{ alumno() ? 'Editar alumno' : 'Nuevo alumno' }}</h3>
      <div class="campos">
         <label>Apellido (obligatorio) <input formControlName="apellido" autocomplete="family-name"></label>
         <label>Nombres (obligatorio) <input formControlName="nombres" autocomplete="given-name"></label>
         <label>DNI (obligatorio) <input formControlName="dni" inputmode="numeric"></label>
        <label>Fecha de nacimiento <input formControlName="fecha_nacimiento" type="date"></label>
         <label>Correo (obligatorio) <input formControlName="email" type="email" autocomplete="email"></label>
        <label>Celular <input formControlName="celular" type="tel" autocomplete="tel"></label>
        <label>Domicilio <input formControlName="domicilio" autocomplete="street-address"></label>
        <label class="checkbox">
          <input formControlName="discapacidad" type="checkbox">
          Declara discapacidad
        </label>
      </div>
      <div class="acciones">
        <app-icon-action-button icon="save" label="Guardar" variant="primary"
                                type="submit" [disabled]="form.invalid" />
        <app-icon-action-button icon="close" label="Cancelar"
                                (click)="cancelarFormulario()" />
      </div>
    </form>
  `,
})
export class AlumnoFormComponent {
  private fb = inject(FormBuilder);
  readonly alumno = input<AlumnoFicha | null>(null);
  readonly guardar = output<AlumnoInput>();
  readonly cancelar = output<void>();
  readonly form = this.fb.nonNullable.group({
    apellido: ['', Validators.required],
    nombres: ['', Validators.required],
    dni: ['', [Validators.required, dniValido]],
    fecha_nacimiento: [''],
    email: ['', [Validators.required, emailValido]],
    celular: [''],
    domicilio: [''],
    discapacidad: [false],
  });

  constructor() {
    effect(() => {
      const alumno = this.alumno();
      this.form.reset({
        apellido: alumno?.apellido ?? '',
        nombres: alumno?.nombres ?? '',
        dni: alumno?.dni ?? '',
        fecha_nacimiento: alumno?.fecha_nacimiento ?? '',
        email: alumno?.email ?? '',
        celular: alumno?.celular ?? '',
        domicilio: alumno?.domicilio ?? '',
        discapacidad: alumno?.discapacidad ?? false,
      });
    });
  }

  enviar() {
    if (this.form.invalid) return;
    const valor = this.form.getRawValue();
    const opcional = (texto: string) => texto.trim() || null;
    this.guardar.emit({
      apellido: valor.apellido.trim(),
      nombres: valor.nombres.trim(),
      dni: valor.dni.replace(/\D/g, ''),
      fecha_nacimiento: opcional(valor.fecha_nacimiento),
      email: valor.email.trim().toLowerCase(),
      celular: opcional(valor.celular),
      domicilio: opcional(valor.domicilio),
      discapacidad: valor.discapacidad,
    });
  }

  cancelarFormulario() {
    this.cancelar.emit();
  }
}
