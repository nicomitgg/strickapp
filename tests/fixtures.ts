import type { Instruction } from '../src/lib/storage'

/** Selbst geschriebene Beispielanleitung im üblichen Aufbau skandinavischer Garnhersteller. */
export const PULLOVER = `Pullover „Waldweg“
GRÖSSEN:
S - M - L - XL
Fertige Maße: Oberweite: 92-100-108-120 cm
GARNMENGE: 300-350-350-400 g
NADELN: Rundnadel Nr. 4, Länge 80 cm. Rundnadel Nr. 3 für die Rippen.
MASCHENPROBE: 21 Maschen in der Breite und 28 Reihen in der Höhe glatt rechts = 10 x 10 cm.

RUMPF:
Anschlag: 210-230-250-276 Maschen auf Rundnadel Nr. 3. Im Rippenmuster stricken (= 2 Maschen rechts, 2 Maschen links). Bei einer Länge von 5 cm zu Rundnadel Nr. 4 wechseln.
1 Runde rechts stricken und dabei gleichmäßig verteilt 20-22-24-26 Maschen abnehmen = 190-208-226-250 Maschen.
Dann beidseitig je 2 Maschen rechts zusammenstricken. Diese Abnahmen in jeder 8. Runde insgesamt 5 x arbeiten = 170-188-206-230 Maschen.
Bei einer Gesamtlänge von 34-35-36-37 cm für die Armausschnitte abketten.

ÄRMEL:
46-48-50-54 Maschen anschlagen, je 1 Randmasche kraus rechts. 12 Reihen im Rippenmuster stricken.
Beidseitig je 1 Masche zunehmen. Diese Zunahmen alle 3-2½-2½-2 cm insgesamt 12-13-14-15 x wiederholen = 70-74-78-84 Maschen.
Für die Armkugel am Anfang jeder Reihe abketten: 1 x 3 Maschen, 2 x 2 Maschen und 3-4-5-6 x 1 Masche.
`

export const ins: Instruction = {
  title: 'Pullover „Waldweg“', text: PULLOVER, sizes: [], size: 1, from: { stitches: 21, rows: 28 }, to: { stitches: 18, rows: 24 },
  repeat: { multiple: 1, extra: 0 }, showRows: true, overrides: {},
}
