// Parser for Sumeria (ex-Lydia) monthly CSV statements. Produces the same
// ParsedStatement shape as the LBP PDF parser so the UI and exporters are shared.
//
// Two layouts exist:
// - old: Date (dd/mm/yyyy), Libellé, Débit (negative), Crédit, Solde
// - new: ¹Date de confirmation/valeur (dd/mm), ²Date de l'opération (dd/mm),
//        multi-line Description (label + "Réf. …" lines), Débit (-), Crédit (+), Solde
// Both start with "key,value" metadata lines (Nom du compte, Période, soldes).

import type { CompteCourant, Livret, Operation, ParsedStatement } from "./lbp-parser";

/** RFC 4180 CSV: quoted fields may contain commas, doubled quotes and newlines. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function parseAmount(s: string | undefined): number | null {
  const v = (s ?? "").replace(/[€\s\u202f\xa0]/g, "").replace(",", ".");
  if (!v) return null;
  const n = parseFloat(v);
  return Number.isNaN(n) ? null : Math.round(n * 100) / 100;
}

/** Keep the description, drop the "Réf. externe / Réf. interne" identifier lines. */
function cleanLabel(raw: string): string {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^Réf\.\s/.test(l))
    .join(" | ");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function parseSumeriaCsv(text: string): ParsedStatement {
  const lines = parseCsv(text);

  const meta: Record<string, string> = {};
  let i = 0;
  while (i < lines.length && !lines[i][0]?.replace(/^[¹²]/, "").startsWith("Date")) {
    if (lines[i].length >= 2) meta[lines[i][0].trim()] = lines[i][1].trim();
    i++;
  }
  const header = lines[i];
  const compte = meta["Nom du compte"];
  const periode = (meta["Période"] ?? "").match(/\d{2}\/\d{2}\/\d{4}/g);
  if (!header || !compte || !periode || periode.length < 2) {
    throw new Error("Ce CSV ne ressemble pas à un relevé Sumeria (en-tête introuvable).");
  }
  const [debut, fin] = periode;
  const solde = (d: string) => parseAmount(meta[`Solde du compte au ${d}`]);

  const ancien = header[1].trim() === "Libellé";
  const operations: Operation[] = [];
  for (const r of lines.slice(i + 1)) {
    if (!r.some((c) => c.trim())) continue;
    // Old layout: date, label, debit, credit, balance. New: value date, op date, label, …
    const [date, lib, deb, cre] = ancien ? [r[0], r[1], r[2], r[3]] : [r[1], r[2], r[3], r[4]];
    const debit = parseAmount(deb);
    const credit = parseAmount(cre);
    operations.push({
      date: date.trim().slice(0, 5),
      libelle: cleanLabel(lib),
      debit: debit ? Math.abs(debit) : null,
      credit: credit || null,
    });
  }

  const ancien_solde = { date: debut, montant: solde(debut) };
  const nouveau_solde = { date: fin, montant: solde(fin) };
  const total_debit = round2(operations.reduce((s, o) => s + (o.debit ?? 0), 0));
  const total_credit = round2(operations.reduce((s, o) => s + (o.credit ?? 0), 0));

  const result: ParsedStatement = {
    banque: "Sumeria",
    releve: { periode: { debut, fin } },
    situation: {
      date: fin,
      comptes: nouveau_solde.montant != null ? [{ compte, solde: nouveau_solde.montant }] : [],
    },
    compte_courant: null,
    comptes_epargne: [],
    controle_coherence: { coherent: null, ecart: null },
  };

  // Savings accounts ("Épargne court terme") go with the livrets, the rest is a current account.
  if (/[ée]pargne/i.test(compte)) {
    const livret: Livret = { type: compte, ancien_solde, operations, nouveau_solde };
    result.comptes_epargne.push(livret);
  } else {
    const cc: CompteCourant = {
      type: compte,
      ancien_solde,
      operations,
      total_debit,
      total_credit,
      nouveau_solde,
    };
    result.compte_courant = cc;
  }

  if (ancien_solde.montant != null && nouveau_solde.montant != null) {
    const ecart = round2(ancien_solde.montant + total_credit - total_debit - nouveau_solde.montant);
    result.controle_coherence = { coherent: Math.abs(ecart) < 0.01, ecart };
  }

  return result;
}

export async function parseSumeriaFile(file: File): Promise<ParsedStatement> {
  const data = parseSumeriaCsv(await file.text());
  data._fichier_source = file.name;
  return data;
}
