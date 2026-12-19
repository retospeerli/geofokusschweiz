/** Gemeinsame Konfiguration und veränderlicher Zustand dieser Seite. Alle Eingaben werden erst nach dem Aufbau des Formulars gelesen. */

export const appState = {};
export const $ = (id) => document.getElementById(id);
export const selected = new Map();
export const candidateCache = new Map();
export const itemElements = new Map();
appState.items = [];
appState.busy = false;
