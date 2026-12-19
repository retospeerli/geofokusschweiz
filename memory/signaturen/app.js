/** Start und Ereignisse. Die fachlichen Berechnungen liegen in den verlinkten Unterordnern. */
import { $ } from './basis/kontext.mjs';
import { searchAll, loadStored } from './fotos/auswahl.mjs';
import { exportSet } from './export/druck.mjs';
import { init } from './start/manifest.mjs';

$('searchAll').onclick = searchAll;
$('loadStored').onclick = loadStored;
$('exportAll').onclick = () => exportSet('alle');
$('exportGebaeude').onclick = () => exportSet('gebaeude');
$('exportLandschaft').onclick = () => exportSet('landschaft');
$('exportVerkehr').onclick = () => exportSet('verkehr');
$('exportSonstiges').onclick = () => exportSet('sonstiges');
init();
