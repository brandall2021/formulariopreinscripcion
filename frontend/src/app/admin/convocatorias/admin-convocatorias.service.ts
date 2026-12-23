import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { environment } from '../../../environments/environment';

export interface Convocatoria {
  id: number; nombre: string; anio: number; fecha_apertura: string | null;
  fecha_cierre: string | null; activa: boolean;
}
export interface ConvocatoriaRequest {
  nombre: string; anio: number; fecha_apertura: string | null; fecha_cierre: string | null;
}
export interface ConvocatoriaUpdateRequest {
  nombre?: string; anio?: number; fecha_apertura?: string | null; fecha_cierre?: string | null;
}
export interface Materia { id: number; nombre: string; activa: boolean; }
export interface Carrera { id: number; nombre: string; codigo?: string; activa?: boolean; }
export interface Schedule {
  id?: number; bloque_id?: number; materia_id: number; dia_semana: number;
  hora_inicio: string; hora_fin: string;
}
export interface BlockRequest {
  convocatoria_id: number; carrera_id: number; nombre: string; cupo_inicial: number;
  activo?: boolean; horarios?: Schedule[];
}
export interface BlockUpdateRequest { nombre?: string; cupo_inicial?: number; activo?: boolean; }
export interface MateriaUpdateRequest { nombre?: string; activa?: boolean; }
export interface ScheduleUpdateRequest {
  materia_id?: number; dia_semana?: number; hora_inicio?: string; hora_fin?: string;
}
export interface Bloque extends BlockRequest { id: number; activo: boolean; horarios: Schedule[]; }
export interface Occupancy {
  bloque_id: number; cupo_inicial: number; incrementos: number; capacidad_efectiva: number;
  ocupados: number; disponibles: number;
}
export interface Quota {
  id: number; bloque_id: number; cantidad: number; fecha: string;
  actor_usuario_id: number; idempotency_key: string; created_at: string;
}
export interface QuotaRequest { cantidad: number; fecha: string; idempotency_key: string; }

@Injectable({ providedIn: 'root' })
export class AdminConvocatoriasService {
  private api = inject(ApiService);
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  listConvocatorias(): Observable<Convocatoria[]> { return this.api.get('/admin/convocatorias'); }
  createConvocatoria(body: ConvocatoriaRequest): Observable<Convocatoria> {
    return this.api.post('/admin/convocatorias', body);
  }
  updateConvocatoria(id: number, body: ConvocatoriaUpdateRequest): Observable<Convocatoria> {
    return this.api.patch(`/admin/convocatorias/${id}`, body);
  }
  activateConvocatoria(id: number): Observable<Convocatoria> {
    return this.api.post(`/admin/convocatorias/${id}/activar`, {});
  }
  deactivateConvocatoria(id: number): Observable<Convocatoria> {
    return this.api.post(`/admin/convocatorias/${id}/desactivar`, {});
  }
  listMaterias(): Observable<Materia[]> { return this.api.get('/admin/materias'); }
  createMateria(body: { nombre: string; activa: boolean }): Observable<Materia> {
    return this.api.post('/admin/materias', body);
  }
  updateMateria(id: number, body: MateriaUpdateRequest): Observable<Materia> {
    return this.api.patch(`/admin/materias/${id}`, body);
  }
  listCarreras(): Observable<Carrera[]> { return this.api.get('/catalogos/carreras'); }
  listBloques(): Observable<Bloque[]> { return this.api.get('/admin/bloques'); }
  createBlock(body: BlockRequest): Observable<Bloque> { return this.api.post('/admin/bloques', body); }
  updateBlock(id: number, body: BlockUpdateRequest): Observable<Bloque> {
    return this.api.patch(`/admin/bloques/${id}`, body);
  }
  createSchedule(blockId: number, body: Schedule): Observable<Schedule> {
    return this.api.post(`/admin/bloques/${blockId}/horarios`, body);
  }
  updateSchedule(blockId: number, scheduleId: number, body: ScheduleUpdateRequest): Observable<Schedule> {
    return this.api.patch(`/admin/bloques/${blockId}/horarios/${scheduleId}`, body);
  }
  deleteSchedule(blockId: number, scheduleId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/admin/bloques/${blockId}/horarios/${scheduleId}`);
  }
  addQuota(blockId: number, body: QuotaRequest): Observable<Quota> {
    return this.api.post(`/admin/bloques/${blockId}/cupos`, body);
  }
  listQuotaIncrements(blockId: number): Observable<Quota[]> {
    return this.api.get(`/admin/bloques/${blockId}/cupos`);
  }
  occupancy(blockId: number): Observable<Occupancy> {
    return this.api.get(`/admin/bloques/${blockId}/ocupacion`);
  }
}
