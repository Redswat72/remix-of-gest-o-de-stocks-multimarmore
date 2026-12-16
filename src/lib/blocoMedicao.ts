import { tonsToKg } from '@/lib/blocoPeso';

export interface MedicaoInput {
  comprimento?: string | number | null;
  largura?: string | number | null;
  altura?: string | number | null;
  /** Peso introduzido em toneladas */
  pesoTons?: string | number | null;
}

const num = (v: string | number | null | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/**
 * Atualização a gravar quando se mede a sobra de um corte parcial.
 * Só grava os campos preenchidos (não apaga os já registados) e a medição só deixa
 * de estar pendente quando há peso > 0 — sem peso o bloco deixaria de contar como
 * disponível (ver isBlocoDisponivel) e desapareceria do stock.
 */
export function buildMedicaoUpdate(input: MedicaoInput): { updates: Record<string, unknown>; completa: boolean } {
  const updates: Record<string, unknown> = {};
  const c = num(input.comprimento);
  const l = num(input.largura);
  const a = num(input.altura);
  if (c != null) updates.comprimento = c;
  if (l != null) updates.largura = l;
  if (a != null) updates.altura = a;
  const kg = tonsToKg(input.pesoTons);
  const completa = kg != null && kg > 0;
  if (completa) updates.quantidade_kg = kg;
  updates.medicao_pendente = !completa;
  return { updates, completa };
}
