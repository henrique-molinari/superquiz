export const TEMA_PADRAO: string;
export const TEMAS: Record<string, [string, number?, number?]>;
export function temaValido(id: unknown): id is string;
export function contraste(a: string, b: string): number;
export function coresDoTema(id: string): Record<string, string> | null;
export function aplicarTema(id: string, raiz?: HTMLElement): void;
