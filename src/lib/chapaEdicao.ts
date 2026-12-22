/**
 * Recálculo dos totais de uma chapa ao editar a ficha.
 *
 * Os totais (nº de chapas, m², valor) só são recalculados quando o utilizador
 * mexe nas medidas (pargas ou largura/altura da chapa) ou no preço. Muitas chapas não têm medidas por parga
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

/** Medida direta da chapa em metros: os dados reais têm metros (2,4) e centímetros (240). */
const emMetros = (v: number | null): number | null => {
  if (v == null || v <= 0) return null;
  return v >= 10 ? v / 100 : v;
};

export function recalcularChapa(atual: Linha, updates: Linha): Linha {
  const extra: Linha = {};
  const valor = (campo: string) => (campo in updates ? num(updates[campo]) : num(atual[campo]));

  let pargaAlterada = false;
  for (let i = 1; i <= 4; i++) {
    for (const c of CAMPOS_PARGA) {
      if (`parga${i}_${c}` in updates) pargaAlterada = true;
    }
  }
  const medidaAlterada = 'largura' in updates || 'altura' in updates;
  const quantidadeAlterada = 'num_chapas' in updates;

  let m2 = valor('quantidade_m2');
  let m2Alterado = 'quantidade_m2' in updates;

  if (pargaAlterada || medidaAlterada || quantidadeAlterada) {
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
    if (pargaAlterada && !quantidadeAlterada && totalChapas > 0) extra.num_chapas = totalChapas;

    if (quantidadeAlterada || !(totalM2 > 0)) {
      // Chapa sem medidas por parga: nº de chapas × largura × altura da chapa.
      const n = quantidadeAlterada ? valor('num_chapas') ?? 0 : totalChapas > 0 ? totalChapas : num(atual.num_chapas) ?? 0;
      const larg = emMetros(valor('largura'));
      const alt = emMetros(valor('altura'));
      totalM2 = n > 0 && larg != null && alt != null ? n * larg * alt : 0;
      // Sem medidas, preserva a área média existente por chapa.
      const nAnterior = num(atual.num_chapas);
      const m2Anterior = num(atual.quantidade_m2);
      if (quantidadeAlterada && !(totalM2 > 0) && nAnterior > 0 && m2Anterior > 0) {
        totalM2 = n * m2Anterior / nAnterior;
      }
    }
    // A correção explícita dos m² pelo superadmin prevalece sobre o cálculo.
    if (!('quantidade_m2' in updates) && totalM2 > 0) {
      const novo = Number(totalM2.toFixed(4));
      if (novo > 0 && novo !== m2) {
        m2 = novo;
        extra.quantidade_m2 = m2;
        m2Alterado = true;
      }
    }
  }

  if (m2Alterado || 'preco_unitario' in updates) {
    const preco = valor('preco_unitario');
    extra.valor_inventario = m2 != null && preco != null ? Number((m2 * preco).toFixed(2)) : null;
  }

  return extra;
}

/** Correções manuais são exclusivas do superadmin; nunca são uma baixa de stock. */
export function podeEditarTotalChapa(isSuperadmin: boolean, photosOnly = false): boolean {
  return isSuperadmin && !photosOnly;
}

export function prepararEdicaoChapa(atual: Linha, updates: Linha, isSuperadmin: boolean): Linha {
  const out = { ...updates };
  for (const campo of ['num_chapas', 'quantidade_m2']) {
    if (!(campo in out)) continue;
    if (!isSuperadmin) {
      delete out[campo];
      continue;
    }
    const n = num(out[campo]);
    if (n == null || n <= 0 || (campo === 'num_chapas' && !Number.isInteger(n))) {
      throw new Error('invalidSlabQuantity');
    }
    out[campo] = n;
  }
  return protegerTotaisChapa({ ...out, ...recalcularChapa(atual, out) });
}

/**
 * Última barreira antes de gravar a edição de uma chapa: nº de chapas e m²
 * vazios, zero ou negativos nunca seguem (a base de dados desativa o artigo).
 */
export function protegerTotaisChapa(updates: Linha): Linha {
  const out = { ...updates };
  for (const c of ['num_chapas', 'quantidade_m2']) {
    if (c in out) {
      const n = num(out[c]);
      if (n == null || n <= 0) delete out[c];
    }
  }
  return out;
}

/** O valor do formulário é igual ao que foi carregado? (vazio = null) */
export function campoInalterado(novo: unknown, original: unknown): boolean {
  const norm = (v: unknown) => (v == null ? '' : String(v).trim());
  if (norm(novo) === norm(original)) return true;
  const a = num(novo);
  const b = num(original);
  return a != null && b != null && norm(novo) !== '' && a === b;
}
