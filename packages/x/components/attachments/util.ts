// Follow code is copy from `antd/components/upload/utils.ts`:

export const isImageFileType = (type: string): boolean =>
  type.indexOf("image/") === 0;

const MEASURE_SIZE = 200;
const previewCache = new WeakMap<File | Blob, Promise<string>>();

export function previewImage(file: File | Blob): Promise<string> {
  if (!file || !file.type || !isImageFileType(file.type)) {
    return Promise.resolve("");
  }

  const cached = previewCache.get(file);
  if (cached) {
    return cached;
  }

  const promise = new Promise<string>(resolve => {
    const img = new Image();
    let objectUrl: string | null = null;
    const cleanup = () => {
      if (objectUrl) {
        window.URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };

    img.onload = () => {
      const { width, height } = img;

      const ratio = width / height;
      const measureWidth = ratio > 1 ? MEASURE_SIZE : MEASURE_SIZE * ratio;
      const measureHeight = ratio > 1 ? MEASURE_SIZE / ratio : MEASURE_SIZE;

      const canvas = document.createElement("canvas");
      canvas.width = measureWidth;
      canvas.height = measureHeight;
      canvas.style.cssText = `position: fixed; left: 0; top: 0; width: ${measureWidth}px; height: ${measureHeight}px; z-index: 9999; display: none;`;
      document.body.appendChild(canvas);
      const ctx = canvas.getContext("2d");

      ctx?.drawImage(img, 0, 0, measureWidth, measureHeight);
      const dataURL = canvas.toDataURL();
      document.body.removeChild(canvas);
      cleanup();
      resolve(dataURL);
    };

    img.onerror = () => {
      cleanup();
      previewCache.delete(file);
      resolve("");
    };

    img.crossOrigin = "anonymous";

    if (file.type.startsWith("image/svg+xml")) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") img.src = reader.result;
        else resolve("");
      };
      reader.onerror = () => {
        previewCache.delete(file);
        resolve("");
      };
      reader.readAsDataURL(file);
    } else if (file.type.startsWith("image/gif")) {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === "string" ? reader.result : "");
      };
      reader.onerror = () => {
        previewCache.delete(file);
        resolve("");
      };
      reader.readAsDataURL(file);
    } else {
      objectUrl = window.URL.createObjectURL(file);
      img.src = objectUrl;
    }
  });

  previewCache.set(file, promise);
  return promise;
}
