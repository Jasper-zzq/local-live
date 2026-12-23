import { DEFAULT_TAB_TITLE } from "../shared/tab-title";

let baseTitle = DEFAULT_TAB_TITLE;
let alertPrefix = "";
let showAlert = false;

function syncDocumentTitle() {
  if (typeof document === "undefined") return;
  const next = alertPrefix && showAlert ? `${alertPrefix}${baseTitle}` : baseTitle;
  if (document.title !== next) {
    document.title = next;
  }
}

export function getBaseTabTitle(): string {
  return baseTitle;
}

export function setBaseTabTitle(title: string) {
  baseTitle = title.trim() || DEFAULT_TAB_TITLE;
  syncDocumentTitle();
}

export function setTabAlert(prefix: string, visible = Boolean(prefix)) {
  alertPrefix = prefix;
  showAlert = Boolean(prefix) && visible;
  syncDocumentTitle();
}

export function clearTabAlert() {
  alertPrefix = "";
  showAlert = false;
  syncDocumentTitle();
}
