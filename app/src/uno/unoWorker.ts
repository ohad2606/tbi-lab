/**
 * The Uno Worker entry, bundled by Vite as a same-origin module Worker asset (R8). The program is
 * the package's own export subpath (R6): no relative path reaches into packages/mcu from the app.
 */
import '@tbi-lab/mcu/uno-worker';
