import { Injectable, inject } from '@angular/core';
import { ApiService } from '../core/api.service';
import { EventoTimeline } from '../shared/timeline/timeline.component';

export interface Solicitud {
  id: number;
  numero: string | null;
  estado: string;
  version?: number;
  carrera_id?: number;
  bloque_id?: number | null;
  bloque?: string | null;
  horarios?: BlockSubjectSchedule[];
}
export interface Convocatoria {
  id: number; nombre: string; anio: number; activa: boolean;
}
export interface ActiveConvocatoria {
  id: number; nombre: string; anio: number; activa: boolean;
}
export interface BlockSubjectSchedule {
  nombre?: string; materia?: string; dia_semana: number; hora_inicio: string; hora_fin: string;
}
export interface AvailableBlock {
  id: number; convocatoria_id?: number; carrera_id?: number; nombre: string;
  disponibles: number; materias: BlockSubjectSchedule[];
}
export interface BlockDetail extends AvailableBlock {
  cupo_inicial: number; incrementos: number; capacidad_efectiva: number;
  ocupados: number; activo?: boolean;
}
export interface Carrera {
  id: number; nombre: string; codigo: string; activa: boolean;
}
export interface Requisito {
  id: number; convocatoria_id: number; carrera_id: number;
  tipo_ingresante: string; tipo_documento_id: number; obligatorio: boolean;
}
export interface TipoDocumento {
  id: number; codigo: string; nombre: string; descripcion?: string;
  formatos: string; tamano_maximo_bytes: number;
}
export interface ArchivoCargado {
  documento_id: number; tipo_documento_id: number; orden: number;
  version: number; estado: string; nombre: string; mime: string;
}

export type TipoEventoHistorial =
  | 'CREACION_SOLICITUD' | 'CAMBIO_DATOS' | 'CAMBIO_BLOQUE'
  | 'DOCUMENTO_SUBIDO' | 'OBSERVACION' | 'CORRECCION'
  | 'DECISION' | 'NOTIFICACION';

export interface EventoHistorialPublico extends EventoTimeline {
  id: number;
  tipo: TipoEventoHistorial;
}

@Injectable({ providedIn: 'root' })
export class SolicitudService {
  private api = inject(ApiService);
  convocatorias() {
    return this.api.get<Convocatoria[]>('/catalogos/convocatorias');
  }
  carreras() {
    return this.api.get<Carrera[]>('/catalogos/carreras');
  }
  getActiveConvocatoria() {
    return this.api.get<ActiveConvocatoria | null>('/catalogos/convocatoria-activa');
  }
  getAvailableBlocks(carreraId: number) {
    return this.api.get<AvailableBlock[]>('/catalogos/bloques', { carrera_id: carreraId });
  }
  getBlockDetail(blockId: number) {
    return this.api.get<BlockDetail>(`/catalogos/bloques/${blockId}`);
  }
  selectBlock(solicitudId: number, blockId: number) {
    return this.api.put<Solicitud>(`/solicitudes/${solicitudId}/bloque`, { bloque_id: blockId });
  }
  requisitos(convocatoriaId: number, carreraId: number, tipoIngresante: string) {
    return this.api.get<Requisito[]>('/catalogos/requisitos', {
      convocatoria_id: convocatoriaId, carrera_id: carreraId, tipo_ingresante: tipoIngresante,
    });
  }
  tiposDocumentos() {
    return this.api.get<TipoDocumento[]>('/catalogos/tipos-documentos');
  }

  crear(data: Record<string, unknown>) {
    return this.api.post<Solicitud>('/solicitudes', data);
  }

  mia() {
    return this.api.get<Solicitud>('/solicitudes/mia');
  }

  contextoCarga(id: number) {
    return this.api.get<{
      convocatoria_id: number; carrera_id: number; tipo_ingresante: string;
      estado: string; version: number; discapacidad: boolean; cargados: number[];
      archivos: ArchivoCargado[];
      observaciones: { documento_id: number; tipo_documento_id: number; motivo: string }[];
    }>(`/solicitudes/${id}/carga`);
  }

  obtener(id: number) {
    return this.api.get<Solicitud>(`/solicitudes/${id}`);
  }

  confirmar(id: number, version: number) {
    return this.api.post<{ numero: string; estado: string; version?: number }>(
      `/solicitudes/${id}/confirmar`, { version });
  }

  observados(id: number) {
    return this.api.get<{ documento_id: number; motivo: string }[]>(
      `/solicitudes/${id}/documentos-observados`);
  }

  reenviar(id: number, version: number) {
    return this.api.post<Solicitud>(`/solicitudes/${id}/reenviar`, { version });
  }

  detalleAlumno(id: number) {
    return this.api.get<{
      solicitud: { id: number; numero: string | null; estado: string; tipo_ingresante: string; convocatoria: string | null; anio: number | null; carrera: string | null };
      alumno: { apellido: string | null; nombres: string | null; dni: string; email: string | null; celular: string | null };
      documentos: { documento_id: number; tipo_documento_id: number; orden: number; nombre: string; estado: string; version_vigente: number | null; object_key: string | null; mime: string | null }[];
    }>(`/solicitudes/${id}/detalle-alumno`);
  }

  descargarConstancia(id: number) {
    return this.api.descargar(`/solicitudes/${id}/constancia`);
  }

  descargarComprobante(id: number) {
    return this.api.descargar(`/solicitudes/${id}/comprobante`);
  }

  historial(id: number) {
    return this.api.get<EventoHistorialPublico[]>(`/solicitudes/${id}/historial`);
  }

  downloadUrlDocumento(documentoId: number) {
    return this.api.get<{ url: string; expires_in: number }>(`/documentos/${documentoId}/download-url`);
  }

  subirDocumento(solicitudId: number, tipoDocumentoId: number, archivo: File, orden?: number) {
    const datos = new FormData();
    datos.set('solicitud_id', String(solicitudId));
    datos.set('tipo_documento_id', String(tipoDocumentoId));
    datos.set('archivo', archivo);
    if (orden !== undefined) datos.set('orden', String(orden));
    return this.api.post<{ documento_id: number; orden: number }>('/documentos/upload', datos);
  }

  quitarDocumento(documentoId: number) {
    return this.api.post<{ documento_id: number; estado: string }>(`/documentos/${documentoId}/quitar`, {});
  }

  pedirUrlSubida(body: Record<string, unknown>) {
    return this.api.post<{ url: string; documento_id: number; expires_in: number }>(
      '/documentos/upload-url', body);
  }
}
