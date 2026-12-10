import { writeFileSync } from 'node:fs';
import { gerarCsv, gerarXlsx, LINHAS_EXEMPLO } from '../src/modelos.ts';

const pasta = new URL('../public/modelos/', import.meta.url);
writeFileSync(new URL('modelo_perguntas.csv', pasta), gerarCsv(LINHAS_EXEMPLO));
writeFileSync(new URL('modelo_perguntas.xlsx', pasta), gerarXlsx(LINHAS_EXEMPLO));
console.log('Modelos gerados em public/modelos/');
