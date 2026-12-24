// A file given to a list's field, from its button (components/ListFile.tsx) or dropped on it.
import { useState, type DragEvent } from "react";
import { openFile, type OpenedFile } from "./file";

export interface FileTaken {
  onFile: (file: OpenedFile) => void;
  /** Several files given at once; left out where the page takes one. */
  onFiles?: (files: readonly File[]) => void;
  /** Why the file is not read, a whole sentence that begins with its name. */
  onProblem: (problem: string) => void;
}

/** Open a file and hand it on, or say why not. */
export async function takeFile(file: File, { onFile, onProblem }: FileTaken): Promise<void> {
  const opened = await openFile(file);
  if ("file" in opened) onFile(opened.file);
  else onProblem(opened.problem);
}

/** Take what was chosen or dropped: one file, or several where the page takes them. */
export function takeFiles(files: FileList, taken: FileTaken): void {
  const [file, ...more] = files;
  if (!more.length) {
    if (file) void takeFile(file, taken);
  } else if (taken.onFiles) taken.onFiles([...files]);
  else
    taken.onProblem(
      `${String(files.length)} files were dropped, and one list is converted here at a time. Several lists joins two to eight files into one table.`,
    );
}

/** What makes an element take a dropped file; `over` while one is held above it. */
export function useFileDrop(taken: FileTaken) {
  const [over, setOver] = useState(false);
  const holdsFile = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  return {
    over,
    drop: {
      onDragOver: (event: DragEvent) => {
        if (!holdsFile(event)) return;
        event.preventDefault();
        // What is held over a field is not held over the form around it.
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setOver(false);
      },
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!holdsFile(event)) return;
        event.preventDefault();
        event.stopPropagation();
        takeFiles(event.dataTransfer.files, taken);
      },
    },
  };
}
