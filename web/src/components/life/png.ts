// A picture as PNG (DESIGN.md, "The life line", Picture): the SVG painted on a canvas. An image does not see the page's
// faces, so these travel inside it.
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import mono from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";
import serif from "../../fonts/idtrack-serif.woff2?url";
import italic from "../../fonts/idtrack-serif-italic.woff2?url";

const FACES = [
  { family: "Inter", url: inter, as: "font-weight:100 900" },
  { family: "JetBrains Mono", url: mono, as: "font-weight:100 800" },
  { family: "IDTrack Serif", url: serif, as: "font-style:normal" },
  { family: "IDTrack Serif", url: italic, as: "font-style:italic" },
];

const asData = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("The face could not be read."));
    };
    reader.readAsDataURL(blob);
  });

let faces: Promise<string> | null = null;

/** The style sheet of the picture's faces, each inside it; read once. */
export function pictureFaces(): Promise<string> {
  faces ??= Promise.all(
    FACES.map(async ({ family, url, as }) => {
      const data = await asData(await (await fetch(url)).blob());
      return `@font-face{font-family:"${family}";${as};src:url(${data.replace(/^data:[^;]*/, "data:font/woff2")}) format("woff2")}`;
    }),
  ).then(
    (sheets) => sheets.join(""),
    (error: unknown) => {
      faces = null;
      throw error;
    },
  );
  return faces;
}

/** An SVG document as PNG, `across` px wide. */
export async function pngOf(svg: string, size: { width: number; height: number }, across: number): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = across;
  canvas.height = Math.round((across * size.height) / size.width);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser gives no canvas.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The picture could not be written."));
    }, "image/png");
  });
}
