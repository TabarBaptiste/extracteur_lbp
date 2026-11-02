import { useState } from "react";
import { ChevronDown, Loader2, AlertTriangle, X, FileText } from "lucide-react";
import type { ParsedFile } from "@/hooks/use-parser";
import type { ParsedStatement } from "@/lib/lbp-parser";
import { CoherenceAlert } from "./CoherenceAlert";
import { ParseResult } from "./ParseResult";

/** « Relevé n°12 » pour LBP ; « Relevé Sumeria · Perso » pour un relevé sans numéro. */
function titre(data: ParsedStatement): string {
  if (data.releve.numero) return `Relevé n°${data.releve.numero}`;
  const compte = data.compte_courant?.type ?? data.comptes_epargne[0]?.type;
  return compte ? `Relevé ${data.banque} · ${compte}` : `Relevé ${data.banque}`;
}

export function StatementCard({
  file,
  index,
  onRemove,
}: {
  file: ParsedFile;
  index: number;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(true);
  const success = file.status === "success" && file.data;

  return (
    <div className="card-tt overflow-hidden">
      <div className="w-full flex items-center gap-3 px-5 py-4">
        <button
          type="button"
          className="flex items-center gap-3 text-left flex-1 min-w-0"
          onClick={() => success && setOpen((o) => !o)}
          disabled={!success}
        >
          {success ? (
            <ChevronDown
              className={`h-5 w-5 flex-shrink-0 text-brand-deep transition-transform ${
                open ? "rotate-180" : ""
              }`}
              strokeWidth={1.5}
            />
          ) : file.status === "loading" ? (
            <Loader2
              className="h-5 w-5 flex-shrink-0 text-brand-deep animate-spin"
              strokeWidth={1.75}
            />
          ) : (
            <AlertTriangle className="h-5 w-5 flex-shrink-0 text-brand-deep" strokeWidth={1.75} />
          )}

          <div className="min-w-0">
            <h3 className="font-display text-xl text-foreground truncate">
              {success && file.data
                ? titre(file.data)
                : file.status === "loading"
                  ? "Analyse en cours…"
                  : "Échec de l'analyse"}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5 truncate">
              <FileText className="h-3 w-3 flex-shrink-0" strokeWidth={1.75} />
              <span className="truncate">{file.fileName}</span>
              {success && file.data?.releve.date_edition && (
                <span className="hidden sm:inline">· édité le {file.data.releve.date_edition}</span>
              )}
              {success && file.data?.releve.periode && (
                <span className="hidden sm:inline">
                  · du {file.data.releve.periode.debut} au {file.data.releve.periode.fin}
                </span>
              )}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 flex-shrink-0">
          {success && file.data && <CoherenceAlert coherence={file.data.controle_coherence} />}
          <button
            type="button"
            className="p-1.5 rounded-md text-muted-foreground hover:text-brand-deep hover:bg-brand-soft transition-colors"
            onClick={onRemove}
            title="Retirer ce relevé"
            aria-label="Retirer ce relevé"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>

      {file.status === "error" && (
        <div className="px-5 pb-5 -mt-1">
          <p className="text-sm text-muted-foreground">{file.error}</p>
        </div>
      )}

      {success && file.data && open && (
        <div className="px-5 pb-6 border-t border-border pt-6">
          <ParseResult data={file.data} index={index} />
        </div>
      )}
    </div>
  );
}
