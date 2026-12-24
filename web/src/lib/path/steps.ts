/** An Ensembl id without its version ("ENSG00000258574" of "ENSG00000258574.1"). */
export function stableId(id: string): string {
  return id.replace(/\.\d+$/, "");
}
