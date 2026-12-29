import { crudo } from './html.js';

// Siluetas propias para los productos sin foto. {c} es el color de la prenda.
const L = 'fill="none" stroke="#000" stroke-opacity=".28" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const torso = 'M74 46 L48 56 Q38 61 34 76 L20 146 L42 152 L55 100 L55 166 L145 166 L145 100 L158 152 L180 146 L166 76 Q162 61 152 56 L126 46';
const FORMAS = {
  buzo: `<path fill="{c}" d="${torso} Q124 24 100 24 Q76 24 74 46Z"/><path ${L} d="M74 46 Q84 68 100 70 Q116 68 126 46 M82 46 Q86 34 100 34 Q114 34 118 46 Q112 58 100 60 Q88 58 82 46 M93 69 V92 M107 69 V92 M72 146 L80 116 H120 L128 146Z M55 157 H145 M23 137 L44 143 M177 137 L156 143"/>`,
  cuello: `<path fill="{c}" d="${torso} Q114 56 100 56 Q86 56 74 46Z"/><path ${L} d="M69 48 Q84 63 100 63 Q116 63 131 48 M55 156 H145 M23 136 L44 142 M177 136 L156 142 M55 100 L57 80 M145 100 L143 80"/>`,
  larga: `<path fill="{c}" d="${torso} Q114 58 100 58 Q86 58 74 46Z"/><path ${L} d="M70 48 Q84 63 100 63 Q116 63 130 48 M55 162 H145 M21 141 L43 147 M179 141 L157 147 M55 100 L57 78 M145 100 L143 78"/>`,
  remera: `<path fill="{c}" d="M74 42 L46 52 L18 88 L42 106 L56 92 L56 164 L144 164 L144 92 L158 106 L182 88 L154 52 L126 42 Q114 55 100 55 Q86 55 74 42Z"/><path ${L} d="M69 44 Q84 61 100 61 Q116 61 131 44 M56 159 H144 M22 85 L45 102 M178 85 L155 102 M56 92 L58 74 M144 92 L142 74"/>`,
  pantalon: `<path fill="{c}" d="M66 26 H134 L150 176 H108 L100 78 L92 176 H50Z"/><path ${L} d="M65 36 H135 M100 36 V78 M72 36 Q72 52 62 58 M128 36 Q128 52 138 58 M58 94 L80 96 L77 126 L55 124Z M57 102 L80 104 M142 94 L120 96 L123 126 L145 124Z M143 102 L120 104 M51 168 H92 M108 168 H149"/>`,
  zapatilla: `<path fill="{c}" d="M26 74 Q40 82 58 66 L70 62 L112 98 Q128 108 158 110 Q180 114 180 134 H22 Q18 104 26 74Z"/><path fill="#fff" fill-opacity=".92" stroke="#000" stroke-opacity=".28" stroke-width="1.6" d="M20 130 H181 Q184 148 172 148 H30 Q18 148 20 130Z"/><path ${L} d="M58 66 Q66 96 96 104 L112 98 M76 76 L68 86 M87 85 L79 95 M98 94 L91 103 M134 109 Q132 122 146 130 M24 98 Q42 100 48 130 M56 128 Q84 124 104 106 M22 139 H181"/>`,
  campera: `<path fill="{c}" d="M76 38 L48 50 Q36 56 32 72 L20 140 L46 146 L54 108 V156 H146 V108 L154 146 L180 140 L168 72 Q164 56 152 50 L124 38 V26 H76Z"/><path ${L} d="M100 26 V156 M76 38 H124 M54 66 Q78 72 100 66 Q122 72 146 66 M54 90 Q78 96 100 90 Q122 96 146 90 M54 114 Q78 120 100 114 Q122 120 146 114 M54 138 Q78 144 100 138 Q122 144 146 138 M30 84 L56 90 M170 84 L144 90 M26 108 L52 114 M174 108 L148 114 M22 130 L48 136 M178 130 L152 136 M54 108 L56 70 M146 108 L144 70 M66 122 L74 136 M134 122 L126 136"/>`,
  gorra: `<path fill="{c}" d="M34 116 Q34 58 92 56 Q146 58 148 112 Q182 116 188 134 Q168 142 138 130 Q88 118 34 122Z"/><path ${L} d="M34 116 Q90 106 148 112 M92 56 Q70 78 70 110 M92 56 Q122 76 124 110 M86 56 Q92 50 98 56 M148 112 Q142 122 138 130 M156 119 Q172 123 180 132"/>`,
};
// Luminancia relativa (WCAG), para elegir texto y costuras que se lean sobre cada color.
function luz(c) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const textoSobre = (c) => (luz(c) > 0.18 ? '#17181c' : '#ffffff');

export const DIBUJOS = Object.keys(FORMAS);
const color = (c, def) => (/^#[0-9a-f]{6}$/i.test(c) ? c : def);

export function dibujo(p) {
  const c = color(p.color, '#17181c');
  let f = (FORMAS[p.dibujo] ?? FORMAS.remera).replaceAll('{c}', c);
  if (luz(c) < 0.05) f = f.replaceAll('stroke="#000" stroke-opacity=".28"', 'stroke="#fff" stroke-opacity=".34"');
  return crudo(`<svg viewBox="0 0 200 200" aria-hidden="true">${f}</svg>`);
}
export const fondo = (p) => color(p.fondo, '#c9d3dc');
