import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { environment } from '../../../environments/environment';

export interface Convocatoria { id: number; nombre: string; anio: number; fecha_apertura: string | null; fecha_cierre: string | null; activa: boolean; }
export interface Materia { id: number; nombre: string; activa: boolean; }
export interface Carrera { id: number; nombre: string; codigo?: string; activa?: boolean; }
export interface Schedule { id?: number; bloque_id?: number; materia_id: number; dia_semana: number; hora_inicio: string; hora_fin: string; }
export interface Bloque { id: number; convocatoria_id: number; carrera_id: number; nombre: string; cupo_inicial: number; activo: boolean; horarios: Schedule[]; }
export interface Occupancy { bloque_id: number; cupo_inicial: number; incrementos: number; capacidad_efectiva: number; ocupados: number; disponibles: number; }
export interface Quota { id: number; bloque_id: number; cantidad: number; fecha: string; actor_usuario_id: number; idempotency_key: string; created_at: string; }
export interface QuotaPayload { cantidad: number; fecha: string; idempotency_key: string; }

@Injectable({ providedIn: 'root' })
export class AdminConvocatoriasService {
  private api = inject(ApiService);
  private http = inject(HttpClient);
  private base = environment.apiUrl;
  listConvocatorias(): Observable<Convocatoria[]> { return this.api.get('/admin/convocatorias'); }
  createConvocatoria(body: Partial<Convocatoria>) { return this.api.post<Convocatoria>('/admin/convocatorias', body); }
  updateConvocatoria(id: number, body: Partial<Convocatoria>) { return this.api.patch<Convocatoria>(`/admin/convocatorias/${id}`, body); }
  activateConvocatoria(id: number) { return this.api.post<Convocatoria>(`/admin/convocatorias/${id}/activar`, {}); }
  deactivateConvocatoria(id: number) { return this.api.post<Convocatoria>(`/admin/convocatorias/${id}/desactivar`, {}); }
  listMaterias() { return this.api.get<Materia[]>('/admin/materias'); }
  createMateria(body: Partial<Materia>) { return this.api.post<Materia>('/admin/materias', body); }
  updateMateria(id: number, body: Partial<Materia>) { return this.api.patch<Materia>(`/admin/materias/${id}`, body); }
  listCarreras() { return this.api.get<Carrera[]>('/catalogos/carreras'); }
  listBloques() { return this.api.get<Bloque[]>('/admin/bloques'); }
  createBlock(body: Partial<Bloque>) { return this.api.post<Bloque>('/admin/bloques', body); }
  updateBlock(id: number, body: Partial<Bloque>) { return this.api.patch<Bloque>(`/admin/bloques/${id}`, body); }
  createSchedule(blockId: number, body: Schedule) { return this.api.post<Schedule>(`/admin/bloques/${blockId}/horarios`, body); }
  updateSchedule(blockId: number, id: number, body: Partial<Schedule>) { return this.api.patch<Schedule>(`/admin/bloques/${blockId}/horarios/${id}`, body); }
  deleteSchedule(blockId: number, id: number) { return this.http.delete(`${this.base}/admin/bloques/${blockId}/horarios/${id}`); }
  addQuota(blockId: number, body: QuotaPayload) { return this.api.post<Quota>(`/admin/bloques/${blockId}/cupos`, body); }
  occupancy(blockId: number) { return this.api.get<Occupancy>(`/admin/bloques/${blockId}/ocupacion`); }
  quotaHistory(blockId: number) { return this.api.get<Quota[]>(`/admin/bloques/${blockId}/cupos`); }
}
