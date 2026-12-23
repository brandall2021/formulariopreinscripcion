import { Injectable, inject } from '@angular/core';
import { ApiService } from '../core/api.service';

export interface SolicitudAuditoria {
  id: number;
  numero: string;
  dni: string;
  carrera: string;
  estado: string;
  bloque?: string | null;
  horarios?: HorarioAuditoria[];
}

export interface HorarioAuditoria {
  materia: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
}

export interface DocumentoAuditoria {
  documento_id: number;
  tipo_documento_id?: number;
  tipo_nombre?: string;
  orden?: number;
  version: number;
  estado: string;
  object_key: string | null;
  observaciones: string[];
}

export interface DecisionAuditoria {
  documento_id: number;
  version: number;
  resultado: 'APROBADO' | 'OBSERVADO' | 'RECHAZADO';
  motivo?: string;
}

export interface AprobacionAuditoria {
  auditoria_id: number;
  documento_id: number;
  solicitud: string | null;
  alumno: string;
  documento: string;
  version: number;
  auditor: string;
  resultado: 'APROBADO' | 'RECHAZADO';
  motivo: string | null;
  fecha: string;
}

export interface Carrera {
  id: number;
  nombre: string;
}

export interface FiltrosListado {
  resultado?: string;
  carrera?: string;
  desde?: string;
  hasta?: string;
  q?: string;
}

export interface FiltrosAprobaciones {
  resultado?: string;
  carrera_id?: string;
  desde?: string;
  hasta?: string;
  q?: string;
}

function armarQuery(filtros: object) {
  const query = new URLSearchParams();
  for (const [campo, valor] of Object.entries(filtros) as [string, string | undefined][]) {
    if (valor) query.set(campo, valor);
  }
  return query.toString();
}

@Injectable({ providedIn: 'root' })
export class AuditoriaService {
  private api = inject(ApiService);

  solicitudes() {
    return this.api.get<SolicitudAuditoria[]>('/auditorias/solicitudes');
  }

  carreras() {
    return this.api.get<Carrera[]>('/catalogos/carreras');
  }

  documentos(solicitudId: number) {
    return this.api.get<DocumentoAuditoria[]>(`/auditorias/solicitudes/${solicitudId}/documentos`);
  }

  archivo(documentoId: number) {
    return this.api.descargar(`/documentos/${documentoId}/archivo`);
  }

  registrar(solicitudId: number, decisiones: DecisionAuditoria[]) {
    return this.api.post<void>(`/auditorias/solicitudes/${solicitudId}`, { decisiones });
  }

  aprobaciones(filtros: FiltrosAprobaciones = {}) {
    const query = armarQuery(filtros);
    return this.api.get<AprobacionAuditoria[]>(
      `/auditorias/aprobaciones${query ? '?' + query : ''}`);
  }

  legajo(solicitudId: number) {
    return this.api.descargarRespuesta(`/auditorias/solicitudes/${solicitudId}/legajo`);
  }

  listado(filtros: FiltrosListado) {
    return this.api.descargar(`/auditorias/listado.csv?${armarQuery(filtros)}`);
  }
}

/** En reauditoría solo se revisan los documentos que no quedaron aprobados. */
export function documentosPendientes(estado: string, documentos: DocumentoAuditoria[]) {
  return documentos.filter(doc => doc.estado !== 'REEMPLAZADO'
    && (estado !== 'EN_REAUDITORIA' || doc.estado !== 'APROBADO'));
}

export function guardarArchivo(archivo: Blob, nombre: string) {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
