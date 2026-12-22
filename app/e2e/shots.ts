/**
 * Folder screenshot review. Hanya tahap yang sedang direview (REVIEW_STAGE)
 * yang menulis ke docs/review; tahap lain ke test-results agar arsip tidak tertimpa.
 */
export function shotDir(stage: string): string {
  return process.env.REVIEW_STAGE === stage
    ? `../docs/review/${stage}`
    : `test-results/shots/${stage}`;
}
