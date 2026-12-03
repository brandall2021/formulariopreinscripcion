import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../core/api.service';

export interface PlantillaEmail {
  evento: string;
  asunto: string;
  cuerpo: string;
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

@Injectable({ providedIn: 'root' })
export class AdminPlantillasService {
  private api = inject(ApiService);

  listar() {
    return this.api.get<PlantillasRespuesta>('/admin/plantillas');
  }

  guardar(evento: string, cambios: { asunto: string; cuerpo: string }) {
    return this.api.put<PlantillaEmail>(`/admin/plantillas/${evento}`, cambios);
  }
}
