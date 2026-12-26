import type { ChildNode } from "domhandler";
import type { Config as DOMPurifyConfig } from "dompurify";

/**
 * Browser-bundle stub mapped via package.json#browser so client bundles do not
 * pull in the server-only HTML sanitizer tables when DOMPurify handles DOM
 * sanitization natively.
 */
export const sanitizeHtmlToDomForSSR = (
  _htmlString: string,
  _config: DOMPurifyConfig,
): ChildNode[] => [];
