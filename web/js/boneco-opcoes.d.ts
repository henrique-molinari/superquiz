export interface Boneco {
  cor: string;
  chapeu: string;
  luvas: string;
  rosto: string;
  camisa: string;
}
export const CORES: string[];
export const CHAPEUS: Record<string, string>;
export const LUVAS: Record<string, string>;
export const ROSTOS: Record<string, string>;
export const CAMISAS: Record<string, string>;
export function validarBoneco(valor: unknown): Boneco | null;
export function sortearBoneco(aleatorio?: () => number): Boneco;
