import { describe, it, expect } from 'vitest';
import { recalcularChapa, campoInalterado, protegerTotaisChapa, prepararEdicaoChapa, podeEditarTotalChapa } from './chapaEdicao';

// Chapa importada só com totais, sem medidas por parga (caso das 2697 e 2664)
const semPargas = { quantidade_m2: 48.6, num_chapas: 12, preco_unitario: 50, valor_inventario: 2430 };
const comPargas = {
  quantidade_m2: 13.05, num_chapas: 3, preco_unitario: 10, valor_inventario: 130.5,
  parga1_quantidade: 3, parga1_comprimento: 300, parga1_altura: 145,
};

describe('recalcularChapa', () => {
  it('mudar só o fornecedor não mexe em chapas, m² nem valor', () => {
    expect(recalcularChapa(semPargas, { fornecedor: 'Novo Fornecedor' })).toEqual({});
    expect(recalcularChapa(comPargas, { fornecedor: 'Novo Fornecedor' })).toEqual({});
  });

  it('mudar o preço numa chapa sem pargas usa os m² existentes', () => {
    expect(recalcularChapa(semPargas, { preco_unitario: 60 })).toEqual({ valor_inventario: 2916 });
  });

  it('mudar uma parga recalcula chapas, m² e valor', () => {
    expect(recalcularChapa(comPargas, { parga1_quantidade: 4 })).toEqual({
      num_chapas: 4, quantidade_m2: 17.4, valor_inventario: 174,
    });
  });

  it('pargas incompletas nunca gravam zero', () => {
    const r = recalcularChapa(semPargas, { parga1_quantidade: 12 });
    expect(r).toEqual({ num_chapas: 12 });
    expect(recalcularChapa(comPargas, { parga1_quantidade: null })).toEqual({});
  });
});

describe('editar as dimensões da chapa', () => {
  // 2697: 14 chapas de 2,40 × 1,35 m, sem medidas por parga
  const c2697 = { num_chapas: 14, largura: 2.4, altura: 1.35, quantidade_m2: 45.36, preco_unitario: 18.125, valor_inventario: 822.15 };

  it('mudar a largura recalcula os m² pelo nº de chapas e mantém as chapas', () => {
    expect(recalcularChapa(c2697, { largura: 2.5 })).toEqual({ quantidade_m2: 47.25, valor_inventario: 856.41 });
  });

  it('aceita a medida em centímetros', () => {
    expect(recalcularChapa(c2697, { largura: 250, altura: 135 })).toEqual({ quantidade_m2: 47.25, valor_inventario: 856.41 });
  });

  it('apagar ou zerar uma medida nunca põe os totais a zero', () => {
    expect(recalcularChapa(c2697, { largura: null })).toEqual({});
    expect(recalcularChapa(c2697, { altura: 0 })).toEqual({});
    expect(recalcularChapa({ ...c2697, num_chapas: null }, { largura: 2.5 })).toEqual({});
  });

  it('com medidas nas pargas, são as pargas que mandam', () => {
    expect(recalcularChapa({ ...comPargas, largura: 3, altura: 1.45 }, { largura: 2 })).toEqual({});
  });

  it('medir uma parga de uma chapa sem pargas passa a usar essa medida', () => {
    expect(recalcularChapa(c2697, { parga1_quantidade: 14, parga1_comprimento: 250, parga1_altura: 135 })).toEqual({
      num_chapas: 14, quantidade_m2: 47.25, valor_inventario: 856.41,
    });
  });

  it('a barreira final retira totais vazios ou a zero', () => {
    expect(protegerTotaisChapa({ fornecedor: 'X', num_chapas: 0, quantidade_m2: null })).toEqual({ fornecedor: 'X' });
    expect(protegerTotaisChapa({ num_chapas: 14, quantidade_m2: 47.25 })).toEqual({ num_chapas: 14, quantidade_m2: 47.25 });
  });
});

describe('campoInalterado', () => {
  it('compara vazio com null e números com texto', () => {
    expect(campoInalterado('', null)).toBe(true);
    expect(campoInalterado('300', 300)).toBe(true);
    expect(campoInalterado('300.0', 300)).toBe(true);
    expect(campoInalterado('Novo', 'Antigo')).toBe(false);
    expect(campoInalterado('', 300)).toBe(false);
    expect(campoInalterado(0, null)).toBe(false);
  });
});

describe('correção de quantidades pelo superadmin', () => {
  const atual = { num_chapas: 14, largura: 2.4, altura: 1.35, quantidade_m2: 45.36, preco_unitario: 18.125 };

  it('autoriza apenas superadmin e nunca o modo de fotografias', () => {
    expect(podeEditarTotalChapa(true)).toBe(true);
    expect(podeEditarTotalChapa(false)).toBe(false);
    expect(podeEditarTotalChapa(true, true)).toBe(false);
    expect(prepararEdicaoChapa(atual, { num_chapas: 20, quantidade_m2: 60, fornecedor: 'X' }, false)).toEqual({ fornecedor: 'X' });
  });

  it('corrige o nº e recalcula área e valor sem apagar stock', () => {
    expect(prepararEdicaoChapa(atual, { num_chapas: 10 }, true)).toEqual({
      num_chapas: 10, quantidade_m2: 32.4, valor_inventario: 587.25,
    });
  });

  it('respeita os m² introduzidos mesmo com medidas e pargas', () => {
    expect(prepararEdicaoChapa({ ...atual, ...comPargas }, { num_chapas: 10, quantidade_m2: 30, largura: 2.5, parga1_quantidade: 4 }, true)).toEqual({
      num_chapas: 10, quantidade_m2: 30, largura: 2.5, parga1_quantidade: 4, valor_inventario: 300,
    });
    expect(prepararEdicaoChapa(atual, { quantidade_m2: 40 }, true)).toEqual({ quantidade_m2: 40, valor_inventario: 725 });
  });

  it('sem medidas preserva a área média por chapa', () => {
    expect(prepararEdicaoChapa(semPargas, { num_chapas: 6 }, true)).toEqual({ num_chapas: 6, quantidade_m2: 24.3, valor_inventario: 1215 });
  });

  it.each([0, -1, null, '', NaN, Infinity])('rejeita quantidade ou área inválida: %s', (v) => {
    expect(() => prepararEdicaoChapa(atual, { num_chapas: v }, true)).toThrow('invalidSlabQuantity');
    expect(() => prepararEdicaoChapa(atual, { quantidade_m2: v }, true)).toThrow('invalidSlabQuantity');
  });

  it('rejeita nº fracionário e mantém intacta uma edição só de fornecedor', () => {
    expect(() => prepararEdicaoChapa(atual, { num_chapas: 1.5 }, true)).toThrow('invalidSlabQuantity');
    expect(prepararEdicaoChapa(atual, { fornecedor: 'X' }, true)).toEqual({ fornecedor: 'X' });
  });
});
