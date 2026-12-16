import { describe, it, expect } from 'vitest';
import { buildMedicaoUpdate } from './blocoMedicao';
import { isBlocoDisponivel } from './blocoDisponivel';

describe('buildMedicaoUpdate', () => {
  it('só dimensões, sem peso: mantém medição pendente e o bloco continua visível', () => {
    const { updates, completa } = buildMedicaoUpdate({ comprimento: '250', largura: '120', altura: '90', pesoTons: '' });
    expect(completa).toBe(false);
    expect(updates).toEqual({ comprimento: 250, largura: 120, altura: 90, medicao_pendente: true });
    expect(isBlocoDisponivel({ ativo: true, quantidade_kg: null, ...updates })).toBe(true);
  });

  it('com peso > 0: fecha a medição e grava kg', () => {
    const { updates, completa } = buildMedicaoUpdate({ comprimento: '250', largura: '120', altura: '90', pesoTons: '8,5' });
    expect(completa).toBe(true);
    expect(updates).toEqual({ comprimento: 250, largura: 120, altura: 90, quantidade_kg: 8500, medicao_pendente: false });
    expect(isBlocoDisponivel({ ativo: true, ...updates })).toBe(true);
  });

  it('peso 0 não fecha a medição', () => {
    const { updates, completa } = buildMedicaoUpdate({ pesoTons: '0' });
    expect(completa).toBe(false);
    expect(updates).toEqual({ medicao_pendente: true });
  });

  it('só peso: não apaga as dimensões já gravadas', () => {
    const { updates } = buildMedicaoUpdate({ pesoTons: '3' });
    expect(updates).toEqual({ quantidade_kg: 3000, medicao_pendente: false });
  });
});
