import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminConvocatoriasService, Bloque, BlockRequest, Carrera, Convocatoria, Materia,
  Occupancy, Quota, Schedule,
} from './admin-convocatorias.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

interface SubjectRow extends Schedule { name: string; }
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

@Component({
   selector: 'app-bloque-editor', standalone: true, imports: [ReactiveFormsModule, FeedbackStateComponent,
     PageHeaderComponent, ResponsiveTableComponent, StatusBadgeComponent],
  styles: [`
    .actions{display:flex;gap:8px;flex-wrap:wrap}
    app-responsive-table{min-width:0}
    .error{color:#8a0f19;font-weight:650}
    .subject{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%, 145px),1fr));gap:8px;align-items:end;margin:8px 0}
    .subject > *{min-width:0}
    .subject label{margin:0}
    .subject button{justify-self:start}
    .filters{display:flex;gap:12px;flex-wrap:wrap}
    .filters label{flex:1 1 200px;min-width:0}
    .block-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%, 210px),1fr));gap:0 16px}
    .block-fields label{min-width:0}
    .quota-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%, 130px),1fr));gap:10px}
    .quota-summary div{min-width:0;padding:12px;background:#f5f7fa;border:1px solid var(--line);border-radius:8px}
    .quota-summary dt{color:var(--muted);font-size:.85rem}
    .quota-summary dd{margin:4px 0 0;color:var(--navy);font-weight:700;font-size:1.2rem}
  `],
  template: `
     <section class="stack admin-page" aria-labelledby="blocks-title"><app-page-header title="Bloques y horarios" headingId="blocks-title"
       description="Configurá bloques, materias, horarios y cupos." />
       @if(loading()){<app-feedback-state kind="loading" message="Cargando configuración académica…" />}
         @if(initialError()){<app-feedback-state kind="error" [message]="error()" (retry)="refreshCatalogs()" />}
         @else if(error()){<p class="error" role="alert">{{error()}}</p>}
         @if(success()){<p role="status">{{success()}}</p>}
      <div class="admin-panel filters"><label>Filtrar convocatoria<select [value]="convocatoriaFilter()" (change)="setConvocatoriaFilter($any($event.target).value)"><option value="0">Todas</option>@for(c of convocatorias();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label>
      <label>Filtrar carrera<select [value]="carreraFilter()" (change)="setCarreraFilter($any($event.target).value)"><option value="0">Todas</option>@for(c of carreras();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label></div>
       @if(!loading() && !initialError()){<app-responsive-table><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Bloque</th><th>Convocatoria</th><th>Carrera</th><th>Cupo inicial</th><th>Estado</th><th></th></tr></thead><tbody>
       @for(b of bloquesFiltrados();track b.id){<tr><td>{{b.nombre}}</td><td>{{convocatoriaNombre(b.convocatoria_id)}}</td><td>{{carreraNombre(b.carrera_id)}}</td><td>{{b.cupo_inicial}}</td><td><app-status-badge [label]="b.activo?'Activo':'Inactivo'" [variant]="b.activo?'success':'neutral'" /></td><td><button type="button" (click)="editarBloque(b)">Editar</button></td></tr>}@empty{<tr><td colspan="6">No hay bloques.</td></tr>}</tbody></table></div></app-responsive-table>}
       <form class="admin-panel" [formGroup]="form" (ngSubmit)="guardarBloque()"><h3>{{selectedBlock()?'Editar bloque':'Nuevo bloque'}}</h3>
         <div class="block-fields"><label>Convocatoria (obligatorio)<select formControlName="convocatoria_id">@for(c of convocatorias();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label>
         <label>Carrera (obligatorio)<select formControlName="carrera_id">@for(c of carreras();track c.id){<option [value]="c.id">{{c.nombre}}</option>}</select></label>
         <label>Nombre (obligatorio)<input formControlName="nombre"></label><label>Cupo inicial (obligatorio)<input type="number" formControlName="cupo_inicial"></label></div>
        <label>Activo<input type="checkbox" formControlName="activo"></label><div class="actions"><button [disabled]="form.invalid || saving()">{{saving()?'Guardando…':'Guardar bloque'}}</button><button type="button" class="button button-ghost" (click)="nuevoBloque()">Nuevo</button></div>
      </form>
      @if(selectedBlock() || form.value.nombre){<div class="admin-panel"><h3>Materias y horarios</h3>
        @for(s of subjects();track s.id ?? $index){<div class="subject"><label>Materia<select [value]="s.materia_id" (change)="editSubject(s,$any($event.target).value,'materia_id')">@for(m of materias();track m.id){<option [value]="m.id">{{m.nombre}}</option>}</select></label>
          <label>Día (1–7)<input type="number" min="1" max="7" [value]="s.dia_semana" (change)="editSubject(s,$any($event.target).value,'dia_semana')"></label>
          <label>Inicio<input type="time" pattern="[0-9]{2}:[0-9]{2}" [value]="s.hora_inicio" (change)="editSubject(s,$any($event.target).value,'hora_inicio')"></label>
          <label>Fin<input type="time" pattern="[0-9]{2}:[0-9]{2}" [value]="s.hora_fin" (change)="editSubject(s,$any($event.target).value,'hora_fin')"></label><button type="button" (click)="removeSubject(s)" [disabled]="saving()">Quitar</button>
          @if(subjectError(s)){<small class="error" role="alert">{{subjectError(s)}}</small>}</div>}
        <button type="button" (click)="addSubject()" [disabled]="!newSubjectValid() || saving()">Agregar materia</button>
      </div>}
       @if(selectedBlock();as b){<div class="admin-panel"><h3>Cupos y ocupación</h3>@if(occupancy();as o){<dl class="quota-summary"><div><dt>Inicial</dt><dd>{{o.cupo_inicial}}</dd></div><div><dt>Adiciones persistidas</dt><dd>{{o.incrementos}}</dd></div><div><dt>Capacidad efectiva</dt><dd>{{o.capacidad_efectiva}}</dd></div><div><dt>Ocupados</dt><dd>{{o.ocupados}}</dd></div><div><dt>Disponibles</dt><dd>{{o.disponibles}}</dd></div></dl>}
         <form [formGroup]="quotaForm" (ngSubmit)="submitQuota()"><label>Cantidad positiva (obligatorio)<input type="number" min="1" step="1" formControlName="cantidad"></label><label>Fecha (obligatorio)<input type="date" formControlName="fecha"></label><button [disabled]="quotaForm.invalid || quotaSaving()">Agregar cupos</button></form>
        <h4>Historial de incrementos enviados</h4><ul>@for(q of history();track q.id){<li>{{q.fecha}} · +{{q.cantidad}}</li>}@empty{<li>Aún no hay incrementos en esta sesión.</li>}</ul>
      </div>}
    </section>`,
})
export class BloqueEditorComponent implements OnInit {
  private service = inject(AdminConvocatoriasService);
  private fb = inject(FormBuilder);
  readonly convocatorias = signal<Convocatoria[]>([]); readonly carreras = signal<Carrera[]>([]);
  readonly materias = signal<Materia[]>([]); readonly bloques = signal<Bloque[]>([]);
  readonly subjects = signal<SubjectRow[]>([]); readonly selectedBlock = signal<Bloque | null>(null);
  readonly occupancy = signal<Occupancy | null>(null); readonly history = signal<Quota[]>([]);
  readonly convocatoriaFilter = signal(0); readonly carreraFilter = signal(0);
   readonly error = signal(''); readonly success = signal(''); readonly loading = signal(true);
   readonly saving = signal(false); readonly quotaSaving = signal(false);
   readonly initialError = signal(false);
   private initialLoadsPending = 0;
  readonly form = this.fb.nonNullable.group({
    convocatoria_id: [0, Validators.required], carrera_id: [0, Validators.required], nombre: ['', Validators.required],
    cupo_inicial: [0, [Validators.required, Validators.min(0)]], activo: [true],
  });
  readonly quotaForm = this.fb.nonNullable.group({
    cantidad: [0, [Validators.required, Validators.min(1), Validators.pattern(/^[1-9]\d*$/)]],
    fecha: ['', Validators.required],
  });
  private quotaSubmissionKey: string | null = null;

