import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../core/api.service';

export interface DashboardFilters {
  convocatoria_id?: number;
  carrera_id?: number;
  bloque_id?: number;
  desde?: string;
  hasta?: string;
}

export interface DashboardData {
  total_solicitudes: number;
  solicitudes_por_estado: Array<{ estado: string; total: number }>;
  alumnos_por_carrera: Array<{ carrera: string; total: number }>;
  ocupacion_bloques: Array<{
    id: number; bloque: string; capacidad_efectiva: number; ocupadas: number; disponibles: number;
  }>;
  documentos: { pendientes: number; observados: number };
  confirmaciones_diarias: Array<{ fecha: string; total: number }>;
  cambios_administrativos: Array<{
    id: number; entidad: string; entidad_id: number; accion: string;
    actor_usuario_id: number; motivo: string | null; created_at: string;
  }>;
}

export interface AuditFilters {
  entidad?: string;
  accion?: string;
  actor_usuario_id?: number;
  desde?: string;
  hasta?: string;
  page?: number;
  page_size?: number;
}

export interface AuditEvent {
  id: number;
  entidad: string;
  entidad_id: number;
  accion: string;
  actor_usuario_id: number;
  motivo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  created_at: string;
}

export interface AuditPage {
  items: AuditEvent[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
}

@Injectable({ providedIn: 'root' })
export class AdminOperationsService {
  private api = inject(ApiService);

  dashboard(filters: DashboardFilters = {}) {
    const params: Record<string, string | number> = {};
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params[key] = value;
    });
    return this.api.get<DashboardData>('/reportes/dashboard', params);
  }

  auditoria(filters: AuditFilters = {}) {
    const params: Record<string, string | number> = {};
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params[key] = value;
    });
    return this.api.get<AuditPage>('/admin/operaciones/auditoria', params);
  }
}
