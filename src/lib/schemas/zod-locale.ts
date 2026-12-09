// The ONE place that sets zod's default error language (fix plan B20): Vietnamese for every message a schema does not
// spell out itself. Imported for its side effect by the shared schema modules (src/lib/schemas/*), so the language no
// longer depends on which module happened to load first (client bundles and server alike). z.config is idempotent.
import { z } from "zod"

z.config(z.locales.vi())