  ngOnInit() { this.refreshCatalogs(); }
  refreshCatalogs() {
    this.loading.set(true);
    this.initialError.set(false);
    this.error.set('');
    this.initialLoadsPending = 4;
    const loaded = () => {
      this.initialLoadsPending -= 1;
      if (!this.initialLoadsPending) this.loading.set(false);
    };
    this.service.listConvocatorias().subscribe(v => { this.convocatorias.set(v); loaded(); }, e => { this.initialError.set(true); this.mensajeError(e); loaded(); });
    this.service.listCarreras().subscribe(v => { this.carreras.set(v); loaded(); }, e => { this.initialError.set(true); this.mensajeError(e); loaded(); });
    this.service.listMaterias().subscribe(v => { this.materias.set(v); loaded(); }, e => { this.initialError.set(true); this.mensajeError(e); loaded(); });
    this.service.listBloques().subscribe(v => { this.bloques.set(v); loaded(); }, e => { this.initialError.set(true); this.mensajeError(e); loaded(); });
  }
  bloquesFiltrados() { return this.bloques().filter(b => (!this.convocatoriaFilter() || b.convocatoria_id === this.convocatoriaFilter()) && (!this.carreraFilter() || b.carrera_id === this.carreraFilter())); }
  setConvocatoriaFilter(value: string) { this.convocatoriaFilter.set(Number(value)); }
  setCarreraFilter(value: string) { this.carreraFilter.set(Number(value)); }
  convocatoriaNombre(id: number) { return this.convocatorias().find(c => c.id === id)?.nombre ?? `#${id}`; }
  carreraNombre(id: number) { return this.carreras().find(c => c.id === id)?.nombre ?? `#${id}`; }
  nuevoBloque() { this.selectedBlock.set(null); this.subjects.set([]); this.history.set([]); this.occupancy.set(null); this.form.reset({ convocatoria_id: 0, carrera_id: 0, nombre: '', cupo_inicial: 0, activo: true }); }
  editarBloque(block: Bloque) {
    this.selectedBlock.set(block); this.history.set([]); this.form.patchValue({ convocatoria_id: block.convocatoria_id, carrera_id: block.carrera_id, nombre: block.nombre, cupo_inicial: block.cupo_inicial, activo: block.activo });
    this.subjects.set(block.horarios.map(s => ({ ...s, name: this.materias().find(m => m.id === s.materia_id)?.nombre ?? '' })));
    this.loadBlockState(block.id);
  }
  guardarBloque() {
    if (this.form.invalid || !this.validSubjects() || this.saving()) return;
    this.saving.set(true); const value = this.form.getRawValue();
    const body: BlockRequest = { ...value, horarios: this.subjects().filter(s => !s.id).map(this.schedule) };
    const request = this.selectedBlock()
      ? this.service.updateBlock(this.selectedBlock()!.id, { nombre: value.nombre, cupo_inicial: value.cupo_inicial, activo: value.activo })
      : this.service.createBlock(body);
    request.subscribe({ next: block => {
      const current = this.selectedBlock(); this.success.set('Bloque guardado.');
      if (current) this.syncSchedules(current.id); else {
        this.selectedBlock.set(block); this.subjects.set(block.horarios.map(s => ({ ...s, name: this.materiaNombre(s.materia_id) })));
        this.refreshOccupancy(block.id);
      }
      this.service.listBloques().subscribe(v => this.bloques.set(v));
    }, error: e => { this.saving.set(false); this.mensajeError(e); } });
  }
  private syncSchedules(blockId: number) {
    let pending = 0;
    for (const subject of this.subjects()) {
      if (subject.id) {
        pending++;
        this.service.updateSchedule(blockId, subject.id, this.scheduleUpdate(subject)).subscribe({
          next: () => this.scheduleSaved(blockId, --pending),
          error: e => { this.mensajeError(e); this.scheduleSaved(blockId, --pending); },
        });
      } else {
        pending++;
        this.service.createSchedule(blockId, this.schedule(subject)).subscribe({
          next: () => this.scheduleSaved(blockId, --pending),
          error: e => { this.mensajeError(e); this.scheduleSaved(blockId, --pending); },
        });
      }
    }
    if (!pending) this.scheduleSaved(blockId, 0);
  }
  private scheduleSaved(blockId: number, pending: number) {
    if (pending) return;
    this.saving.set(false);
    this.service.listBloques().subscribe(v => {
      this.bloques.set(v); const b = v.find(item => item.id === blockId);
      if (b) this.editarBloque(b);
    });
  }
  addSubject() {
    const first = this.materias().find(m => m.activa && !this.subjects().some(s => s.materia_id === m.id));
    if (!first) { this.error.set('No hay materias disponibles o la materia ya está repetida.'); return; }
    this.subjects.update(rows => [...rows, { materia_id: first.id, dia_semana: 1, hora_inicio: '08:00', hora_fin: '09:00', name: first.nombre }]);
  }
  editSubject(subject: SubjectRow, raw: string, field: keyof Schedule) {
    if (this.saving()) return;
    const previous = { ...subject };
    const value = field === 'materia_id' || field === 'dia_semana' ? Number(raw) : raw;
    this.subjects.update(rows => rows.map(s => s === subject ? { ...s, [field]: value, name: field === 'materia_id' ? this.materiaNombre(Number(raw)) : s.name } : s));
    const changed = this.subjects().find(s => s === subject)!;
    if (this.subjectError(changed) || !this.validSubjects()) {
      this.subjects.update(rows => rows.map(s => s === changed ? previous : s));
      this.error.set(this.subjectError(previous) || 'La modificación dejaría materias duplicadas.');
      return;
    }
    if (subject.id && this.selectedBlock()) {
      this.saving.set(true);
      const patch = field === 'materia_id' ? { materia_id: Number(value) } :
        field === 'dia_semana' ? { dia_semana: Number(value) } :
        field === 'hora_inicio' ? { hora_inicio: String(value) } :
        field === 'hora_fin' ? { hora_fin: String(value) } : {};
      this.service.updateSchedule(this.selectedBlock()!.id, subject.id, patch).subscribe({
        next: () => this.saving.set(false),
        error: e => { this.subjects.update(rows => rows.map(s => s === changed ? previous : s)); this.saving.set(false); this.mensajeError(e); },
      });
    }
  }
  removeSubject(subject: SubjectRow) {
    if (this.saving()) return;
    if (subject.id && this.selectedBlock()) {
      this.saving.set(true);
      this.service.deleteSchedule(this.selectedBlock()!.id, subject.id).subscribe({
        next: () => { this.subjects.update(rows => rows.filter(s => s !== subject)); this.saving.set(false); },
        error: e => { this.saving.set(false); this.mensajeError(e); },
      });
    }
    else this.subjects.update(rows => rows.filter(s => s !== subject));
  }
  subjectError(s: Schedule) {
    if (!Number.isInteger(s.dia_semana) || s.dia_semana < 1 || s.dia_semana > 7) return 'El día debe estar entre 1 y 7.';
    if (!HHMM.test(s.hora_inicio) || !HHMM.test(s.hora_fin)) return 'La hora debe tener formato HH:MM.';
    if (s.hora_inicio >= s.hora_fin) return 'La hora de inicio debe ser anterior a la hora de fin.';
    if (this.subjects().some(other => other !== s && other.materia_id === s.materia_id)) return 'La materia está duplicada.';
    return '';
  }
  validSubjects() { return this.subjects().every(s => !this.subjectError(s)); }
  newSubjectValid() { return this.materias().some(m => m.activa && !this.subjects().some(s => s.materia_id === m.id)); }
  submitQuota() {
    if (!this.selectedBlock() || this.quotaForm.invalid || this.quotaSaving()) return;
    const submittedBlockId = this.selectedBlock()!.id;
    this.quotaSaving.set(true); const value = this.quotaForm.getRawValue();
    this.quotaSubmissionKey ??= crypto.randomUUID();
    this.service.addQuota(submittedBlockId, { cantidad: value.cantidad, fecha: value.fecha, idempotency_key: this.quotaSubmissionKey }).subscribe({
      next: () => {
        this.quotaSubmissionKey = null;
        this.quotaSaving.set(false);
        if (this.selectedBlock()?.id !== submittedBlockId) return;
        this.success.set('Cupos agregados.');
        this.loadBlockState(submittedBlockId);
        this.quotaForm.reset({ cantidad: 0, fecha: '' });
      },
      error: e => { this.quotaSaving.set(false); this.mensajeError(e); },
    });
  }
  quotaPayload(fecha: string) { this.quotaSubmissionKey ??= crypto.randomUUID(); return { cantidad: this.quotaForm.controls.cantidad.value, fecha, idempotency_key: this.quotaSubmissionKey }; }
  quotaIdempotencyKey() { return this.quotaSubmissionKey; }
  refreshOccupancy(id: number) { this.service.occupancy(id).subscribe(v => this.occupancy.set(v), e => this.mensajeError(e)); }
  loadBlockState(id: number) {
    this.refreshOccupancy(id);
    this.service.listQuotaIncrements(id).subscribe(v => this.history.set(v), e => this.mensajeError(e));
  }
  private schedule(s: Schedule): Schedule { return { materia_id: s.materia_id, dia_semana: s.dia_semana, hora_inicio: s.hora_inicio, hora_fin: s.hora_fin }; }
  private scheduleUpdate(s: Schedule) { return { dia_semana: s.dia_semana, hora_inicio: s.hora_inicio, hora_fin: s.hora_fin }; }
  private materiaNombre(id: number) { return this.materias().find(m => m.id === id)?.nombre ?? ''; }
  mensajeError(response: unknown) { const item = response as { status?: number; error?: { detail?: unknown } }; const detail = item?.error?.detail; this.error.set(typeof detail === 'string' ? detail : item?.status === 409 ? 'La relación ya existe o no puede modificarse.' : item?.status === 422 ? 'Revisá los valores: fechas, horarios y cupos deben ser válidos.' : 'No se pudo completar la operación.'); }
}
