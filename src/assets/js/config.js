// Runtime settings come from <script type="application/json" id="uccl-config">, written by the build from data/site.json.
let cfg;
export function config() {
  if (!cfg) {
    try {
      cfg = JSON.parse(document.getElementById('uccl-config').textContent);
    } catch {
      cfg = {};
    }
    cfg.FORM_ENDPOINT = cfg.FORM_ENDPOINT || '';
    cfg.PAYMENTS_ENABLED = !!cfg.PAYMENTS_ENABLED;
    cfg.SHOW_PRICES = !!cfg.SHOW_PRICES;
    cfg.basePath = cfg.basePath || '';
  }
  return cfg;
}
export const url = (p) => (config().basePath || '') + p;
