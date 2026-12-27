import type { Coordenadas, CopiaCoordenadas, Unidades } from '../comum/projeto';

export const FORMATOS_COPIA: [CopiaCoordenadas, string][] = [
  ['ponto', 'Graus decimais com ponto'], ['virgula', 'Graus decimais com vírgula'],
  ['gms', 'Graus, minutos e segundos'], ['gm', 'Graus e minutos decimais'], ['projeto', 'Como na barra de baixo'],
];

interface Formato { unidades: Unidades; coordenadas: Coordenadas }
export function CamposFormato({ valores: v, mudar }: { valores: Formato; mudar(p: Partial<Formato>): void }) {
  return (
    <>
      <label>Unidades
        <select name="unidades" value={v.unidades} onChange={(e) => mudar({ unidades: e.target.value as Unidades })}>
          <option value="metrico">Metros e quilômetros</option>
          <option value="imperial">Pés e milhas</option>
          <option value="nautico">Pés e milhas náuticas</option>
        </select>
      </label>
      <label>Coordenadas
        <select name="coordenadas" value={v.coordenadas} onChange={(e) => mudar({ coordenadas: e.target.value as Coordenadas })}>
          <option value="decimal">Graus decimais</option>
          <option value="gms">Graus, minutos e segundos</option>
          <option value="gm">Graus e minutos decimais</option>
        </select>
      </label>
    </>
  );
}

interface Valores extends Formato { relevo: boolean }
/** Campos iguais na criação e nas configurações do projeto. */
export function Opcoes({ valores: v, mudar }: { valores: Valores; mudar(p: Partial<Valores>): void }) {
  return (
    <>
      <CamposFormato valores={v} mudar={mudar} />
      <label className="marcar">
        <input type="checkbox" name="relevo" checked={v.relevo} onChange={(e) => mudar({ relevo: e.target.checked })} />
        Mostrar relevo 3D
      </label>
    </>
  );
}
