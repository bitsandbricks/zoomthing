import { describe, expect, it } from 'vitest';
import { parsePastedList } from './pasteList';

describe('parsePastedList', () => {
  it('strips bullet markers and returns one item per line', () => {
    expect(parsePastedList('- Primera idea\n- Segunda idea\n- Tercera')).toEqual([
      'Primera idea',
      'Segunda idea',
      'Tercera',
    ]);
    expect(parsePastedList('• Uno\n• Dos')).toEqual(['Uno', 'Dos']);
    expect(parsePastedList('* Uno\n* Dos')).toEqual(['Uno', 'Dos']);
  });

  it('strips numbered markers', () => {
    expect(parsePastedList('1. Primero\n2. Segundo\n3) Tercero')).toEqual(['Primero', 'Segundo', 'Tercero']);
  });

  it('joins continuation lines to the previous item', () => {
    expect(parsePastedList('- Una idea larga\nque sigue aquí\n- Otra idea')).toEqual([
      'Una idea larga que sigue aquí',
      'Otra idea',
    ]);
  });

  it('ignores blank lines and CRLF', () => {
    expect(parsePastedList('- Uno\r\n\r\n- Dos\r\n')).toEqual(['Uno', 'Dos']);
  });

  it('returns null for non-lists', () => {
    expect(parsePastedList('Una sola línea')).toBeNull();
    expect(parsePastedList('- Solo un ítem con marcador')).toBeNull();
    expect(parsePastedList('Párrafo uno.\nPárrafo dos sin marcadores.')).toBeNull();
    expect(parsePastedList('')).toBeNull();
  });
});
