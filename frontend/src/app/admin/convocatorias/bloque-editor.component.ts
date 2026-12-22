import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminConvocatoriasService, Bloque, Carrera, Convocatoria, Materia, Occupancy, Schedule } from './admin-convocatorias.service';

@Component({
  selector: 'app-bloque-editor', standalone: true, imports: [ReactiveFormsModule],
  template: `
    <section class="stack admin-page"><h1 class="admin-page-title">Bloques y horarios</h1>
      <form class="admin-panel" [formGroup]="form" (ngSubmit)="guardar()"><label>Convocatoria<select formControlName="convocatoria_id">@for(c of convocatorias();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label>
      <label>Carrera<select formControlName="carrera_id">@for(c of carreras();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label>
      <label>Nombre<input formControlName="nombre"></label><label>Cupo inicial<input type="number" formControlName="cupo_inicial"></label><button [disabled]="form.invalid">Guardar bloque</button></form>
      @if(subjectError()){<p role="alert">{{subjectError()}}</p>} @if(occupancy();as o){<p>Inicial: {{o.cupo_inicial}} · Adiciones: {{o.incrementos}} · Capacidad efectiva: {{o.capacidad_efectiva}} · Ocupados: {{o.ocupados}} · Disponibles: {{o.disponibles}}</p>}
    </section>`,
})
export class BloqueEditorComponent implements OnInit {
  private service = inject(AdminConvocatoriasService); private fb = inject(FormBuilder);
  readonly convocatorias = signal<Convocatoria[]>([]); readonly carreras = signal<Carrera[]>([]); readonly materias = signal<Materia[]>([]);
  readonly occupancy = signal<Occupancy | null>(null); readonly subjects = signal<Schedule[]>([]); readonly quotaCantidad = signal(0);
  readonly form = this.fb.nonNullable.group({ convocatoria_id: [0, Validators.required], carrera_id: [0, Validators.required], nombre: ['', Validators.required], cupo_inicial: [0, [Validators.required, Validators.min(0)]] });
  private readonly key = crypto.randomUUID();
  ngOnInit() { this.service.listConvocatorias().subscribe(v => this.convocatorias.set(v)); this.service.listCarreras().subscribe(v => this.carreras.set(v)); this.service.listMaterias().subscribe(v => this.materias.set(v)); }
  subjectError() { const subjects = this.subjects(); if (new Set(subjects.map(s => s.materia_id)).size !== subjects.length) return 'Hay una materia duplicada dentro del bloque.'; if (subjects.some(s => s.hora_inicio >= s.hora_fin)) return 'La hora de inicio debe ser anterior a la hora de fin.'; return ''; }
  validSubject() { return !this.subjectError(); }
  quotaIdempotencyKey() { return this.key; }
  quotaPayload(fecha: string) { return { cantidad: this.quotaCantidad(), fecha, idempotency_key: this.key }; }
  guardar() { if (this.form.invalid || !this.validSubject()) return; this.service.createBlock({ ...this.form.getRawValue(), horarios: this.subjects() }).subscribe(); }
  cargarOcupacion(id: number) { this.service.occupancy(id).subscribe(v => this.occupancy.set(v)); }
}
