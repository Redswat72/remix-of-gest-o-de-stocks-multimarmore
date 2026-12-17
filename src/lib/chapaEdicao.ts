/**
 * Recálculo dos totais de uma chapa ao editar a ficha.
 *
 * Os totais (nº de chapas, m², valor) só são recalculados quando o utilizador
 * mexe nas pargas ou no preço. Muitas chapas não têm medidas por parga
 * (os totais vieram da importação): recalcular nesses casos daria 0 m²,
 * e a base de dados desativa automaticamente um artigo que chega a zero.
 */
type Linha = Record<string, unknown>;

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const CAMPOS_PARGA = ['quantidade', 'comprimento', 'altura'] as const;

export function recalcularChapa(atual: Linha, updates: Linha): Linha {
  const extra: Linha = {};
  const valor = (campo: string) => (campo in updates ? num(updates[campo]) : num(atual[campo]));

  let pargaAlterada = false;
  for (let i = 1; i <= 4; i++) {
    for (const c of CAMPOS_PARGA) {
      if (`parga${i}_${c}` in updates) pargaAlterada = true;
    }
  }

  let m2 = num(atual.quantidade_m2);
  let m2Alterado = false;

  if (pargaAlterada) {
    let totalChapas = 0;
    let totalM2 = 0;
    for (let i = 1; i <= 4; i++) {
      const qtd = valor(`parga${i}_quantidade`) ?? 0;
      const cmp = valor(`parga${i}_comprimento`) ?? 0;
      const alt = valor(`parga${i}_altura`) ?? 0;
      totalChapas += qtd;
      totalM2 += (qtd * cmp * alt) / 10000;
    }
    // Nunca gravar zero a partir de pargas incompletas: a edição não é uma baixa de stock.
    if (totalChapas > 0) extra.num_chapas = totalChapas;
    if (totalM2 > 0) {
      m2 = Number(totalM2.toFixed(4));
      extra.quantidade_m2 = m2;
      m2Alterado = true;
    }
  }

  if (m2Alterado || 'preco_unitario' in updates) {
    const preco = valor('preco_unitario');
    extra.valor_inventario = m2 != null && preco != null ? Number((m2 * preco).toFixed(2)) : null;
  }

  return extra;
}

/** O valor do formulário é igual ao que foi carregado? (vazio = null) */
export function campoInalterado(novo: unknown, original: unknown): boolean {
  const norm = (v: unknown) => (v == null ? '' : String(v).trim());
  if (norm(novo) === norm(original)) return true;
  const a = num(novo);
  const b = num(original);
  return a != null && b != null && norm(novo) !== '' && a === b;
}
