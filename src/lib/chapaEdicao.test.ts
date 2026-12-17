import { describe, it, expect } from 'vitest';
import { recalcularChapa, campoInalterado } from './chapaEdicao';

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
