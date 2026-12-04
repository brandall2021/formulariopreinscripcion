import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../core/api.service';

export interface PlantillaEmail {
  evento: string;
  asunto: string;
  cuerpo: string;
  cuerpo_html: string | null;
  updated_at: string | null;
  updated_by: string;
}

export interface VariablePlantilla {
  nombre: string;
  descripcion: string;
}

export interface PlantillasRespuesta {
  plantillas: PlantillaEmail[];
  variables: VariablePlantilla[];
}

export interface ContenidoPlantilla {
  asunto: string;
  cuerpo: string;
  cuerpo_html: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminPlantillasService {
  private api = inject(ApiService);

  listar() {
    return this.api.get<PlantillasRespuesta>('/admin/plantillas');
  }

  guardar(evento: string, cambios: ContenidoPlantilla) {
    return this.api.put<PlantillaEmail>(`/admin/plantillas/${evento}`, cambios);
  }

  preview(evento: string, contenido: ContenidoPlantilla) {
    return this.api.post<ContenidoPlantilla>(`/admin/plantillas/${evento}/preview`, contenido);
  }
}
