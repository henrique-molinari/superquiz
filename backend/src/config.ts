// Configuração por variáveis de ambiente e descoberta do endereço na rede local.

import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

export interface Config {
  porta: number;
  host: string;
  publicUrl: string | null;
  /** Quando definida, é exigida para criar sessões. */
  senhaDono: string | null;
  feedbackMs: number;
  imagemMs: number;
}

const ADAPTADOR_VIRTUAL = /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|veth|^br-|^lo|tun|tap|zerotier|tailscale|bluetooth/i;

/** Primeiro IPv4 da rede local, preferindo adaptadores físicos e faixas privadas. */
export function ipLocal(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string | null {
  const candidatos: { ip: string; nota: number }[] = [];
  for (const [nome, lista] of Object.entries(interfaces)) {
    for (const i of lista ?? []) {
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.')) continue;
      let nota = ADAPTADOR_VIRTUAL.test(nome) ? 0 : 10;
      if (/wi-?fi|wlan|ethernet|^en|^eth/i.test(nome)) nota += 2;
      if (/^192\.168\./.test(i.address)) nota += 3;
      else if (/^(10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) nota += 1;
      candidatos.push({ ip: i.address, nota });
    }
  }
  return candidatos.sort((a, b) => b.nota - a.nota)[0]?.ip ?? null;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const numero = (valor: string | undefined, padrao: number) => {
    const n = Number(valor);
    return valor && Number.isInteger(n) && n >= 0 ? n : padrao;
  };
  return {
    porta: numero(env.PORT, 3000),
    host: env.HOST || '0.0.0.0',
    publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL)?.trim().replace(/\/+$/, '') || null,
    senhaDono: env.SENHA_DONO?.trim() || null,
    feedbackMs: numero(env.FEEDBACK_MS, 1500),
    imagemMs: numero(env.IMAGEM_MS, 6000),
  };
}

export function urlPublica(config: Config, porta: number): string {
  return config.publicUrl ?? `http://${ipLocal() ?? 'localhost'}:${porta}`;
}
