const ELEMENTS = new Set([
  "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne",
  "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca",
  "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn",
  "Ga", "Ge", "As", "Se", "Br", "Kr", "Rb", "Sr", "Y", "Zr",
  "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn",
  "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce", "Pr", "Nd",
  "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb",
  "Lu", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg",
  "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th",
  "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm",
  "Md", "No", "Lr", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds",
  "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
]);

const SUBSCRIPT_MAP: Record<string, string> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
};

export interface EquationCheckResult {
  balanced: boolean;
  parseError?: string;
  imbalancedElements?: Record<string, { left: number; right: number }>;
  chargeLeft?: number;
  chargeRight?: number;
}

function normalizeSubscripts(input: string): string {
  return input.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => SUBSCRIPT_MAP[ch] ?? ch);
}

function addCount(map: Map<string, number>, key: string, delta: number): void {
  map.set(key, (map.get(key) ?? 0) + delta);
}

function parseFormula(formulaText: string): Map<string, number> {
  const stack: Array<Map<string, number>> = [new Map()];
  let i = 0;
  const tokenRe = /([A-Z][a-z]?)(\d*)|([([])|([)\]])(\d*)/y;

  while (i < formulaText.length) {
    tokenRe.lastIndex = i;
    const m = tokenRe.exec(formulaText);
    if (!m) {
      throw new Error(`Không đọc được công thức: ${formulaText}`);
    }
    if (m[1]) {
      const el = m[1];
      if (!ELEMENTS.has(el)) {
        throw new Error(`Nguyên tố không tồn tại: ${el}`);
      }
      const count = m[2] ? Number.parseInt(m[2], 10) : 1;
      addCount(stack[stack.length - 1]!, el, count);
    } else if (m[3]) {
      stack.push(new Map());
    } else {
      if (stack.length === 1) {
        throw new Error(`Thừa ngoặc đóng trong công thức: ${formulaText}`);
      }
      const group = stack.pop()!;
      const mult = m[5] ? Number.parseInt(m[5], 10) : 1;
      const parent = stack[stack.length - 1]!;
      for (const [el, cnt] of group.entries()) {
        addCount(parent, el, cnt * mult);
      }
    }
    i = tokenRe.lastIndex;
  }

  if (stack.length !== 1 || stack[0]!.size === 0) {
    throw new Error(`Công thức không hợp lệ: ${formulaText}`);
  }
  return stack[0]!;
}

function parseSpecies(rawTerm: string): {
  atoms: Map<string, number>;
  charge: number;
} {
  let term = rawTerm
    .trim()
    .replace(/\((aq|s|l|g|r|dd|k)\)$|[↑↓]/g, "")
    .trim();

  const electronMatch = /^(\d*)\s*e(\^-|⁻)?$/.exec(term);
  if (electronMatch) {
    const count = electronMatch[1] ? Number.parseInt(electronMatch[1], 10) : 1;
    return { atoms: new Map(), charge: -count };
  }

  let charge = 0;
  const chargeMatch = /\^(\d*)([+-])$/.exec(term);
  if (chargeMatch) {
    const mag = chargeMatch[1] ? Number.parseInt(chargeMatch[1], 10) : 1;
    charge = mag * (chargeMatch[2] === "+" ? 1 : -1);
    term = term.slice(0, chargeMatch.index);
  }

  const coefMatch = /^\s*(\d*)\s*/.exec(term);
  const n = coefMatch?.[1] ? Number.parseInt(coefMatch[1], 10) : 1;
  const body = term.slice(coefMatch ? coefMatch[0].length : 0);

  const atoms = new Map<string, number>();
  const hydrateParts = body.split(/[.·]/);
  hydrateParts.forEach((rawPart, index) => {
    let part = rawPart.trim();
    let k = 1;
    if (index > 0) {
      const m = /^(\d*)/.exec(part);
      if (m?.[1]) {
        k = Number.parseInt(m[1], 10);
        part = part.slice(m[0].length);
      }
    }
    const parsed = parseFormula(part);
    for (const [el, cnt] of parsed.entries()) {
      addCount(atoms, el, cnt * k * n);
    }
  });

  return { atoms, charge: charge * n };
}

function parseSide(sideText: string): {
  atoms: Map<string, number>;
  charge: number;
} {
  const total = new Map<string, number>();
  let charge = 0;
  const terms = sideText.trim().split(/\s+\+\s+/);
  for (const term of terms) {
    if (!term.trim()) {
      throw new Error("Thiếu công thức chất ở một vế phương trình");
    }
    const parsed = parseSpecies(term);
    for (const [el, cnt] of parsed.atoms.entries()) {
      addCount(total, el, cnt);
    }
    charge += parsed.charge;
  }
  return { atoms: total, charge };
}

/**
 * Kiểm tra cân bằng nguyên tố và điện tích cho phương trình Hóa học
 * (đồng bộ 100% logic với .agents/skills/lc-lessons-experiments/scripts/check_equation.py).
 */
export function checkChemicalEquation(equation: string): EquationCheckResult {
  try {
    const normalized = normalizeSubscripts(equation.trim());
    const parts = normalized.split(/->|→|⟶|⇌|<=>|=/);
    if (parts.length !== 2 || !parts[0]?.trim() || !parts[1]?.trim()) {
      return {
        balanced: false,
        parseError: "Cần đúng một mũi tên phản ứng (VD: 2H2 + O2 -> 2H2O); các chất cách nhau bằng ' + '",
      };
    }

    const left = parseSide(parts[0]);
    const right = parseSide(parts[1]);
    const allElements = new Set([...left.atoms.keys(), ...right.atoms.keys()]);
    const diff: Record<string, { left: number; right: number }> = {};

    for (const el of allElements) {
      const lVal = left.atoms.get(el) ?? 0;
      const rVal = right.atoms.get(el) ?? 0;
      if (lVal !== rVal) {
        diff[el] = { left: lVal, right: rVal };
      }
    }

    if (Object.keys(diff).length > 0 || left.charge !== right.charge) {
      return {
        balanced: false,
        imbalancedElements: diff,
        chargeLeft: left.charge,
        chargeRight: right.charge,
      };
    }

    return { balanced: true };
  } catch (error) {
    return {
      balanced: false,
      parseError:
        error instanceof Error ? error.message : "Không thể đọc phương trình hóa học",
    };
  }
}

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Tách video ID YouTube hợp lệ (11 ký tự) từ URL YouTube chuẩn.
 * Chặn mọi domain giả mạo hoặc giao thức không phải https://.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    let candidate: string | null = null;

    if (host === "youtu.be") {
      candidate = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
    } else if (
      host === "www.youtube.com" ||
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "www.youtube-nocookie.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch") {
        candidate = parsed.searchParams.get("v");
      } else {
        const segments = parsed.pathname.split("/").filter(Boolean);
        if (segments[0] === "embed" || segments[0] === "shorts") {
          candidate = segments[1] ?? null;
        }
      }
    }

    if (!candidate || !YOUTUBE_VIDEO_ID_RE.test(candidate)) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Chuẩn hóa link YouTube sang dạng nhúng an toàn youtube-nocookie.com.
 */
export function normalizeYouTubeEmbedUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    return null;
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}
