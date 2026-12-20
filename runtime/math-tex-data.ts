// LaTeX 子集公式的符号表与字体栈（纯数据）。
const GREEK: Readonly<Record<string, string>> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const SYMBOLS: Readonly<Record<string, string>> = {
  cdot: '·', times: '×', div: '÷', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', approx: '≈',
  equiv: '≡', sim: '∼', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', to: '→',
  rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', mapsto: '↦', infty: '∞', partial: '∂', nabla: '∇',
  forall: '∀', exists: '∃', emptyset: '∅', pm: '±', mp: '∓', ldots: '…', dots: '…', cdots: '⋯',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', mid: '|', '|': '‖', '{': '{', '}': '}',
  '^': '^', '_': '_', '%': '%', '#': '#', '&': '&',
};
const RELATIONS = new Set(['=', '+', '−', '≤', '≥', '≠', '≈', '≡', '∈', '∉', '→', '←', '↔', '↦', '<', '>', '⊂', '⊆']);
const BINARY = new Set(['+', '−', '×', '·', '÷', '±', '∓', '∪', '∩']);
const BIG_OPS: Readonly<Record<string, string>> = {
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', bigcup: '⋃', bigcap: '⋂', min: 'min', max: 'max',
  argmin: 'arg min', argmax: 'arg max', lim: 'lim', sup: 'sup', inf: 'inf',
};
const DOUBLE_STRUCK: Readonly<Record<string, string>> = {
  A: '𝔸', B: '𝔹', C: 'ℂ', D: '𝔻', E: '𝔼', F: '𝔽', G: '𝔾', H: 'ℍ', I: '𝕀', J: '𝕁', K: '𝕂', L: '𝕃',
  M: '𝕄', N: 'ℕ', O: '𝕆', P: 'ℙ', Q: 'ℚ', R: 'ℝ', S: '𝕊', T: '𝕋', U: '𝕌', V: '𝕍', W: '𝕎', X: '𝕏', Y: '𝕐', Z: 'ℤ',
};
const FONT_FALLBACK = '"Cambria Math", "STIX Two Math", "Times New Roman", "Noto Serif SC", "SimSun", serif';

export const MATH_TABLES = { greek: GREEK, symbols: SYMBOLS, relations: RELATIONS, binary: BINARY, bigOps: BIG_OPS, doubleStruck: DOUBLE_STRUCK } as const;

export function mathFontOf(size: number, bold: boolean, italic = true): string {
  return `${italic && !bold ? 'italic ' : bold ? 'bold ' : ''}${size}px ${FONT_FALLBACK}`;
}