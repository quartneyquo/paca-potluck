async function embeddedImage(url: string) {
  const response = await fetch(url);
  if (!response.ok)
    throw Error("A picture is still loading. Try again in a moment.");
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("A photo could not be included."));
    reader.readAsDataURL(blob);
  });
}

export async function saveTablePicture(svg: SVGSVGElement, title: string) {
  if (svg.querySelector("[data-photo-loading]"))
    throw Error("A guest photo is still loading. Try again in a moment.");
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const { width, height } = svg.viewBox.baseVal;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const assets = new Map<string, Promise<string>>();
  await Promise.all(
    Array.from(copy.querySelectorAll("image")).map(async (image) => {
      const src = image.getAttribute("href");
      if (!src || src.startsWith("data:")) return;
      if (!assets.has(src)) assets.set(src, embeddedImage(src));
      image.setAttribute("href", (await assets.get(src))!);
    }),
  );
  const image = new Image();
  const source = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(copy)], {
      type: "image/svg+xml;charset=utf-8",
    }),
  );
  try {
    image.src = source;
    await image.decode();
    const scale = Math.min(
      2,
      8192 / height,
      8192 / width,
      Math.sqrt(12000000 / (width * height)),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Your browser couldn’t save the picture.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!png) throw Error("Your browser couldn’t save the picture.");
    const url = URL.createObjectURL(png);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      (title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 75) || "potluck") +
      "-table.png";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  } finally {
    URL.revokeObjectURL(source);
  }
}
